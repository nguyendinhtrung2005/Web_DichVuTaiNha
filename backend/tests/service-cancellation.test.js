// Transaction doubles only. These cases never claim live MySQL acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServiceCancellations, cancellationRequestInput, cancellationDecisionInput } from '../order-service/src/service-cancellation.js';
const planId = 'b0ac4462-8127-4d37-a465-000000000001', requestOp = 'b0ac4462-8127-4d37-a465-000000000002', decisionOp = 'b0ac4462-8127-4d37-a465-000000000003';
const schedule = '2027-01-01T02:00:00.000Z', request = () => ({ operationId: requestOp, expectedScheduledAt: schedule, reason: 'Synthetic request' }), decision = (requestId = null, action = 'cancel') => ({ operationId: decisionOp, action, expectedStatus: 'CONFIRMED', expectedPlanId: planId, requestId, reason: 'Synthetic public Admin response' });
function fixture(options = {}) {
    const plan = { version: 'STAFFING_V1', source: 'ADMIN_EXPLICIT', planId, branchId: '5', serviceId: '9', requiredStaffCount: 2, employeeIds: ['11', '12'], assignmentIds: ['21', '22'] };
    let state = { booking: { id: '1', customer_id: '2', status: 'CONFIRMED', scheduled_start: schedule, total_amount: '125000.00', required_staff_count: 2, staffing_snapshot: JSON.stringify(plan), ...options.booking }, assignments: options.noAssignments ? [] : [{ id: '21', employee_id: '11', status: 'ASSIGNED', check_in_at: null, check_out_at: null }, { id: '22', employee_id: '12', status: 'ACCEPTED', check_in_at: null, check_out_at: null }], history: options.history || [], notifications: [], payments: options.payments || [], sequence: 100 };
    options.change?.(state);
    const log = [];
    let tail = Promise.resolve(), lostCommit = options.lostCommit;
    const pool = { async getConnection() { let tx, unlock; return { async query(sql) { log.push({ sql }); return [[]]; }, async beginTransaction() { log.push({ sql: 'BEGIN' }); const wait = tail; tail = new Promise(r => { unlock = r; }); await wait; tx = structuredClone(state); }, async execute(sql, args = []) { if(sql.includes("information_schema.tables")&&sql.includes("\'payment_intents\'"))return [[]]; log.push({ sql, args }); if (sql.includes('information_schema.columns'))
                return [Array.from({ length: options.missingSchema ? 0 : 6 }, () => ({}))]; if (sql.includes('information_schema.tables'))
                return [Array.from({ length: options.nonTransactionalAudit ? 8 : 9 }, () => ({}))]; if (sql.startsWith('SELECT id,employee_id,status'))
                return [tx.assignments]; if (sql.startsWith('SELECT * FROM bookings'))
                return [[tx.booking]]; if (sql.startsWith('SELECT id,booking_id AS bookingId'))
                return [tx.history]; if (sql.startsWith('SELECT user_id AS userId'))
                return [[{ userId: '10' + args[0] }]]; if (sql.startsWith('SELECT id FROM users'))
                return [[{ id: '7' }]]; if (sql.startsWith('SELECT id,status,method'))
                return [tx.payments]; if (sql.startsWith('SELECT id FROM booking_items'))
                return [options.entitlement ? [{ id: '3' }] : []]; if (sql.startsWith('SELECT id FROM voucher_redemptions'))
                return [options.voucher ? [{ id: '3' }] : []]; if (sql.startsWith('UPDATE assignments')) {
                const row = tx.assignments.find(a => a.id === args[0]);
                if (!row || row.status !== args[2])
                    return [{ affectedRows: 0 }];
                row.status = 'CANCELLED';
                return [{ affectedRows: 1 }];
            } ; if (sql.startsWith('UPDATE bookings')) {
                tx.booking.status = 'CANCELLED';
                tx.booking.staffing_snapshot = args[0];
                return [{ affectedRows: 1 }];
            } ; if (sql.startsWith('INSERT INTO booking_status_history')) {
                tx.history.push({ id: String(++tx.sequence), bookingId: args[0], changedBy: args[1], status: args[2], note: args[3] });
                return [{ insertId: tx.sequence }];
            } ; if (sql.startsWith('INSERT INTO notifications')) {
                if (options.failNotice && tx.notifications.length === 1)
                    throw Error('SYNTHETIC_NOTICE_FAILURE');
                tx.notifications.push({ userId: args[0], bookingId: args[1], content: args[2] });
                return [{ insertId: tx.notifications.length }];
            } ; throw Error('UNEXPECTED_SQL'); }, async commit() { log.push({ sql: 'COMMIT' }); state = tx; if (lostCommit) {
                lostCommit = false;
                throw Error('SYNTHETIC_COMMIT_RESPONSE_LOST');
            } }, async rollback() { log.push({ sql: 'ROLLBACK' }); if (options.rollbackFails)
                throw Error('SYNTHETIC_ROLLBACK_FAILURE'); }, release() { log.push({ sql: 'RELEASE' }); unlock?.(); unlock = null; }, destroy() { log.push({ sql: 'DESTROY' }); unlock?.(); unlock = null; } }; } };
    return { service: createServiceCancellations(pool), reconstruct: () => createServiceCancellations(pool), get state() { return state; }, log };
}
test('strict request/decision validation rejects spoofed identity, invalid UTC and extra fields before SQL', async () => { for (const input of [{ ...request(), actorUserId: '7' }, { ...request(), expectedScheduledAt: '2026-02-31T02:00:00Z' }, { ...request(), expectedScheduledAt: '2027-01-01T09:00:00+07:00' }, { ...request(), operationId: 'bad' }, { ...request(), reason: 'x' }]) {
    const f = fixture();
    await assert.rejects(f.service.request('1', '2', input), { status: 400 });
    assert.equal(f.log.length, 0);
} for (const input of [{ ...decision(), actorUserId: '2' }, { ...decision(), action: 'refund' }, { ...decision(), expectedPlanId: 'bad' }, { ...decision(), action: 'approve' }])
    assert.throws(() => cancellationDecisionInput(input), { status: 400 }); assert.equal(cancellationRequestInput({ ...request(), reason: '  Synthetic request  ' }).reason, 'Synthetic request'); });
test('Customer request changes only audit/notices and same-key replay never repeats them', async () => { const f = fixture(), first = await f.service.request('1', '2', request()), replayed = await f.service.request('1', '2', request()); assert.deepEqual(first, replayed); assert.equal(first.kind, 'REQUESTED'); assert.equal(f.state.booking.status, 'CONFIRMED'); assert.deepEqual(f.state.assignments.map(a => a.status), ['ASSIGNED', 'ACCEPTED']); assert.equal(f.state.history.length, 1); assert.equal(f.state.notifications.length, 4); await assert.rejects(f.service.request('1', '2', { ...request(), reason: 'Changed reason' }), { code: 'IDEMPOTENCY_CONFLICT' }); assert.ok(f.log.findIndex(c => c.sql.startsWith('SELECT id,employee_id')) < f.log.findIndex(c => c.sql.startsWith('SELECT * FROM bookings'))); });
test('wrong Customer gets404 and cannot inspect/create a cancellation for another account', async () => { const f = fixture(), before = structuredClone(f.state); await assert.rejects(f.service.request('1', '3', request()), { status: 404 }); await assert.rejects(f.service.context('1', '3', 'CUSTOMER'), { status: 404 }); assert.deepEqual(f.state, before); });
test('stale schedule or a different request while one is pending does not write', async () => { const f = fixture(); await assert.rejects(f.service.request('1', '2', { ...request(), expectedScheduledAt: '2027-01-02T02:00:00.000Z' }), { code: 'ORDER_VERSION_CONFLICT' }); await f.service.request('1', '2', request()); await assert.rejects(f.service.request('1', '2', { ...request(), operationId: decisionOp }), { code: 'CANCELLATION_ALREADY_REQUESTED' }); assert.equal(f.state.history.length, 1); });
test('Admin approves an accepted team atomically, closes snapshot and preserves immutable receipts/payment data', async () => { const f = fixture(); await f.service.request('1', '2', request()); const result = await f.service.decide('1', '7', decision(requestOp, 'approve')); assert.equal(result.kind, 'CANCELLED'); assert.deepEqual(result.cancelledAssignmentIds, ['21', '22']); assert.equal(f.state.booking.status, 'CANCELLED'); assert.deepEqual(f.state.assignments.map(a => a.status), ['CANCELLED', 'CANCELLED']); const snapshot = JSON.parse(f.state.booking.staffing_snapshot); assert.equal(snapshot.planId, planId); assert.equal(snapshot.requiredStaffCount, 2); assert.equal(snapshot.termination.operationId, decisionOp); assert.equal(f.state.notifications.length, 7); assert.equal(f.state.history.filter(r => JSON.parse(r.note).type === 'CUSTOMER_CANCEL_RESOLVED').length, 1); const before = structuredClone(f.state); assert.deepEqual(await f.service.decide('1', '7', decision(requestOp, 'approve')), result); assert.deepEqual(f.state, before); assert.equal(f.log.some(c => /UPDATE payments|DELETE|ALTER|DROP/.test(c.sql)), false); });
test('Admin can cancel a genuinely unassigned booking without inventing a staffing plan', async () => { const f = fixture({ noAssignments: true, booking: { status: 'PENDING', required_staff_count: null, staffing_snapshot: null } }), result = await f.service.decide('1', '7', { ...decision(), expectedStatus: 'PENDING', expectedPlanId: null }); assert.equal(result.kind, 'CANCELLED'); assert.deepEqual(result.cancelledAssignmentIds, []); assert.equal(f.state.booking.staffing_snapshot, null); assert.equal(f.state.notifications.length, 1); });
test('rejecting a pending request leaves booking/assignments/snapshot intact and clears pending state', async () => { const f = fixture(); await f.service.request('1', '2', request()); const before = structuredClone({ b: f.state.booking, a: f.state.assignments }); const r = await f.service.decide('1', '7', decision(requestOp, 'reject')); assert.equal(r.kind, 'REJECTED'); assert.deepEqual({ b: f.state.booking, a: f.state.assignments }, before); const context = await f.service.context('1', '2', 'CUSTOMER'); assert.equal(context.pendingRequest, null); assert.equal(context.canRequest, true); });
for (const status of ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'])
    test('terminal/started booking ' + status + ' remains guarded', async () => { const f = fixture({ booking: { status } }); await assert.rejects(f.service.request('1', '2', request()), { code: 'CANCELLATION_NOT_ALLOWED' }); await assert.rejects(f.service.decide('1', '7', { ...decision(), expectedStatus: status }), { code: 'CANCELLATION_NOT_ALLOWED' }); assert.equal(f.log.some(c => c.sql.startsWith('UPDATE')), false); });
test('a started member, check-in or legacy assignments without snapshot cannot be cancelled', async () => { for (const change of [s => s.assignments[1].status = 'IN_PROGRESS', s => s.assignments[1].status = 'DONE', s => s.assignments[0].check_in_at = new Date(), s => { s.booking.required_staff_count = null; s.booking.staffing_snapshot = null; }]) {
    const f = fixture({ change });
    await assert.rejects(f.service.decide('1', '7', decision()), e => e.status === 409);
    assert.equal(f.log.some(c => c.sql.startsWith('UPDATE')), false);
} });
test('stale plan/status/request identities and cross-operation reuse are rejected without mutation', async () => { for (const update of [{ expectedPlanId: decisionOp }, { expectedStatus: 'PENDING' }, { requestId: requestOp }]) {
    const f = fixture();
    await assert.rejects(f.service.decide('1', '7', { ...decision(), ...update }), { status: 409 });
    assert.equal(f.log.some(c => c.sql.startsWith('UPDATE')), false);
} const f = fixture(); await f.service.request('1', '2', request()); await assert.rejects(f.service.decide('1', '7', { ...decision(requestOp, 'approve'), operationId: requestOp }), { code: 'IDEMPOTENCY_CONFLICT' }); });
test('paid/unknown-provider transactions, vouchers and entitlements retain financial guards', async () => { for (const options of [{ payments: [{ status: 'PAID', method: 'CASH', amount: '125000.00', provider_ref: 'CUSTOMER_SIM_V1:1', paid_at: new Date() }] }, { payments: [{ status: 'PENDING', method: 'TRANSFER', amount: '125000.00', provider_ref: 'external-provider', paid_at: null }] }, { voucher: true }, { entitlement: true }]) {
    const f = fixture(options), before = structuredClone(f.state);
    await assert.rejects(f.service.decide('1', '7', decision()), e => ['CANCELLATION_PAYMENT_POLICY_REQUIRED', 'CANCELLATION_BENEFIT_POLICY_REQUIRED'].includes(e.code));
    assert.deepEqual(f.state, before);
} });
test('existing unpaid payment simulation is retained unchanged; cancellation moves no money', async () => { const payments = [{ status: 'PENDING', method: 'CASH', amount: '125000.00', provider_ref: 'CUSTOMER_SIM_V1:1', paid_at: null }], f = fixture({ payments }); await f.service.decide('1', '7', decision()); assert.deepEqual(f.state.payments, payments); assert.equal(f.state.booking.status, 'CANCELLED'); });
test('same-key concurrency stores one request and one approval only', async () => { const f = fixture(), requests = await Promise.all([f.service.request('1', '2', request()), f.service.request('1', '2', request())]); assert.deepEqual(requests[0], requests[1]); const approvals = await Promise.all([f.service.decide('1', '7', decision(requestOp, 'approve')), f.service.decide('1', '7', decision(requestOp, 'approve'))]); assert.deepEqual(approvals[0], approvals[1]); assert.equal(f.state.notifications.length, 7); });
test('notification failure rolls back cancellation, snapshot, assignments and both audit events', async () => { for (const rollbackFails of [false, true]) {
    const f = fixture({ failNotice: true, rollbackFails }), before = structuredClone(f.state);
    await assert.rejects(f.service.decide('1', '7', decision()), /SYNTHETIC_NOTICE_FAILURE/);
    assert.deepEqual(f.state, before);
    assert.equal(f.log.some(c => c.sql === 'COMMIT'), false);
    assert.equal(f.log.some(c => c.sql === 'DESTROY'), rollbackFails);
} });
test('lost commit response recovers exact receipt after reconstruction with no duplicate notices', async () => { const f = fixture({ lostCommit: true }); await assert.rejects(f.service.decide('1', '7', decision()), /SYNTHETIC_COMMIT_RESPONSE_LOST/); const r = await f.reconstruct().decide('1', '7', decision()); assert.equal(r.kind, 'CANCELLED'); assert.equal(f.state.notifications.length, 3); assert.equal(f.state.history.length, 1); });
test('readiness rejects missing columns or nontransactional audit before BEGIN', async () => { for (const options of [{ missingSchema: true }, { nonTransactionalAudit: true }]) {
    const f = fixture(options);
    await assert.rejects(f.service.request('1', '2', request()), { code: 'CANCELLATION_SCHEMA_NOT_READY' });
    assert.equal(f.log.some(c => c.sql === 'BEGIN'), false);
} });
test('former replaced employees do not receive notifications about the current team cancellation', async () => { const f = fixture({ change(s) { s.assignments.push({ id: '19', employee_id: '99', status: 'CANCELLED', check_in_at: null, check_out_at: null }); } }); await f.service.request('1', '2', request()); assert.equal(f.state.notifications.length, 4); assert.equal(f.state.notifications.some(n => n.userId === '1099'), false); });
test('pending staff ACK prevents final cancellation without deleting the durable journal', async () => { const note = JSON.stringify({ kind: 'cleanhome.staff-transition', version: 1, operation: { id: 'pending-cancel-accept', bookingId: '1', assignmentId: '22', employeeId: '12', actorUserId: '1012', fromStatus: 'ASSIGNED', toStatus: 'ACCEPTED' }, ack: { operationId: 'pending-cancel-accept', bookingId: '1', assignmentId: '22', assignmentStatus: 'ACCEPTED', occurredAt: '2026-11-24T00:00:00.000Z', booking: { id: '1', status: 'CONFIRMED', cancellationPending: null } }, staffAcknowledged: false }), f = fixture({ history: [{ id: '50', bookingId: '1', changedBy: '1012', status: 'CONFIRMED', note }] }); await assert.rejects(f.service.decide('1', '7', decision()), { code: 'STAFFING_ACK_PENDING' }); assert.equal(f.state.history[0].note, note); assert.equal(f.log.some(x => x.sql.startsWith('UPDATE')), false); });

test('Admin context advertises paid/benefit blocks while Customer can still request review',async()=>{for(const options of [{payments:[{status:'PAID',paid_at:new Date(),method:'CASH',provider_ref:'CUSTOMER_SIM_V1:1',amount:'125000.00'}]},{voucher:true},{entitlement:true}]){const f=fixture(options),admin=await f.service.context('1','7','ADMIN'),customer=await f.service.context('1','2','CUSTOMER');assert.equal(admin.canCancel,false);assert.ok(['CANCELLATION_PAYMENT_POLICY_REQUIRED','CANCELLATION_BENEFIT_POLICY_REQUIRED'].includes(admin.cancellationBlockedReason));assert.equal(admin.canDecide,true);assert.equal(customer.canRequest,true);assert.equal(customer.planId,null)}});