"use client"
import { useEffect, useState } from "react"
import { AreaLink as Link } from "../shared/area-routes"
import { loadAdminServiceOrderReport, adminServiceOrderReportCsvRows, type AdminServiceOrderReport } from "@/lib/admin-service-order-report"
import { ORDER_STATUS_LABEL } from "@/lib/config"
import type { OrderStatus } from "@/lib/types"
import { csv, useData } from "../../common"
import { Button } from "../ui/button"
import { Input } from "../ui/input"
import { AdminEmpty, AdminLoading, AdminPageHeader } from "./admin-shared"

/** API-only booking counts. No local demo identities, receipts or invented revenue. */
export function AdminApiOverview({ title }: { title: string }) {
  const { user, role } = useData(), [from, setFrom] = useState(""), [to, setTo] = useState(""), [reload, setReload] = useState(0), [exportError, setExportError] = useState("")
  const [result, setResult] = useState<{ scope: string; report: AdminServiceOrderReport | null; error: string } | null>(null)
  const authorized = role === "admin" && user?.role === "admin" && user.status === "active"
  const scope = [user?.id || "", from, to, reload].join("|"), invalidRange = Boolean(from && to && from > to)
  const current = result?.scope === scope ? result : null
  useEffect(() => {
    if (!authorized || invalidRange) return
    const controller = new AbortController()
    setExportError("")
    void loadAdminServiceOrderReport(from, to, controller.signal).then(report => {
      if (!controller.signal.aborted) setResult({ scope, report, error: "" })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ scope, report: null, error: error instanceof Error ? error.message : "Chưa thể tải báo cáo từ máy chủ." })
    })
    return () => controller.abort()
  }, [authorized, scope, invalidRange, from, to])
  if (!authorized) return <AdminEmpty title="Vui lòng đăng nhập tài khoản quản trị viên" />
  const loading = !invalidRange && !current, report = current?.report
  const statuses: OrderStatus[] = ["pending", "confirmed", "in_progress", "completed", "cancelled"]
  function download() {
    if (!report) return
    try { csv("cleanhome-don-dich-vu.csv", ["Chỉ tiêu", "Giá trị"], adminServiceOrderReportCsvRows(report)) }
    catch { setExportError("Chưa thể xuất báo cáo. Vui lòng thử lại.") }
  }
  return <div className="admin-page min-w-0 space-y-6" data-admin-api-overview="true">
    <AdminPageHeader title={title} description="Tổng hợp trạng thái đơn dịch vụ từ dữ liệu máy chủ." />
    <form className="flex min-w-0 flex-wrap items-end gap-4" onSubmit={event => event.preventDefault()}>
      <label className="min-w-0 text-sm">Từ ngày<Input aria-label="Từ ngày" type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
      <label className="min-w-0 text-sm">Đến ngày<Input aria-label="Đến ngày" type="date" value={to} onChange={event => setTo(event.target.value)} /></label>
      <Button type="button" variant="outline" disabled={loading} onClick={() => setReload(n => n + 1)}>Tải lại</Button>
      <Button type="button" variant="outline" disabled={!report || loading} onClick={download}>Xuất CSV</Button>
    </form>
    {invalidRange ? <p role="alert">Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.</p> : loading ? <AdminLoading /> : current?.error ? <p role="alert">{current.error}</p> : report && <>
      <dl className="grid min-w-0 grid-cols-2 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border p-4"><dt>Tổng đơn dịch vụ</dt><dd className="mt-2 text-2xl font-bold tabular-nums" data-admin-report-total={report.total}>{report.total}</dd></div>
        {statuses.map(status => <div key={status} className="rounded-xl border p-4"><dt>{ORDER_STATUS_LABEL[status]}</dt><dd className="mt-2 text-2xl font-bold tabular-nums" data-admin-status={status}>{report.statusCounts[status]}</dd></div>)}
      </dl>
      {!report.total && <p role="status">Chưa có đơn dịch vụ trong khoảng ngày đã chọn.</p>}
      <p className="text-sm text-muted-foreground">Cập nhật lúc {new Date(report.generatedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}.</p>
    </>}
    {exportError && <p role="alert">{exportError}</p>}
    <nav className="flex flex-wrap gap-5"><Link className="inline-flex min-h-11 items-center underline" href="/don-dich-vu">Quản lý đơn dịch vụ</Link><Link className="inline-flex min-h-11 items-center underline" href="/thanh-toan">Xem sổ thanh toán</Link></nav>
  </div>
}
