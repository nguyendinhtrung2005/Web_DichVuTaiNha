import {protectOrderPayment} from '../../shared/payment-ledger-transaction.js';
import { createHash } from 'node:crypto';
import { HttpError } from '../../shared/http.js';
import { staffingSnapshot } from '../../shared/staffing-v1.js';
import { decodeJournal } from './domain.js';
const fail = (status, code, message) => { throw new HttpError(status, code, message); };
const id = v => typeof v === 'string' && /^[1-9]\d{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n;
const uuid = v => typeof v === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
const requestId = v => uuid(v) || typeof v === 'string' && /^legacy:[1-9]\d{0,18}$/.test(v);
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const statuses = ['PENDING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const date = v => { const d = v instanceof Date ? v : new Date(typeof v === 'string' && /^\d{4}-\d{2}-\d{2} /.test(v) ? v.replace(' ', 'T') + 'Z' : v); if (!Number.isFinite(d.getTime()))
    fail(503, 'CANCELLATION_DATA_INVALID', 'Chưa xác minh được thời gian của đơn.'); return d.toISOString(); };
const exact = (v, keys) => plain(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const reason = v => typeof v === 'string' && v.trim().length >= 3 && v.length <= 1000;
export function cancellationRequestInput(v) {
    if (!exact(v, ['operationId', 'expectedScheduledAt', 'reason']) || !uuid(v.operationId) || !reason(v.reason) || typeof v.expectedScheduledAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(v.expectedScheduledAt))
        fail(400, 'INVALID_INPUT', 'Yêu cầu hủy không hợp lệ.');
    const parsed = new Date(v.expectedScheduledAt);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().replace('.000Z', 'Z') !== v.expectedScheduledAt.replace('.000Z', 'Z'))
        fail(400, 'INVALID_INPUT', 'Lịch đang xem không đúng định dạng UTC.');
    return { operationId: v.operationId.toLowerCase(), expectedScheduledAt: parsed.toISOString(), reason: v.reason.trim() };
}
export function cancellationDecisionInput(v) {
    if (!exact(v, ['operationId', 'action', 'expectedStatus', 'expectedPlanId', 'requestId', 'reason']) || !uuid(v.operationId) || !['cancel', 'approve', 'reject'].includes(v.action) || !statuses.includes(v.expectedStatus) || !(v.expectedPlanId === null || uuid(v.expectedPlanId)) || !(v.requestId === null || requestId(v.requestId)) || !reason(v.reason) || (['approve', 'reject'].includes(v.action) && v.requestId === null))
        fail(400, 'INVALID_INPUT', 'Quyết định hủy không hợp lệ.');
    return { operationId: v.operationId.toLowerCase(), action: v.action, expectedStatus: v.expectedStatus, expectedPlanId: v.expectedPlanId?.toLowerCase() ?? null, requestId: v.requestId?.toLowerCase() ?? null, reason: v.reason.trim() };
}
function eventsFrom(history) { return history.flatMap(row => { let event; try {
    event = JSON.parse(row.note);
}
catch {
    return [];
} return plain(event) ? [{ row, event }] : []; }); }
function pendingRequest(events) { let pending = null; for (const { row, event } of events) {
    if (event.version !== 1)
        continue;
    if (event.type === 'CUSTOMER_CANCEL_REQUESTED') {
        const key = event.operationId ?? 'legacy:' + row.id;
        if (!requestId(key) || !reason(event.reason))
            fail(503, 'CANCELLATION_DATA_INVALID', 'Yêu cầu hủy đã lưu không hợp lệ.');
        pending = { id: key, reason: event.reason };
    }
    if (event.type === 'CUSTOMER_CANCEL_RESOLVED') {
        if (!['approved', 'rejected'].includes(event.status))
            fail(503, 'CANCELLATION_DATA_INVALID', 'Quyết định hủy đã lưu không hợp lệ.');
        if (event.requestId && pending?.id !== event.requestId)
            fail(503, 'CANCELLATION_DATA_INVALID', 'Lịch sử yêu cầu hủy không nhất quán.');
        pending = null;
    }
} return pending; }
function savedReceipt(scope, input, actor) {
    const prior = scope.events.filter(x => x.event.operationId === input.operationId && x.event.cancellationReceipt);
    if (prior.length > 1)
        fail(503, 'CANCELLATION_DATA_INVALID', 'Mã thao tác hủy có nhiều bản ghi.');
    if (prior.length) {
        const e = prior[0].event, r = e.cancellationReceipt;
        if (e.requestHash !== input.hash || e.actorUserId !== actor)
            fail(409, 'IDEMPOTENCY_CONFLICT', 'Mã thao tác đã được dùng cho nội dung khác.');
        if (!plain(r) || r.version !== 'SERVICE_CANCELLATION_V1' || r.bookingId !== String(scope.booking.id) || r.operationId !== input.operationId || !['REQUESTED', 'CANCELLED', 'REJECTED'].includes(r.kind) || !statuses.includes(r.bookingStatus))
            fail(503, 'CANCELLATION_DATA_INVALID', 'Biên nhận hủy chưa thể xác minh.');
        return r;
    }
    if (scope.events.some(x => x.event.operationId === input.operationId))
        fail(409, 'IDEMPOTENCY_CONFLICT', 'Mã thao tác đã được dùng cho nghiệp vụ khác.');
    return null;
}
function beforeStart(scope, { requireAck = false } = {}) {
    if (!['PENDING', 'CONFIRMED'].includes(scope.booking.status))
        fail(409, 'CANCELLATION_NOT_ALLOWED', 'Chỉ xử lý hủy trước khi công việc bắt đầu.');
    const receipts = scope.history.map(row => decodeJournal({ ...row, id: String(row.id), bookingId: String(row.bookingId), changedBy: String(row.changedBy) })).filter(Boolean);
    if (scope.assignments.some(a => !['ASSIGNED', 'ACCEPTED', 'CANCELLED', 'REJECTED'].includes(a.status) || a.check_in_at != null || a.check_out_at != null) || receipts.some(r => ['IN_PROGRESS', 'DONE'].includes(r.operation.toStatus)))
        fail(409, 'CANCELLATION_NOT_ALLOWED', 'Công việc đã bắt đầu hoặc hoàn thành, chưa có chính sách hủy phù hợp.');
    if (requireAck && receipts.some(r => !r.staffAcknowledged))
        fail(409, 'STAFFING_ACK_PENDING', 'Còn thao tác nhân viên cần đối soát trước khi hủy.');
    const plan = staffingSnapshot({ requiredStaffCount: scope.booking.required_staff_count, staffingSnapshot: scope.booking.staffing_snapshot });
    if (!plan && scope.assignments.length)
        fail(409, 'STAFFING_POLICY_REQUIRED', 'Đơn cũ có phân công cần xác minh đội thực hiện trước khi hủy.');
    if (plan) {
        const current = scope.assignments.filter(a => plan.assignmentIds.includes(String(a.id)));
        if (current.length !== plan.requiredStaffCount || current.some(a => String(a.employee_id) !== plan.employeeIds[plan.assignmentIds.indexOf(String(a.id))]) || scope.assignments.some(a => !['CANCELLED', 'REJECTED'].includes(a.status) && !plan.assignmentIds.includes(String(a.id))))
            fail(409, 'STAFFING_POLICY_INVALID', 'Phân công không khớp kế hoạch đã chốt.');
    }
    return plan;
}
function unpaidOnly(payments, booking) {
    // This accepts only the existing unpaid CUSTOMER_SIM_V1 demonstration; it never performs a refund or changes a payment.
    if (payments.length > 1 || payments.some(p => !['PENDING', 'UNPAID'].includes(p.status) || p.paid_at != null || p.provider_ref !== 'CUSTOMER_SIM_V1:' + booking.id || !['CASH', 'TRANSFER'].includes(p.method) || !Number.isFinite(Number(p.amount)) || Number(p.amount).toFixed(2) !== Number(booking.total_amount).toFixed(2)))
        fail(409, 'CANCELLATION_PAYMENT_POLICY_REQUIRED', 'Đơn có giao dịch cần quy trình thanh toán hoặc hoàn tiền được xác nhận riêng.');
}
/** V1 and legacy cancellation share the same atomic ledger/refund guard. */
export async function requireUnpaidServiceCancellation(connection, booking) {
    const [payments] = await connection.execute('SELECT id,status,method,amount,provider_ref,paid_at FROM payments WHERE booking_id=? ORDER BY id FOR UPDATE', [String(booking.id)]);
    unpaidOnly(payments, booking);
    await protectOrderPayment(connection,'booking',String(booking.id),{cancel:true,mutate:true});
    const [entitlements] = await connection.execute('SELECT id FROM booking_items WHERE booking_id=? AND entitlement_id IS NOT NULL LIMIT 1', [String(booking.id)]);
    const [vouchers] = await connection.execute("SELECT id FROM voucher_redemptions WHERE booking_id=? AND status<>'CANCELLED' LIMIT 1", [String(booking.id)]);
    if (entitlements.length || vouchers.length) fail(409, 'CANCELLATION_BENEFIT_POLICY_REQUIRED', 'Đơn có quyền gói hoặc voucher cần quy định hoàn quyền riêng.');
}
export function createServiceCancellations(pool) {
    async function schema(c) { const [columns] = await c.execute("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND ((table_name='bookings' AND column_name IN ('required_staff_count','staffing_snapshot')) OR (table_name='notifications' AND column_name IN ('user_id','booking_id','content','read_at')))"); const [tables] = await c.execute("SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND engine='InnoDB' AND table_name IN ('bookings','assignments','booking_status_history','notifications','payments','booking_items','voucher_redemptions','employees','users')"); if (columns.length !== 6 || tables.length !== 9)
        fail(503, 'CANCELLATION_SCHEMA_NOT_READY', 'Schema giao dịch hủy chưa được xác minh.'); }
    async function load(c, bookingId, actor, role, lock) { const [assignments] = await c.execute('SELECT id,employee_id,status,check_in_at,check_out_at FROM assignments WHERE booking_id=? ORDER BY id' + (lock ? ' FOR UPDATE' : ''), [bookingId]); const [rows] = await c.execute('SELECT * FROM bookings WHERE id=?' + (lock ? ' FOR UPDATE' : ''), [bookingId]); if (!rows[0] || role === 'CUSTOMER' && String(rows[0].customer_id) !== actor)
        fail(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn dịch vụ.'); const [history] = await c.execute('SELECT id,booking_id AS bookingId,changed_by AS changedBy,status,note FROM booking_status_history WHERE booking_id=? ORDER BY id LIMIT 1001', [bookingId]); if (history.length > 1000)
        fail(503, 'CANCELLATION_HISTORY_LIMIT', 'Lịch sử đơn vượt giới hạn xử lý an toàn.'); const events = eventsFrom(history); return { booking: rows[0], assignments, history, events, pending: pendingRequest(events) }; }
    async function run(bookingId, actor, role, lock, callback) { if (!id(bookingId) || !id(actor) || !['CUSTOMER', 'ADMIN'].includes(role))
        fail(400, 'INVALID_INPUT', 'Đơn hoặc tài khoản không hợp lệ.'); const c = await pool.getConnection(); let tx = false, discard = false; try {
        await schema(c);
        await c.query(lock ? 'SET TRANSACTION ISOLATION LEVEL READ COMMITTED' : 'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        await c.query('SET SESSION innodb_lock_wait_timeout=2');
        await c.beginTransaction();
        tx = true;
        const result = await callback(c, await load(c, bookingId, actor, role, lock));
        await c.commit();
        tx = false;
        return result;
    }
    catch (e) {
        if (tx)
            try {
                await c.rollback();
            }
            catch {
                c.destroy();
                discard = true;
            }
        if (['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(e.code))
            fail(409, 'CANCELLATION_CONCURRENT_CHANGE', 'Đơn đang được cập nhật. Hãy thử lại cùng yêu cầu.');
        throw e;
    }
    finally {
        if (!discard)
            c.release();
    } }
    async function recipients(c, scope, includeAdmins) { const ids = new Set([String(scope.booking.customer_id)]); const plan = staffingSnapshot({ requiredStaffCount: scope.booking.required_staff_count, staffingSnapshot: scope.booking.staffing_snapshot }); const current = plan ? scope.assignments.filter(a => plan.assignmentIds.includes(String(a.id))) : []; for (const a of current) {
        const [employees] = await c.execute('SELECT user_id AS userId FROM employees WHERE id=?', [String(a.employee_id)]);
        if (employees.length !== 1 || !id(String(employees[0].userId)))
            fail(503, 'CANCELLATION_DATA_INVALID', 'Chưa xác minh được người nhận thông báo.');
        ids.add(String(employees[0].userId));
    } if (includeAdmins) {
        const [admins] = await c.execute("SELECT id FROM users WHERE role='ADMIN' AND status='ACTIVE' ORDER BY id");
        for (const a of admins)
            ids.add(String(a.id));
    } if ([...ids].some(v => !id(v)))
        fail(503, 'CANCELLATION_DATA_INVALID', 'Người nhận thông báo không hợp lệ.'); return ids; }
    async function notify(c, scope, includeAdmins, content) { for (const userId of await recipients(c, scope, includeAdmins))
        await c.execute('INSERT INTO notifications(user_id,booking_id,content) VALUES(?,?,?)', [userId, String(scope.booking.id), content]); }
    async function history(c, scope, actor, status, event) { await c.execute('INSERT INTO booking_status_history(booking_id,changed_by,status,note) VALUES(?,?,?,?)', [String(scope.booking.id), actor, status, JSON.stringify(event)]); }
    return {
        async context(bookingId, actor, role) {
            return run(bookingId, actor, role, false, async (c, scope) => {
                let blocked = null, plan = null, cancellationBlocked = null;
                try { plan = beforeStart(scope); }
                catch (error) { if (error.status === 409) blocked = error.code; else throw error; }
                if (!blocked && role === 'ADMIN') {
                    try {
                        beforeStart(scope, { requireAck: true });
                        const [payments] = await c.execute('SELECT id,status,method,amount,provider_ref,paid_at FROM payments WHERE booking_id=? ORDER BY id', [bookingId]);
                        unpaidOnly(payments, scope.booking);
                        await protectOrderPayment(c,'booking',bookingId,{cancel:true});
                        const [entitlements] = await c.execute('SELECT id FROM booking_items WHERE booking_id=? AND entitlement_id IS NOT NULL LIMIT 1', [bookingId]);
                        const [vouchers] = await c.execute("SELECT id FROM voucher_redemptions WHERE booking_id=? AND status<>'CANCELLED' LIMIT 1", [bookingId]);
                        if (entitlements.length || vouchers.length) cancellationBlocked = 'CANCELLATION_BENEFIT_POLICY_REQUIRED';
                    } catch (error) { if (error.status === 409) cancellationBlocked = error.code; else throw error; }
                }
                return {
                    version: 'SERVICE_CANCELLATION_V1', bookingId, bookingStatus: scope.booking.status, scheduledAt: date(scope.booking.scheduled_start),
                    planId: role === 'ADMIN' ? plan?.planId ?? null : null, requiredStaffCount: plan?.requiredStaffCount ?? null,
                    pendingRequest: scope.pending ? { id: scope.pending.id, reason: scope.pending.reason } : null,
                    canRequest: role === 'CUSTOMER' && !blocked && !scope.pending,
                    canDecide: role === 'ADMIN' && !blocked, canCancel: role === 'ADMIN' && !blocked && !cancellationBlocked,
                    blockedReason: blocked, cancellationBlockedReason: cancellationBlocked,
                };
            });
        },
        async request(bookingId, actor, raw) { const body = cancellationRequestInput(raw), input = { ...body, hash: createHash('sha256').update(JSON.stringify(body)).digest('hex') }; return run(bookingId, actor, 'CUSTOMER', true, async (c, s) => { const prior = savedReceipt(s, input, actor); if (prior)
            return prior; beforeStart(s); if (date(s.booking.scheduled_start) !== body.expectedScheduledAt)
            fail(409, 'ORDER_VERSION_CONFLICT', 'Lịch của đơn đã thay đổi. Hãy tải lại trước khi yêu cầu hủy.'); if (s.pending)
            fail(409, 'CANCELLATION_ALREADY_REQUESTED', 'Đơn đã có yêu cầu hủy đang chờ quản lý.'); const receipt = { version: 'SERVICE_CANCELLATION_V1', bookingId, operationId: body.operationId, kind: 'REQUESTED', requestId: body.operationId, bookingStatus: s.booking.status }; await history(c, s, actor, s.booking.status, { version: 1, type: 'CUSTOMER_CANCEL_REQUESTED', operationId: body.operationId, actorUserId: actor, requestHash: input.hash, reason: body.reason, cancellationReceipt: receipt }); await notify(c, s, true, 'Đơn #' + bookingId + ' có yêu cầu hủy đang chờ quản lý. Chưa thay đổi trạng thái đơn hoặc phân công.'); return receipt; }); },
        async decide(bookingId, actor, raw) {
            const body = cancellationDecisionInput(raw), input = { ...body, hash: createHash('sha256').update(JSON.stringify(body)).digest('hex') };
            return run(bookingId, actor, 'ADMIN', true, async (c, s) => {
                const prior = savedReceipt(s, input, actor);
                if (prior)
                    return prior;
                const plan = beforeStart(s, { requireAck: body.action !== 'reject' });
                if (s.booking.status !== body.expectedStatus || (plan?.planId ?? null) !== body.expectedPlanId)
                    fail(409, 'ORDER_VERSION_CONFLICT', 'Trạng thái hoặc kế hoạch đã thay đổi. Hãy tải lại trước khi quyết định.');
                if ((s.pending?.id ?? null) !== body.requestId || (['approve', 'reject'].includes(body.action) && !s.pending))
                    fail(409, 'CANCELLATION_REQUEST_CHANGED', 'Yêu cầu hủy đã thay đổi hoặc được xử lý.');
                const cancelled = body.action !== 'reject';
                let cancelledIds = [];
                if (cancelled) {
                    await requireUnpaidServiceCancellation(c, s.booking);
                    for (const a of s.assignments.filter(a => ['ASSIGNED', 'ACCEPTED'].includes(a.status))) {
                        const [u] = await c.execute("UPDATE assignments SET status='CANCELLED' WHERE id=? AND booking_id=? AND status=?", [String(a.id), bookingId, a.status]);
                        if (u.affectedRows !== 1)
                            fail(409, 'CANCELLATION_CONCURRENT_CHANGE', 'Phân công đã thay đổi. Hãy tải lại.');
                        cancelledIds.push(String(a.id));
                    }
                    const snapshot = plan ? { ...plan, termination: { kind: 'CANCELLED', operationId: body.operationId, at: new Date().toISOString() } } : null;
                    const [u] = await c.execute("UPDATE bookings SET status='CANCELLED',staffing_snapshot=? WHERE id=? AND status=?", [snapshot ? JSON.stringify(snapshot) : null, bookingId, s.booking.status]);
                    if (u.affectedRows !== 1)
                        fail(409, 'CANCELLATION_CONCURRENT_CHANGE', 'Trạng thái đơn đã thay đổi. Hãy tải lại.');
                }
                const next = cancelled ? 'CANCELLED' : s.booking.status;
                if (s.pending)
                    await history(c, s, actor, next, { version: 1, type: 'CUSTOMER_CANCEL_RESOLVED', requestId: s.pending.id, status: cancelled ? 'approved' : 'rejected', adminNote: body.reason });
                const receipt = { version: 'SERVICE_CANCELLATION_V1', bookingId, operationId: body.operationId, kind: cancelled ? 'CANCELLED' : 'REJECTED', requestId: body.requestId, bookingStatus: next, cancelledAssignmentIds: cancelledIds, staffingPlanId: plan?.planId ?? null };
                await history(c, s, actor, next, { version: 1, type: 'ADMIN_SERVICE_CANCELLATION_DECIDED', operationId: body.operationId, actorUserId: actor, requestHash: input.hash, reason: body.reason, cancellationReceipt: receipt });
                await notify(c, s, false, cancelled ? 'Đơn #' + bookingId + ' đã được quản lý hủy trước khi bắt đầu. Phân công đã dừng; không chuyển tiền qua thao tác này. Khoản đã nhận (nếu có) cần theo dõi nghĩa vụ hoàn tiền.' : 'Yêu cầu hủy đơn #' + bookingId + ' đã được quản lý từ chối. Xem trạng thái hiện tại trước khi tiếp tục.');
                return receipt;
            });
        },
    };
}
