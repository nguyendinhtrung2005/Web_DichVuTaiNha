import { apiRequest } from "@cleanhome/core"
import { parseCalendarBooking, validCalendarDay, vietnamCalendarDay, type CalendarBooking } from "./admin-calendar-model"

const PAGE_SIZE = 100, MAX_BOOKINGS = 500
function invalid(): never { throw new Error("Lịch thay đổi hoặc trả về dữ liệu chưa đầy đủ. Vui lòng tải lại.") }
const entity = (value: unknown): value is string => typeof value === "string" && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n
function aborted(signal?: AbortSignal) { signal?.throwIfAborted() }
/** The existing Admin from/to contract filters booking start dates in Vietnam time. GET only. */
export async function loadAdminCalendar(from: string, to: string, status: string, signal?: AbortSignal): Promise<CalendarBooking[]> {
  if (!validCalendarDay(from) || !validCalendarDay(to) || from > to || !["", "pending", "confirmed", "in_progress", "completed", "cancelled"].includes(status)) throw new Error("Bộ lọc lịch không hợp lệ.")
  const ids: string[] = [], seen = new Set<string>(); let expectedTotal: number | undefined
  for (let page = 1; ; page++) {
    aborted(signal)
    const query = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE), from, to }); if (status) query.set("status", status)
    const result = await apiRequest<{ items: { id: string }[]; page: number; limit: number; total: number }>(`/admin/orders?${query}`, { signal })
    if (!result || !Array.isArray(result.items) || result.page !== page || result.limit !== PAGE_SIZE || !Number.isSafeInteger(result.total) || result.total < 0 || result.items.length > PAGE_SIZE) return invalid()
    if (result.total > MAX_BOOKINGS) throw new Error("Khoảng lịch có quá nhiều đơn. Hãy chọn chế độ ngày hoặc khoảng ngắn hơn.")
    if (expectedTotal !== undefined && result.total !== expectedTotal) return invalid()
    expectedTotal = result.total
    for (const row of result.items) { if (!row || !entity(row.id) || seen.has(row.id)) return invalid(); seen.add(row.id); ids.push(row.id) }
    if (ids.length > expectedTotal) return invalid()
    if (ids.length === expectedTotal) break
    if (result.items.length !== PAGE_SIZE) return invalid()
  }
  const orders: CalendarBooking[] = new Array(ids.length); let cursor = 0, stopped = false
  async function worker() {
    try { while (!stopped && cursor < ids.length) {
      aborted(signal); const index = cursor++, id = ids[index]
      const response = await apiRequest<unknown>(`/admin/orders/${encodeURIComponent(id)}`, { signal }); aborted(signal)
      const order = parseCalendarBooking(response, id), day = vietnamCalendarDay(order.scheduledAt)
      // A concurrent reschedule/status change needs a fresh list, never stale placement.
      if (day < from || day > to || (status && order.status !== status)) return invalid()
      orders[index] = order
    } } catch (error) { stopped = true; throw error }
  }
  await Promise.all(Array.from({ length: Math.min(2, ids.length) }, worker)); aborted(signal)
  return orders.sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt) || a.id.localeCompare(b.id, "en", { numeric: true }))
}
