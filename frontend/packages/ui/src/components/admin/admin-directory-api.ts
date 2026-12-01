import { ApiError, apiRequest } from '@cleanhome/core'

export type DirectoryKind = 'accounts' | 'services' | 'reviews'
export interface DirectoryFilters { q: string; sort: string; page: number; role?: string; status?: string; categoryId?: string; rating?: string; bookingId?: string; employeeId?: string; moderation?: string }
export interface AdminAccountRecord { id: string; code: string; name: string; phone: string; email: string; role: 'customer' | 'staff'; status: 'active' | 'locked'; createdAt: string }
export interface AdminServiceRecord { id: string; name: string; category: string; categoryName: string; categoryActive: boolean; status: 'active' | 'inactive'; price: number; unit: string; minutesPerUnit: number; description: string; pricingModeKnown: boolean; minimumQuantityKnown: boolean }
export interface AdminReviewRecord { id: string; bookingId: string; employeeId: string; rating: number; comment: string; createdAt: string; moderationState?: 'PENDING'|'APPROVED'|'REJECTED'|null; legacyUnmoderated?: boolean }
export type DirectoryRecord = AdminAccountRecord | AdminServiceRecord | AdminReviewRecord
export interface DirectoryPage { items: DirectoryRecord[]; total: number; page: number; limit: number; capabilities: { write: false; moderation: false; moderationReadable?: boolean } }
const positiveId = (v: unknown): v is string => typeof v === 'string' && /^[1-9]\d{0,18}$/.test(v)
const string = (v: unknown): v is string => typeof v === 'string'
const date = (v: unknown) => string(v) && Number.isFinite(Date.parse(v))
function record(kind: DirectoryKind, row: unknown): row is DirectoryRecord {
  if (!row || typeof row !== 'object') return false
  const r = row as Record<string, unknown>
  if (!positiveId(r.id)) return false
  if (kind === 'accounts') return [r.code, r.name, r.phone, r.email].every(string) && ['customer','staff'].includes(String(r.role)) && ['active','locked'].includes(String(r.status)) && date(r.createdAt)
  if (kind === 'services') return [r.name,r.categoryName,r.unit,r.description].every(string) && positiveId(r.category) && typeof r.categoryActive === 'boolean' && ['active','inactive'].includes(String(r.status)) && typeof r.price === 'number' && Number.isFinite(r.price) && r.price >= 0 && Number.isInteger(r.minutesPerUnit) && Number(r.minutesPerUnit) > 0 && typeof r.pricingModeKnown === 'boolean' && typeof r.minimumQuantityKnown === 'boolean'
  return positiveId(r.bookingId) && positiveId(r.employeeId) && Number.isInteger(r.rating) && Number(r.rating) >= 1 && Number(r.rating) <= 5 && string(r.comment) && date(r.createdAt) && (r.moderationState==null||['PENDING','APPROVED','REJECTED'].includes(String(r.moderationState))) && (r.legacyUnmoderated===undefined||typeof r.legacyUnmoderated==='boolean')
}
/** Uses the existing HttpOnly session client. No local store or demo fallback. */
export async function listAdminDirectory(kind: DirectoryKind, filters: DirectoryFilters, signal?: AbortSignal): Promise<DirectoryPage> {
  const query = new URLSearchParams({ page: String(filters.page), limit: '8', sort: filters.sort })
  const keys = kind === 'accounts' ? ['q','role','status'] as const : kind === 'services' ? ['q','status','categoryId'] as const : ['q','rating','bookingId','employeeId','moderation'] as const
  for (const key of keys) { const value = filters[key]; if (value) query.set(key, value) }
  const result = await apiRequest<DirectoryPage>(`/admin/${kind}?${query}`, { signal })
  if (!result || !Array.isArray(result.items) || result.page !== filters.page || result.limit !== 8 || !Number.isSafeInteger(result.total) || result.total < result.items.length || result.items.length > result.limit || result.items.some(row => !record(kind,row)) || new Set(result.items.map(row => row.id)).size !== result.items.length || result.capabilities?.write !== false || result.capabilities?.moderation !== false) throw new ApiError('Dữ liệu quản trị trả về chưa hợp lệ. Vui lòng tải lại.',502,'INVALID_ADMIN_DIRECTORY')
  return result
}
