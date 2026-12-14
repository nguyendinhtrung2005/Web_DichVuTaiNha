"use client"

import type { ReactNode } from "react"
import { AreaLink as Link } from "@/components/shared/area-routes"
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CalendarDaysIcon,
  CheckCheckIcon,
  CheckCircle2Icon,
  ClipboardListIcon,
  Clock3Icon,
  MapPinIcon,
  PlayCircleIcon,
  UserRoundIcon,
  XCircleIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { JobStatusBadge, OrderStatusBadge } from "@/components/shared/status-badge"
import type { AppState, Order, Service, StaffJob } from "@/lib/types"

export type StaffSemanticStatus = "ASSIGNED" | "WAITING" | "ACCEPTED" | "IN_PROGRESS" | "DONE" | "CANCELLED"

const STATUS_STYLE: Record<StaffSemanticStatus, { fg: string; bg: string; icon: typeof Clock3Icon }> = {
  ASSIGNED: { fg: "var(--ch-status-warning-fg)", bg: "var(--ch-status-warning-bg)", icon: Clock3Icon },
  WAITING: { fg: "var(--ch-status-warning-fg)", bg: "var(--ch-status-warning-bg)", icon: Clock3Icon },
  ACCEPTED: { fg: "var(--ch-status-info-fg)", bg: "var(--ch-status-info-bg)", icon: CheckCircle2Icon },
  IN_PROGRESS: { fg: "var(--ch-status-info-fg)", bg: "var(--ch-status-info-bg)", icon: PlayCircleIcon },
  DONE: { fg: "var(--ch-status-success-fg)", bg: "var(--ch-status-success-bg)", icon: CheckCheckIcon },
  CANCELLED: { fg: "var(--ch-status-danger-fg)", bg: "var(--ch-status-danger-bg)", icon: XCircleIcon },
}

export function StaffStatusPill({ status, label }: { status: StaffSemanticStatus; label: string }) {
  const style = STATUS_STYLE[status]
  const Icon = style.icon
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-[var(--ch-radius-pill)] px-3 py-1.5 text-[13px] font-bold leading-none whitespace-nowrap"
      style={{ backgroundColor: style.bg, color: style.fg }}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2.2} />
      <span>{label}</span>
    </span>
  )
}

export const JOB_FILTER_OPTIONS = [
  { value: "waiting", label: "Chờ tiếp nhận" },
  { value: "accepted", label: "Đã tiếp nhận" },
  { value: "in_progress", label: "Đang thực hiện" },
  { value: "done", label: "Đã hoàn thành" },
  { value: "cancelled", label: "Đã hủy" },
  { value: "pending", label: "Chờ xác nhận đơn" },
  { value: "confirmed", label: "Đã xác nhận đơn" },
]

export function jobFilterValue(order: Order) {
  if (order.status === "cancelled") return "cancelled" as const
  if (order.status === "completed") return "done" as const
  if (order.status === "in_progress") return "in_progress" as const
  return order.jobStatus || order.status
}

export function localDateKey(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : value
  if (!Number.isFinite(date.getTime())) return ""
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

export function formatJobTime(value: string) {
  const date = new Date(value)
  return Number.isFinite(date.getTime())
    ? date.toLocaleString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "Chưa có lịch hợp lệ"
}

export function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().trim()
}

// Read-only validation: never reset or repair stored business data in the UI.
export function getAssignedJobs(state: AppState, userId: string): Order[] | null {
  if (!Array.isArray(state.orders) || !Array.isArray(state.services)) return null
  if (
    state.services.some(
      (service) =>
        !service ||
        typeof service.id !== "string" ||
        typeof service.name !== "string" ||
        typeof service.unit !== "string" ||
        !Array.isArray(service.scope) ||
        service.scope.some((item) => typeof item !== "string")
    )
  ) {
    return null
  }
  const jobs = state.orders.filter((order) => order?.staffId === userId)
  const statuses = new Set(["pending", "confirmed", "in_progress", "completed", "cancelled"])
  const jobStatuses = new Set(["waiting", "accepted", "in_progress", "done"])
  if (
    jobs.some(
      (order) =>
        ![order.id, order.code, order.serviceId, order.specialRequest, order.createdAt].every((value) => typeof value === "string") ||
        !order.contact ||
        ![order.contact.name, order.contact.phone, order.contact.address].every((value) => typeof value === "string") ||
        typeof order.scheduledAt !== "string" ||
        !Number.isFinite(new Date(order.scheduledAt).getTime()) ||
        !statuses.has(order.status) ||
        (order.jobStatus !== undefined && !jobStatuses.has(order.jobStatus)) ||
        !Number.isFinite(order.quantity) ||
        !Number.isFinite(order.price) ||
        !Number.isFinite(order.durationMinutes) ||
        !Array.isArray(order.history) ||
        order.history.some((entry) => !entry || ![entry.label, entry.at, entry.by].every((value) => typeof value === "string")) ||
        !Array.isArray(order.staffNotes) ||
        order.staffNotes.some((note) => !note || ![note.text, note.at, note.staffId].every((value) => typeof value === "string"))
    )
  ) {
    return null
  }
  return jobs
}

export function StaffPageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <header className="staff-page-heading mb-7 flex min-w-0 flex-col items-start gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="ch-b-eyebrow m-0 mb-2.5">CleanHome · Nhân viên</p>
        <h1
          className="m-0 break-words text-[28px] leading-[1.18] font-extrabold tracking-[-0.025em] sm:text-[32px]"
          style={{ color: "var(--ch-ink)" }}
        >
          {title}
        </h1>
        {description && (
          <p className="m-0 mt-2.5 max-w-2xl text-[15px] leading-[1.6]" style={{ color: "var(--ch-muted-b)" }}>
            {description}
          </p>
        )}
      </div>
      {action && <div className="flex w-full shrink-0 flex-wrap gap-3 sm:w-auto">{action}</div>}
    </header>
  )
}

export function StaffLoading() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" aria-label="Đang tải công việc" className="staff-loading space-y-6">
      <span className="sr-only">Đang tải công việc, vui lòng chờ.</span>
      <Skeleton className="h-10 w-56" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <Skeleton key={item} className="h-28 rounded-[var(--ch-radius-card)]" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-[var(--ch-radius-card)]" />
    </div>
  )
}

export function StaffEmpty({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <section
      className="staff-empty rounded-[var(--ch-radius-card)] border-[1.5px] border-dashed bg-[var(--ch-surface)] px-5 py-12 text-center"
      style={{ borderColor: "var(--ch-line-strong)" }}
    >
      <div
        className="mx-auto mb-4 flex size-12 items-center justify-center rounded-[var(--ch-radius-index)]"
        style={{ backgroundColor: "var(--ch-tint-bg)", color: "var(--ch-blue-hover)" }}
      >
        <ClipboardListIcon aria-hidden="true" className="size-6" />
      </div>
      <h2 className="m-0 text-[20px] font-bold" style={{ color: "var(--ch-ink)" }}>
        {title}
      </h2>
      {description && (
        <p className="mx-auto mt-3 mb-0 max-w-md text-[15px] leading-[1.6]" style={{ color: "var(--ch-muted-b)" }}>
          {description}
        </p>
      )}
      {action && <div className="mt-6 flex flex-wrap justify-center gap-3">{action}</div>}
    </section>
  )
}

export function StaffError({
  title = "Chưa thể tải công việc",
  description = "Dữ liệu chưa đọc được. Vui lòng tải lại trang hoặc liên hệ người quản lý nếu lỗi vẫn tiếp diễn.",
}: {
  title?: string
  description?: string
}) {
  return (
    <section
      role="alert"
      className="staff-error rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] px-6 py-10"
      style={{ borderColor: "var(--ch-status-danger-fg)" }}
    >
      <div
        className="mb-4 flex size-11 items-center justify-center rounded-[var(--ch-radius-index)]"
        style={{ backgroundColor: "var(--ch-status-danger-bg)", color: "var(--ch-status-danger-fg)" }}
      >
        <AlertCircleIcon aria-hidden="true" className="size-6" />
      </div>
      <h1 className="m-0 text-xl font-bold" style={{ color: "var(--ch-ink)" }}>
        {title}
      </h1>
      <p className="mt-3 mb-6 text-[15px] leading-[1.6]" style={{ color: "var(--ch-muted-b)" }}>
        {description}
      </p>
      <button type="button" className="ch-b-staff-btn-ghost" onClick={() => window.location.reload()}>
        Tải lại trang
      </button>
    </section>
  )
}

export function StaffJobBadge({ order }: { order: Order }) {
  return order.status === "cancelled" || order.status === "completed" || !order.jobStatus ? (
    <OrderStatusBadge status={order.status} />
  ) : (
    <JobStatusBadge status={order.jobStatus} />
  )
}

export function StaffJobCard({ order, service }: { order: Order; service?: Service }) {
  return (
    <Card className="min-w-0 rounded-2xl shadow-none ring-border [--card-spacing:--spacing(5)]">
      <CardContent className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="m-0 text-xs font-semibold text-muted-foreground">{order.code}</p>
          <StaffJobBadge order={order} />
        </div>
        <h3 className="m-0 break-words text-base leading-7 font-semibold">{service?.name || "Dịch vụ đã lưu"}</h3>
        <dl className="m-0 space-y-3 text-sm">
          <div className="flex min-w-0 items-start gap-2.5">
            <CalendarDaysIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
            <dt className="sr-only">Lịch thực hiện</dt>
            <dd className="m-0 min-w-0 break-words">{formatJobTime(order.scheduledAt)}</dd>
          </div>
          <div className="flex min-w-0 items-start gap-2.5">
            <UserRoundIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <dt className="sr-only">Khách hàng</dt>
            <dd className="m-0 min-w-0 break-words">{order.contact.name}</dd>
          </div>
          <div className="flex min-w-0 items-start gap-2.5">
            <MapPinIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <dt className="sr-only">Địa chỉ</dt>
            <dd className="m-0 min-w-0 break-words leading-6">{order.contact.address}</dd>
          </div>
        </dl>
        {order.cancelRequest?.status === "pending" && (
          <p className="m-0 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-800">Có yêu cầu hủy đang chờ xử lý.</p>
        )}
        <Button
          variant="outline"
          className="mt-auto w-full justify-between"
          aria-label={`Xem công việc ${order.code}`}
          render={<Link href={`/don/${order.id}`} />}
          nativeButton={false}
        >
          Xem chi tiết
          <ArrowRightIcon aria-hidden="true" />
        </Button>
      </CardContent>
    </Card>
  )
}

export function StaffApiJobBadge({ job }: { job: StaffJob }) {
  return job.orderStatus === "cancelled" || job.orderStatus === "completed" ? (
    <OrderStatusBadge status={job.orderStatus} />
  ) : (
    <JobStatusBadge status={job.jobStatus} />
  )
}

export function StaffApiJobCard({ job }: { job: StaffJob }) {
  return (
    <Card className="min-w-0 rounded-2xl shadow-none ring-border [--card-spacing:--spacing(5)]">
      <CardContent className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="m-0 text-xs font-semibold text-muted-foreground">{job.code}</p>
          <StaffApiJobBadge job={job} />
        </div>
        <h3 className="m-0 break-words text-base leading-7 font-semibold">{job.serviceName}</h3>
        <dl className="m-0 space-y-3 text-sm">
          <div className="flex min-w-0 items-start gap-2.5">
            <CalendarDaysIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
            <dt className="sr-only">Lịch thực hiện</dt>
            <dd className="m-0 min-w-0 break-words">{formatJobTime(job.scheduledAt)}</dd>
          </div>
          <div className="flex min-w-0 items-start gap-2.5">
            <UserRoundIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <dt className="sr-only">Khách hàng</dt>
            <dd className="m-0 min-w-0 break-words">{job.contact.name}</dd>
          </div>
          <div className="flex min-w-0 items-start gap-2.5">
            <MapPinIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <dt className="sr-only">Địa chỉ</dt>
            <dd className="m-0 min-w-0 break-words leading-6">{job.contact.address}</dd>
          </div>
        </dl>
        {job.cancelPending && (
          <p className="m-0 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-800">Có yêu cầu hủy đang chờ xử lý.</p>
        )}
        <Button
          variant="outline"
          className="mt-auto w-full justify-between"
          aria-label={`Xem công việc ${job.code}`}
          render={<Link href={`/don/${job.id}`} />}
          nativeButton={false}
        >
          Xem chi tiết
          <ArrowRightIcon aria-hidden="true" />
        </Button>
      </CardContent>
    </Card>
  )
}
