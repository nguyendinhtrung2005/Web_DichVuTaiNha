import type { OrderStatus } from "@/lib/types"

export type CalendarView = "day" | "week" | "month" | "list"
export type CalendarAssignment = { id: string; employeeId: string; employeeName: string; status: "ASSIGNED" | "ACCEPTED" | "IN_PROGRESS" | "DONE" | "CANCELLED" }
export type CalendarBooking = { id: string; code: string; status: OrderStatus; scheduledAt: string; durationMinutes: number | null; serviceName: string; address: string; branchName: string | null; assignments: CalendarAssignment[] }
const dayPattern = /^\d{4}-\d{2}-\d{2}$/
export function validCalendarDay(day: string): boolean {
  if (!dayPattern.test(day)) return false
  const date = new Date(`${day}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day
}
export function vietnamCalendarDay(value: string | Date | number = Date.now()): string {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value)
  if (!Number.isFinite(date.getTime())) throw new Error("Lịch thực hiện không hợp lệ.")
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date)
  const get = (name: string) => parts.find(part => part.type === name)!.value
  return `${get("year")}-${get("month")}-${get("day")}`
}
export function calendarDayOffset(day: string, offset: number): string {
  if (!validCalendarDay(day) || !Number.isSafeInteger(offset)) throw new Error("Ngày xem lịch không hợp lệ.")
  const date = new Date(`${day}T00:00:00.000Z`); date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}
export function calendarWindow(anchor: string, view: CalendarView): { from: string; to: string; days: string[] } {
  if (!validCalendarDay(anchor) || !["day", "week", "month", "list"].includes(view)) throw new Error("Ngày xem lịch không hợp lệ.")
  const date = new Date(`${anchor}T00:00:00.000Z`)
  let from = anchor, count = 1
  if (view === "month") { from = `${anchor.slice(0, 7)}-01`; const end = new Date(`${from}T00:00:00.000Z`); end.setUTCMonth(end.getUTCMonth() + 1); end.setUTCDate(0); count = end.getUTCDate() }
  else if (view !== "day") { from = calendarDayOffset(anchor, -((date.getUTCDay() + 6) % 7)); count = 7 }
  const days = Array.from({ length: count }, (_, index) => calendarDayOffset(from, index))
  return { from, to: days[days.length - 1], days }
}
export function moveCalendarAnchor(anchor: string, view: CalendarView, direction: -1 | 1): string {
  if (view !== "month") return calendarDayOffset(anchor, direction * (view === "day" ? 1 : 7))
  if (!validCalendarDay(anchor)) throw new Error("Ngày xem lịch không hợp lệ.")
  const date = new Date(`${anchor.slice(0, 7)}-01T00:00:00.000Z`); date.setUTCMonth(date.getUTCMonth() + direction)
  return date.toISOString().slice(0, 10)
}
const bookingStatuses = ["pending", "confirmed", "in_progress", "completed", "cancelled"]
const assignmentStatuses = ["ASSIGNED", "ACCEPTED", "IN_PROGRESS", "DONE", "CANCELLED"]
const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value)
const entity = (value: unknown): value is string => typeof value === "string" && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n
const text = (value: unknown, limit: number): value is string => typeof value === "string" && Boolean(value.trim()) && value.length <= limit && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
function validInstant(value: unknown): value is string {
  if (typeof value !== "string") return false
  const parts = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-](\d{2}):(\d{2}))$/.exec(value)
  return Boolean(parts && validCalendarDay(parts[1]) && Number(parts[2]) <= 23 && Number(parts[3]) <= 59 && Number(parts[4]) <= 59 && (parts[5] === "Z" || (Number(parts[6]) <= 23 && Number(parts[7]) <= 59)) && Number.isFinite(Date.parse(value)))
}
function invalid(): never { throw new Error("Chưa thể xác minh dữ liệu lịch hoặc đội thực hiện. Vui lòng tải lại.") }
export function parseCalendarBooking(value: unknown, expectedId: string): CalendarBooking {
  if (!object(value) || !entity(value.id) || value.id !== expectedId || !text(value.code, 100) || !bookingStatuses.includes(value.status as string)
    || !validInstant(value.scheduledAt)
    || (value.durationMinutes !== null && (typeof value.durationMinutes !== "number" || !Number.isSafeInteger(value.durationMinutes) || value.durationMinutes <= 0 || value.durationMinutes > 2147483647))
    || !text(value.serviceName, 1000) || !object(value.contact) || !text(value.contact.address, 8000)
    || (value.branchName !== null && value.branchName !== undefined && !text(value.branchName, 200))
    || !Array.isArray(value.assignments) || value.assignments.length > 500) return invalid()
  const ids = new Set<string>(), employees = new Set<string>(), assignments: CalendarAssignment[] = []
  for (const item of value.assignments) {
    if (!object(item) || !entity(item.id) || !entity(item.employeeId) || !text(item.employeeName, 200) || !assignmentStatuses.includes(item.status as string) || ids.has(item.id)) return invalid()
    ids.add(item.id)
    if (item.status !== "CANCELLED") { if (employees.has(item.employeeId)) return invalid(); employees.add(item.employeeId) }
    assignments.push({ id: item.id, employeeId: item.employeeId, employeeName: item.employeeName, status: item.status as CalendarAssignment["status"] })
  }
  return { id: value.id, code: value.code, status: value.status as OrderStatus, scheduledAt: new Date(value.scheduledAt).toISOString(), durationMinutes: value.durationMinutes as number | null,
    serviceName: value.serviceName, address: value.contact.address, branchName: typeof value.branchName === "string" ? value.branchName : null, assignments }
}
export function currentCalendarAssignments(order: CalendarBooking) { return order.assignments.filter(item => item.status !== "CANCELLED") }
export function calendarEmployees(orders: CalendarBooking[]) {
  const employees = new Map<string, string>()
  for (const order of orders) for (const item of currentCalendarAssignments(order)) {
    const name = employees.get(item.employeeId)
    if (name && name !== item.employeeName) throw new Error("Tên nhân viên thay đổi trong lúc tải lịch. Vui lòng tải lại.")
    employees.set(item.employeeId, item.employeeName)
  }
  return [...employees].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "vi"))
}
export function calendarConflicts(orders: CalendarBooking[]): Map<string, string[]> {
  const conflicts = new Map<string, string[]>()
  const active = (order: CalendarBooking) => !["cancelled", "completed"].includes(order.status)
  const employees = (order: CalendarBooking) => currentCalendarAssignments(order).filter(item => item.status !== "DONE").map(item => item.employeeId)
  for (let i = 0; i < orders.length; i++) for (let j = i + 1; j < orders.length; j++) {
    const a = orders[i], b = orders[j]
    if (!active(a) || !active(b) || a.durationMinutes === null || b.durationMinutes === null) continue
    const startA = Date.parse(a.scheduledAt), startB = Date.parse(b.scheduledAt)
    if (startA < startB + b.durationMinutes * 60000 && startB < startA + a.durationMinutes * 60000 && employees(a).some(id => employees(b).includes(id))) {
      conflicts.set(a.id, [...(conflicts.get(a.id) || []), b.code]); conflicts.set(b.id, [...(conflicts.get(b.id) || []), a.code])
    }
  }
  return conflicts
}
export function calendarTimeRange(order: CalendarBooking): string {
  const start = new Date(order.scheduledAt), format = (date: Date) => date.toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hour12: false })
  if (order.durationMinutes === null) return format(start)
  const end = new Date(start.getTime() + order.durationMinutes * 60000)
  return `${format(start)} – ${format(end)}${vietnamCalendarDay(start) !== vietnamCalendarDay(end) ? ` (${vietnamCalendarDay(end)})` : ""}`
}
