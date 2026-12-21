"use client"

import { useEffect, useState } from "react"
import { AreaLink as Link } from "@/components/shared/area-routes"
import { ORDER_STATUS_LABEL } from "@/lib/config"
import { Field, useData } from "../../common"
import { Button } from "../ui/button"
import { Input } from "../ui/input"
import { OrderStatusBadge } from "../shared/status-badge"
import { AdminEmpty, AdminLoading, AdminPageHeader } from "./admin-shared"
import { loadAdminCalendar } from "./admin-calendar-api"
import { calendarConflicts, calendarEmployees, calendarTimeRange, calendarWindow, currentCalendarAssignments, moveCalendarAnchor, validCalendarDay, vietnamCalendarDay, type CalendarBooking, type CalendarView } from "./admin-calendar-model"

const assignmentLabels = { ASSIGNED: "Chờ tiếp nhận", ACCEPTED: "Đã tiếp nhận", IN_PROGRESS: "Đang thực hiện", DONE: "Đã hoàn thành", CANCELLED: "Đã hủy" }
function CalendarCard({ order, conflicts }: { order: CalendarBooking; conflicts: string[] }) {
  const members = currentCalendarAssignments(order)
  return <article className="min-w-0 rounded-xl border border-border bg-white p-4" data-admin-calendar-booking={order.id}>
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-2"><Link href={`/don/${order.id}`} className="min-h-11 break-words font-semibold underline">{order.code}</Link><OrderStatusBadge status={order.status} /></div>
    <h3 className="mt-2 break-words text-base font-semibold">{order.serviceName}</h3>
    <p className="mt-2 break-words tabular-nums">{calendarTimeRange(order)} · {order.durationMinutes === null ? "Chưa xác định thời lượng" : `${order.durationMinutes} phút`}</p>
    <p className="mt-2 break-words text-sm text-muted-foreground">{order.address}</p>
    {order.branchName && <p className="mt-2 break-words text-sm">{order.branchName}</p>}
    <div className="mt-3 border-t pt-3"><h4 className="text-sm font-semibold">Đội thực hiện</h4>{members.length ? <ul className="mt-2 space-y-2">{members.map(member => <li key={member.id} className="flex min-w-0 flex-wrap justify-between gap-2 text-sm" data-calendar-employee={member.employeeId}><span className="break-words">{member.employeeName}</span><span>{assignmentLabels[member.status]}</span></li>)}</ul> : <p className="mt-2 text-sm">{order.assignments.length ? "Các phân công đã bị hủy." : "Chưa có nhân viên được phân công."}</p>}</div>
    {conflicts.length > 0 && <p className="mt-3 break-words rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">Trùng giờ trong lịch đang xem với {conflicts.join(", ")}.</p>}
  </article>
}
export function AdminCalendarRemote() {
  const { user, role } = useData()
  const [anchor, setAnchor] = useState(() => vietnamCalendarDay()), [view, setView] = useState<CalendarView>("week"), [status, setStatus] = useState(""), [employeeId, setEmployeeId] = useState(""), [reload, setReload] = useState(0)
  const [result, setResult] = useState<{ scope: string; orders: CalendarBooking[] | null; error: string } | null>(null)
  const authorized = role === "admin" && user?.role === "admin" && user.status === "active"
  const range = validCalendarDay(anchor) ? calendarWindow(anchor, view) : null
  const scope = JSON.stringify([user?.id || "", range?.from, range?.to, status, reload])
  const current = result?.scope === scope ? result : null
  const fromDay = range?.from, toDay = range?.to
  useEffect(() => {
    if (!authorized || !fromDay || !toDay) return
    const controller = new AbortController()
    void loadAdminCalendar(fromDay, toDay, status, controller.signal).then(orders => {
      calendarEmployees(orders)
      if (!controller.signal.aborted) setResult({ scope, orders, error: "" })
    }).catch(error => { if (!controller.signal.aborted) setResult({ scope, orders: null, error: error instanceof Error ? error.message : "Chưa thể tải lịch. Vui lòng thử lại." }) })
    return () => controller.abort()
  }, [authorized, scope, fromDay, toDay, status])
  if (!authorized) return <><AdminPageHeader title="Lịch làm việc" /><AdminEmpty title="Vui lòng đăng nhập tài khoản quản trị viên" /></>
  const orders = current?.orders || [], employees = calendarEmployees(orders), filtered = orders.filter(order => !employeeId || currentCalendarAssignments(order).some(member => member.employeeId === employeeId)), conflicts = calendarConflicts(orders)
  const loading = Boolean(range && !current), from = range?.from, to = range?.to
  function move(direction: -1 | 1) { if (range) { setAnchor(moveCalendarAnchor(anchor, view, direction)); setEmployeeId("") } }
  return <div className="min-w-0 space-y-6" data-admin-calendar-remote={current?.error ? "error" : loading ? "loading" : "ready"}>
    <AdminPageHeader title="Lịch làm việc" description="Lịch bắt đầu dịch vụ và đội thực hiện từ dữ liệu hệ thống. Thời gian hiển thị theo giờ Việt Nam." />
    <section aria-label="Bộ lọc lịch làm việc" className="grid min-w-0 gap-4 rounded-xl border bg-white p-4 sm:grid-cols-2 xl:grid-cols-4">
      <Field label="Ngày xem lịch"><Input type="date" value={anchor} onChange={event => { setAnchor(event.target.value); setEmployeeId("") }} /></Field>
      <Field label="Chế độ xem"><select className="min-h-11 w-full min-w-0 rounded-lg border p-2 text-sm" value={view} onChange={event => { setView(event.target.value as CalendarView); setEmployeeId("") }}><option value="day">Ngày</option><option value="week">Tuần</option><option value="month">Tháng</option><option value="list">Danh sách tuần</option></select></Field>
      <Field label="Trạng thái đơn"><select className="min-h-11 w-full min-w-0 rounded-lg border p-2 text-sm" value={status} onChange={event => { setStatus(event.target.value); setEmployeeId("") }}><option value="">Tất cả trạng thái</option>{Object.entries(ORDER_STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      <Field label="Nhân viên trong lịch"><select className="min-h-11 w-full min-w-0 rounded-lg border p-2 text-sm" value={employeeId} onChange={event => setEmployeeId(event.target.value)} disabled={loading || !current?.orders}><option value="">Tất cả nhân viên</option>{employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</select></Field>
    </section>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!range} onClick={() => move(-1)} aria-label="Xem kỳ trước">← Trước</Button><Button variant="outline" onClick={() => { setAnchor(vietnamCalendarDay()); setEmployeeId("") }}>Hôm nay</Button><Button variant="outline" disabled={!range} onClick={() => move(1)} aria-label="Xem kỳ sau">Sau →</Button><Button variant="outline" disabled={loading} onClick={() => setReload(value => value + 1)}>Tải lại lịch</Button></div>{range && <p className="break-words text-sm tabular-nums" data-calendar-range={`${from}/${to}`}>{from} – {to}</p>}</div>
    {!range ? <p role="alert">Chọn một ngày hợp lệ để xem lịch.</p> : loading ? <AdminLoading /> : current?.error ? <div role="alert" className="rounded-xl border p-4"><p>{current.error}</p><Button variant="outline" className="mt-3" onClick={() => setReload(value => value + 1)}>Thử tải lại</Button></div> : <>
      <p className="text-sm" data-calendar-count={filtered.length}>{filtered.length} đơn trong lịch đã chọn{employeeId ? ` · Tổng ${orders.length} đơn trong khoảng ngày` : ""}.</p>
      {!filtered.length ? <AdminEmpty title="Không có đơn trong lịch đã chọn" description="Thử đổi ngày hoặc bộ lọc. Đơn chưa được phân công vẫn xuất hiện trong lịch." /> : <div className={view === "day" || view === "list" ? "grid min-w-0 gap-4" : "grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3"}>{range.days.map(day => {
        const daily = filtered.filter(order => vietnamCalendarDay(order.scheduledAt) === day)
        return <section key={day} className="min-w-0 space-y-3 rounded-xl bg-slate-50 p-3" data-calendar-day={day}><h2 className="m-0 text-sm font-semibold tabular-nums">{new Date(`${day}T05:00:00.000Z`).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" })}</h2>{daily.length ? daily.map(order => <CalendarCard key={order.id} order={order} conflicts={conflicts.get(order.id) || []} />) : <p className="text-sm text-muted-foreground">Không có đơn bắt đầu trong ngày.</p>}</section>
      })}</div>}
      <p className="text-sm text-muted-foreground">Hiển thị các đơn bắt đầu trong khoảng ngày đã chọn. Các bước phân công, kiểm tra khả dụng và thay đổi lịch được thực hiện trong chi tiết đơn.</p>
    </>}
  </div>
}
