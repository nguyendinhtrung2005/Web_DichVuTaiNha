"use client"

import { useRef, useState } from "react"
import { rescheduleAdminStaffing, type AdminServiceOrder, type AdminStaffingPlan, type AdminStaffingRescheduleInput } from "@/lib/admin-service-orders"
import { Field } from "../../common"
import { Button } from "../ui/button"
import { Input } from "../ui/input"
import { Textarea } from "../ui/textarea"
import { rescheduleDraftError, rescheduleRetryInput, scheduleValueToUtc, vietnamScheduleValue } from "./admin-staffing-model"

export function AdminStaffingReschedule({ order, plan, onSaved }: { order: AdminServiceOrder; plan: AdminStaffingPlan; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [localTime, setLocalTime] = useState(() => vietnamScheduleValue(order.scheduledAt))
  const [reason, setReason] = useState("")
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const pendingInput = useRef<AdminStaffingRescheduleInput | null>(null)
  const mutex = useRef(false)
  const snapshot = plan.snapshot
  if (!snapshot) return null
  const beforeStart = ["pending", "confirmed"].includes(order.status) && !order.assignments?.some(a => ["IN_PROGRESS", "DONE", "COMPLETED", "in_progress", "done"].includes(a.status))
  if (!beforeStart) return <p className="m-0 text-sm text-muted-foreground">Không đổi lịch khi công việc đã bắt đầu, hoàn thành hoặc hủy.</p>
  if (plan.capabilities?.reschedule !== true) return <div className="space-y-2 border-t border-border pt-4"><Button type="button" variant="outline" disabled>Đổi lịch dịch vụ</Button><p className="m-0 text-sm text-muted-foreground">Đổi lịch chưa được bật ở môi trường này.</p></div>
  const validation = rescheduleDraftError(localTime, reason, order.scheduledAt)
  const submit = async () => {
    if (mutex.current || (!pendingInput.current && validation)) return
    const scheduledAt = scheduleValueToUtc(localTime)
    if (!pendingInput.current && !scheduledAt) return
    mutex.current = true; setBusy(true); setError("")
    try {
      pendingInput.current = rescheduleRetryInput(pendingInput.current, snapshot.planId, scheduledAt || "", reason, () => crypto.randomUUID())
      setPending(true)
      await rescheduleAdminStaffing(order.id, pendingInput.current)
      pendingInput.current = null; setPending(false); setConfirm(false); setOpen(false)
      onSaved()
    } catch (failure: unknown) {
      const status = failure && typeof failure === "object" && "status" in failure ? failure.status : 0
      const code = failure && typeof failure === "object" && "code" in failure ? failure.code : ""
      if (status === 400 || status === 422 || (status === 409 && !["STAFFING_CONCURRENT_CHANGE", "STAFFING_ACK_PENDING"].includes(String(code)))) { pendingInput.current = null; setPending(false); setConfirm(false) }
      setError(failure instanceof Error ? failure.message : "Chưa xác nhận được kết quả. Hãy thử lại cùng yêu cầu.")
    } finally { mutex.current = false; setBusy(false) }
  }
  return <div className="min-w-0 space-y-3 border-t border-border pt-4" aria-busy={busy}>
    {!open ? <Button type="button" variant="outline" onClick={() => setOpen(true)}>Đổi lịch dịch vụ</Button> : <>
      <h3 className="m-0 text-sm font-semibold">Đổi lịch và yêu cầu xác nhận lại</h3>
      <p className="m-0 text-sm text-muted-foreground">Giữ nguyên nhân viên, số người và thời lượng. Phân công lịch cũ được lưu trong lịch sử; toàn bộ nhân viên phải nhận phân công lịch mới trước khi bắt đầu.</p>
      <fieldset disabled={busy || pending} className="m-0 min-w-0 space-y-3 border-0 p-0">
        <Field label="Lịch mới (giờ Việt Nam)"><Input aria-label="Lịch mới (giờ Việt Nam)" type="datetime-local" step={1800} value={localTime} onChange={e => { setLocalTime(e.target.value); setConfirm(false) }} /></Field>
        <Field label="Lý do đổi lịch"><Textarea aria-label="Lý do đổi lịch" maxLength={1000} value={reason} onChange={e => { setReason(e.target.value); setConfirm(false) }} /></Field>
      </fieldset>
      {error && <p role="alert" className="m-0 break-words text-sm text-destructive">{error}</p>}
      {pending ? <p role="status" className="m-0 text-sm">Kết quả chưa xác nhận. Thử lại sẽ giữ nguyên lịch và mã yêu cầu.</p> : validation && <p className="m-0 text-sm text-muted-foreground">{validation}</p>}
      {confirm && !pending && <p role="status" className="m-0 text-sm font-medium">Xác nhận đổi lịch và yêu cầu toàn bộ nhân viên tiếp nhận lại? Công việc chỉ bắt đầu khi đủ người đã nhận lịch mới.</p>}
      <div className="flex flex-wrap gap-3">
        {pending ? <Button type="button" disabled={busy} onClick={() => void submit()}>{busy ? "Đang xử lý..." : "Thử lại cùng lịch"}</Button>
          : confirm ? <Button type="button" disabled={busy || Boolean(validation)} onClick={() => void submit()}>Xác nhận đổi lịch</Button>
            : <Button type="button" disabled={Boolean(validation)} onClick={() => setConfirm(true)}>Kiểm tra lịch mới</Button>}
        <Button type="button" variant="outline" disabled={busy || pending} onClick={() => { setOpen(false); setConfirm(false); setError("") }}>Hủy đổi lịch</Button>
      </div>
    </>}
  </div>
}
