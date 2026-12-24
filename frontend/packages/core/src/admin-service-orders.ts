import { apiRequest } from "./api-client"
import type { Order } from "./types"

export type AdminServiceOrder = Omit<Order, "durationMinutes"> & {
  branchId: string | null
  branchName?: string | null
  capabilities?: { dispatch: boolean }
  decisionState: string
  decisionSource: string
  decisionReason?: string
  durationMinutes: number | null
  assignment?: { employeeId: string; employeeName: string; status: string }
  assignments?: { id: string; employeeId: string; employeeName: string; status: string; assignedAt: string }[]
  decisionHistory?: {
    actorType: string; actorId: string | null; action: string; previousStatus: string | null
    nextStatus: string; previousDecision: string | null; nextDecision: string; reason: string
    details: Record<string, unknown>; createdAt: string
  }[]
}

export type AdminServiceOrderPage = { items: AdminServiceOrder[]; total: number; page: number; limit: number }
export type AdminServiceOrderOptions = {
  branches: { id: string; name: string }[]
  employees: { id: string; branchId: string; name: string; available: boolean }[]
}
type AdminBookingActionFields =
  | { action: "assign" | "confirm"; reason: string; branchId: string; employeeId: string; scheduledAt?: string; durationMinutes?: number }
  | { action: "set-branch"; reason: string; branchId: string }
  | { action: "needs-dispatch" | "needs-admin" | "reject" | "cancel"; reason: string }
  | { action: "resolve-cancellation"; reason: string; approve: boolean }
  | { action: "reschedule"; reason: string; scheduledAt: string; durationMinutes?: number }
  | { action: "update"; reason: string; address?: string; phone?: string; specialRequest?: string }

export type AdminBookingAction = AdminBookingActionFields & { operationId?: string; expectedStatus?: Order["status"] }

export async function listAdminServiceOrders(filters: {
  status?: string
  decisionState?: string
  branchId?: string
  from?: string
  to?: string
  reason?: string
  signal?: AbortSignal
} = {}): Promise<AdminServiceOrder[]> {
  const items: AdminServiceOrder[] = []
  for (let page = 1; page <= 10000; page++) {
    const query = new URLSearchParams({ page: String(page), limit: "100" })
    for (const [key, value] of Object.entries(filters)) {
      if (key !== "signal" && typeof value === "string" && value) query.set(key, value)
    }
    const result = await apiRequest<AdminServiceOrderPage>(`/admin/orders?${query}`, { signal: filters.signal })
    if (!result || !Array.isArray(result.items) || !Number.isInteger(result.total) || result.page !== page) {
      throw new Error("Danh sách đơn dịch vụ quản trị trả dữ liệu không hợp lệ.")
    }
    items.push(...result.items)
    if (items.length >= result.total) return items
    if (!result.items.length) throw new Error("Danh sách đơn dịch vụ quản trị chưa đầy đủ.")
  }
  throw new Error("Danh sách đơn dịch vụ vượt giới hạn tải.")
}

export function getAdminServiceOrder(id: string, signal?: AbortSignal) {
  return apiRequest<AdminServiceOrder>(`/admin/orders/${encodeURIComponent(id)}`, { signal })
}

export function getAdminServiceOrderOptions(
  id: string,
  signal?: AbortSignal,
  schedule?: { scheduledAt?: string; durationMinutes?: number },
) {
  const query = new URLSearchParams()
  if (schedule?.scheduledAt) query.set("scheduledAt", schedule.scheduledAt)
  if (schedule?.durationMinutes !== undefined) query.set("durationMinutes", String(schedule.durationMinutes))
  const queryString = query.toString()
  const suffix = queryString ? `?${queryString}` : ""
  return apiRequest<AdminServiceOrderOptions>(`/admin/orders/${encodeURIComponent(id)}/options${suffix}`, { signal })
}

export function decideAdminServiceOrder(id: string, action: AdminBookingAction) {
  return apiRequest<AdminServiceOrder>(`/admin/orders/${encodeURIComponent(id)}/decisions`, {
    method: "POST",
    body: JSON.stringify(action),
  })
}

export type AdminStaffingInput = { requiredStaffCount: number; employeeIds: string[]; operationId: string; reason: string }
export type AdminStaffingPlan = { bookingId: string; requiredStaffCount: number | null; minimumStaffCount: number; capabilities?: { reschedule: boolean }; snapshot: null | { version: "STAFFING_V1"; planId: string; requiredStaffCount: number; employeeIds: string[]; assignmentIds: string[] } }

export function parseAdminStaffingPlan(value: unknown, bookingId: string): AdminStaffingPlan {
  const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v)
  const id = (v: unknown): v is string => typeof v === "string" && /^[1-9]\d{0,18}$/.test(v) && BigInt(v) <= BigInt('9223372036854775807')
  const invalid = (): never => { throw new Error("Chưa thể xác minh kế hoạch phân công. Vui lòng tải lại.") }
  if (!object(value) || value.bookingId !== bookingId) return invalid()
  if (value.capabilities !== undefined && (!object(value.capabilities) || typeof value.capabilities.reschedule !== "boolean")) return invalid()
  const capabilities = value.capabilities === undefined ? {} : { capabilities: { reschedule: (value.capabilities as { reschedule: boolean }).reschedule } }
  const minimumStaffCount=value.minimumStaffCount===undefined?1:value.minimumStaffCount
  if (!Number.isSafeInteger(minimumStaffCount)||typeof minimumStaffCount!=="number"||minimumStaffCount<1||minimumStaffCount>20) return invalid()
  if (value.snapshot === null && (value.requiredStaffCount === null || Number.isSafeInteger(value.requiredStaffCount)&&typeof value.requiredStaffCount==="number"&&value.requiredStaffCount>=1&&value.requiredStaffCount<=20)) return { bookingId, requiredStaffCount: value.requiredStaffCount as number|null, minimumStaffCount, snapshot: null, ...capabilities }
  const s = value.snapshot, count = value.requiredStaffCount
  if (!Number.isSafeInteger(count) || typeof count !== "number" || count < 1 || count > 20 || !object(s)
    || s.version !== "STAFFING_V1" || s.requiredStaffCount !== count || typeof s.planId !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(s.planId)
    || !Array.isArray(s.employeeIds) || !Array.isArray(s.assignmentIds) || s.employeeIds.length !== count || s.assignmentIds.length !== count
    || !s.employeeIds.every(id) || !s.assignmentIds.every(id) || new Set(s.employeeIds).size !== count || new Set(s.assignmentIds).size !== count) return invalid()
  if(count<minimumStaffCount)return invalid()
  return { bookingId, requiredStaffCount: count, minimumStaffCount, ...capabilities, snapshot: { version: "STAFFING_V1", planId: s.planId, requiredStaffCount: count, employeeIds: [...s.employeeIds], assignmentIds: [...s.assignmentIds] } }
}
export async function getAdminStaffingPlan(id: string, signal?: AbortSignal) {
  return parseAdminStaffingPlan(await apiRequest<unknown>(`/admin/orders/${encodeURIComponent(id)}/staffing`, { signal }), id)
}
export async function putAdminStaffingPlan(id: string, input: AdminStaffingInput) {
  return parseAdminStaffingPlan(await apiRequest<unknown>(`/admin/orders/${encodeURIComponent(id)}/staffing`, { method: "PUT", body: JSON.stringify(input) }), id)
}
export type AdminStaffingReplacementInput = { expectedPlanId: string; assignmentId: string; replacementEmployeeId: string; operationId: string; reason: string }
export async function replaceAdminStaffingWorker(id: string, input: AdminStaffingReplacementInput) {
  return parseAdminStaffingPlan(await apiRequest<unknown>(`/admin/orders/${encodeURIComponent(id)}/staffing/replacements`, { method: "POST", body: JSON.stringify(input) }), id)
}

export type AdminStaffingRescheduleInput = { expectedPlanId: string; scheduledAt: string; operationId: string; reason: string }
export async function rescheduleAdminStaffing(id: string, input: AdminStaffingRescheduleInput) {
  return parseAdminStaffingPlan(await apiRequest<unknown>(`/admin/orders/${encodeURIComponent(id)}/staffing/reschedule`, { method: "POST", body: JSON.stringify(input) }), id)
}
