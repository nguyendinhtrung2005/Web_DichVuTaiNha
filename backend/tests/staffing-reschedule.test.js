// SQL/transaction doubles only. MySQL/E2E must run separately after the disk guard is safe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStaffingRescheduler, rescheduleInput } from '../order-service/src/staffing-reschedule.js';
import { staffingState } from '../shared/staffing-v1.js';
import { StaffJobService } from '../staff-service/src/job-service.js';
const planId = '15e29582-0dd4-48cd-90ae-000000000001', operationId = '15e29582-0dd4-48cd-90ae-000000000004';
const date = days => { const value = new Date(Date.now() + days * 86400000); value.setUTCHours(2, 0, 0, 0); return value; };
const valid = () => ({ expectedPlanId: planId, scheduledAt: date(4).toISOString(), operationId, reason: 'Synthetic reschedule' });
function journal(pending = false, started = false) {
  const toStatus = started ? 'IN_PROGRESS' : 'ACCEPTED';
  return { id: '100', bookingId: '1', changedBy: '1011', status: started ? 'IN_PROGRESS' : 'CONFIRMED', note: JSON.stringify({ kind: 'cleanhome.staff-transition', version: 1,
    operation: { id: 'old-schedule-operation', bookingId: '1', assignmentId: '21', employeeId: '11', actorUserId: '1011', fromStatus: started ? 'ACCEPTED' : 'ASSIGNED', toStatus },
    ack: { operationId: 'old-schedule-operation', bookingId: '1', assignmentId: '21', assignmentStatus: toStatus, occurredAt: '2026-11-24T00:00:00.000Z', booking: { id: '1', status: started ? 'IN_PROGRESS' : 'CONFIRMED', cancellationPending: null } }, staffAcknowledged: !pending }) };
}
function fixture(options = {}) {
  const plan = { version: 'STAFFING_V1', planId, source: 'ADMIN_EXPLICIT', requiredStaffCount: 2, employeeIds: ['12', '11'], assignmentIds: ['22', '21'], branchId: '5', serviceId: '9' };
  let state = { booking: { id: '1', customer_id: '2', branch_id: '5', status: 'CONFIRMED', required_staff_count: 2, staffing_snapshot: JSON.stringify(plan), scheduled_start: date(2), scheduled_end: new Date(date(2).getTime() + 3600000), total_amount: '120000.00', ...options.booking }, assignments: [{ id: '21', employee_id: '11', status: options.states?.[0] || 'ASSIGNED', check_in_at: null, check_out_at: null }, { id: '22', employee_id: '12', status: options.states?.[1] || 'ASSIGNED', check_in_at: null, check_out_at: null }], history: options.history || [], notifications: [], sequence: 22 };
  options.change?.(state); const log = []; let tail = Promise.resolve(), lostCommit = options.lostCommit;
  const pool = { async getConnection() {
    let tx, unlock; return {
      async query(sql) { log.push({ sql }); return [[]]; }, async beginTransaction() { log.push({ sql: 'BEGIN' }); },
      async execute(sql, values = []) { if(sql.includes("information_schema.tables")&&sql.includes("\'payment_intents\'"))return [[]]; log.push({ sql, values });
        if (sql.includes('information_schema.columns')) return [Array.from({ length: options.missingSchema ? 0 : 6 }, () => ({}))];
        if (sql.includes('information_schema.tables')) return [options.missingMapping ? [] : ["bookings","assignments","notifications","branch_services","service_auto_assignment_config","service_required_skills","employee_availability","voucher_redemptions","booking_status_history"].filter(name => sql.includes("'" + name + "'") && !(options.nonTransactionalHistory && name === 'booking_status_history')).map(table_name => ({ table_name }))];
        if (sql.startsWith('SELECT id,employee_id,status,check_in_at')) { const wait = tail; tail = new Promise(r => { unlock = r; }); await wait; tx = structuredClone(state); return [tx.assignments]; }
        if (sql === 'SELECT * FROM bookings WHERE id=? FOR UPDATE') return [[tx.booking]];
        if (sql.startsWith('SELECT id,booking_id AS bookingId')) return [tx.history];
        if (sql.startsWith('SELECT id FROM booking_items')) return [options.entitlement ? [{ id: '9' }] : []];
        if (sql.startsWith('SELECT id FROM voucher_redemptions')) return [options.voucher ? [{ id: '9' }] : []];
        if (sql.startsWith('SELECT DISTINCT service_id')) return [[{ serviceId: '9' }]];
        if (sql.startsWith('SELECT b.id FROM branches')) return [[{ id: '5' }]];
        if (sql.startsWith('SELECT skills_verified')) return [[{ skills_verified: 1 }]];
        if (sql.startsWith('SELECT e.id,e.user_id AS userId')) return [options.inactive === values[0] ? [] : [{ id: values[0], userId: '10' + values[0] }]];
        if (sql.startsWith('SELECT r.skill_id')) return [options.skillMissing === values[0] ? [{ skill_id: '3' }] : []];
        if (sql.startsWith('SELECT id FROM employee_availability')) return [options.unavailable === values[0] ? [] : [{ id: '9' }]];
        if (sql.startsWith('SELECT a.id FROM assignments')) return [options.overlap === values[0] ? [{ id: '99' }] : []];
        if (sql.startsWith('UPDATE assignments SET status=')) { tx.assignments.find(a => a.id === values[0]).status = 'CANCELLED'; return [{ affectedRows: 1 }]; }
        if (sql.startsWith('INSERT INTO assignments')) { if (options.failSecond && tx.sequence === 23) throw Error('SYNTHETIC_SECOND_ASSIGNMENT_FAILURE'); const id = String(++tx.sequence); tx.assignments.push({ id, employee_id: values[1], status: 'ASSIGNED', check_in_at: null, check_out_at: null }); return [{ insertId: id }]; }
        if (sql.startsWith('UPDATE bookings SET scheduled_start=')) { tx.booking.scheduled_start = values[0]; tx.booking.scheduled_end = values[1]; tx.booking.staffing_snapshot = values[2]; return [{ affectedRows: 1 }]; }
        if (sql.startsWith('INSERT INTO booking_status_history')) { tx.history.push({ id: '200', bookingId: values[0], changedBy: values[1], status: values[2], note: values[3] }); return [{ affectedRows: 1 }]; }
        if (sql.startsWith('INSERT INTO notifications')) { if (options.failNotification && tx.notifications.length === 1) throw Error('SYNTHETIC_NOTIFICATION_FAILURE'); tx.notifications.push({ userId: values[0], content: values[2] }); return [{ affectedRows: 1 }]; }
        throw Error('UNEXPECTED_SQL');
      },
      async commit() { log.push({ sql: 'COMMIT' }); state = tx; if (lostCommit) { lostCommit = false; throw Error('SYNTHETIC_COMMIT_ACK_LOST'); } },
      async rollback() { log.push({ sql: 'ROLLBACK' }); if (options.rollbackFails) throw Error('SYNTHETIC_ROLLBACK_FAILURE'); },
      release() { log.push({ sql: 'RELEASE' }); unlock?.(); }, destroy() { log.push({ sql: 'DESTROY' }); unlock?.(); },
    };
  } };
  return { rescheduler: createStaffingRescheduler(pool), reconstruct: () => createStaffingRescheduler(pool), get state() { return state; }, log };
}

test('reschedule validates exact input, real calendar UTC and rejects actor/count/worker overrides before SQL', async () => {
  for (const update of [{ expectedPlanId: 'bad' }, { operationId: 'bad' }, { scheduledAt: '2026-02-31T02:00:00.000Z' }, { scheduledAt: '2026-11-25T09:00:00+07:00' }, { scheduledAt: '2026-11-25T02:00:01Z' }, { requiredStaffCount: 1 }, { employeeIds: ['99'] }, { actorUserId: '99' }, { reason: 'x' }]) { const f = fixture(); await assert.rejects(f.rescheduler.reschedule('1', '7', { ...valid(), ...update }), { status: 400 }); assert.equal(f.log.length, 0); }
  assert.equal(rescheduleInput({ ...valid(), scheduledAt: date(4).toISOString().replace('.000Z', 'Z') }).scheduledAt, date(4).toISOString());
});
for (const states of [['ASSIGNED', 'ASSIGNED'], ['ACCEPTED', 'ASSIGNED'], ['ACCEPTED', 'ACCEPTED']]) test('reschedule atomically resets all confirmations for ' + states.join('/'), async () => {
  const f = fixture({ states, history: states.includes('ACCEPTED') ? [journal()] : [] }), oldJournal = f.state.history[0]?.note;
  const result = await f.rescheduler.reschedule('1', '7', valid());
  assert.equal(result.requiredStaffCount, 2); assert.deepEqual(result.snapshot.employeeIds, ['12', '11']); assert.deepEqual(result.snapshot.assignmentIds, ['23', '24']); assert.equal(result.snapshot.previousPlanId, planId);
  assert.equal(f.state.booking.status, 'CONFIRMED'); assert.equal(f.state.booking.total_amount, '120000.00'); assert.equal(f.state.booking.scheduled_start.toISOString(), valid().scheduledAt); assert.equal(f.state.booking.scheduled_end - f.state.booking.scheduled_start, 3600000);
  assert.deepEqual(f.state.assignments.map(a => a.status), ['CANCELLED', 'CANCELLED', 'ASSIGNED', 'ASSIGNED']); assert.deepEqual(f.state.assignments.slice(2).map(a => a.employee_id), ['12', '11']);
  assert.equal(f.state.notifications.length, 3); assert.equal(f.state.history.filter(h => JSON.parse(h.note).type === 'ADMIN_STAFF_RESCHEDULED').length, 1); if (oldJournal) assert.equal(f.state.history[0].note, oldJournal);
  assert.equal(f.log.some(c => /DELETE|ALTER|DROP|UPDATE payments/.test(c.sql)), false);
  assert.ok(f.log.findIndex(c => c.sql.startsWith('SELECT id,employee_id,status')) < f.log.findIndex(c => c.sql === 'SELECT * FROM bookings WHERE id=? FOR UPDATE'));
  assert.deepEqual(f.log.filter(c => c.sql.startsWith('SELECT e.id,e.user_id')).map(c => c.values[0]), ['11', '12']);
});

test('old ACCEPTED receipts cannot make the new assignment generation ready; everyone must accept again', async () => {
  const f = fixture({ states: ['ACCEPTED', 'ACCEPTED'], history: [journal()] }), result = await f.rescheduler.reschedule('1', '7', valid());
  const roster = f.state.assignments.map(row => ({ id: row.id, employeeId: row.employee_id, status: row.status, employeeStatus: 'ACTIVE', userStatus: 'ACTIVE', userRole: 'EMPLOYEE' }));
  const booking = { status: 'CONFIRMED', requiredStaffCount: 2, staffingSnapshot: result.snapshot };
  assert.equal(staffingState(booking, roster, { enabled: true }).canStart, false); roster[2].status = 'ACCEPTED'; assert.equal(staffingState(booking, roster, { enabled: true }).canStart, false); roster[3].status = 'ACCEPTED'; assert.equal(staffingState(booking, roster, { enabled: true }).canStart, true);
});

test('Staff rejects a cancelled old-generation acceptance before even looking up its immutable old receipt', async () => {
  let rpcCalls = 0, writes = 0; const service = new StaffJobService({ repository: {
    async findEmployeeByUserId() { return { id: '11', status: 'ACTIVE', userStatus: 'ACTIVE', userRole: 'EMPLOYEE', verificationStatus: 'VERIFIED' }; },
    async withLockedAssignment(employee, id, callback) { return callback({ assignment: { id, employeeId: employee, bookingId: '1', status: 'CANCELLED', bookingStatus: 'CONFIRMED' }, async updateStatus() { writes++; } }); },
  }, orderClient: { async getAssignmentTransition() { rpcCalls++; throw Error('Old receipt must not be reused'); } } });
  await assert.rejects(service.advance({ userId: '1011' }, '21', { status: 'ACCEPTED', idempotencyKey: 'old-key' }), { status: 409, code: 'INVALID_TRANSITION' }); assert.equal(rpcCalls, 0); assert.equal(writes, 0);
});

test('reschedule idempotency replays once and rejects changed payload or actor', async () => {
  const f = fixture(), first = await f.rescheduler.reschedule('1', '7', valid()), replay = await f.rescheduler.reschedule('1', '7', valid()); assert.deepEqual(replay, first); assert.equal(f.state.assignments.length, 4); assert.equal(f.state.notifications.length, 3);
  for (const update of [{ scheduledAt: date(5).toISOString() }, { reason: 'Another reason' }]) await assert.rejects(f.rescheduler.reschedule('1', '7', { ...valid(), ...update }), { code: 'IDEMPOTENCY_CONFLICT' });
  await assert.rejects(f.rescheduler.reschedule('1', '8', valid()), { code: 'IDEMPOTENCY_CONFLICT' });
});
test('concurrent same-key and competing reschedules create only one assignment generation', async () => {
  const same = fixture(), results = await Promise.all([same.rescheduler.reschedule('1', '7', valid()), same.rescheduler.reschedule('1', '7', valid())]); assert.deepEqual(results[0], results[1]); assert.equal(same.state.assignments.length, 4);
  const f = fixture(), raced = await Promise.allSettled([f.rescheduler.reschedule('1', '7', valid()), f.rescheduler.reschedule('1', '7', { ...valid(), operationId: '15e29582-0dd4-48cd-90ae-000000000005', scheduledAt: date(5).toISOString() })]); assert.equal(raced.filter(r => r.status === 'fulfilled').length, 1); assert.equal(raced.find(r => r.status === 'rejected').reason.code, 'STAFFING_PLAN_CHANGED'); assert.equal(f.state.assignments.length, 4); assert.equal(f.state.notifications.length, 3);
});
test('lost commit response recovers after service reconstruction with no repeated reset or notification', async () => {
  const f = fixture({ lostCommit: true }); await assert.rejects(f.rescheduler.reschedule('1', '7', valid()), /SYNTHETIC_COMMIT_ACK_LOST/); const result = await f.reconstruct().reschedule('1', '7', valid()); assert.equal(result.snapshot.planId, operationId); assert.equal(f.state.assignments.length, 4); assert.equal(f.state.notifications.length, 3);
});
test('second insert and notification failure roll back schedule, confirmations, snapshot and audit atomically', async () => {
  for (const options of [{ failSecond: true }, { failNotification: true }, { failNotification: true, rollbackFails: true }]) { const f = fixture({ ...options, states: ['ACCEPTED', 'ACCEPTED'] }), before = structuredClone(f.state); await assert.rejects(f.rescheduler.reschedule('1', '7', valid())); assert.deepEqual(f.state, before); assert.equal(f.log.some(c => c.sql === 'COMMIT'), false); assert.equal(f.log.some(c => c.sql === 'DESTROY'), Boolean(options.rollbackFails)); }
});
for (const status of ['IN_PROGRESS', 'COMPLETED', 'CANCELLED']) test('reschedule refuses booking ' + status, async () => {
  const f = fixture({ booking: { status } }); await assert.rejects(f.rescheduler.reschedule('1', '7', valid()), { code: 'STAFFING_CHANGE_NOT_ALLOWED' }); assert.equal(f.log.some(c => c.sql.startsWith('UPDATE')), false);
});
test('started/done/check-in or historical start receipt always blocks reschedule', async () => {
  for (const options of [{ states: ['IN_PROGRESS', 'ACCEPTED'] }, { states: ['DONE', 'ASSIGNED'] }, { change(s) { s.assignments[0].check_in_at = new Date(); } }, { history: [journal(false, true)] }]) { const f = fixture(options); await assert.rejects(f.rescheduler.reschedule('1', '7', valid()), { code: 'STAFFING_CHANGE_NOT_ALLOWED' }); }
});
test('pending ACK, cancellation, missing snapshot and missing schema retain fail-closed guards', async () => {
  for (const [options, code] of [[{ history: [journal(true)] }, 'STAFFING_ACK_PENDING'], [{ history: [{ note: JSON.stringify({ version: 1, type: 'CUSTOMER_CANCEL_REQUESTED' }) }] }, 'CANCELLATION_PENDING'], [{ booking: { required_staff_count: null, staffing_snapshot: null } }, 'STAFFING_POLICY_REQUIRED'], [{ missingSchema: true }, 'STAFFING_SCHEMA_NOT_READY'], [{ missingMapping: true }, 'STAFFING_SCHEMA_NOT_READY']]) { const f = fixture(options); await assert.rejects(f.rescheduler.reschedule('1', '7', valid()), { code }); assert.equal(f.log.some(c => c.sql.startsWith('UPDATE')), false); }
});
test('every worker needs availability, active verified identity, skills and no overlap for the entire new schedule', async () => {
  for (const [options, code] of [[{ inactive: '12' }, 'EMPLOYEE_UNAVAILABLE'], [{ skillMissing: '12' }, 'EMPLOYEE_SKILL_MISMATCH'], [{ unavailable: '12' }, 'EMPLOYEE_NOT_AVAILABLE'], [{ overlap: '12' }, 'SCHEDULE_CONFLICT']]) { const f = fixture(options); await assert.rejects(f.rescheduler.reschedule('1', '7', valid()), { code }); assert.equal(f.log.some(c => c.sql.startsWith('UPDATE')), false); }
});
test('past/non-service-slot/unchanged schedule and invalid membership never reset confirmations', async () => {
  const noon = date(4); noon.setUTCHours(5); const halfStep = date(4); halfStep.setUTCMinutes(15);
  for (const scheduledAt of [date(-1).toISOString(), noon.toISOString(), halfStep.toISOString(), date(2).toISOString()]) { const f = fixture(); await assert.rejects(f.rescheduler.reschedule('1', '7', { ...valid(), scheduledAt }), { status: 422 }); assert.equal(f.log.some(c => c.sql.startsWith('UPDATE')), false); }
  const f = fixture({ change(s) { s.assignments[0].employee_id = '99'; } }); await assert.rejects(f.rescheduler.reschedule('1', '7', valid()), { code: 'STAFFING_POLICY_INVALID' });
});

test('reschedule keeps financial guards for entitlement/voucher bookings without changing money or confirmations',async()=>{
 for(const options of [{entitlement:true},{voucher:true}]){const f=fixture(options),before=structuredClone(f.state);await assert.rejects(f.rescheduler.reschedule('1','7',valid()),{code:'RESCHEDULE_BILLING_POLICY_REQUIRED'});assert.deepEqual(f.state,before);assert.equal(f.log.some(c=>c.sql.startsWith('UPDATE')),false);}
});

test('transaction guard refuses non-InnoDB audit history before any writes', async () => { const f = fixture({ nonTransactionalHistory: true }); await assert.rejects(f.rescheduler.reschedule('1', '7', valid()), { status: 503, code: 'STAFFING_SCHEMA_NOT_READY' }); assert.equal(f.log.some(c => c.sql === 'BEGIN' || c.sql.startsWith('UPDATE') || c.sql.startsWith('INSERT')), false); });
