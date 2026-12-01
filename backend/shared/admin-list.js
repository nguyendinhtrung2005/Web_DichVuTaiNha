import { enumValue, id, invalid, pagination, text } from './validation.js';

const specifications = {
  accounts: { filters: { role: ['customer', 'staff'], status: ['active', 'locked'] }, sorts: ['created-desc', 'created-asc', 'name-asc', 'name-desc'] },
  services: { filters: { status: ['active', 'inactive'], categoryId: 'id' }, sorts: ['name-asc', 'name-desc', 'price-asc', 'price-desc'] },
  reviews: { filters: { moderation: ['PENDING','APPROVED','REJECTED'], rating: ['1', '2', '3', '4', '5'], bookingId: 'id', employeeId: 'id' }, sorts: ['created-desc', 'created-asc', 'rating-desc', 'rating-asc'] },
};

/** Read-only Admin contract. Reject ambiguous/unsupported queries before any SQL. */
export function adminListFilters(url, kind) {
  const spec = specifications[kind];
  if (!spec) throw new TypeError('Unsupported Admin directory.');
  const allowed = new Set(['page', 'limit', 'q', 'sort', ...Object.keys(spec.filters)]);
  for (const key of url.searchParams.keys()) {
    if (!allowed.has(key) || url.searchParams.getAll(key).length !== 1) throw invalid(key, 'Bộ lọc không được hỗ trợ hoặc bị lặp.');
  }
  const parsed = pagination(url), limit = url.searchParams.has('limit') ? parsed.limit : 8;
  if (limit > 50) throw invalid('limit', 'Mỗi trang tối đa 50 bản ghi.');
  const result = { page: parsed.page, limit, q: text(url.searchParams.get('q') ?? '', 'q', 0, 120), sort: enumValue(url.searchParams.get('sort') ?? spec.sorts[0], 'sort', spec.sorts) };
  for (const [key, values] of Object.entries(spec.filters)) {
    const value = url.searchParams.get(key);
    if (value !== null && value !== '') result[key] = values === 'id' ? id(value, key) : enumValue(value, key, values);
  }
  return result;
}
export const literalLike = value => '%' + value.replace(/[!%_]/g, character => '!' + character) + '%';
export function adminListPage(items, count, filters) {
  const total = Number(count);
  if (!Number.isSafeInteger(total) || total < 0) throw new TypeError('Invalid Admin row count.');
  return { items, total, page: filters.page, limit: filters.limit, capabilities: { write: false, moderation: false } };
}
