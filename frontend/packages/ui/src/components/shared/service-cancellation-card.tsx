"use client"

import { useCallback, useLayoutEffect, useEffect, useRef, useState } from "react"
import { getCancellationContext, sendCancellationRequest, sendCancellationDecision, cancellationReasonError, cancellationRequestRetry, cancellationDecisionRetry, cancellationNeedsSameKey, cancellationBlockMessage, isCancellationDisabled, type CancellationContext, type CancellationRequest, type CancellationDecision, type CancellationRole } from "@/lib/service-cancellation"
import { Field, useData } from "../../common"
import { Button } from "../ui/button"
import { Card, CardContent, CardHeader } from "../ui/card"
import { Textarea } from "../ui/textarea"

/** Only a verified server capability enables this flow. Keys and draft bodies live in memory. */
export function ServiceCancellationCard({ bookingId, role: expectedRole, revision, onSaved, onAvailability }: {
  bookingId: string; role: CancellationRole; revision: string; onSaved: () => void | Promise<void>; onAvailability: (available: boolean | null) => void
}) {
  const { user, role } = useData()
  const identity = `${expectedRole}:${role}:${user?.id ?? "none"}:${bookingId}`
  const liveIdentity = useRef(identity)
  useLayoutEffect(() => { liveIdentity.current = identity }, [identity])
  const epoch = useRef(0)
  const [context, setContext] = useState<CancellationContext | null>(null)
  const [loading, setLoading] = useState(true)
  const [disabled, setDisabled] = useState(false)
  const [reload, setReload] = useState(0)
  const [open, setOpen] = useState(false)
  const [action, setAction] = useState<CancellationDecision["action"]>("cancel")
  const [reason, setReason] = useState("")
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const requestInput = useRef<CancellationRequest | null>(null)
  const decisionInput = useRef<CancellationDecision | null>(null)
  const mutex = useRef(false)
  const authorized = Boolean(user?.id && role === expectedRole)
  const readKey = JSON.stringify([identity, revision, reload, authorized])
  const [previousIdentity, setPreviousIdentity] = useState(identity), [previousRead, setPreviousRead] = useState(readKey)
  if (previousIdentity !== identity) { setPreviousIdentity(identity); setOpen(false); setReason(""); setConfirm(false); setPending(false); setBusy(false); setMessage(""); setError("") }
  if (previousRead !== readKey) { setPreviousRead(readKey); setLoading(authorized); setContext(null); setDisabled(false) }
  const invalidateEpoch = useCallback(() => { epoch.current++ }, [])
  useEffect(() => {
    epoch.current++; requestInput.current = null; decisionInput.current = null; mutex.current = false
    return invalidateEpoch
  }, [identity, invalidateEpoch])
  useEffect(() => {
    const controller = new AbortController(), generation = epoch.current
    onAvailability(null)
    if (!authorized) return () => controller.abort()
    void getCancellationContext(bookingId, expectedRole, controller.signal).then(next => {
      if (controller.signal.aborted || generation !== epoch.current || liveIdentity.current !== identity) return
      setContext(next); onAvailability(true)
      if (!decisionInput.current) setAction(next.pendingRequest ? "approve" : "cancel")
    }).catch((failure: unknown) => {
      if (controller.signal.aborted || generation !== epoch.current || liveIdentity.current !== identity) return
      if (isCancellationDisabled(failure)) { setDisabled(true); onAvailability(false) }
      else setError(failure instanceof Error ? failure.message : "Chưa thể kiểm tra điều kiện hủy. Vui lòng thử lại.")
    }).finally(() => { if (!controller.signal.aborted && generation === epoch.current) setLoading(false) })
    return () => controller.abort()
  }, [bookingId, expectedRole, identity, authorized, revision, reload, onAvailability])
  if (!user || role !== expectedRole || disabled) return null
  const validation = cancellationReasonError(reason)
  const allowed = Boolean(context && (expectedRole === "customer" ? context.canRequest : context.canDecide && (action === "reject" || context.canCancel)))
  const submit = async () => {
    if (mutex.current || !context || (!pending && (!confirm || validation || !allowed))) return
    const generation = epoch.current
    mutex.current = true; setBusy(true); setError("")
    try {
      setPending(true)
      let result
      if (expectedRole === "customer") {
        requestInput.current = cancellationRequestRetry(requestInput.current, context, reason, () => crypto.randomUUID())
        result = await sendCancellationRequest(bookingId, requestInput.current)
      } else {
        decisionInput.current = cancellationDecisionRetry(decisionInput.current, context, action, reason, () => crypto.randomUUID())
        result = await sendCancellationDecision(bookingId, decisionInput.current)
      }
      if (generation !== epoch.current || liveIdentity.current !== identity) return
      requestInput.current = null; decisionInput.current = null; setPending(false); setConfirm(false); setOpen(false)
      setMessage(result.kind === "REQUESTED" ? "Đã gửi yêu cầu hủy. Đơn giữ nguyên trạng thái trong khi chờ quản lý xét duyệt." : result.kind === "REJECTED" ? "Đã từ chối yêu cầu hủy. Lịch và đội thực hiện được giữ nguyên." : "Đã hủy đơn và dừng các phân công. Thao tác không thực hiện thanh toán hoặc hoàn tiền.")
      try { await onSaved() } catch { if (generation === epoch.current) setMessage("Thao tác đã được lưu. Chưa tải lại được dữ liệu; vui lòng tải lại đơn trước khi gửi thêm.") }
      if (generation === epoch.current) setReload(value => value + 1)
    } catch (failure: unknown) {
      if (generation !== epoch.current || liveIdentity.current !== identity) return
      if (!cancellationNeedsSameKey(failure)) { requestInput.current = null; decisionInput.current = null; setPending(false); setConfirm(false); setReload(value => value + 1) }
      setError(failure instanceof Error ? failure.message : "Chưa xác nhận được kết quả. Hãy thử lại cùng yêu cầu.")
    } finally { if (generation === epoch.current) { mutex.current = false; setBusy(false) } }
  }
  return <Card data-service-cancellation-card={expectedRole} className="min-w-0 rounded-2xl shadow-none ring-border">
    <CardHeader><h2 className="m-0 text-lg font-semibold">{expectedRole === "customer" ? "Yêu cầu hủy dịch vụ" : "Xử lý hủy dịch vụ"}</h2></CardHeader>
    <CardContent className="min-w-0 space-y-4" aria-busy={loading || busy}>
      {loading && <p role="status" className="m-0 text-sm text-muted-foreground">Đang kiểm tra điều kiện hủy...</p>}
      {error && <div role="alert" className="space-y-3"><p className="m-0 break-words text-sm text-destructive">{error}</p>{!pending && <Button type="button" variant="outline" disabled={busy || loading} onClick={() => setReload(v => v + 1)}>Tải lại điều kiện hủy</Button>}</div>}
      {message && <p role="status" className="m-0 break-words text-sm text-primary">{message}</p>}
      {context?.pendingRequest && <div className="min-w-0 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><p className="m-0 font-medium">Yêu cầu hủy đang chờ xét duyệt</p><p className="m-0 break-words whitespace-pre-wrap">{context.pendingRequest.reason}</p><p className="m-0">Chưa thay đổi trạng thái đơn. Nhân viên không bắt đầu công việc khi yêu cầu đang chờ xử lý.</p></div>}
      {context?.blockedReason && <p className="m-0 text-sm leading-6 text-muted-foreground">{cancellationBlockMessage(context.blockedReason)}</p>}
      {expectedRole === "admin" && context?.cancellationBlockedReason && <p className="m-0 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">{cancellationBlockMessage(context.cancellationBlockedReason)}</p>}
      {context && !open && (context.canRequest || context.canDecide && (context.pendingRequest || context.canCancel)) && <Button type="button" variant={expectedRole === "admin" ? "outline" : "default"} onClick={() => { setOpen(true); setConfirm(false); setError("") }}>{expectedRole === "customer" ? "Yêu cầu hủy" : context.pendingRequest ? "Xem xét yêu cầu hủy" : "Hủy đơn dịch vụ"}</Button>}
      {open && context && <div className="min-w-0 space-y-4 border-t border-border pt-4">
        <fieldset disabled={busy || pending} className="m-0 min-w-0 space-y-4 border-0 p-0">
          {expectedRole === "admin" && context.pendingRequest && <Field label="Quyết định"><select aria-label="Quyết định hủy" value={action} className="min-h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm" onChange={e => { setAction(e.target.value === "reject" ? "reject" : "approve"); setConfirm(false) }}><option value="approve" disabled={!context.canCancel}>Duyệt hủy đơn</option><option value="reject">Từ chối yêu cầu, giữ nguyên đơn</option></select></Field>}
          <Field label={expectedRole === "customer" ? "Lý do hủy" : "Lý do / phản hồi cho khách hàng"}><Textarea aria-label={expectedRole === "customer" ? "Lý do hủy dịch vụ" : "Phản hồi xử lý hủy"} rows={3} maxLength={1000} value={reason} onChange={e => { setReason(e.target.value); setConfirm(false) }} /></Field>
        </fieldset>
        {expectedRole === "customer" && <p className="m-0 text-sm text-muted-foreground">Yêu cầu cần được quản lý xét duyệt. Việc gửi yêu cầu chưa hủy đơn hoặc thực hiện hoàn tiền.</p>}
        {pending ? <p role="status" className="m-0 text-sm">Kết quả chưa xác nhận. Thử lại sẽ giữ nguyên nội dung và mã yêu cầu.</p> : validation && <p className="m-0 text-sm text-muted-foreground">{validation}</p>}
        {confirm && !pending && <p role="status" className="m-0 text-sm font-medium">{expectedRole === "customer" ? "Xác nhận gửi yêu cầu hủy tới quản lý?" : action === "reject" ? "Xác nhận từ chối yêu cầu và giữ nguyên lịch, đội thực hiện?" : "Xác nhận hủy đơn và dừng toàn bộ phân công? Không có thanh toán hoặc hoàn tiền qua thao tác này."}</p>}
        <div className="flex flex-wrap gap-3">
          {pending ? <Button type="button" disabled={busy || loading} onClick={() => void submit()}>{busy ? "Đang xử lý..." : "Thử lại cùng yêu cầu hủy"}</Button>
            : confirm ? <Button type="button" variant={expectedRole === "admin" && action !== "reject" ? "destructive" : "default"} disabled={busy || Boolean(validation) || !allowed} onClick={() => void submit()}>{expectedRole === "customer" ? "Xác nhận gửi yêu cầu" : action === "reject" ? "Xác nhận từ chối yêu cầu" : "Xác nhận hủy dịch vụ"}</Button>
              : <Button type="button" disabled={Boolean(validation) || !allowed} onClick={() => setConfirm(true)}>Kiểm tra yêu cầu hủy</Button>}
          <Button type="button" variant="outline" disabled={busy || pending} onClick={() => { setOpen(false); setConfirm(false); setError("") }}>Quay lại</Button>
        </div>
      </div>}
    </CardContent>
  </Card>
}
