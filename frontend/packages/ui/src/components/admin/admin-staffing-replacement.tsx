"use client"

import { useRef, useState } from "react"
import { replaceAdminStaffingWorker, type AdminServiceOrder, type AdminServiceOrderOptions, type AdminStaffingPlan, type AdminStaffingReplacementInput } from "@/lib/admin-service-orders"
import { Field } from "../../common"
import { Button } from "../ui/button"
import { Textarea } from "../ui/textarea"
import { replacementDraftError, replacementRetryInput } from "./admin-staffing-model"

/** No local success: the saved snapshot must be validated by the real API adapter. */
export function AdminStaffingReplacement({ order, plan, options, onSaved }: { order: AdminServiceOrder; plan: AdminStaffingPlan; options: AdminServiceOrderOptions; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [assignmentId, setAssignmentId] = useState("")
  const [employeeId, setEmployeeId] = useState("")
  const [reason, setReason] = useState("")
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const inFlight = useRef(false)
  const pendingInput = useRef<AdminStaffingReplacementInput | null>(null)
  const snapshot = plan.snapshot
  if (!snapshot) return null
  const beforeStart = ["pending", "confirmed"].includes(order.status) && !order.assignments?.some(a => ["in_progress", "done", "IN_PROGRESS", "DONE", "COMPLETED"].includes(a.status))
  if (!beforeStart) return <p className="m-0 text-sm text-muted-foreground">Không thể thay nhân viên khi công việc đã bắt đầu, hoàn thành hoặc hủy.</p>
  const choices = options.employees.filter(e => e.branchId === order.branchId && e.available && !snapshot.employeeIds.includes(e.id))
  const draftError = replacementDraftError(assignmentId, employeeId, reason, plan, options.employees, order.branchId)
  const send = async () => {
    if (inFlight.current || (!pendingInput.current && draftError)) return
    inFlight.current = true; setBusy(true); setError("")
    try {
      pendingInput.current = replacementRetryInput(pendingInput.current, snapshot.planId, assignmentId, employeeId, reason, () => crypto.randomUUID())
      setPending(true)
      await replaceAdminStaffingWorker(order.id, pendingInput.current)
      pendingInput.current = null; setPending(false); setConfirm(false); setOpen(false)
      onSaved()
    } catch (failure: unknown) {
      const status = failure && typeof failure === "object" && "status" in failure ? failure.status : 0
      const code = failure && typeof failure === "object" && "code" in failure ? failure.code : ""
      if (status === 400 || status === 422 || (status === 409 && !["STAFFING_CONCURRENT_CHANGE", "STAFFING_ACK_PENDING"].includes(String(code)))) {
        pendingInput.current = null; setPending(false); setConfirm(false)
      }
      setError(failure instanceof Error ? failure.message : "Chưa xác nhận được kết quả. Hãy thử lại cùng yêu cầu.")
    } finally { inFlight.current = false; setBusy(false) }
  }
  const selectClass = "min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm"
  return <div className="min-w-0 space-y-3 border-t border-border pt-4" aria-busy={busy}>
    {!open ? <Button type="button" variant="outline" onClick={() => setOpen(true)}>Thay nhân viên</Button> : <>
      <h3 className="m-0 text-sm font-semibold">Thay nhân viên trước khi bắt đầu</h3>
      <p className="m-0 text-sm text-muted-foreground">Phân công cũ được hủy và giữ trong lịch sử. Nhân viên mới phải tiếp nhận; lịch dịch vụ và số người không thay đổi.</p>
      <fieldset disabled={busy || pending} className="m-0 min-w-0 space-y-3 border-0 p-0">
        <Field label="Nhân viên cần thay"><select aria-label="Nhân viên cần thay" className={selectClass} value={assignmentId} onChange={e => { setAssignmentId(e.target.value); setConfirm(false) }}><option value="">Chọn nhân viên cần thay</option>{snapshot.assignmentIds.map((id, i) => <option key={id} value={id}>{options.employees.find(e => e.id === snapshot.employeeIds[i])?.name || `Nhân viên #${snapshot.employeeIds[i]}`}</option>)}</select></Field>
        <Field label="Nhân viên thay thế"><select aria-label="Nhân viên thay thế" className={selectClass} value={employeeId} onChange={e => { setEmployeeId(e.target.value); setConfirm(false) }}><option value="">Chọn nhân viên thay thế</option>{choices.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
        {!choices.length && <p className="m-0 text-sm text-muted-foreground">Chưa có nhân viên thay thế khả dụng trong chi nhánh cho lịch này.</p>}
        <Field label="Lý do thay nhân viên"><Textarea aria-label="Lý do thay nhân viên" maxLength={1000} value={reason} onChange={e => { setReason(e.target.value); setConfirm(false) }} /></Field>
      </fieldset>
      {error && <p role="alert" className="m-0 break-words text-sm text-destructive">{error}</p>}
      {pending ? <p role="status" className="m-0 text-sm">Đang xác nhận kết quả. Thử lại sẽ giữ nguyên nội dung và mã yêu cầu.</p> : draftError && <p className="m-0 text-sm text-muted-foreground">{draftError}</p>}
      {confirm && !pending && <p role="status" className="m-0 text-sm font-medium">Xác nhận hủy phân công cũ và giao cho nhân viên thay thế? Đơn dịch vụ vẫn được giữ.</p>}
      <div className="flex flex-wrap gap-3">
        {pending ? <Button type="button" disabled={busy} onClick={() => void send()}>{busy ? "Đang xử lý..." : "Thử lại cùng yêu cầu"}</Button>
          : confirm ? <Button type="button" disabled={busy || Boolean(draftError)} onClick={() => void send()}>Xác nhận thay nhân viên</Button>
            : <Button type="button" disabled={Boolean(draftError)} onClick={() => setConfirm(true)}>Kiểm tra thay nhân viên</Button>}
        <Button type="button" variant="outline" disabled={busy || pending} onClick={() => { setOpen(false); setConfirm(false); setError("") }}>Hủy thao tác</Button>
      </div>
    </>}
  </div>
}
