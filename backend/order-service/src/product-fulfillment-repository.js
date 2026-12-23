import { fenceDeliveryFulfillment } from './product-delivery-fence.js';
import { planProductFulfillment } from './product-fulfillment-policy.js';
import { exactBody, operationId } from '../../payment-service/src/payment-v2-domain.js';
import { appendPaymentAudit } from '../../shared/payment-ledger-transaction.js';
import { productFail as fail, productHash, sqlHash, asJSON, productTransaction, publicFulfillment, stockItemsHash, requireProductFulfillmentSchema } from '../../shared/product-fulfillment-runtime.js';
export function fulfillmentInput(body) { exactBody(body, ['operationId', 'expectedRevision', 'reason', 'status']); const op = operationId(body.operationId); if (!['COMPLETED', 'CANCELLED'].includes(body.status) || !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 1 || typeof body.reason !== 'string' || body.reason.trim().length < 3 || body.reason.length > 500)
    fail(400, 'INVALID_PRODUCT_FULFILLMENT_COMMAND'); return { operationId: op, expectedRevision: body.expectedRevision, reason: body.reason.trim(), status: body.status }; }
const bodyHash = (orderId, actor, b) => productHash({ productOrderId: String(orderId), actorUserId: String(actor), ...b });
async function admin(c, actor) { const [a] = await c.execute('SELECT id,role,status FROM users WHERE id=? FOR SHARE', [actor]); if (a.length !== 1 || a[0].role !== 'ADMIN' || a[0].status !== 'ACTIVE')
    fail(403, 'PRODUCT_FULFILLMENT_FORBIDDEN'); return { ...a[0], id: String(a[0].id) }; }
async function fulfillmentActor(c, actor, order, status) { const [rows] = await c.execute('SELECT id,role,status FROM users WHERE id=? FOR SHARE', [actor]); const a=rows[0]; if(!a||a.status!=='ACTIVE'||!(a.role==='ADMIN'||(a.role==='CUSTOMER'&&status==='COMPLETED'&&String(a.id)===String(order.customer_id))))fail(403,'PRODUCT_FULFILLMENT_FORBIDDEN'); return {...a,id:String(a.id)}; }
const uuid = x => typeof x === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
export function createProductFulfillmentRepository(pool, { enabled = false, productDelivery, deliveryPresence, assertSchema = executor => requireProductFulfillmentSchema(executor ?? pool) } = {}) {
    const ready = async () => { if (!enabled)
        fail(409, 'PRODUCT_FULFILLMENT_POLICY_REQUIRED'); await assertSchema(); };
    const transaction = (id,actor,role,work) => productDelivery?.fulfillmentTransaction ? productDelivery.fulfillmentTransaction(String(id),String(actor),role,work) : productTransaction(pool,work);
    const deliveryFence = (c,o,f,p,a,cmd,options={}) => fenceDeliveryFulfillment(c,{order:o,fulfillment:f,payment:p,actor:a},{operationId:cmd.operation_id??cmd.operationId,status:cmd.action??cmd.status,reason:cmd.reason,paymentReceiptId:cmd.payment_confirmation_id??cmd.paymentReceiptId},{participant:productDelivery,presence:deliveryPresence,...options});
    async function order(c, id) { const [o] = await c.execute('SELECT id,customer_id,status,total_amount,payment_choice FROM product_orders WHERE id=? FOR UPDATE', [id]); if (o.length !== 1)
        fail(404, 'PRODUCT_ORDER_NOT_FOUND'); const [items] = await c.execute('SELECT product_id,quantity,unit_price FROM product_order_items WHERE product_order_id=? ORDER BY product_id', [id]); return { ...o[0], id: String(o[0].id), customer_id: String(o[0].customer_id), items, itemsHash: stockItemsHash(items.map(x => ({ productId: String(x.product_id), quantity: Number(x.quantity), unitPrice: x.unit_price }))) }; }
    async function evidence(c, id) { const [p] = await c.execute('SELECT * FROM payment_intents WHERE product_order_id=? FOR UPDATE', [id]); if (p.length !== 1)
        fail(409, 'PRODUCT_FULFILLMENT_PAYMENT_POLICY_REQUIRED'); const intent = p[0], get = async (table) => (await c.execute('SELECT * FROM ' + table + ' WHERE intent_id=? ORDER BY id FOR SHARE', [intent.id]))[0]; return { intent, confirmations: await get('payment_confirmations'), attempts: await get('payment_attempts'), refunds: await get('refund_obligations'), audit: await get('payment_audit') }; }
    async function projection(c, id) { const [f] = await c.execute('SELECT * FROM product_fulfillments WHERE product_order_id=? FOR UPDATE', [id]); return f[0] ?? null; }
    async function command(c, op) { const [x] = await c.execute('SELECT * FROM product_fulfillment_commands WHERE operation_id=? FOR UPDATE', [op]); return x[0] ?? null; }
    function bound(cmd, id, actor, hash) { if (String(cmd.product_order_id) !== String(id) || String(cmd.actor_user_id) !== String(actor) || sqlHash(cmd.request_hash) !== hash)
        fail(409, 'PRODUCT_OPERATION_KEY_REUSED'); }
    function context(o, f, cmd) { if (sqlHash(cmd.request_hash) !== bodyHash(o.id, String(cmd.actor_user_id), { operationId: cmd.operation_id, expectedRevision: Number(cmd.expected_revision), reason: cmd.reason, status: cmd.action }))
        fail(503, 'PRODUCT_OPERATION_DATA_INVALID'); if (!f || String(f.reservation_id) === '' || String(f.product_order_id) !== o.id || cmd.state !== 'PENDING' || f.active_operation_id !== cmd.operation_id || f.status !== 'PENDING' || Number(f.revision) !== Number(cmd.expected_revision))
        fail(409, 'PRODUCT_FULFILLMENT_RECOVERY_REQUIRED'); return { version: 1, operationId: cmd.operation_id, productOrderId: o.id, customerId: o.customer_id, reservationId: String(f.reservation_id), operationKey: 'purchase-' + o.id, actorUserId: String(cmd.actor_user_id), action: cmd.action, requestHash: sqlHash(cmd.request_hash), itemsHash: o.itemsHash, state: 'PENDING' }; }
    function validatePendingPayment(o, f, cmd, p, a) {
        const cancellation = cmd.action === 'CANCELLED';
        if (cancellation) {
            if (p.intent.status !== 'CANCELLED' || !p.audit.some(e => { const d = asJSON(e.detail); return e.event_type === 'ORDER_CANCELLED_UNPAID' && e.operation_key === 'order-cancelled' && String(e.actor_user_id) === String(cmd.actor_user_id) && d?.orderType === 'product' && String(d.orderId) === o.id; }))
                fail(409, 'PRODUCT_PAYMENT_FENCE_CONFLICT');
        }
        const payment = cancellation ? { ...p, intent: { ...p.intent, status: 'UNPAID' } } : p;
        const planned = planProductFulfillment({ actor: a, order: o, fulfillment: { ...f, revision: Number(f.revision), active_operation_id: null }, payment }, { operationId: cmd.operation_id, expectedRevision: Number(cmd.expected_revision), reason: cmd.reason, status: cmd.action }, { enabled: true });
        if (planned.paymentReceiptId !== (cmd.payment_confirmation_id ?? null))
            fail(409, 'PRODUCT_FULFILLMENT_PAYMENT_POLICY_REQUIRED');
    }
    function output(cmd, f, replayed = false) { if (cmd.state === 'FAILED')
        fail(409, 'PRODUCT_FULFILLMENT_RECOVERY_REQUIRED'); if (!['PENDING', 'COMMITTED'].includes(cmd.state))
        fail(503, 'PRODUCT_OPERATION_DATA_INVALID'); if (cmd.state === 'COMMITTED') {
        const r = asJSON(cmd.result_json);
        if (r?.version !== 1 || r.operationId !== cmd.operation_id || String(r.productOrderId) !== String(cmd.product_order_id)
            || r.status !== cmd.action || !f || String(f.product_order_id) !== String(cmd.product_order_id)
            || f.status !== cmd.action || !Number.isSafeInteger(Number(f.revision))
            || Number(f.revision) !== Number(cmd.expected_revision) + 1 || f.active_operation_id != null)
            fail(503, 'PRODUCT_OPERATION_DATA_INVALID');
    } return { operationId: cmd.operation_id, state: cmd.state, replayed, fulfillment: publicFulfillment(f, { admin: true }) }; }
    return {
        async legacyReleaseContext(id) {
            const [tables]=await pool.execute("SELECT COUNT(*) AS present FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('product_fulfillments','product_fulfillment_commands','product_stock_operations')");
            if(Number(tables[0]?.present)===0)return {productOrderId:String(id),managed:false};
            if(Number(tables[0]?.present)!==3)fail(503,"PRODUCT_FULFILLMENT_SCHEMA_NOT_READY");
            await assertSchema();
            const [orders]=await pool.execute("SELECT id,payment_choice FROM product_orders WHERE id=?",[id]);
            const [rows]=await pool.execute("SELECT product_order_id FROM product_fulfillments WHERE product_order_id=?",[id]);
            return {productOrderId:String(id),managed:rows.length>0||orders.some(o=>o.payment_choice!=null)};
        },
        async initialize(c, id, reservation) { if (!enabled)
            return; await assertSchema(c); if (!/^[1-9][0-9]{0,18}$/.test(String(reservation.id)) || reservation.operationKey !== 'purchase-' + id || reservation.status !== 'reserved')
            fail(503, 'INVALID_RESERVATION_RESPONSE'); await c.execute("INSERT INTO product_fulfillments(product_order_id,reservation_id,status,revision) VALUES(?,?,'PENDING',1)", [id, String(reservation.id)]); },
        async read(id, { admin: forAdmin = false } = {}) { if (!enabled)
            return null; await assertSchema(); const [f] = await pool.execute('SELECT f.*,pi.status AS payment_status,pi.received_vnd FROM product_fulfillments f LEFT JOIN payment_intents pi ON pi.product_order_id=f.product_order_id WHERE f.product_order_id=?', [id]); if (f.length > 1)
            fail(503, 'PRODUCT_FULFILLMENT_DATA_INVALID'); return publicFulfillment(f[0], { admin: forAdmin, payment: f[0] ? { status: f[0].payment_status, received_vnd: f[0].received_vnd } : null }); },
        async begin(id, actor, input) {
            await ready();
            const b = fulfillmentInput(input), hash = bodyHash(id, actor, b);
            return transaction(id,actor,b.status,async (c,deliveryContext) => {
                const o = await order(c, id), p = await evidence(c, id), a = await fulfillmentActor(c, actor, o, b.status), f = await projection(c, id), known = await command(c, b.operationId);
                if (known) {
                    bound(known, id, actor, hash);
                    return { ...output(known, f, true), ...(known.state === 'PENDING' ? { context: context(o, f, known) } : {}) };
                }
                const normalized = f ? { ...f, revision: Number(f.revision) } : null;
                const decision = planProductFulfillment({ actor: a, order: o, fulfillment: normalized, payment: p }, b, { enabled: true });
                await deliveryFence(c,o,f,p,a,{...b,paymentReceiptId:decision.paymentReceiptId},{prepare:true,deliveryContext});
                if (decision.targetStatus === 'CANCELLED') {
                    const [u] = await c.execute("UPDATE payment_intents SET status='CANCELLED' WHERE id=? AND status='UNPAID' AND received_vnd=0 AND paid_vnd=0", [p.intent.id]);
                    if (u.affectedRows !== 1)
                        fail(409, 'PRODUCT_PAYMENT_FENCE_CONFLICT');
                    await appendPaymentAudit(c, p.intent.id, 'order-cancelled', actor, 'ORDER_CANCELLED_UNPAID', { orderType: 'product', orderId: String(id) });
                }
                await c.execute("INSERT INTO product_fulfillment_commands(operation_id,product_order_id,actor_user_id,payment_confirmation_id,action,expected_revision,request_hash,state,reason) VALUES(?,?,?,?,?,?,?,'PENDING',?)", [b.operationId, id, actor, decision.paymentReceiptId, b.status, b.expectedRevision, Buffer.from(hash, 'hex'), b.reason]);
                const [u] = await c.execute("UPDATE product_fulfillments SET active_operation_id=? WHERE product_order_id=? AND status='PENDING' AND revision=? AND active_operation_id IS NULL", [b.operationId, id, b.expectedRevision]);
                if (u.affectedRows !== 1)
                    fail(409, 'PRODUCT_FULFILLMENT_STALE_VERSION');
                const cmd = { operation_id: b.operationId, product_order_id: id, actor_user_id: actor, action: b.status, expected_revision: b.expectedRevision, request_hash: Buffer.from(hash, 'hex'), reason: b.reason, payment_confirmation_id: decision.paymentReceiptId, state: 'PENDING' }, active = { ...f, active_operation_id: b.operationId };
                return { ...output(cmd, active), context: context(o, active, cmd) };
            });
        },
        async inspect(id, actor, op, expectedInput) { await ready(); if (!uuid(op))
            fail(400, 'INVALID_OPERATION_ID'); return productTransaction(pool, async (c) => { const o = await order(c, id); await evidence(c, id); const f = await projection(c, id), cmd = await command(c, op); if (!cmd || String(cmd.product_order_id) !== String(id))
            fail(404, 'PRODUCT_OPERATION_NOT_FOUND'); if (String(cmd.actor_user_id) !== String(actor))
            fail(403, 'PRODUCT_FULFILLMENT_FORBIDDEN'); await fulfillmentActor(c,actor,o,cmd.action); if (expectedInput)
            bound(cmd, id, actor, bodyHash(id, actor, fulfillmentInput(expectedInput))); return { ...output(cmd, f, true), ...(cmd.state === 'PENDING' ? { context: context(o, f, cmd) } : {}) }; }); },
        async trustedContext(id, op) { await ready(); if (!uuid(op))
            fail(400, 'INVALID_OPERATION_ID'); return productTransaction(pool, async (c) => { const o = await order(c, id), p = await evidence(c, id);
            const [peek] = await c.execute('SELECT actor_user_id,product_order_id FROM product_fulfillment_commands WHERE operation_id=?',[op]);
            if(peek.length!==1||String(peek[0].product_order_id)!==String(id))fail(404,'PRODUCT_OPERATION_NOT_FOUND');
            const cmd = await command(c,op); const a = await fulfillmentActor(c,String(peek[0].actor_user_id),o,cmd?.action), f = await projection(c,id);
            if(!cmd||String(cmd.product_order_id)!==String(id)||String(cmd.actor_user_id)!==a.id)fail(409,'PRODUCT_OPERATION_CONFLICT'); if (cmd.state === 'COMMITTED') {
            output(cmd, f, true);
            return { version: 1, operationId: op, productOrderId: String(id), customerId: o.customer_id, reservationId: String(f.reservation_id), operationKey: 'purchase-' + id, actorUserId: String(cmd.actor_user_id), action: cmd.action, requestHash: sqlHash(cmd.request_hash), itemsHash: o.itemsHash, state: 'COMMITTED' };
        } validatePendingPayment(o, f, cmd, p, a); await deliveryFence(c,o,f,p,a,cmd); return context(o, f, cmd); }); },
        async finish(id, actor, op, receipt) {
            await ready();
            return productTransaction(pool, async (c) => {
                const o = await order(c, id), p = await evidence(c, id);
                const f = await projection(c, id), cmd = await command(c, op);
                if (!cmd || String(cmd.product_order_id) !== String(id) || String(cmd.actor_user_id) !== String(actor))
                    fail(403, 'PRODUCT_FULFILLMENT_FORBIDDEN');
                const a = await fulfillmentActor(c,actor,o,cmd.action);
                if (cmd.state === 'COMMITTED')
                    return output(cmd, f, true);
                const expected = context(o, f, cmd);
                validatePendingPayment(o, f, cmd, p, a);
                await deliveryFence(c,o,f,p,a,cmd);
                for (const key of ['operationId', 'productOrderId', 'customerId', 'reservationId', 'operationKey', 'actorUserId', 'action', 'requestHash', 'itemsHash'])
                    if (receipt?.[key] !== expected[key])
                        fail(503, 'PRODUCT_STOCK_RECEIPT_INVALID');
                if (receipt.version !== 1 || receipt.state !== 'COMMITTED' || !Array.isArray(receipt.inventory) || receipt.inventory.length !== o.items.length || new Set(receipt.inventory.map(x => x?.productId)).size !== o.items.length || receipt.inventory.some(x => !x || !o.items.some(i => String(i.product_id) === x.productId) || !Number.isSafeInteger(x.quantity) || !Number.isSafeInteger(x.reservedQuantity) || x.reservedQuantity < 0 || x.quantity < x.reservedQuantity))
                    fail(503, 'PRODUCT_STOCK_RECEIPT_INVALID');
                const result = { version: 1, operationId: op, productOrderId: String(id), status: cmd.action };
                const col = cmd.action === 'COMPLETED' ? 'completed_at' : 'cancelled_at';
                const [u] = await c.execute('UPDATE product_fulfillments SET status=?,revision=revision+1,active_operation_id=NULL,' + col + '=UTC_TIMESTAMP(3) WHERE product_order_id=? AND status=\'PENDING\' AND active_operation_id=? AND revision=?', [cmd.action, id, op, Number(cmd.expected_revision)]);
                if (u.affectedRows !== 1)
                    fail(409, 'PRODUCT_FULFILLMENT_STALE_VERSION');
                const [v] = await c.execute("UPDATE product_fulfillment_commands SET state='COMMITTED',result_json=?,finished_at=UTC_TIMESTAMP(3) WHERE operation_id=? AND state='PENDING'", [JSON.stringify(result), op]);
                if (v.affectedRows !== 1)
                    fail(503, 'PRODUCT_OPERATION_DATA_INVALID');
                return output({ ...cmd, state: 'COMMITTED', result_json: result }, await projection(c, id));
            });
        },
    };
}
