import { requireProductDeliverySchema } from './product-delivery-schema.js'
import { OrderError } from './domain.js'

const validId = value => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n
const fail = (status, code, message) => { throw new OrderError(status, code, message) }

function iso(value) {
  const source = value instanceof Date ? value.toISOString() : String(value).replace(' ', 'T') + (String(value).endsWith('Z') ? '' : 'Z')
  const date = new Date(source)
  if (!Number.isFinite(date.getTime())) throw new OrderError(409, 'STAFF_INCOME_DATA_INVALID', 'Dữ liệu hoàn thành đơn chưa hợp lệ.')
  return date.toISOString()
}

function incomeLine(row, type) {
  const grossVnd = Math.round(Number(row.grossVnd))
  const staffPoolVnd = Math.round(grossVnd * 0.8)
  const systemVnd = Math.round(grossVnd * 0.1)
  const fundVnd = grossVnd - staffPoolVnd - systemVnd
  const staffCount = Number(row.completedStaffCount)
  const ordinal = Number(row.employeeOrdinal)
  if (!Number.isSafeInteger(grossVnd) || grossVnd < 0 || !Number.isSafeInteger(staffCount) || staffCount < 1
    || !Number.isSafeInteger(ordinal) || ordinal < 1 || ordinal > staffCount) throw new OrderError(409, 'STAFF_INCOME_DATA_INVALID', 'Dữ liệu hoàn thành đơn chưa hợp lệ.')
  const baseShare = Math.floor(staffPoolVnd / staffCount)
  const remainder = staffPoolVnd % staffCount
  return {
    id: String(row.id), orderId: String(row.orderId), type,
    completedAt: iso(row.completedAt), grossVnd, staffCount,
    staffVnd: baseShare + (ordinal <= remainder ? 1 : 0), staffPoolVnd, systemVnd, fundVnd,
  }
}

export function createStaffIncomeReadRepository(pool, { enabled = false } = {}) {
  return Object.freeze({
    async monthly({ actorUserId, fromUtc, toUtc }) {
      if (enabled !== true) fail(503, 'STAFF_INCOME_NOT_ENABLED', 'Báo cáo thu nhập chưa được bật.')
      if (!validId(actorUserId) || typeof fromUtc !== 'string' || typeof toUtc !== 'string') fail(400, 'INVALID_INCOME_PERIOD', 'Kỳ thu nhập chưa hợp lệ.')
      await requireProductDeliverySchema(pool)
      const [serviceRows] = await pool.execute(`
        SELECT a.id, a.booking_id AS orderId, a.check_out_at AS completedAt,
          b.total_amount AS grossVnd,
          (SELECT COUNT(*) FROM assignments x WHERE x.booking_id=b.id AND x.status IN ('DONE','COMPLETED') AND x.check_out_at IS NOT NULL) AS completedStaffCount,
          (SELECT COUNT(*) FROM assignments x WHERE x.booking_id=b.id AND x.status IN ('DONE','COMPLETED') AND x.check_out_at IS NOT NULL AND x.id<=a.id) AS employeeOrdinal
        FROM assignments a
        JOIN bookings b ON b.id=a.booking_id
        JOIN employees e ON e.id=a.employee_id
        WHERE e.user_id=? AND b.status='COMPLETED' AND a.status IN ('DONE','COMPLETED')
          AND a.check_out_at IS NOT NULL AND a.check_out_at>=? AND a.check_out_at<?
        ORDER BY a.check_out_at,a.id LIMIT 501`, [actorUserId, fromUtc, toUtc])
      const [productRows] = await pool.execute(`
        SELECT a.id, a.product_order_id AS orderId, a.delivered_at AS completedAt,
          o.total_amount AS grossVnd, 1 AS completedStaffCount, 1 AS employeeOrdinal
        FROM product_delivery_assignments a
        JOIN employees e ON e.id=a.employee_id
        JOIN product_orders o ON o.id=a.product_order_id
        JOIN product_fulfillments f ON f.product_order_id=o.id
        WHERE e.user_id=? AND a.status='DONE' AND a.voided_at IS NULL
          AND f.status='COMPLETED' AND a.delivered_at>=? AND a.delivered_at<?
        ORDER BY a.delivered_at,a.id LIMIT 501`, [actorUserId, fromUtc, toUtc])
      if (serviceRows.length > 500 || productRows.length > 500 || serviceRows.length + productRows.length > 500) {
        fail(409, 'INCOME_RANGE_TOO_LARGE', 'Kỳ báo cáo có quá nhiều đơn để tải cùng lúc.')
      }
      return [
        ...serviceRows.map(row => incomeLine(row, 'SERVICE')),
        ...productRows.map(row => incomeLine(row, 'PRODUCT')),
      ].sort((a, b) => a.completedAt.localeCompare(b.completedAt) || a.id.localeCompare(b.id))
    },
  })
}
