"use client"

import { useEffect, useState } from "react"
import { ArrowLeftIcon, RefreshCwIcon } from "lucide-react"
import { AreaLink as Link } from "@/components/shared/area-routes"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useStaffAuth } from "./staff-auth-session"
import { StaffEmpty, StaffLoading, StaffPageHeader } from "./staff-shared"

type IncomeItem = { id: string; orderId: string; type: "SERVICE" | "PRODUCT"; completedAt: string; grossVnd: number; staffVnd: number; staffCount: number; systemVnd: number; fundVnd: number }
type IncomeReport = { totals: { grossVnd: number; staffVnd: number; systemVnd: number; fundVnd: number }; counts: { completedOrders: number; services: number; products: number }; items: IncomeItem[] }
const money = (value: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(value)
const monthNow = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit" }).format(new Date())

export function StaffIncome() {
  const auth = useStaffAuth()
  const accountId = auth?.session?.user.id
  const [month, setMonth] = useState(monthNow)
  const [report, setReport] = useState<IncomeReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!accountId) return
    const controller = new AbortController()
    setLoading(true); setError(""); setReport(null)
    void fetch(`/api/staff/income/estimate?month=${encodeURIComponent(month)}`, { credentials: "same-origin", cache: "no-store", signal: controller.signal, headers: { "X-Staff-Account-Id": accountId } })
      .then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body?.error?.message || "Chưa thể tải thu nhập."); return body as IncomeReport })
      .then(value => { if (!controller.signal.aborted) setReport(value) })
      .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Chưa thể tải thu nhập.") })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [accountId, month, retry])
  if (!auth || auth.status !== "authenticated" || !accountId || auth.busy === "logout") return <StaffLoading />
  return <div className="staff-income min-w-0 space-y-6" data-staff-income={loading ? "loading" : error ? "error" : "ready"}>
    <StaffPageHeader title="Thu nhập" description="Thống kê phần thu nhập dự kiến từ đơn dịch vụ và sản phẩm đã hoàn thành."
      action={<Button variant="outline" render={<Link href="/ho-so" />} nativeButton={false}><ArrowLeftIcon aria-hidden="true" />Về cá nhân</Button>} />
    <Card><CardContent className="flex flex-wrap items-end gap-4">
      <label className="ch-field">Tháng<input aria-label="Tháng thu nhập" type="month" min="1971-01" max="2099-12" value={month} disabled={loading} onChange={event => { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)) setMonth(event.target.value) }} /></label>
      <Button variant="outline" disabled={loading} onClick={() => setRetry(value => value + 1)}><RefreshCwIcon aria-hidden="true" />Tải lại</Button>
    </CardContent></Card>
    {error ? <section className="staff-income-error" role="alert"><h2>Chưa thể tải thu nhập</h2><p>{error}</p><Button variant="outline" onClick={() => setRetry(value => value + 1)}>Thử lại</Button></section>
      : loading || !report ? <StaffLoading /> : report.items.length === 0 ? <StaffEmpty title="Chưa có đơn hoàn thành trong tháng" description="Thu nhập sẽ được tính khi đơn dịch vụ hoặc sản phẩm đã hoàn tất." /> : <>
        <section className="staff-income-summary" aria-label="Tổng hợp thu nhập">
          {[ ["Phần của bạn · 80%", report.totals.staffVnd], ["Giá trị đơn hoàn thành", report.totals.grossVnd], ["Phần hệ thống · 10%", report.totals.systemVnd], ["Quỹ/chi phí khác · 10%", report.totals.fundVnd] ].map(([label, value]) => <Card key={String(label)}><CardContent><p>{label}</p><strong>{money(Number(value))}</strong></CardContent></Card>)}
        </section>
        <p role="status">{report.counts.completedOrders} đơn · {report.counts.services} dịch vụ · {report.counts.products} sản phẩm.</p>
        <Card><CardContent><div className="staff-income-table-wrap"><table className="staff-income-table"><thead><tr><th>Loại đơn</th><th>Mã đơn</th><th>Hoàn thành lúc</th><th>Giá đơn</th><th>Phần của bạn</th></tr></thead><tbody>
          {report.items.map(item => <tr key={`${item.type}:${item.id}`}><td>{item.type === "SERVICE" ? "Dịch vụ" : "Sản phẩm"}</td><td>#{item.orderId}</td><td>{new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(item.completedAt))}</td><td>{money(item.grossVnd)}</td><td>{money(item.staffVnd)}{item.staffCount > 1 ? ` (chia ${item.staffCount} người)` : ""}</td></tr>)}
        </tbody></table></div></CardContent></Card>
      </>}
  </div>
}
