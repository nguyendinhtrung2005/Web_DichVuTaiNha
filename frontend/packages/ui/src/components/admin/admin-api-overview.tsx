"use client"
import { useEffect, useState } from "react"
import { CircleAlertIcon } from "lucide-react"
import { AreaLink as Link } from "../shared/area-routes"
import { loadAdminServiceOrderReport, adminServiceOrderReportCsvRows, type AdminServiceOrderReport } from "@/lib/admin-service-order-report"
import { ORDER_STATUS_LABEL } from "@/lib/config"
import type { OrderStatus } from "@/lib/types"
import { csv, useData } from "../../common"
import { Button } from "../ui/button"
import { Input } from "../ui/input"
import { AdminEmpty, AdminLoading, AdminPageHeader } from "./admin-shared"
import { AdminDashboardAttention, AdminDashboardChart, AdminDashboardSkeleton, AdminDashboardStatus } from "./admin-dashboard-panels"

/** API-only booking counts. No local demo identities, receipts or invented revenue. */
export function AdminApiOverview({ title }: { title: string }) {
  const { user, role } = useData(), [from, setFrom] = useState(""), [to, setTo] = useState(""), [reload, setReload] = useState(0), [exportFailure, setExportFailure] = useState<{ scope: string; message: string } | null>(null)
  const [result, setResult] = useState<{ scope: string; report: AdminServiceOrderReport | null; error: string } | null>(null)
  const authorized = role === "admin" && user?.role === "admin" && user.status === "active"
  const scope = [user?.id || "", from, to, reload].join("|"), invalidRange = Boolean(from && to && from > to)
  const current = result?.scope === scope ? result : null
  const exportError = exportFailure?.scope === scope ? exportFailure.message : ""
  useEffect(() => {
    if (!authorized || invalidRange) return
    const controller = new AbortController()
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
    catch { setExportFailure({ scope, message: "Chưa thể xuất báo cáo. Vui lòng thử lại." }) }
  }
  // The report page reuses this data loader; only the Dashboard gets this presentation.
  if (title === "Tổng quan quản trị") return (
    <div className="admin-page admin-b-dashboard min-w-0 space-y-6" data-admin-api-overview="true">
      <AdminPageHeader title={title} description="Nắm bắt tình trạng đơn dịch vụ và các công việc cần ưu tiên." action={<Button render={<Link href="/don-dich-vu" />} nativeButton={false}>Quản lý đơn dịch vụ</Button>} />
      <AdminDashboardAttention pending={report?.statusCounts.pending} loading={loading} scopeNote="Số liệu theo khoảng ngày tạo đơn đang chọn; chưa có bộ đếm đơn chưa phân công." />
      <section className="admin-b-filter-panel" aria-label="Khoảng thời gian thống kê">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="m-0 text-sm font-bold">Khoảng thời gian</h2><p className="m-0 text-xs text-muted-foreground">Lọc theo ngày tạo đơn</p></div>
        <form className="flex min-w-0 flex-wrap items-end gap-4" onSubmit={event => event.preventDefault()}>
          <label className="min-w-0 flex-1 text-[13px] font-semibold">Từ ngày<Input aria-label="Từ ngày" type="date" value={from} onChange={event => setFrom(event.target.value)} aria-invalid={invalidRange || undefined} aria-describedby={invalidRange ? "admin-dashboard-range-error" : undefined} /></label>
          <label className="min-w-0 flex-1 text-[13px] font-semibold">Đến ngày<Input aria-label="Đến ngày" type="date" value={to} onChange={event => setTo(event.target.value)} aria-invalid={invalidRange || undefined} aria-describedby={invalidRange ? "admin-dashboard-range-error" : undefined} /></label>
          <Button type="button" variant="outline" disabled={loading} onClick={() => setReload(n => n + 1)}>Tải lại</Button>
          <Button type="button" variant="outline" disabled={!report || loading} onClick={download}>Xuất CSV</Button>
        </form>
      </section>
      {invalidRange ? <p role="alert" id="admin-dashboard-range-error" className="admin-b-error"><CircleAlertIcon aria-hidden="true" className="mr-2 inline-block size-4 align-text-bottom" />Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.</p> : loading ? <AdminDashboardSkeleton /> : current?.error ? (
        <section role="alert" className="admin-b-error">
          <h2 className="m-0 flex items-center gap-2 text-lg font-bold"><CircleAlertIcon aria-hidden="true" className="size-5 shrink-0" />Chưa thể tải số liệu</h2><p className="my-3">{current.error}</p>
          <Button variant="outline" onClick={() => setReload(n => n + 1)}>Thử lại</Button>
        </section>
      ) : report && <>
        <dl className="admin-b-metrics" aria-label="Tổng hợp đơn dịch vụ">
          <div><dt>Tổng đơn dịch vụ</dt><dd data-admin-report-total={report.total}>{report.total}</dd></div>
          {statuses.map(status => <div key={status}><dt>{ORDER_STATUS_LABEL[status]}</dt><dd data-admin-status={status}>{report.statusCounts[status]}</dd></div>)}
        </dl>
        {!report.total && <AdminEmpty title="Chưa có đơn dịch vụ trong khoảng ngày đã chọn" description="Điều chỉnh khoảng ngày hoặc tải lại khi có đơn mới." />}
        {report.total > 0 && <div className="admin-b-chart-grid">
          <section className="admin-b-section" aria-labelledby="admin-b-chart-heading"><div className="admin-b-section-header"><h2 id="admin-b-chart-heading">Tình trạng đơn dịch vụ</h2><p>Phân bố theo trạng thái hiện tại.</p></div><AdminDashboardChart counts={report.statusCounts} /></section>
          <section className="admin-b-section" aria-labelledby="admin-b-status-heading"><div className="admin-b-section-header"><h2 id="admin-b-status-heading">Chi tiết số liệu</h2><p>Cùng khoảng ngày với biểu đồ bên cạnh.</p></div>
            <div className="overflow-x-auto"><table className="admin-b-dashboard-table"><caption className="sr-only">Số đơn và tỷ trọng theo trạng thái</caption><thead><tr><th scope="col">Trạng thái</th><th scope="col" className="text-right">Số đơn</th><th scope="col" className="text-right">Tỷ trọng</th></tr></thead><tbody>{statuses.map(status => <tr key={status}><th scope="row"><AdminDashboardStatus status={status} /></th><td className="text-right tabular-nums">{report.statusCounts[status]}</td><td className="text-right tabular-nums">{Math.round(report.statusCounts[status] / report.total * 100)}%</td></tr>)}</tbody></table></div>
          </section>
        </div>}
        <p className="m-0 text-xs text-muted-foreground">Cập nhật lúc {new Date(report.generatedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}. Số liệu theo ngày tạo đơn, không phải số lịch hẹn riêng của hôm nay.</p>
      </>}
      {exportError && <p role="alert" className="admin-b-error"><CircleAlertIcon aria-hidden="true" className="mr-2 inline-block size-4 align-text-bottom" />{exportError}</p>}
      <nav aria-label="Thao tác tiếp theo" className="admin-b-dashboard-links"><Link href="/don-dich-vu">Quản lý đơn dịch vụ<span aria-hidden="true">→</span></Link><Link href="/thanh-toan">Xem sổ thanh toán<span aria-hidden="true">→</span></Link></nav>
    </div>
  )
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
