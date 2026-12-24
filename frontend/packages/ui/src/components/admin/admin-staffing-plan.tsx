"use client"

import { useEffect, useRef, useState } from "react"
import { getAdminStaffingPlan, putAdminStaffingPlan, getAdminServiceOrderOptions, type AdminServiceOrder, type AdminServiceOrderOptions, type AdminStaffingInput, type AdminStaffingPlan } from "@/lib/admin-service-orders"
import { Field } from "../../common"
import { Button } from "../ui/button"
import { Card, CardContent, CardHeader } from "../ui/card"
import { Input } from "../ui/input"
import { Textarea } from "../ui/textarea"
import { staffingDraftError, staffingRetryInput } from "./admin-staffing-model"
import { AdminStaffingReplacement } from "./admin-staffing-replacement"
import { AdminStaffingReschedule } from "./admin-staffing-reschedule"

/** Admin explicitly selects the count and people; the server rechecks the whole saved schedule. */
export function AdminStaffingPlanCard({ order, onSaved, onLocked }: { order: AdminServiceOrder; onSaved: () => void; onLocked: (locked: boolean) => void }) {
  const [plan, setPlan] = useState<AdminStaffingPlan | null>(null)
  const [options, setOptions] = useState<AdminServiceOrderOptions>({ branches: [], employees: [] })
  const [count, setCount] = useState("")
  const [selected, setSelected] = useState<string[]>([])
  const [reason, setReason] = useState("")
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [reload, setReload] = useState(0)
  const inFlight = useRef(false)
  const pendingInput = useRef<AdminStaffingInput | null>(null)
  const hasLegacyAssignments = Boolean(order.assignment || order.assignments?.length)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError("")
    void Promise.all([getAdminStaffingPlan(order.id, controller.signal), getAdminServiceOrderOptions(order.id, controller.signal)])
      .then(([nextPlan, nextOptions]) => {
        if (controller.signal.aborted) return
        setPlan(nextPlan); setOptions(nextOptions); onLocked(Boolean(nextPlan.snapshot)); if (!nextPlan.snapshot) setCount(String(nextPlan.minimumStaffCount))
        if (nextPlan.snapshot) { pendingInput.current = null; setPending(false); setConfirm(false) }
      }).catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Chưa thể tải kế hoạch phân công.")
      }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [order.id, reload, onLocked])

  const choices = options.employees.filter(e => e.branchId === order.branchId)
  const minimumStaffCount = plan?.minimumStaffCount ?? 1
  const draftError = staffingDraftError(count, selected, reason, choices, order.branchId, minimumStaffCount)
  const canCreate = Boolean(plan && !plan.snapshot && !hasLegacyAssignments && ["pending", "confirmed"].includes(order.status))
  const submit = async () => {
    if (inFlight.current || (!pendingInput.current && (!canCreate || draftError))) return
    inFlight.current = true; setBusy(true); setError(""); setMessage("")
    try {
      pendingInput.current = staffingRetryInput(pendingInput.current, count, selected, reason, () => crypto.randomUUID())
      setPending(true)
      const saved = await putAdminStaffingPlan(order.id, pendingInput.current)
      setPlan(saved); onLocked(true); pendingInput.current = null; setPending(false); setConfirm(false)
      setMessage("Đã chốt đội thực hiện. Nhân viên cần tiếp nhận trước khi bắt đầu.")
      onSaved()
    } catch (failure: unknown) {
      const status = failure && typeof failure === "object" && "status" in failure ? failure.status : 0
      if (status === 400 || status === 422) { pendingInput.current = null; setPending(false); setConfirm(false) }
      setError(failure instanceof Error ? failure.message : "Chưa xác nhận được kết quả. Hãy thử lại cùng yêu cầu.")
    } finally { inFlight.current = false; setBusy(false) }
  }

  return <Card className="min-w-0 rounded-2xl shadow-none ring-border"><CardHeader><h2 className="m-0 text-lg font-semibold">Đội thực hiện</h2></CardHeader><CardContent className="min-w-0 space-y-4">
    {loading && <p role="status" aria-busy="true">Đang kiểm tra kế hoạch và nhân viên khả dụng...</p>}
    {error && <div role="alert" className="space-y-3"><p className="m-0 break-words text-sm text-destructive">{error}</p><Button type="button" variant="outline" disabled={busy || loading} onClick={() => setReload(v => v + 1)}>Tải lại kế hoạch</Button></div>}
    {message && <p role="status" className="text-sm text-primary">{message}</p>}
    {!loading && plan?.snapshot && <div className="space-y-2"><p className="m-0 text-sm font-medium">Đã chốt {plan.requiredStaffCount} nhân viên</p><ul className="m-0 list-inside list-disc space-y-2 p-0 text-sm">{plan.snapshot.employeeIds.map(id => <li key={id}>{options.employees.find(e => e.id === id)?.name || `Nhân viên #${id}`}</li>)}</ul><p className="m-0 text-sm text-muted-foreground">Số nhân viên bắt buộc được giữ nguyên. Thay người hoặc đổi lịch chỉ thực hiện trước khi công việc bắt đầu và khi không còn thao tác chờ đối soát.</p><AdminStaffingReplacement order={order} plan={plan} options={options} onSaved={() => { setMessage("Đã thay nhân viên. Người mới cần tiếp nhận trước khi bắt đầu."); setReload(v => v + 1); onSaved() }} /><AdminStaffingReschedule order={order} plan={plan} onSaved={() => { setMessage("Đã cập nhật lịch. Toàn bộ nhân viên cần tiếp nhận lại lịch mới."); setReload(v => v + 1); onSaved() }} /></div>}
    {!loading && plan && !plan.snapshot && !canCreate && <p className="m-0 text-sm text-muted-foreground">Đơn đã có phân công hoặc không còn ở trạng thái cho phép chốt đội. Không tự tạo lại kế hoạch cho đơn cũ.</p>}
    {!loading && canCreate && <>
      <p className="m-0 text-sm text-muted-foreground">Dịch vụ yêu cầu tối thiểu {minimumStaffCount} nhân viên. Chọn ít nhất số này; hệ thống kiểm tra kỹ năng, chi nhánh và lịch rảnh của cả đội trước khi chốt.</p>
      <fieldset disabled={busy || pending || Boolean(error)} className="m-0 min-w-0 space-y-4 border-0 p-0">
        <Field label="Số nhân viên phân công"><Input type="number" min={minimumStaffCount} max={20} inputMode="numeric" value={count} onChange={e => { setCount(e.target.value); setConfirm(false) }} /></Field>
        <fieldset className="min-w-0 space-y-2 rounded-xl border border-border p-4"><legend className="px-1 text-sm font-medium">Nhân viên · đã chọn {selected.length}/{count || "—"}</legend>
          {choices.length ? choices.map(e => <label key={e.id} className="flex min-h-11 min-w-0 items-center gap-3 text-sm"><input type="checkbox" className="size-4 shrink-0 accent-primary" checked={selected.includes(e.id)} disabled={!e.available} onChange={event => { setSelected(ids => event.target.checked ? [...ids, e.id] : ids.filter(id => id !== e.id)); setConfirm(false) }} /><span className="min-w-0 break-words">{e.name}{!e.available && " — không khả dụng"}</span></label>) : <p className="m-0 text-sm text-muted-foreground">Chưa có nhân viên phù hợp trong chi nhánh.</p>}
        </fieldset>
        <Field label="Lý do chốt đội"><Textarea value={reason} maxLength={1000} onChange={e => { setReason(e.target.value); setConfirm(false) }} /></Field>
      </fieldset>
      {draftError && !pending && <p className="m-0 text-sm text-muted-foreground">{draftError}</p>}
      {pending && <p role="status" className="m-0 text-sm">Chưa xác nhận được kết quả. Nội dung và mã yêu cầu được giữ nguyên để thử lại an toàn.</p>}
      {confirm && !pending && <p role="status" className="m-0 text-sm font-medium">Chốt {count} nhân viên đã chọn? Kế hoạch sẽ được khóa sau khi lưu.</p>}
      <div className="flex flex-wrap gap-3">
        {pending ? <Button type="button" disabled={busy || loading} onClick={() => void submit()}>{busy ? "Đang xác nhận..." : "Thử lại cùng yêu cầu"}</Button>
          : confirm ? <><Button type="button" disabled={busy || Boolean(error) || Boolean(draftError)} onClick={() => void submit()}>Xác nhận chốt đội</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setConfirm(false)}>Quay lại</Button></>
          : <Button type="button" disabled={busy || Boolean(error) || Boolean(draftError)} onClick={() => setConfirm(true)}>Chốt đội thực hiện</Button>}
      </div>
    </>}
  </CardContent></Card>
}
