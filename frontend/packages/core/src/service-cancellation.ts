import { ApiError, apiRequest } from './api-client'

type BookingStatus = 'PENDING' | 'CONFIRMED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'
export type CancellationRole = 'customer' | 'admin'
export type CancellationContext = {
  version: 'SERVICE_CANCELLATION_V1'; enabled: true; bookingId: string; bookingStatus: BookingStatus; scheduledAt: string
  planId: string | null; requiredStaffCount: number | null; pendingRequest: { id: string; reason: string } | null
  canRequest: boolean; canDecide: boolean; canCancel: boolean; blockedReason: string | null; cancellationBlockedReason: string | null
}
export type CancellationRequest = { operationId: string; expectedScheduledAt: string; reason: string }
export type CancellationDecision = { operationId: string; action: 'cancel' | 'approve' | 'reject'; expectedStatus: BookingStatus; expectedPlanId: string | null; requestId: string | null; reason: string }
export type CancellationReceipt = { version: 'SERVICE_CANCELLATION_V1'; bookingId: string; operationId: string; kind: 'REQUESTED' | 'CANCELLED' | 'REJECTED'; requestId: string | null; bookingStatus: BookingStatus; cancelledAssignmentIds?: string[]; staffingPlanId?: string | null }
const object = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const id = (v: unknown): v is string => typeof v === 'string' && /^[1-9]\d{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v)
const requestId = (v: unknown): v is string => uuid(v) || typeof v === 'string' && /^legacy:[1-9]\d{0,18}$/.test(v)
const statuses: unknown[] = ['PENDING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']
const reasons: unknown[] = [null, 'CANCELLATION_NOT_ALLOWED', 'STAFFING_POLICY_REQUIRED', 'STAFFING_POLICY_INVALID', 'STAFFING_ACK_PENDING', 'CANCELLATION_PAYMENT_POLICY_REQUIRED', 'CANCELLATION_BENEFIT_POLICY_REQUIRED']
const invalid = (): never => { throw new ApiError('Chưa xác minh được phản hồi xử lý hủy. Vui lòng thử lại.', 502, 'INVALID_CANCELLATION_RESPONSE') }
const scopedId = (bookingId: string) => { if (!id(bookingId)) throw new ApiError('Mã đơn không hợp lệ.', 400, 'INVALID_INPUT'); return bookingId }
const utc = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().replace('.000Z', 'Z') === v.replace('.000Z', 'Z')
export const cancellationReasonError = (reason: string) => reason.trim().length < 3 || reason.length > 1000 ? 'Lý do cần từ 3 đến 1.000 ký tự.' : null
export function parseCancellationContext(value: unknown, bookingId: string, role: CancellationRole): CancellationContext {
  if (!object(value) || value.version !== 'SERVICE_CANCELLATION_V1' || value.enabled !== true || value.bookingId !== scopedId(bookingId)
    || !statuses.includes(value.bookingStatus) || !utc(value.scheduledAt) || !(value.planId === null || uuid(value.planId))
    || !(value.requiredStaffCount === null || Number.isSafeInteger(value.requiredStaffCount) && Number(value.requiredStaffCount) >= 1 && Number(value.requiredStaffCount) <= 20)
    || !['canRequest', 'canDecide', 'canCancel'].every(k => typeof value[k] === 'boolean')
    || !reasons.includes(value.blockedReason) || !reasons.includes(value.cancellationBlockedReason)) return invalid()
  const pending = value.pendingRequest
  if (pending !== null && (!object(pending) || !requestId(pending.id) || typeof pending.reason !== 'string' || cancellationReasonError(pending.reason))) return invalid()
  if (role === 'customer' && (value.canDecide || value.canCancel || value.planId !== null) || role === 'admin' && value.canRequest
    || value.canRequest && pending !== null || value.canCancel && (!value.canDecide || value.cancellationBlockedReason !== null)
    || value.blockedReason !== null && (value.canRequest || value.canDecide || value.canCancel)) return invalid()
  return { version: value.version, enabled: true, bookingId, bookingStatus: value.bookingStatus as BookingStatus, scheduledAt: value.scheduledAt,
    planId: value.planId as string | null, requiredStaffCount: value.requiredStaffCount as number | null,
    pendingRequest: pending === null ? null : { id: (pending as { id: string }).id, reason: (pending as { reason: string }).reason },
    canRequest: value.canRequest as boolean, canDecide: value.canDecide as boolean, canCancel: value.canCancel as boolean,
    blockedReason: value.blockedReason as string | null, cancellationBlockedReason: value.cancellationBlockedReason as string | null }
}
export function parseCancellationReceipt(value: unknown, bookingId: string, input: CancellationRequest | CancellationDecision): CancellationReceipt {
  if (!object(value) || value.version !== 'SERVICE_CANCELLATION_V1' || value.bookingId !== scopedId(bookingId) || value.operationId !== input.operationId || !statuses.includes(value.bookingStatus)) return invalid()
  if (!('action' in input)) {
    if (value.kind !== 'REQUESTED' || value.requestId !== input.operationId || !['PENDING', 'CONFIRMED'].includes(String(value.bookingStatus))) return invalid()
    return { version: value.version, bookingId, operationId: input.operationId, kind: 'REQUESTED', requestId: input.operationId, bookingStatus: value.bookingStatus as BookingStatus }
  }
  const rejected = input.action === 'reject', assignments = value.cancelledAssignmentIds
  if (value.kind !== (rejected ? 'REJECTED' : 'CANCELLED') || value.requestId !== input.requestId || value.staffingPlanId !== input.expectedPlanId
    || value.bookingStatus !== (rejected ? input.expectedStatus : 'CANCELLED') || !Array.isArray(assignments) || assignments.length > 20 || !assignments.every(id) || new Set(assignments).size !== assignments.length || rejected && assignments.length !== 0) return invalid()
  return { version: value.version, bookingId, operationId: input.operationId, kind: value.kind as 'CANCELLED' | 'REJECTED', requestId: input.requestId, bookingStatus: value.bookingStatus as BookingStatus,
    cancelledAssignmentIds: [...assignments], staffingPlanId: input.expectedPlanId }
}
const prefix = (role: CancellationRole) => role === 'admin' ? '/admin/orders/' : '/orders/'
export async function getCancellationContext(bookingId: string, role: CancellationRole, signal?: AbortSignal) {
  return parseCancellationContext(await apiRequest(`${prefix(role)}${scopedId(bookingId)}/cancellation`, { signal }), bookingId, role)
}
export async function sendCancellationRequest(bookingId: string, input: CancellationRequest) {
  const body = { operationId: input.operationId, expectedScheduledAt: input.expectedScheduledAt, reason: input.reason }
  return parseCancellationReceipt(await apiRequest(`/orders/${scopedId(bookingId)}/cancellations`, { method: 'POST', body: JSON.stringify(body) }), bookingId, body)
}
export async function sendCancellationDecision(bookingId: string, input: CancellationDecision) {
  const body = { operationId: input.operationId, action: input.action, expectedStatus: input.expectedStatus, expectedPlanId: input.expectedPlanId, requestId: input.requestId, reason: input.reason }
  return parseCancellationReceipt(await apiRequest(`/admin/orders/${scopedId(bookingId)}/cancellation-decisions`, { method: 'POST', body: JSON.stringify(body) }), bookingId, body)
}
export function cancellationRequestRetry(previous: CancellationRequest | null, context: CancellationContext, reason: string, nextId: () => string): CancellationRequest {
  return previous || Object.freeze({ operationId: nextId(), expectedScheduledAt: context.scheduledAt, reason: reason.trim() })
}
export function cancellationDecisionRetry(previous: CancellationDecision | null, context: CancellationContext, action: CancellationDecision['action'], reason: string, nextId: () => string): CancellationDecision {
  return previous || Object.freeze({ operationId: nextId(), action, expectedStatus: context.bookingStatus, expectedPlanId: context.planId, requestId: context.pendingRequest?.id ?? null, reason: reason.trim() })
}
export const isCancellationDisabled = (error: unknown) => error instanceof ApiError && error.status === 503 && error.code === 'SERVICE_CANCELLATION_DISABLED'
export const cancellationNeedsSameKey = (error: unknown) => !(error instanceof ApiError) || error.status === 0 || error.status >= 500 || error.status === 409 && ['CANCELLATION_CONCURRENT_CHANGE', 'STAFFING_ACK_PENDING'].includes(error.code)
export function cancellationBlockMessage(code: string | null) {
  if (code === 'CANCELLATION_PAYMENT_POLICY_REQUIRED') return 'Đơn có giao dịch cần quy trình thanh toán hoặc hoàn tiền riêng. Chưa thể duyệt hủy tại đây.'
  if (code === 'CANCELLATION_BENEFIT_POLICY_REQUIRED') return 'Đơn có voucher hoặc quyền gói cần được xem xét riêng trước khi hủy.'
  if (code === 'STAFFING_ACK_PENDING') return 'Còn thao tác nhân viên đang đối soát. Hãy tải lại sau khi đối soát hoàn tất.'
  if (code === 'STAFFING_POLICY_REQUIRED' || code === 'STAFFING_POLICY_INVALID') return 'Cần xác minh đội thực hiện trước khi xử lý hủy.'
  return 'Không thể hủy tại đây khi công việc đã bắt đầu, hoàn thành hoặc đã hủy. Vui lòng liên hệ hỗ trợ nếu cần.'
}
