import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HttpError } from './http.js';
import { inspectProductFulfillmentSchema } from '../order-service/src/product-fulfillment-schema.js';
const ready = new WeakMap();
export const productFail = (status, code) => { throw new HttpError(status, code, code); };
export const productHash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
export function stockItemsHash(items) {
    if (!Array.isArray(items) || !items.length || items.length > 50)
        productFail(503, 'INVALID_CATALOG_DATA');
    const seen = new Set();
    const values = items.map(x => {
        const id = typeof x?.productId === 'string' ? x.productId : Number.isSafeInteger(x?.productId) ? String(x.productId) : '';
        if (!x || !/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n || seen.has(id) || !Number.isInteger(x.quantity) || x.quantity < 1 || x.quantity > 999)
            productFail(503, 'INVALID_CATALOG_DATA');
        seen.add(id);
        const raw = x.unitPrice;
        // MySQL DECIMAL strings and JSON numbers are valid; null/boolean/container coercion is not.
        if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^\d+(?:\.\d{1,2})?$/.test(raw)))
            productFail(503, 'INVALID_CATALOG_DATA');
        const price = Number(raw), cents = Math.round(price * 100);
        if (!Number.isFinite(price) || price < 0 || !Number.isSafeInteger(cents) || Math.abs(price * 100 - cents) > 0.000001)
            productFail(503, 'INVALID_CATALOG_DATA');
        return { productId: id, quantity: x.quantity, unitPriceCents: cents };
    });
    values.sort((a, b) => BigInt(a.productId) < BigInt(b.productId) ? -1 : 1);
    return productHash(values);
}
export const asJSON = x => { try {
    return typeof x === 'string' ? JSON.parse(x) : x;
}
catch {
    productFail(503, 'PRODUCT_OPERATION_DATA_INVALID');
} };
export function sqlHash(x) { if (Buffer.isBuffer(x))
    return x.toString('hex'); if (typeof x === 'string' && /^[a-f0-9]{64}$/.test(x))
    return x; productFail(503, 'PRODUCT_OPERATION_DATA_INVALID'); }
export async function requireProductFulfillmentSchema(pool) {
    if (!ready.has(pool))
        ready.set(pool, (async () => { const bytes = readFileSync(new URL('../../databases/proposals/010_product_fulfillment.REVIEWED.sql', import.meta.url)); if (createHash('sha256').update(bytes).digest('hex') !== '26a9144f346e06de6002b79907aa117f51666b88d26fc7226e2d4654020859b1')
            productFail(503, 'PRODUCT_FULFILLMENT_SCHEMA_NOT_READY'); const r = await inspectProductFulfillmentSchema(pool, { migrationSql: bytes.toString('utf8') }); if (r.state !== 'APPLIED')
            productFail(503, 'PRODUCT_FULFILLMENT_SCHEMA_NOT_READY'); })());
    try {
        await ready.get(pool);
    }
    catch (e) {
        ready.delete(pool);
        throw e;
    }
}
// No network while this function holds a transaction. Unknown COMMIT never returns a pooled connection.
export async function productTransaction(pool, work) {
    const c = await pool.getConnection();
    let active = false, beginSent = false, sent = false, discard = false;
    try {
        await c.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
        beginSent = true;
        await c.beginTransaction();
        active = true;
        const result = await work(c);
        sent = true;
        await c.commit();
        active = false;
        return result;
    }
    catch (e) {
        if (beginSent && !active && !sent) {
            discard = true;
            c.destroy();
            productFail(503, 'PRODUCT_OPERATION_UNCONFIRMED');
        }
        if (sent) {
            discard = true;
            c.destroy();
            productFail(503, 'PRODUCT_OPERATION_UNCONFIRMED');
        }
        if (active) {
            try {
                await c.rollback();
            }
            catch {
                discard = true;
                c.destroy();
                productFail(503, 'PRODUCT_OPERATION_UNCONFIRMED');
            }
        }
        if (e?.code === 'ER_DUP_ENTRY')
            productFail(409, 'PRODUCT_OPERATION_CONFLICT');
        if (['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(e?.code))
            productFail(409, 'PRODUCT_BUSY_RETRY_SAME_KEY');
        throw e;
    }
    finally {
        if (!discard)
            c.release();
    }
}
export function publicFulfillment(row, { admin = false, payment } = {}) {
    if (!row)
        return null;
    const revision = Number(row.revision);
    if (!Number.isSafeInteger(revision) || revision < 1 || !['PENDING', 'COMPLETED', 'CANCELLED'].includes(row.status))
        productFail(503, 'PRODUCT_FULFILLMENT_DATA_INVALID');
    const iso = x => { if (x == null)
        return null; const value = typeof x === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(x) ? x.replace(' ', 'T') + 'Z' : x; const d = new Date(value); if (!Number.isFinite(d.getTime()))
        productFail(503, 'PRODUCT_FULFILLMENT_DATA_INVALID'); return d.toISOString(); };
    const pending = row.status === 'PENDING', active = row.active_operation_id != null;
    if (pending && (row.completed_at != null || row.cancelled_at != null) || row.status === 'COMPLETED' && (row.completed_at == null || row.cancelled_at != null || active) || row.status === 'CANCELLED' && (row.cancelled_at == null || row.completed_at != null || active))
        productFail(503, 'PRODUCT_FULFILLMENT_DATA_INVALID');
    return { status: row.status.toLowerCase(), revision, completedAt: iso(row.completed_at), cancelledAt: iso(row.cancelled_at), recoveryPending: pending && active, ...(admin ? { operationId: row.active_operation_id ?? null, capabilities: { deliver: pending && !active && payment?.status === 'PAID', cancel: pending && !active && payment?.status === 'UNPAID' && String(payment.received_vnd) === '0', recover: pending && active } } : {}) };
}
// Called under the authoritative product_order row lock, even if runtime flags are later disabled.
export async function assertProductPaymentOpen(c, kind, orderId) {
    if (kind !== 'product')
        return;
    const [t] = await c.execute("SELECT COUNT(*) AS present FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('product_fulfillments','product_fulfillment_commands','product_stock_operations')");
    const present = Number(t[0]?.present);
    if (present === 0)
        return;
    if (present !== 3)
        productFail(503, 'PRODUCT_FULFILLMENT_SCHEMA_NOT_READY');
    const [f] = await c.execute('SELECT status,active_operation_id FROM product_fulfillments WHERE product_order_id=?', [String(orderId)]);
    if (!f.length)
        return; // No implicit projection/backfill for legacy orders.
    if (f.length !== 1 || !['PENDING', 'COMPLETED', 'CANCELLED'].includes(f[0].status))
        productFail(503, 'PRODUCT_FULFILLMENT_DATA_INVALID');
    if (f[0].status !== 'PENDING' || f[0].active_operation_id != null)
        productFail(409, 'PRODUCT_PAYMENT_FENCED');
}
