"use client"

import { ArrowRightIcon, BriefcaseBusinessIcon, CheckCheckIcon, Clock3Icon, CircleCheckIcon, PlayIcon, XCircleIcon } from "lucide-react"
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { AreaLink as Link } from "../shared/area-routes"
import { ToneBadge } from "../shared/status-badge"
import { Skeleton } from "../ui/skeleton"
import { ORDER_STATUS_LABEL } from "@/lib/config"
import type { OrderStatus } from "@/lib/types"

const STATUS = {
  pending: { icon: Clock3Icon, tone: "warning", color: "var(--ch-status-warning-fg)" },
  confirmed: { icon: CircleCheckIcon, tone: "info", color: "var(--ch-blue)" },
  in_progress: { icon: PlayIcon, tone: "primary", color: "var(--ch-blue-hover)" },
  completed: { icon: CheckCheckIcon, tone: "success", color: "var(--ch-status-success-fg)" },
  cancelled: { icon: XCircleIcon, tone: "danger", color: "var(--ch-status-danger-fg)" },
} as const

export function AdminDashboardStatus({ status }: { status: OrderStatus }) {
  const { icon: Icon, tone } = STATUS[status]
  return <ToneBadge tone={tone} className="admin-b-status"><Icon aria-hidden="true" className="size-3.5 shrink-0" />{ORDER_STATUS_LABEL[status]}</ToneBadge>
}

export function AdminDashboardAttention({ pending, unassigned, loading = false, scopeNote }: { pending?: number; unassigned?: number; loading?: boolean; scopeNote: string }) {
  const tasks = [
    { label: ORDER_STATUS_LABEL.pending, count: pending, icon: Clock3Icon, href: "/don-dich-vu", action: "Mở đơn dịch vụ" },
    { label: "Chưa phân công", count: unassigned, icon: BriefcaseBusinessIcon, href: "/phan-cong", action: "Mở phân công" },
  ]
  return (
    <section aria-labelledby="admin-b-attention-heading" aria-busy={loading} className="admin-b-attention admin-b-intro">
      <div className="min-w-0">
        <p className="admin-b-eyebrow-inverse">Ưu tiên điều hành</p>
        <h2 id="admin-b-attention-heading">Cần xử lý hôm nay</h2>
        <p className="admin-b-attention-description">Kiểm tra yêu cầu và chủ động điều phối công việc.</p>
        <p className="admin-b-attention-scope">{scopeNote}</p>
      </div>
      <div className="admin-b-attention-tasks">
        {tasks.map(({ label, count, icon: Icon, href, action }) => (
          <Link key={href} href={href} className="admin-b-attention-task" aria-label={`${action}${count === undefined ? "" : `, ${count} đơn`}`}>
            <span className="flex items-center gap-2 text-[13px]"><Icon aria-hidden="true" className="size-4 shrink-0" />{label}</span>
            {loading ? <Skeleton className="admin-b-navy-skeleton my-3 h-8 w-16" /> : <strong className={count === undefined ? "admin-b-unavailable" : "admin-b-attention-count"}>{count === undefined ? "Chưa khả dụng" : count}</strong>}
            <span className="admin-b-attention-action">{action}<ArrowRightIcon aria-hidden="true" className="size-4" /></span>
          </Link>
        ))}
      </div>
    </section>
  )
}

export function AdminDashboardChart({ counts }: { counts: Record<OrderStatus, number> }) {
  const data = (Object.keys(STATUS) as OrderStatus[]).map((status) => ({ name: ORDER_STATUS_LABEL[status], count: counts[status], fill: STATUS[status].color }))
  return (
    <div className="admin-b-status-chart" aria-label="Biểu đồ số đơn theo trạng thái">
      <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 480, height: 256 }}>
        <BarChart layout="vertical" data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }} accessibilityLayer>
          <CartesianGrid horizontal={false} stroke="var(--ch-line)" strokeDasharray="3 4" />
          <XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "var(--ch-label)", fontSize: 11 }} />
          <YAxis type="category" dataKey="name" width={112} axisLine={false} tickLine={false} tick={{ fill: "var(--ch-muted-b)", fontSize: 11 }} />
          <Tooltip cursor={{ fill: "var(--ch-row-hover)" }} formatter={(value) => [String(value), "Đơn dịch vụ"]} contentStyle={{ background: "var(--ch-surface)", border: "var(--ch-line-width) solid var(--ch-line)", borderRadius: "var(--ch-radius-btn-sm)", color: "var(--ch-ink)", fontSize: 13 }} />
          <Bar dataKey="count" name="Đơn dịch vụ" radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function AdminDashboardSkeleton() {
  return (
    <div role="status" aria-label="Đang tải số liệu Dashboard" aria-busy="true" className="space-y-6">
      <div aria-hidden="true" className="admin-b-metrics">{[0, 1, 2, 3, 4, 5].map((item) => <div key={item} className="space-y-3"><Skeleton className="h-4 w-24 max-w-full" /><Skeleton className="h-8 w-14" /></div>)}</div>
      <div aria-hidden="true" className="admin-b-chart-grid"><Skeleton className="h-80 rounded-[var(--ch-radius-card)]" /><Skeleton className="h-80 rounded-[var(--ch-radius-card)]" /></div>
    </div>
  )
}
