"use client"

import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react"
import { AlertCircleIcon, CheckCircle2Icon, CheckIcon, LoaderCircleIcon, RefreshCwIcon } from "lucide-react"
import { useStaffAuth } from "./staff-auth-session"
import {
  STAFF_STATUS_ACTION,
  parseStaffStatusMutationPayload,
  parseStaffStatusOperation,
  parseStaffStatusPayload,
  staffStatusErrorMessage,
  type StaffNextStatus,
  type StaffStatusOperation,
  type StaffStatusState,
} from "./staff-job-status-model"
import { StaffStatusPill } from "./staff-shared"

const labels = {
  ASSIGNED: "Chờ tiếp nhận",
  ACCEPTED: "Đã tiếp nhận",
  IN_PROGRESS: "Đang thực hiện",
  DONE: "Đã hoàn thành",
  CANCELLED: "Đã hủy",
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)

class StatusError extends Error {
  constructor(readonly status: number, readonly payload: unknown) {
    super("Staff status request failed")
  }
}

async function requestStatus(
  id: string,
  signal: AbortSignal,
  attempt?: StaffStatusOperation
): Promise<{ status: number; payload: unknown }> {
  const response = await fetch(`/api/staff/jobs/${id}/status`, {
    method: attempt ? "PATCH" : "GET",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal,
    headers: {
      Accept: "application/json",
      ...(attempt ? { "Content-Type": "application/json", "Idempotency-Key": attempt.idempotencyKey } : {}),
    },
    ...(attempt ? { body: JSON.stringify({ status: attempt.requestedStatus }) } : {}),
  })
  if (response.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    throw new StatusError(502, null)
  }
  const reader = response.body?.getReader()
  if (!reader) throw new StatusError(502, null)
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const part = await reader.read()
      if (part.done) break
      size += part.value.byteLength
      if (size > 65_536) {
        await reader.cancel()
        throw new StatusError(502, null)
      }
      chunks.push(part.value)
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
  let payload: unknown
  try {
    payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
  } catch {
    throw new StatusError(502, null)
  }
  if (!response.ok) throw new StatusError(response.status, payload)
  return { status: response.status, payload }
}

function StatusConfirmation({
  target,
  retry,
  busy,
  isBusy,
  close,
  submit,
}: {
  target: StaffNextStatus
  retry: boolean
  busy: boolean
  isBusy: () => boolean
  close: () => void
  submit: (event: FormEvent<HTMLFormElement>) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useLayoutEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
    cancel.current?.focus({ preventScroll: true })
    return () => element?.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] p-6 text-[var(--ch-ink)] sm:p-7"
      style={{ borderColor: "var(--ch-line)", boxShadow: "var(--ch-shadow-navy)" }}
      onCancel={(event) => {
        event.preventDefault()
        if (!isBusy()) close()
      }}
    >
      <h2 id={titleId} className="m-0 break-words text-[21px] leading-7 font-bold" style={{ color: "var(--ch-ink)" }}>
        {retry ? "Thử lại thao tác đã lưu" : STAFF_STATUS_ACTION[target].label}
      </h2>
      <p id={descriptionId} className="mt-3 mb-0 break-words text-[15px] leading-[1.6]" style={{ color: "var(--ch-muted-b)" }}>
        {retry
          ? "Hệ thống sẽ gửi lại đúng bước và mã thao tác trước đó để đối chiếu kết quả, không tạo thao tác mới."
          : STAFF_STATUS_ACTION[target].confirm}
      </p>
      <form onSubmit={submit} aria-busy={busy} className="mt-6 flex min-w-0 flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button ref={cancel} type="button" className="ch-b-staff-btn-ghost min-h-12 px-5" disabled={busy} onClick={close}>
          Quay lại
        </button>
        <button type="submit" className="ch-b-staff-btn-primary min-h-12 px-5" disabled={busy}>
          {busy ? (
            <>
              <LoaderCircleIcon aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
              <span>Đang chờ xác nhận...</span>
            </>
          ) : retry ? (
            "Thử lại cùng thao tác"
          ) : (
            "Xác nhận"
          )}
        </button>
      </form>
    </dialog>
  )
}

function StatusProgress({ status }: { status: keyof typeof labels }) {
  const steps = ["ASSIGNED", "ACCEPTED", "IN_PROGRESS", "DONE"] as const
  const isCancelled = status === "CANCELLED"
  const current = steps.findIndex((step) => step === status)
  const stepHeight = 64
  const clampedCurrent = Math.max(0, current)
  const fillHeight = isCancelled ? 0 : clampedCurrent * stepHeight + 32

  return (
    <div className="relative" style={{ minHeight: `${steps.length * stepHeight}px` }}>
      <div
        aria-hidden="true"
        className="absolute top-0 bottom-0 left-[14px] w-1 rounded"
        style={{ backgroundColor: "var(--ch-line)" }}
      />
      {!isCancelled && (
        <div
          aria-hidden="true"
          className="absolute top-0 left-[14px] w-1 rounded transition-[height] duration-300"
          style={{
            height: `${fillHeight}px`,
            backgroundColor: "var(--ch-blue)",
            transitionTimingFunction: "var(--ch-ease)",
          }}
        />
      )}
      {!isCancelled && current >= 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 left-[34px] h-16 rounded-[14px] border-[1.5px] transition-[top] duration-300"
          style={{
            top: `${clampedCurrent * stepHeight}px`,
            backgroundColor: "var(--ch-tint-bg)",
            borderColor: "var(--ch-tint-border)",
            transitionTimingFunction: "var(--ch-ease)",
          }}
        />
      )}

      <ol aria-label="Quy trình thực hiện" className="relative m-0 list-none p-0">
        {steps.map((step, index) => {
          const stepState = isCancelled ? "upcoming" : index < current ? "complete" : index === current ? "current" : "upcoming"
          return (
            <li
              key={step}
              data-progress-step={step}
              data-step-state={stepState}
              aria-current={stepState === "current" ? "step" : undefined}
              className="relative flex h-16 items-center gap-3.5 pl-0.5 pr-3"
            >
              <span
                aria-hidden="true"
                className="relative z-10 flex size-7 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] text-xs font-bold tabular-nums"
                style={
                  stepState === "current"
                    ? { backgroundColor: "var(--ch-blue)", borderColor: "var(--ch-blue)", color: "var(--ch-surface)" }
                    : stepState === "complete"
                      ? { backgroundColor: "var(--ch-ink)", borderColor: "var(--ch-ink)", color: "var(--ch-surface)" }
                      : {
                          backgroundColor: "var(--ch-surface)",
                          borderColor: "var(--ch-input-border)",
                          color: "var(--ch-label)",
                        }
                }
              >
                {stepState === "complete" ? <CheckIcon className="size-3.5" strokeWidth={2.5} /> : index + 1}
              </span>
              <span
                className="pl-2 text-[15px] leading-snug"
                style={{
                  color:
                    stepState === "current"
                      ? "var(--ch-blue-hover)"
                      : stepState === "complete"
                        ? "var(--ch-ink)"
                        : "var(--ch-muted-b)",
                  fontWeight: stepState === "current" ? 700 : 600,
                }}
              >
                {labels[step]}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** Every mutation is explicit. Mount, reload and refresh only GET the durable BFF context. */
export function StaffJobStatus({
  assignmentId,
  onChanged,
  teamStartBlockedReason = null,
  teamCompletionBlockedReason = null,
}: {
  assignmentId: string
  onChanged: () => void
  teamStartBlockedReason?: string | null
  teamCompletionBlockedReason?: string | null
}) {
  const auth = useStaffAuth()
  const [state, setState] = useState<StaffStatusState | null>(null)
  const [attempt, setAttempt] = useState<StaffStatusOperation | null>(null)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState<"check" | "submit" | null>("check")
  const [confirmation, setConfirmation] = useState<{ target: StaffNextStatus; retry: boolean } | null>(null)
  const mutex = useRef(false)
  const mounted = useRef(false)
  const active = useRef<AbortController | null>(null)
  const generation = useRef(0)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const checkSession = auth?.checkSession

  useEffect(() => {
    if ((error || notice) && !busy) feedback.current?.focus({ preventScroll: true })
  }, [error, notice, busy])

  useEffect(() => {
    mounted.current = true
    const version = ++generation.current
    const controller = new AbortController()
    active.current = controller
    const timer = window.setTimeout(() => controller.abort(), 20_000)
    mutex.current = true
    void (async () => {
      try {
        const response = await requestStatus(assignmentId, controller.signal)
        const parsed = response.status === 200 ? parseStaffStatusPayload(response.payload, assignmentId) : null
        if (!parsed) throw new StatusError(502, null)
        if (mounted.current && version === generation.current) {
          setState(parsed)
          setAttempt(parsed.operation?.phase === "confirmed" ? null : parsed.operation)
          setError("")
        }
      } catch (caught) {
        if (!mounted.current || version !== generation.current) return
        const code =
          caught instanceof StatusError && isRecord(caught.payload) && isRecord(caught.payload.error) && typeof caught.payload.error.code === "string"
            ? caught.payload.error.code
            : "REQUEST_FAILED"
        setError(staffStatusErrorMessage(caught instanceof StatusError ? caught.status : 503, code))
        if (caught instanceof StatusError && [401, 403].includes(caught.status)) await checkSession?.()
      } finally {
        window.clearTimeout(timer)
        if (mounted.current && version === generation.current) {
          mutex.current = false
          setBusy(null)
        }
      }
    })()
    return () => {
      ++generation.current
      mounted.current = false
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [assignmentId, checkSession])

  const operation = attempt || state?.operation || null
  const unresolved = operation && operation.phase !== "confirmed" ? operation : null
  const canRetry = Boolean(
    unresolved &&
      state &&
      state.blockedReason !== "ASSIGNMENT_CHANGED" &&
      state.current.status !== "CANCELLED" &&
      state.current.orderStatus !== "cancelled" &&
      (state.canRetry || (attempt && state.operation?.idempotencyKey !== attempt.idempotencyKey))
  )
  const allowedByStatus = !unresolved && !error ? state?.allowedStatus : null
  const teamBlockedReason =
    allowedByStatus === "IN_PROGRESS" ? teamStartBlockedReason : allowedByStatus === "DONE" ? teamCompletionBlockedReason : null
  const teamBlocked = Boolean(teamBlockedReason)
  const allowed = teamBlocked ? null : allowedByStatus

  const close = () => {
    if (mutex.current) return
    setConfirmation(null)
    queueMicrotask(() => trigger.current?.focus({ preventScroll: true }))
  }

  async function check() {
    if (mutex.current) return
    mutex.current = true
    setBusy("check")
    setError("")
    setNotice("")
    const controller = new AbortController()
    active.current = controller
    const timer = window.setTimeout(() => controller.abort(), 20_000)
    try {
      const response = await requestStatus(assignmentId, controller.signal)
      const parsed = response.status === 200 ? parseStaffStatusPayload(response.payload, assignmentId) : null
      if (!parsed) throw new StatusError(502, null)
      if (!mounted.current) return
      setState(parsed)
      const ownsAttempt = !attempt || parsed.operation?.idempotencyKey === attempt.idempotencyKey
      if (ownsAttempt) setAttempt(parsed.operation?.phase === "confirmed" ? null : parsed.operation)
      setNotice(
        parsed.operation?.phase === "confirmed"
          ? "Thao tác đã có xác nhận hoàn tất. Thông tin hiện tại đã được đọc lại."
          : "Đã đọc lại trạng thái hiện tại. Thao tác chưa có xác nhận hoàn tất vẫn cần được đối chiếu."
      )
      // Do not unmount an uncertain browser attempt until its exact key is durable.
      if (ownsAttempt) onChanged()
    } catch (caught) {
      if (!mounted.current) return
      const code =
        caught instanceof StatusError && isRecord(caught.payload) && isRecord(caught.payload.error) && typeof caught.payload.error.code === "string"
          ? caught.payload.error.code
          : "REQUEST_FAILED"
      setError(staffStatusErrorMessage(caught instanceof StatusError ? caught.status : 503, code))
      if (caught instanceof StatusError && [401, 403].includes(caught.status)) await checkSession?.()
    } finally {
      window.clearTimeout(timer)
      if (mounted.current) {
        mutex.current = false
        setBusy(null)
      }
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (mutex.current || !confirmation) return
    let sending: StaffStatusOperation
    if (confirmation.retry) {
      if (!unresolved || !canRetry) return
      sending = unresolved
    } else {
      if (allowed !== confirmation.target) return
      if (typeof crypto.randomUUID !== "function") {
        setError("Chưa tạo được mã thao tác an toàn. Vui lòng dùng kết nối HTTPS hoặc localhost.")
        setConfirmation(null)
        return
      }
      sending = {
        idempotencyKey: crypto.randomUUID(),
        requestedStatus: confirmation.target,
        phase: "unknown",
        createdAt: new Date().toISOString(),
        observedTarget: false,
      }
    }
    mutex.current = true
    setBusy("submit")
    setError("")
    setNotice("")
    setAttempt(sending)
    const controller = new AbortController()
    active.current = controller
    const timer = window.setTimeout(() => controller.abort(), 45_000)
    try {
      const response = await requestStatus(assignmentId, controller.signal, sending)
      const parsed = parseStaffStatusMutationPayload(
        response.payload,
        assignmentId,
        sending.requestedStatus,
        sending.idempotencyKey,
        response.status
      )
      if (!parsed) throw new StatusError(502, null)
      if (!mounted.current) return
      setAttempt(parsed)
      setNotice(
        parsed.phase === "confirmed"
          ? "Thao tác đã được xác nhận hoàn tất. Đang tải lại thông tin công việc."
          : "Đã ghi nhận cập nhật công việc; đang chờ xác nhận đồng bộ đơn dịch vụ. Vui lòng kiểm tra lại trước khi tiếp tục."
      )
      onChanged()
    } catch (caught) {
      if (!mounted.current) return
      const payload = caught instanceof StatusError && isRecord(caught.payload) ? caught.payload : null
      const details = payload && isRecord(payload.error) ? payload.error : null
      const saved = payload ? parseStaffStatusOperation(payload.operation) : null
      if (saved) setAttempt(saved)
      else if (details?.outcome === "not_sent") setAttempt(null)
      // Transport errors keep the same key; they never prove a failed mutation.
      const code = typeof details?.code === "string" ? details.code : "REQUEST_FAILED"
      setError(staffStatusErrorMessage(caught instanceof StatusError ? caught.status : 503, code))
      if (caught instanceof StatusError && [401, 403].includes(caught.status)) await checkSession?.()
    } finally {
      window.clearTimeout(timer)
      if (mounted.current) {
        mutex.current = false
        setBusy(null)
        setConfirmation(null)
      }
    }
  }

  useEffect(() => () => active.current?.abort(), [])

  const awaitingAck = busy === "submit" || Boolean(operation && operation.phase !== "confirmed")

  return (
    <section
      data-staff-status-panel
      aria-labelledby="staff-status-panel-heading"
      className="min-w-0 rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] p-6"
      style={{ borderColor: "var(--ch-line)", boxShadow: "var(--ch-shadow-light)" }}
    >
      <header className="mb-5 border-b-[1.5px] pb-4" style={{ borderColor: "var(--ch-line)" }}>
        <p className="ch-b-eyebrow m-0">Thực hiện công việc</p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <h2 id="staff-status-panel-heading" className="m-0 text-[20px] font-bold" style={{ color: "var(--ch-ink)" }}>
            Tiến trình và trạng thái
          </h2>
          {state && <StaffStatusPill status={state.current.status} label={labels[state.current.status]} />}
        </div>
      </header>

      <div className="min-w-0 space-y-5" aria-busy={busy !== null}>
        {state && <StatusProgress status={state.current.status} />}

        {busy === "check" && (
          <p className="m-0 flex items-center gap-2 text-sm font-medium" style={{ color: "var(--ch-muted-b)" }}>
            <LoaderCircleIcon aria-hidden="true" className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
            <span>Đang kiểm tra trạng thái hiện tại...</span>
          </p>
        )}

        {busy === "submit" && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-[14px] border-[1.5px] px-4 py-3 text-sm leading-6"
            style={{
              backgroundColor: "var(--ch-status-warning-bg)",
              borderColor: "#f59e0b",
              color: "var(--ch-status-warning-fg)",
            }}
          >
            <span aria-hidden="true" className="ch-b-live mt-2 size-2.5 shrink-0 rounded-full bg-amber-600" />
            <div>
              <p className="m-0 font-bold">Đang chờ xác nhận từ hệ thống</p>
              <p className="m-0 mt-0.5">Chưa ghi nhận hoàn tất cho đến khi máy chủ phản hồi ACK.</p>
            </div>
          </div>
        )}

        {operation && (
          <div
            data-operation-phase={operation.phase}
            className="staff-status-operation min-w-0 rounded-[14px] border-[1.5px] px-4 py-3.5 text-sm leading-6"
            style={
              operation.phase === "confirmed"
                ? {
                    backgroundColor: "var(--ch-status-success-bg)",
                    borderColor: "#86efac",
                    color: "var(--ch-status-success-fg)",
                  }
                : {
                    backgroundColor: "var(--ch-status-warning-bg)",
                    borderColor: "#f59e0b",
                    color: "var(--ch-status-warning-fg)",
                  }
            }
          >
            <div className="flex items-center gap-2 font-bold">
              {operation.phase === "confirmed" ? (
                <CheckCircle2Icon aria-hidden="true" className="size-4 shrink-0" />
              ) : (
                <span aria-hidden="true" className="ch-b-live size-2.5 shrink-0 rounded-full bg-amber-600" />
              )}
              <p className="m-0">
                {operation.phase === "confirmed"
                  ? "Thao tác đã được xác nhận"
                  : operation.phase === "pending"
                    ? "Đang chờ xác nhận"
                    : "Đang chờ xác nhận (chưa rõ kết quả)"}
              </p>
            </div>
            <p className="mt-1.5 mb-0">
              {STAFF_STATUS_ACTION[operation.requestedStatus].label}.{" "}
              {operation.phase === "confirmed"
                ? "Thông tin hiển thị là xác nhận của thao tác đã lưu."
                : "Không tạo thao tác mới. Hãy kiểm tra lại hoặc thử lại cùng thao tác để đối chiếu."}
            </p>
            {operation.observedTarget && operation.phase !== "confirmed" && (
              <p className="mt-2 mb-0 font-medium">
                Trạng thái công việc đã tiến triển, nhưng chưa đủ để xác nhận thao tác này đã đồng bộ hoàn tất.
              </p>
            )}
          </div>
        )}

        {(error || notice) && (
          <div
            ref={feedback}
            tabIndex={-1}
            role={error ? "alert" : "status"}
            className="staff-status-feedback flex min-w-0 items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3.5 text-sm leading-6 outline-none"
            style={
              error
                ? {
                    backgroundColor: "var(--ch-status-danger-bg)",
                    borderColor: "#fca5a5",
                    color: "var(--ch-status-danger-fg)",
                  }
                : {
                    backgroundColor: "var(--ch-tint-bg)",
                    borderColor: "var(--ch-tint-border)",
                    color: "var(--ch-ink)",
                  }
            }
          >
            {error ? (
              <AlertCircleIcon aria-hidden="true" className="mt-1 size-4 shrink-0" />
            ) : (
              <CheckCircle2Icon aria-hidden="true" className="mt-1 size-4 shrink-0" style={{ color: "var(--ch-blue-hover)" }} />
            )}
            <span className="min-w-0 break-words">{error || notice}</span>
          </div>
        )}

        {!busy && state && !allowed && !unresolved && !error && (
          <p
            className="m-0 rounded-[12px] border-[1.5px] px-4 py-3 text-sm leading-6"
            style={{
              backgroundColor: "var(--ch-surface-alt)",
              borderColor: "var(--ch-line)",
              color: "var(--ch-muted-b)",
            }}
            data-team-start-blocked={teamBlocked || undefined}
          >
            {teamBlocked
              ? teamBlockedReason
              : state.blockedReason === "ASSIGNMENT_CHANGED"
                ? "Phân công đã thay đổi. Vui lòng liên hệ người quản lý để đối chiếu."
                : state.blockedReason === "CANCELLATION_PENDING"
                  ? "Đơn đang có yêu cầu hủy chờ xử lý."
                  : state.blockedReason === "BOOKING_NOT_ACTIVE"
                    ? "Đơn dịch vụ hiện chưa cho phép cập nhật công việc."
                    : "Hiện không có bước tiếp theo để cập nhật."}
          </p>
        )}

        {unresolved && state?.blockedReason === "ASSIGNMENT_CHANGED" && (
          <p className="m-0 text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
            Phân công đã thay đổi. Cần người quản lý đối chiếu thao tác trước khi tiếp tục.
          </p>
        )}

        <div className="flex min-w-0 flex-col gap-3 border-t-[1.5px] pt-5" style={{ borderColor: "var(--ch-line)" }}>
          {allowed && (
            <button
              ref={trigger}
              type="button"
              className="ch-b-staff-btn-primary w-full"
              disabled={busy !== null}
              onClick={() => {
                if (!mutex.current) setConfirmation({ target: allowed, retry: false })
              }}
            >
              {STAFF_STATUS_ACTION[allowed].label}
            </button>
          )}
          {unresolved && (
            <button
              ref={trigger}
              type="button"
              className="ch-b-staff-btn-primary w-full"
              disabled={busy !== null || !canRetry}
              onClick={() => {
                if (!mutex.current && canRetry) setConfirmation({ target: unresolved.requestedStatus, retry: true })
              }}
            >
              {awaitingAck && busy === "submit" ? "Đang chờ xác nhận..." : "Thử lại cùng thao tác"}
            </button>
          )}
          <button
            type="button"
            className="ch-b-staff-btn-ghost min-h-[46px] w-full"
            disabled={busy !== null}
            onClick={() => void check()}
          >
            <RefreshCwIcon aria-hidden="true" className="size-4" />
            <span>Kiểm tra lại trạng thái</span>
          </button>
        </div>
      </div>

      {confirmation && (
        <StatusConfirmation
          target={confirmation.target}
          retry={confirmation.retry}
          busy={busy === "submit"}
          isBusy={() => mutex.current}
          close={close}
          submit={(event) => void submit(event)}
        />
      )}
    </section>
  )
}
