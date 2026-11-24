import type { AdminStaffingInput } from "@/lib/admin-service-orders"
export type StaffingChoice = { id: string; branchId: string; available: boolean }
export function staffingDraftError(count: string, employeeIds: string[], reason: string, choices: StaffingChoice[], branchId: string | null): string | null {
  if (!/^(?:[1-9]|1[0-9]|20)$/.test(count)) return "Chọn số nhân viên bắt buộc từ 1 đến 20."
  if (employeeIds.length !== Number(count) || new Set(employeeIds).size !== employeeIds.length) return "Chọn đúng số nhân viên bắt buộc, không chọn trùng."
  if (!branchId || employeeIds.some(id => !choices.some(c => c.id === id && c.branchId === branchId && c.available))) return "Có nhân viên không khả dụng hoặc không thuộc chi nhánh của đơn."
  if (reason.trim().length < 3 || reason.trim().length > 1000) return "Nhập lý do từ 3 đến 1.000 ký tự."
  return null
}
/** Unknown outcomes must retry the exact same operation and payload; never invent a replacement key. */
export function staffingRetryInput(pending: AdminStaffingInput | null, count: string, employeeIds: string[], reason: string, operationId: () => string): AdminStaffingInput {
  return pending ?? { requiredStaffCount: Number(count), employeeIds: [...employeeIds], reason: reason.trim(), operationId: operationId() }
}