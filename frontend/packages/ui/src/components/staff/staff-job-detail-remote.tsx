"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { useSearchParams } from "next/navigation"
import { ArrowLeftIcon, CalendarDaysIcon, ClipboardCheckIcon, Clock3Icon, InfoIcon, MapPinIcon, PhoneIcon, UserRoundIcon } from "lucide-react"
import { AreaLink as Link } from "@/components/shared/area-routes"
import { OrderStatusBadge } from "@/components/shared/status-badge"
import { useStaffAuth } from "./staff-auth-session"
import { StaffEmpty, StaffLoading, StaffPageHeader, StaffStatusPill } from "./staff-shared"
import { REMOTE_STAFF_STATUS_LABEL, formatStaffJobTime } from "./staff-jobs-remote-model"
import {
  formatStaffSnapshotPrice,
  isStaffAssignmentId,
  parseStaffJobDetailPayload,
  staffContactPhoneHref,
  staffJobsReturnHref,
  type RemoteStaffJobDetail,
} from "./staff-job-detail-remote-model"
import { StaffJobStatus } from "./staff-job-status"
import { StaffJobTeam } from "./staff-job-team"
import { staffTeamMutationBlockedReason } from "./staff-team-model"

type StaffAuth = NonNullable<ReturnType<typeof useStaffAuth>>
type DetailResult = { key: string; data: RemoteStaffJobDetail | null; error: string; notFound: boolean; loading: boolean }

class DetailRequestError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super("Staff job detail request failed")
  }
}

function detailMessage(error: unknown): string {
  if (!(error instanceof DetailRequestError)) return "Chưa thể tải thông tin công việc. Vui lòng kiểm tra kết nối và thử lại."
  if (error.status === 401) return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
  if (error.status === 403) return "Tài khoản hiện không có quyền xem công việc. Vui lòng liên hệ người quản lý."
  if (error.code === "AUTH_UNAVAILABLE") return "Chưa thể kiểm tra phiên đăng nhập. Vui lòng thử lại sau."
  if (error.status === 429) return "Bạn đã gửi nhiều yêu cầu. Vui lòng chờ một lúc rồi thử lại."
  if (error.status === 502) return "Thông tin công việc chưa đọc được. Vui lòng thử lại hoặc liên hệ người quản lý."
  return "Thông tin công việc hiện chưa khả dụng. Vui lòng thử lại sau."
}

async function readDetail(id: string, signal: AbortSignal): Promise<RemoteStaffJobDetail> {
  const response = await fetch(`/api/staff/jobs/${id}`, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal,
    headers: { Accept: "application/json" },
  })
  if ([401, 403, 404].includes(response.status)) {
    throw new DetailRequestError(response.status, response.status === 404 ? "JOB_NOT_FOUND" : "ACCESS_DENIED")
  }
  if (response.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    throw new DetailRequestError(502, "STAFF_INVALID_RESPONSE")
  }
  const reader = response.body?.getReader()
  if (!reader) throw new DetailRequestError(502, "STAFF_INVALID_RESPONSE")
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > 2_097_152) {
        await reader.cancel()
        throw new DetailRequestError(502, "STAFF_INVALID_RESPONSE")
      }
      chunks.push(chunk.value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  let body: unknown
  try {
    body = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new DetailRequestError(502, "STAFF_INVALID_RESPONSE")
  }
  if (!response.ok) {
    const code =
      body && typeof body === "object" && "error" in body && body.error && typeof body.error === "object" && "code" in body.error && typeof body.error.code === "string"
        ? body.error.code
        : "REQUEST_FAILED"
    throw new DetailRequestError(response.status, code)
  }
  const value = parseStaffJobDetailPayload(body, id)
  if (!value) throw new DetailRequestError(502, "STAFF_INVALID_RESPONSE")
  return value
}

function DetailItem({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="mb-1.5 text-[13px] font-semibold" style={{ color: "var(--ch-label)" }}>
        {label}
      </dt>
      <dd className="m-0 min-w-0 break-words text-[15px] leading-[1.6]" style={{ color: "var(--ch-ink)" }}>
        {children}
      </dd>
    </div>
  )
}

function BackToJobs({ href }: { href: string }) {
  return (
    <Link href={href} className="ch-b-staff-btn-ghost min-h-11 max-w-full whitespace-normal">
      <ArrowLeftIcon aria-hidden="true" className="size-4" />
      <span>Trở về công việc</span>
    </Link>
  )
}

export function StaffJobDetailRemote({ id }: { id: string }) {
  const auth = useStaffAuth()
  const params = useSearchParams()
  const returnHref = staffJobsReturnHref(params.getAll("from").length === 1 ? params.get("from") : null)
  if (!isStaffAssignmentId(id)) {
    return (
      <>
        <StaffPageHeader title="Chi tiết công việc" />
        <StaffEmpty
          title="Đường dẫn công việc chưa hợp lệ"
          description="Vui lòng chọn công việc từ danh sách được phân công cho bạn."
          action={<BackToJobs href={returnHref} />}
        />
      </>
    )
  }
  if (!auth || auth.status !== "authenticated" || !auth.session || auth.busy === "logout") return <StaffLoading />
  const identity = `${auth.session.user.id}:${auth.session.expiresAt}:${id}`
  return <StaffJobDetailContent key={identity} identity={identity} id={id} auth={auth} returnHref={returnHref} />
}

function StaffJobDetailContent({
  identity,
  id,
  auth,
  returnHref,
}: {
  identity: string
  id: string
  auth: StaffAuth
  returnHref: string
}) {
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<DetailResult>({ key: "", data: null, error: "", notFound: false, loading: true })
  const generation = useRef(0)
  const alert = useRef<HTMLDivElement>(null)
  const requestKey = `${identity}:${retry}`
  const { checkSession } = auth

  useEffect(() => {
    const version = ++generation.current
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 15_000)
    setResult({ key: requestKey, data: null, error: "", notFound: false, loading: true })
    void (async () => {
      try {
        const data = await readDetail(id, controller.signal)
        if (controller.signal.aborted || version !== generation.current) return
        setResult({ key: requestKey, data, error: "", notFound: false, loading: false })
      } catch (error) {
        if (version !== generation.current) return
        setResult({
          key: requestKey,
          data: null,
          error: detailMessage(error),
          notFound: error instanceof DetailRequestError && error.status === 404,
          loading: false,
        })
        if (error instanceof DetailRequestError && [401, 403].includes(error.status)) await checkSession()
      } finally {
        window.clearTimeout(timer)
      }
    })()
    return () => {
      ++generation.current
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [checkSession, id, requestKey])

  const current = result.key === requestKey ? result : null
  useEffect(() => {
    if (current?.error) alert.current?.focus()
  }, [current?.error])
  const job = current?.data

  return (
    <div className="staff-detail min-w-0 space-y-6">
      <StaffPageHeader
        title="Chi tiết công việc"
        description="Thông tin khách hàng, địa điểm, giờ hẹn và tiến độ cập nhật trạng thái công việc."
        action={<BackToJobs href={returnHref} />}
      />

      {!current || current.loading ? (
        <StaffLoading />
      ) : current.error ? (
        <div
          ref={alert}
          tabIndex={-1}
          role="alert"
          className="min-w-0 rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] px-6 py-10 outline-none"
          style={{ borderColor: "var(--ch-status-danger-fg)" }}
        >
          <h2 className="m-0 text-[20px] font-bold" style={{ color: "var(--ch-ink)" }}>
            {current.notFound ? "Không tìm thấy công việc" : "Chưa thể tải thông tin công việc"}
          </h2>
          <p className="mt-3 mb-6 text-[15px] leading-[1.6]" style={{ color: "var(--ch-muted-b)" }}>
            {current.notFound ? "Công việc không còn trong danh sách hoặc không được phân công cho bạn." : current.error}
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="ch-b-staff-btn-primary" onClick={() => setRetry((value) => value + 1)}>
              Thử lại
            </button>
            <BackToJobs href={returnHref} />
          </div>
        </div>
      ) : (
        job && <JobDetailView job={job} onChanged={() => setRetry((value) => value + 1)} />
      )}
    </div>
  )
}

function JobDetailView({ job, onChanged }: { job: RemoteStaffJobDetail; onChanged: () => void }) {
  const phoneHref = staffContactPhoneHref(job.contact.phone)
  const primaryService = job.services.map((service) => service.name).filter(Boolean).join(" · ") || "Công việc được phân công"
  const semanticStatus = job.status === "WAITING" ? "ASSIGNED" : job.status

  return (
    <div data-assignment-detail-id={job.assignmentId} className="space-y-6">
      {/* Khối tóm tắt navy trọng tâm: giờ hẹn, địa điểm, dịch vụ, trạng thái thấy ngay không cần cuộn */}
      <section
        aria-label="Tóm tắt phân công"
        className="ch-b-staff-fade rounded-[var(--ch-radius-panel)] p-6 text-white sm:p-7"
        style={{ backgroundColor: "var(--ch-navy)", boxShadow: "var(--ch-shadow-navy)" }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="ch-b-eyebrow ch-b-eyebrow-navy m-0">
              Phân công #{job.assignmentId} · Đơn dịch vụ #{job.orderId}
            </p>
            <h2 className="m-0 mt-2.5 break-words text-[24px] leading-[1.2] font-extrabold tracking-[-0.02em] sm:text-[28px]">
              {primaryService}
            </h2>
          </div>
          <StaffStatusPill status={semanticStatus} label={REMOTE_STAFF_STATUS_LABEL[job.status]} />
        </div>

        <div
          className="mt-5 grid gap-4 border-t-[1.5px] pt-5 sm:grid-cols-3"
          style={{ borderColor: "var(--ch-navy-line)" }}
        >
          <div className="flex items-start gap-2.5">
            <CalendarDaysIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0" style={{ color: "var(--ch-navy-accent)" }} />
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase" style={{ color: "var(--ch-on-navy-muted)" }}>
                Giờ hẹn (UTC+7)
              </div>
              <time dateTime={job.scheduledAt || undefined} className="mt-0.5 block text-[15px] font-bold text-white">
                {formatStaffJobTime(job.scheduledAt)}
              </time>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <Clock3Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" style={{ color: "var(--ch-navy-accent)" }} />
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase" style={{ color: "var(--ch-on-navy-muted)" }}>
                Thời lượng dự kiến
              </div>
              <div className="mt-0.5 text-[15px] font-bold text-white">
                {job.durationMinutes === null ? "Chưa có thông tin" : `${job.durationMinutes} phút`}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <MapPinIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0" style={{ color: "var(--ch-navy-accent)" }} />
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase" style={{ color: "var(--ch-on-navy-muted)" }}>
                Địa điểm thực hiện
              </div>
              <div className="mt-0.5 break-words text-[15px] font-bold text-white">
                {job.contact.address || "Chưa có thông tin"}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bố cục 2 cột: Trái (Khách, địa chỉ, giờ hẹn, dịch vụ, nhóm làm cùng, lịch sử) | Phải (Tracker dọc & khu hành động) */}
      <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(340px,0.8fr)]">
        <div className="min-w-0 space-y-6">
          {/* Khách hàng và địa điểm */}
          <section
            aria-labelledby="staff-detail-customer-heading"
            className="min-w-0 rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] p-6"
            style={{ borderColor: "var(--ch-line)" }}
          >
            <div className="mb-5 flex items-center gap-2.5 border-b-[1.5px] pb-4" style={{ borderColor: "var(--ch-line)" }}>
              <span
                className="flex size-9 shrink-0 items-center justify-center rounded-[10px]"
                style={{ backgroundColor: "var(--ch-tint-bg)", color: "var(--ch-blue-hover)" }}
              >
                <UserRoundIcon aria-hidden="true" className="size-5" />
              </span>
              <h2 id="staff-detail-customer-heading" className="m-0 text-[18px] font-bold" style={{ color: "var(--ch-ink)" }}>
                Khách hàng và địa điểm
              </h2>
            </div>

            <dl className="m-0 grid gap-5 sm:grid-cols-2">
              <DetailItem label="Người liên hệ">
                <span className="font-semibold">{job.contact.name || "Chưa có thông tin"}</span>
              </DetailItem>
              <DetailItem label="Số điện thoại">
                {phoneHref ? (
                  <a
                    href={phoneHref}
                    className="inline-flex min-h-11 items-center gap-2 rounded-md font-bold no-underline hover:underline"
                    style={{ color: "var(--ch-blue-hover)" }}
                  >
                    <PhoneIcon aria-hidden="true" className="size-4 shrink-0" />
                    <span>{job.contact.phone}</span>
                  </a>
                ) : (
                  job.contact.phone || "Chưa có thông tin"
                )}
              </DetailItem>
              <DetailItem label="Địa chỉ thực hiện" wide>
                <span
                  className="block rounded-[12px] border-[1.5px] px-4 py-3 font-medium"
                  style={{ backgroundColor: "var(--ch-surface-alt)", borderColor: "var(--ch-line)" }}
                >
                  {job.contact.address || "Chưa có thông tin"}
                </span>
              </DetailItem>
            </dl>
          </section>

          {/* Lịch hẹn và dịch vụ */}
          <section
            aria-labelledby="staff-detail-schedule-heading"
            className="min-w-0 rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] p-6"
            style={{ borderColor: "var(--ch-line)" }}
          >
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] pb-4" style={{ borderColor: "var(--ch-line)" }}>
              <div className="flex items-center gap-2.5">
                <span
                  className="flex size-9 shrink-0 items-center justify-center rounded-[10px]"
                  style={{ backgroundColor: "var(--ch-tint-bg)", color: "var(--ch-blue-hover)" }}
                >
                  <CalendarDaysIcon aria-hidden="true" className="size-5" />
                </span>
                <h2 id="staff-detail-schedule-heading" className="m-0 text-[18px] font-bold" style={{ color: "var(--ch-ink)" }}>
                  Lịch hẹn và dịch vụ
                </h2>
              </div>
              <span className="text-xs font-semibold" style={{ color: "var(--ch-label)" }}>
                Giờ Việt Nam (UTC+7)
              </span>
            </div>

            <dl className="m-0 grid gap-5 sm:grid-cols-2">
              <DetailItem label="Ngày và giờ thực hiện">
                <time dateTime={job.scheduledAt || undefined} className="font-bold" style={{ color: "var(--ch-blue-hover)" }}>
                  {formatStaffJobTime(job.scheduledAt)}
                </time>
              </DetailItem>
              <DetailItem label="Kết thúc dự kiến">
                {job.expectedEndAt ? <time dateTime={job.expectedEndAt}>{formatStaffJobTime(job.expectedEndAt)}</time> : "Chưa có thông tin"}
              </DetailItem>
              <DetailItem label="Thời lượng dự kiến">
                {job.durationMinutes === null ? "Chưa có thông tin" : `${job.durationMinutes} phút`}
              </DetailItem>
            </dl>

            <div className="mt-6 border-t-[1.5px] pt-5" style={{ borderColor: "var(--ch-line)" }}>
              <h3 className="m-0 mb-4 text-[15px] font-bold" style={{ color: "var(--ch-ink)" }}>
                Dịch vụ đã đặt
              </h3>
              {job.services.length ? (
                <ul className="m-0 grid list-none gap-3 p-0">
                  {job.services.map((service, index) => (
                    <li
                      key={service.serviceId + ":" + index}
                      className="rounded-[14px] border-[1.5px] p-4"
                      style={{ backgroundColor: "var(--ch-surface-alt)", borderColor: "var(--ch-line)" }}
                    >
                      <h4 className="m-0 mb-3 text-base font-bold" style={{ color: "var(--ch-ink)" }}>
                        {service.name || "Chưa có tên dịch vụ"}
                      </h4>
                      <dl className="m-0 grid gap-4 sm:grid-cols-2">
                        <DetailItem label="Khối lượng">
                          <span className="font-semibold tabular-nums">
                            {service.quantity}
                            {service.unit ? " " + service.unit : ""}
                          </span>
                        </DetailItem>
                        <DetailItem label="Đơn giá đã lưu">
                          <span className="font-semibold tabular-nums">
                            {formatStaffSnapshotPrice(service.unitPrice)}
                            {service.unit ? " / " + service.unit : ""}
                          </span>
                        </DetailItem>
                      </dl>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 text-sm" style={{ color: "var(--ch-muted-b)" }}>
                  Chưa có thông tin dịch vụ.
                </p>
              )}
            </div>
          </section>

          {/* Nhóm làm cùng */}
          <StaffJobTeam
            team={job.team}
            teamError={job.teamError}
            personalStatus={job.status}
            bookingStatus={job.orderStatus}
            bookingId={job.orderId}
            services={job.services.map((service) => service.name)}
            onRetry={onChanged}
          />

          {/* Yêu cầu và ghi chú */}
          <section
            aria-labelledby="staff-detail-notes-heading"
            className="min-w-0 rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] p-6"
            style={{ borderColor: "var(--ch-line)" }}
          >
            <h2 id="staff-detail-notes-heading" className="m-0 mb-3 text-[18px] font-bold" style={{ color: "var(--ch-ink)" }}>
              Yêu cầu và ghi chú
            </h2>
            <p className="m-0 whitespace-pre-wrap break-words text-[15px] leading-[1.6]" style={{ color: "var(--ch-muted-b)" }}>
              {job.specialRequest ?? "Chưa có thông tin ghi chú để hiển thị."}
            </p>
          </section>

          {/* Lịch sử đơn dịch vụ */}
          <section
            aria-labelledby="staff-detail-history-heading"
            className="min-w-0 rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] p-6"
            style={{ borderColor: "var(--ch-line)" }}
          >
            <h2 id="staff-detail-history-heading" className="m-0 mb-4 text-[18px] font-bold" style={{ color: "var(--ch-ink)" }}>
              Lịch sử đơn dịch vụ
            </h2>
            {job.orderHistory === null ? (
              <div
                className="flex items-start gap-3 rounded-[14px] border-[1.5px] p-4"
                style={{ backgroundColor: "var(--ch-tint-bg)", borderColor: "var(--ch-tint-border)", color: "var(--ch-muted-b)" }}
              >
                <InfoIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0" style={{ color: "var(--ch-blue-hover)" }} />
                <p className="m-0 text-sm leading-6">
                  {job.historySource === "order-service-unavailable"
                    ? "Chưa tải được lịch sử đơn dịch vụ. Vui lòng thử lại sau."
                    : "Lịch sử đơn dịch vụ hiện chưa có để hiển thị."}
                </p>
              </div>
            ) : job.orderHistory.length === 0 ? (
              <p className="m-0 text-sm" style={{ color: "var(--ch-muted-b)" }}>
                Chưa có cập nhật trong lịch sử đơn dịch vụ.
              </p>
            ) : (
              <ol className="m-0 list-none p-0">
                {job.orderHistory.map((entry, index) => (
                  <li key={entry.at + ":" + index} className="relative flex min-w-0 gap-4 pb-5 last:pb-0">
                    {index < job.orderHistory!.length - 1 && (
                      <span
                        aria-hidden="true"
                        className="absolute top-4 bottom-0 left-[5px] w-0.5"
                        style={{ backgroundColor: "var(--ch-line)" }}
                      />
                    )}
                    <span
                      aria-hidden="true"
                      className="relative z-10 mt-1.5 size-3 shrink-0 rounded-full"
                      style={{ backgroundColor: "var(--ch-blue)" }}
                    />
                    <div className="min-w-0">
                      <h3 className="m-0 break-words text-[15px] font-bold" style={{ color: "var(--ch-ink)" }}>
                        {entry.label}
                      </h3>
                      <p className="m-0 mt-1 break-words text-xs leading-5" style={{ color: "var(--ch-muted-b)" }}>
                        {formatStaffJobTime(entry.at)} · {entry.by}
                      </p>
                      {entry.note && (
                        <p className="m-0 mt-1.5 whitespace-pre-wrap text-sm leading-6" style={{ color: "var(--ch-ink)" }}>
                          {entry.note}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* Cột phải: Tracker dọc & khu hành động (sticky) + Thông tin đơn & mốc ghi nhận */}
        <aside aria-label="Tiến trình công việc và thông tin đơn" className="min-w-0 space-y-6 xl:sticky xl:top-24">
          <StaffJobStatus
            assignmentId={job.assignmentId}
            onChanged={onChanged}
            teamStartBlockedReason={staffTeamMutationBlockedReason(job.team, "IN_PROGRESS")}
            teamCompletionBlockedReason={staffTeamMutationBlockedReason(job.team, "DONE")}
          />

          <section
            aria-labelledby="staff-detail-order-meta-heading"
            className="min-w-0 rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] p-6"
            style={{ borderColor: "var(--ch-line)" }}
          >
            <div className="mb-4 flex items-center gap-2.5 border-b-[1.5px] pb-3.5" style={{ borderColor: "var(--ch-line)" }}>
              <ClipboardCheckIcon aria-hidden="true" className="size-5 shrink-0" style={{ color: "var(--ch-blue-hover)" }} />
              <h2 id="staff-detail-order-meta-heading" className="m-0 text-[17px] font-bold" style={{ color: "var(--ch-ink)" }}>
                Đơn dịch vụ &amp; mốc ghi nhận
              </h2>
            </div>

            <div className="space-y-4">
              <div>
                <p className="m-0 mb-2 text-[13px] font-semibold" style={{ color: "var(--ch-label)" }}>
                  Trạng thái đơn dịch vụ
                </p>
                {job.orderStatus ? (
                  <OrderStatusBadge status={job.orderStatus} />
                ) : (
                  <p className="m-0 text-sm" style={{ color: "var(--ch-muted-b)" }}>
                    Chưa có thông tin
                  </p>
                )}
                {job.cancellationPending === true && (
                  <p
                    className="m-0 mt-3 rounded-[12px] border-[1.5px] px-3.5 py-2.5 text-sm font-medium leading-6"
                    style={{
                      backgroundColor: "var(--ch-status-warning-bg)",
                      borderColor: "#f59e0b",
                      color: "var(--ch-status-warning-fg)",
                    }}
                  >
                    Yêu cầu hủy đang chờ xử lý.
                  </p>
                )}
              </div>

              <dl className="m-0 grid gap-4 border-t-[1.5px] pt-4" style={{ borderColor: "var(--ch-line)" }}>
                <DetailItem label="Được phân công">{job.assignedAt ? formatStaffJobTime(job.assignedAt) : "Chưa ghi nhận"}</DetailItem>
                <DetailItem label="Bắt đầu thực hiện">{job.checkInAt ? formatStaffJobTime(job.checkInAt) : "Chưa ghi nhận"}</DetailItem>
                <DetailItem label="Kết thúc thực hiện">{job.checkOutAt ? formatStaffJobTime(job.checkOutAt) : "Chưa ghi nhận"}</DetailItem>
              </dl>
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}
