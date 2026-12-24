import type { AdminStaffingInput } from "@/lib/admin-service-orders"
export type StaffingChoice = { id: string; branchId: string; available: boolean }
export function staffingDraftError(count: string, employeeIds: string[], reason: string, choices: StaffingChoice[], branchId: string | null, minimum = 1): string | null {
  if (!/^(?:[1-9]|1[0-9]|20)$/.test(count) || Number(count) < minimum) return `Dịch vụ yêu cầu tối thiểu ${minimum} nhân viên.`
  if (employeeIds.length !== Number(count) || new Set(employeeIds).size !== employeeIds.length) return "Chọn đúng số nhân viên bắt buộc, không chọn trùng."
  if (!branchId || employeeIds.some(id => !choices.some(c => c.id === id && c.branchId === branchId && c.available))) return "Có nhân viên không khả dụng hoặc không thuộc chi nhánh của đơn."
  if (reason.trim().length < 3 || reason.trim().length > 1000) return "Nhập lý do từ 3 đến 1.000 ký tự."
  return null
}
/** Unknown outcomes must retry the exact same operation and payload; never invent a replacement key. */
export function staffingRetryInput(pending: AdminStaffingInput | null, count: string, employeeIds: string[], reason: string, operationId: () => string): AdminStaffingInput {
  return pending ?? { requiredStaffCount: Number(count), employeeIds: [...employeeIds], reason: reason.trim(), operationId: operationId() }
}
export function replacementDraftError(assignmentId: string, employeeId: string, reason: string, plan: import("@/lib/admin-service-orders").AdminStaffingPlan, choices: StaffingChoice[], branchId: string | null): string | null {
  if (!plan.snapshot || !plan.snapshot.assignmentIds.includes(assignmentId)) return "Chọn nhân viên cần thay trong đội đã chốt."
  if (plan.snapshot.employeeIds.includes(employeeId) || !choices.some(c => c.id === employeeId && c.branchId === branchId && c.available)) return "Chọn nhân viên thay thế khả dụng, cùng chi nhánh và chưa thuộc đội."
  if (reason.trim().length < 3 || reason.length > 1000) return "Nhập lý do từ 3 đến 1.000 ký tự."
  return null
}
export function replacementRetryInput(pending: import("@/lib/admin-service-orders").AdminStaffingReplacementInput | null, expectedPlanId: string, assignmentId: string, replacementEmployeeId: string, reason: string, operationId: () => string): import("@/lib/admin-service-orders").AdminStaffingReplacementInput {
  return pending ?? { expectedPlanId, assignmentId, replacementEmployeeId, reason: reason.trim(), operationId: operationId() }
}

export function vietnamScheduleValue(iso: string): string {
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return ""
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date).map(part => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}
export function scheduleValueToUtc(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null
  const date = new Date(value + ":00+07:00")
  return Number.isFinite(date.getTime()) && vietnamScheduleValue(date.toISOString()) === value ? date.toISOString() : null
}
export function rescheduleDraftError(value: string, reason: string, currentIso: string, now = Date.now()): string | null {
  const utc = scheduleValueToUtc(value)
  if (!utc || Date.parse(utc) <= now || Date.parse(utc) >= Date.parse("2038-01-19T03:14:07Z")) return "Chọn ngày giờ tương lai hợp lệ."
  if (Date.parse(utc) === Date.parse(currentIso)) return "Lịch mới trùng lịch hiện tại."
  const minutes = Number(value.slice(11, 13)) * 60 + Number(value.slice(14, 16))
  if (minutes % 30 !== 0 || !((minutes >= 420 && minutes <= 630) || (minutes >= 780 && minutes <= 960))) return "Chọn 07:00–10:30 hoặc 13:00–16:00, mỗi 30 phút (giờ Việt Nam)."
  if (reason.trim().length < 3 || reason.length > 1000) return "Nhập lý do từ 3 đến 1.000 ký tự."
  return null
}
export function rescheduleRetryInput(pending: import("@/lib/admin-service-orders").AdminStaffingRescheduleInput | null, expectedPlanId: string, scheduledAt: string, reason: string, operationId: () => string): import("@/lib/admin-service-orders").AdminStaffingRescheduleInput {
  return pending ?? { expectedPlanId, scheduledAt, reason: reason.trim(), operationId: operationId() }
}
