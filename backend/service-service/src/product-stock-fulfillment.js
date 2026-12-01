import { productFail as fail, sqlHash, asJSON, productTransaction, stockItemsHash, requireProductFulfillmentSchema } from '../../shared/product-fulfillment-runtime.js';
const positiveId = value => typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
const keys = ['operationId', 'productOrderId', 'customerId', 'reservationId', 'operationKey', 'actorUserId', 'action', 'requestHash', 'itemsHash'];
export function validateStockContext(ctx, orderId, operationKey, op) {
    if (!ctx || ctx.version !== 1 || !['PENDING', 'COMMITTED'].includes(ctx.state) || ctx.productOrderId !== String(orderId) || ctx.operationId !== op || ctx.operationKey !== operationKey || operationKey !== 'purchase-' + orderId || !['COMPLETED', 'CANCELLED'].includes(ctx.action) || !['productOrderId', 'customerId', 'reservationId', 'actorUserId'].every(k => positiveId(ctx[k])) || !['requestHash', 'itemsHash'].every(k => typeof ctx[k] === 'string' && /^[a-f0-9]{64}$/.test(ctx[k])))
        fail(503, 'PRODUCT_FULFILLMENT_CONTEXT_INVALID');
    return ctx;
}
function receipt(row, ctx) { if (row.operation_id !== ctx.operationId || String(row.reservation_id) !== ctx.reservationId || String(row.actor_user_id) !== ctx.actorUserId || row.action !== ctx.action || sqlHash(row.request_hash) !== ctx.requestHash)
    fail(409, 'PRODUCT_OPERATION_KEY_REUSED'); const r = asJSON(row.result_json); if (!r || r.version !== 1 || r.state !== 'COMMITTED' || !Array.isArray(r.inventory))
    fail(503, 'PRODUCT_STOCK_RECEIPT_INVALID'); for (const k of keys)
    if (r[k] !== ctx[k])
        fail(503, 'PRODUCT_STOCK_RECEIPT_INVALID'); return r; }
export function createProductStockFulfillment(pool, { enabled = false, contextReader, assertSchema = () => requireProductFulfillmentSchema(pool) } = {}) {
    const ready = async () => { if (!enabled || !contextReader)
        fail(409, 'PRODUCT_FULFILLMENT_POLICY_REQUIRED'); await assertSchema(); };
    async function known(op, ctx) { const [r] = await pool.execute('SELECT * FROM product_stock_operations WHERE operation_id=?', [op]); return r.length ? receipt(r[0], ctx) : null; }
    return {
        async apply(operationKey, op, orderId) {
            await ready();
            const ctx = validateStockContext(await contextReader(orderId, op), orderId, operationKey, op);
            try {
                return await productTransaction(pool, async (c) => {
                    const [rows] = await c.execute('SELECT id,operation_key,customer_id,items_snapshot,total_amount,status FROM product_stock_reservations WHERE operation_key=? FOR UPDATE', [operationKey]);
                    const r = rows[0];
                    if (rows.length !== 1 || String(r.id) !== ctx.reservationId || String(r.customer_id) !== ctx.customerId)
                        fail(503, 'PRODUCT_RESERVATION_BINDING_INVALID');
                    const [old] = await c.execute('SELECT * FROM product_stock_operations WHERE operation_id=? FOR SHARE', [op]);
                    if (old.length) {
                        const replay = receipt(old[0], ctx);
                        if (r.status !== (ctx.action === 'COMPLETED' ? 'CONSUMED' : 'RELEASED'))
                            fail(503, 'PRODUCT_STOCK_RECEIPT_INVALID');
                        return replay;
                    }
                    const [terminal] = await c.execute('SELECT operation_id FROM product_stock_operations WHERE reservation_id=? FOR SHARE', [ctx.reservationId]);
                    if (terminal.length || ctx.state !== 'PENDING' || r.status !== 'RESERVED')
                        fail(409, 'PRODUCT_STOCK_TERMINAL');
                    let items;
                    try {
                        items = typeof r.items_snapshot === 'string' ? JSON.parse(r.items_snapshot) : r.items_snapshot;
                    }
                    catch {
                        fail(503, 'INVALID_CATALOG_DATA');
                    }
                    if (stockItemsHash(items) !== ctx.itemsHash)
                        fail(503, 'INVALID_CATALOG_DATA');
                    const ordered = [...items].sort((a, b) => BigInt(a.productId) < BigInt(b.productId) ? -1 : 1);
                    let cents = 0;
                    for (const x of ordered)
                        cents += Math.round(Number(x.unitPrice) * 100) * x.quantity;
                    if (!Number.isSafeInteger(cents) || Math.round(Number(r.total_amount) * 100) !== cents)
                        fail(503, 'INVALID_CATALOG_DATA');
                    const inventory = [];
                    for (const x of ordered) {
                        const [stocks] = await c.execute('SELECT product_id,quantity,reserved_quantity FROM product_inventory WHERE product_id=? FOR UPDATE', [x.productId]);
                        const s = stocks[0], q = Number(s?.quantity), reserved = Number(s?.reserved_quantity);
                        if (stocks.length !== 1 || s.quantity == null || s.reserved_quantity == null || !Number.isSafeInteger(q) || !Number.isSafeInteger(reserved) || reserved < x.quantity || q < reserved || q < 0)
                            fail(503, 'INVALID_CATALOG_DATA');
                        const consume = ctx.action === 'COMPLETED';
                        const sql = consume ? 'UPDATE product_inventory SET quantity=quantity-?,reserved_quantity=reserved_quantity-? WHERE product_id=? AND reserved_quantity>=? AND quantity>=reserved_quantity' : 'UPDATE product_inventory SET reserved_quantity=reserved_quantity-? WHERE product_id=? AND reserved_quantity>=? AND quantity>=reserved_quantity';
                        const args = consume ? [x.quantity, x.quantity, x.productId, x.quantity] : [x.quantity, x.productId, x.quantity];
                        const [u] = await c.execute(sql, args);
                        if (u.affectedRows !== 1)
                            fail(409, 'PRODUCT_STOCK_CONFLICT');
                        inventory.push({ productId: String(x.productId), quantity: q - (consume ? x.quantity : 0), reservedQuantity: reserved - x.quantity });
                    }
                    const [u] = await c.execute("UPDATE product_stock_reservations SET status=? WHERE id=? AND status='RESERVED'", [ctx.action === 'COMPLETED' ? 'CONSUMED' : 'RELEASED', ctx.reservationId]);
                    if (u.affectedRows !== 1)
                        fail(409, 'PRODUCT_STOCK_CONFLICT');
                    const result = { version: 1, ...Object.fromEntries(keys.map(k => [k, ctx[k]])), state: 'COMMITTED', inventory };
                    await c.execute('INSERT INTO product_stock_operations(operation_id,reservation_id,actor_user_id,action,request_hash,result_json) VALUES(?,?,?,?,?,?)', [op, ctx.reservationId, ctx.actorUserId, ctx.action, Buffer.from(ctx.requestHash, 'hex'), JSON.stringify(result)]);
                    return result;
                });
            }
            catch (error) {
                if (error.code !== 'PRODUCT_OPERATION_UNCONFIRMED')
                    throw error;
                const proof = await known(op, ctx);
                if (proof)
                    return proof;
                throw error;
            }
        },
        async read(operationKey, op, orderId) { await ready(); const ctx = validateStockContext(await contextReader(orderId, op), orderId, operationKey, op); const found = await known(op, ctx); if (!found)
            fail(404, 'PRODUCT_STOCK_OPERATION_NOT_FOUND'); return found; }
    };
}
