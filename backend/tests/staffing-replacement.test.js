// Transaction/SQL doubles: these assertions are MOCK_PASS, never MySQL crash evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStaffingChanges, replacementInput } from '../order-service/src/staffing-changes.js';
import { staffingState } from '../shared/staffing-v1.js';

const planId = '15e29582-0dd4-48cd-90ae-000000000001';
const operationId = '15e29582-0dd4-48cd-90ae-000000000002';
const input = () => ({ expectedPlanId: planId, assignmentId: '21', replacementEmployeeId: '13', operationId, reason: 'Synthetic replacement' });
function receipt({ pending = false, started = false } = {}) {
  const toStatus = started ? 'IN_PROGRESS' : 'ACCEPTED';
  return { id: '100', bookingId: '1', changedBy: '101', status: started ? 'IN_PROGRESS' : 'CONFIRMED', note: JSON.stringify({ kind: 'cleanhome.staff-transition', version: 1,
    operation: { id: 'synthetic-existing-operation', bookingId: '1', assignmentId: '21', employeeId: '11', actorUserId: '101', fromStatus: started ? 'ACCEPTED' : 'ASSIGNED', toStatus },
    ack: { operationId: 'synthetic-existing-operation', bookingId: '1', assignmentId: '21', assignmentStatus: toStatus, occurredAt: '2026-11-24T00:00:00.000Z', booking: { id: '1', status: started ? 'IN_PROGRESS' : 'CONFIRMED', cancellationPending: null } }, staffAcknowledged: !pending }) };
}
function fixture(options = {}) {
  const snapshot = { version: 'STAFFING_V1', planId, source: 'ADMIN_EXPLICIT', requiredStaffCount: 2, employeeIds: ['11', '12'], assignmentIds: ['21', '22'], branchId: '5', serviceId: '9' };
  let state = { booking: { id: '1', customer_id: '2', status: 'CONFIRMED', branch_id: '5', required_staff_count: 2, staffing_snapshot: JSON.stringify(snapshot), scheduled_start: new Date(Date.now() + 2 * 86400000), scheduled_end: new Date(Date.now() + 2 * 86400000 + 3600000), ...options.booking },
    assignments: [{ id: '21', employee_id: '11', status: 'ACCEPTED', check_in_at: null, check_out_at: null }, { id: '22', employee_id: '12', status: 'ASSIGNED', check_in_at: null, check_out_at: null }], history: options.history || [], notifications: [], sequence: 22 };
  if (options.change) options.change(state);
  const log = []; let tail = Promise.resolve(), failCommit = options.uncertainCommit === true, failNotification = options.failNotification;
  const pool = { async getConnection() {
    let tx, unlock, committed = false;
    return {
      async query(sql) { log.push(sql); return [[]]; },
      async beginTransaction() { log.push('BEGIN'); },
      async execute(sql, values = []) { if(sql.includes("information_schema.tables")&&sql.includes("\'payment_intents\'"))return [[]];
        log.push(sql);
        if (sql.includes('information_schema.columns')) return [Array.from({ length: options.missingSchema ? 0 : 6 }, () => ({}))];
        if (sql.includes('information_schema.tables')) return [options.missingMapping ? [] : ["bookings","assignments","notifications","branch_services","service_auto_assignment_config","service_required_skills","booking_status_history"].filter(name => sql.includes("'" + name + "'") && !(options.nonTransactionalHistory && name === 'booking_status_history')).map(table_name => ({ table_name }))];
        if (sql.startsWith('SELECT id,employee_id,status,check_in_at')) {
          const wait = tail; tail = new Promise(resolve => { unlock = resolve; }); await wait; tx = structuredClone(state);
          return [tx.assignments];
        }
        if (sql === 'SELECT * FROM bookings WHERE id=? FOR UPDATE') return [[tx.booking]];
        if (sql.startsWith('SELECT id,booking_id AS bookingId')) return [tx.history];
        if (sql.startsWith('SELECT DISTINCT service_id')) return [[{ serviceId: '9' }]];
        if (sql.startsWith('SELECT b.id FROM branches')) return [[{ id: '5' }]];
        if (sql.startsWith('SELECT skills_verified')) return [[{ skills_verified: options.unverified ? 0 : 1 }]];
        if (sql.startsWith('SELECT e.id,e.user_id AS userId FROM employees')) return [options.inactive ? [] : [{ id: values[0], userId: '103' }]];
        if (sql.startsWith('SELECT r.skill_id')) return [options.missingSkill ? [{ skill_id: '8' }] : []];
        if (sql.startsWith('SELECT id FROM employee_availability')) return [options.unavailable ? [] : [{ id: '50' }]];
        if (sql.startsWith('SELECT a.id FROM assignments')) return [options.overlap ? [{ id: '999' }] : []];
        if (sql.startsWith('SELECT e.id,e.user_id AS userId,e.status')) return [[{ id: '11', userId: '101', branchId: '5', verificationStatus: 'VERIFIED', employeeStatus: 'ACTIVE', userStatus: 'ACTIVE', userRole: 'EMPLOYEE' }, { id: '12', userId: '102', branchId: options.peerWrongBranch ? '6' : '5', verificationStatus: options.peerUnverified ? 'PENDING' : 'VERIFIED', employeeStatus: options.inactivePeer ? 'INACTIVE' : 'ACTIVE', userStatus: 'ACTIVE', userRole: 'EMPLOYEE' }]];
        if (sql.startsWith('UPDATE assignments SET status=')) { tx.assignments.find(row => row.id === values[0]).status = 'CANCELLED'; return [{ affectedRows: 1 }]; }
        if (sql.startsWith('INSERT INTO assignments')) { const id = String(++tx.sequence); tx.assignments.push({ id, employee_id: values[1], status: 'ASSIGNED', check_in_at: null, check_out_at: null }); return [{ insertId: id, affectedRows: 1 }]; }
        if (sql.startsWith('UPDATE bookings SET staffing_snapshot')) { tx.booking.staffing_snapshot = values[0]; return [{ affectedRows: 1 }]; }
        if (sql.startsWith('INSERT INTO booking_status_history')) { tx.history.push({ id: '200', bookingId: values[0], changedBy: values[1], status: values[2], note: values[3] }); return [{ affectedRows: 1 }]; }
        if (sql.startsWith('INSERT INTO notifications')) { if (failNotification && tx.notifications.length === 1) throw Error('SYNTHETIC_NOTIFICATION_FAILURE'); tx.notifications.push({ userId: values[0], bookingId: values[1], content: values[2] }); return [{ affectedRows: 1 }]; }
        throw Error('UNEXPECTED_SQL');
      },
      async commit() { log.push('COMMIT'); state = tx; committed = true; if (failCommit) { failCommit = false; throw Error('SYNTHETIC_COMMIT_ACK_LOST'); } },
      async rollback() { log.push('ROLLBACK'); if (options.rollbackFails) throw Error('SYNTHETIC_ROLLBACK_FAILURE'); if (committed) tx = null; },
      release() { log.push('RELEASE'); unlock?.(); },
      destroy() { log.push('DESTROY'); unlock?.(); },
    };
  } };
  return { reconstruct: () => createStaffingChanges(pool), changes: createStaffingChanges(pool), get state() { return state; }, log };
}

test('replacement validates the exact input schema before acquiring any SQL connection', async () => {
  for (const update of [{ expectedPlanId: 'bad' }, { operationId: 'bad' }, { assignmentId: '0' }, { replacementEmployeeId: '0' }, { reason: 'x' }, { actorUserId: '99' }, { requiredStaffCount: 1 }]) {
    const f = fixture(); await assert.rejects(f.changes.replace('1', '7', { ...input(), ...update }), { status: 400 }); assert.equal(f.log.length, 0);
  }
  assert.equal(replacementInput({ ...input(), reason: '  Synthetic reason  ' }).reason, 'Synthetic reason');
});

test('replacement atomically cancels only the old row, preserves count and peer acceptance, records audit and private notifications', async () => {
  const f = fixture(), result = await f.changes.replace('1', '7', input());
  assert.equal(result.requiredStaffCount, 2); assert.deepEqual(result.snapshot.employeeIds, ['13', '12']); assert.deepEqual(result.snapshot.assignmentIds, ['23', '22']);
  assert.equal(result.snapshot.previousPlanId, planId); assert.equal(f.state.booking.status, 'CONFIRMED'); assert.equal(f.state.assignments[0].status, 'CANCELLED'); assert.equal(f.state.assignments[1].status, 'ASSIGNED');
  assert.equal(f.state.assignments[2].status, 'ASSIGNED'); assert.equal(f.state.history.length, 1); assert.equal(f.state.notifications.length, 4);
  assert.deepEqual(new Set(f.state.notifications.map(row => row.userId)), new Set(['101', '102', '103', '2']));
  assert.equal(f.log.some(sql => /DELETE|ALTER|DROP/.test(sql)), false);
  assert.ok(f.log.findIndex(sql => sql.startsWith('SELECT id,employee_id,status')) < f.log.indexOf('SELECT * FROM bookings WHERE id=? FOR UPDATE'));
});

test('the new worker must ACCEPT before the retained accepted worker can start', async () => {
  const f = fixture({ change(s) { s.assignments[1].status = 'ACCEPTED'; } }), result = await f.changes.replace('1', '7', input());
  const rows = f.state.assignments.map(row => ({ id: row.id, employeeId: row.employee_id, status: row.status, userStatus: 'ACTIVE', employeeStatus: 'ACTIVE', userRole: 'EMPLOYEE' }));
  assert.equal(staffingState({ status: 'CONFIRMED', requiredStaffCount: 2, staffingSnapshot: result.snapshot }, rows, { enabled: true }).canStart, false);
  rows[2].status = 'ACCEPTED'; assert.equal(staffingState({ status: 'CONFIRMED', requiredStaffCount: 2, staffingSnapshot: result.snapshot }, rows, { enabled: true }).canStart, true);
});

test('same request replays the durable result without duplicate assignment, history or notifications', async () => {
  const f = fixture(), first = await f.changes.replace('1', '7', input()), second = await f.changes.replace('1', '7', input());
  assert.deepEqual(second, first); assert.equal(f.state.assignments.length, 3); assert.equal(f.state.notifications.length, 4); assert.equal(f.state.history.length, 1);
  for (const change of [{ reason: 'Changed reason' }, { replacementEmployeeId: '14' }]) await assert.rejects(f.changes.replace('1', '7', { ...input(), ...change }), { code: 'IDEMPOTENCY_CONFLICT' });
  await assert.rejects(f.changes.replace('1', '8', input()), { code: 'IDEMPOTENCY_CONFLICT' });
});

test('two concurrent same-key retries create one replacement and one set of notifications', async () => {
  const f = fixture(), results = await Promise.all([f.changes.replace('1', '7', input()), f.changes.replace('1', '7', input())]);
  assert.deepEqual(results[0], results[1]); assert.equal(f.state.assignments.length, 3); assert.equal(f.state.history.length, 1); assert.equal(f.state.notifications.length, 4);
});

test('concurrent competing revisions serialize; a stale expectedPlanId never changes the new plan', async () => {
  const f = fixture(), results = await Promise.allSettled([f.changes.replace('1', '7', input()), f.changes.replace('1', '7', { ...input(), operationId: '15e29582-0dd4-48cd-90ae-000000000003', replacementEmployeeId: '14' })]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1); assert.equal(results.find(r => r.status === 'rejected').reason.code, 'STAFFING_PLAN_CHANGED'); assert.equal(f.state.history.length, 1);
});

test('lost commit acknowledgement is recovered by retrying the durable operation after service reconstruction', async () => {
  const f = fixture({ uncertainCommit: true }); await assert.rejects(f.changes.replace('1', '7', input()), /SYNTHETIC_COMMIT_ACK_LOST/);
  const recovered = await f.reconstruct().replace('1', '7', input()); assert.equal(recovered.snapshot.planId, operationId); assert.equal(f.state.assignments.length, 3); assert.equal(f.state.notifications.length, 4);
});

test('notification failure rolls back old cancellation, new assignment, snapshot and audit together', async () => {
  for (const rollbackFails of [false, true]) { const f = fixture({ failNotification: true, rollbackFails }); await assert.rejects(f.changes.replace('1', '7', input()), /SYNTHETIC_NOTIFICATION_FAILURE/);
    assert.equal(f.state.assignments.length, 2); assert.equal(f.state.assignments[0].status, 'ACCEPTED'); assert.equal(f.state.history.length, 0); assert.equal(f.state.notifications.length, 0);
    assert.equal(JSON.parse(f.state.booking.staffing_snapshot).planId, planId); assert.equal(f.log.includes('COMMIT'), false); assert.equal(f.log.includes('DESTROY'), rollbackFails);
  }
});

for (const status of ['IN_PROGRESS', 'COMPLETED', 'CANCELLED']) test('replacement refuses booking ' + status, async () => {
  const f = fixture({ booking: { status } }); await assert.rejects(f.changes.replace('1', '7', input()), { code: 'STAFFING_CHANGE_NOT_ALLOWED' }); assert.equal(f.log.some(sql => sql.startsWith('UPDATE')), false);
});

test('physical check-in or an earlier start journal blocks changing a nominally confirmed booking', async () => {
  for (const options of [{ change(s) { s.assignments[0].check_in_at = new Date(); } }, { history: [receipt({ started: true })] }]) { const f = fixture(options); await assert.rejects(f.changes.replace('1', '7', input()), { code: 'STAFFING_CHANGE_NOT_ALLOWED' }); }
});

test('unacknowledged ACCEPT is preserved; replacement must wait instead of stranding recovery', async () => {
  const f = fixture({ history: [receipt({ pending: true })] }); await assert.rejects(f.changes.replace('1', '7', input()), { code: 'STAFFING_ACK_PENDING' }); assert.equal(f.state.assignments[0].status, 'ACCEPTED');
  const ready = fixture({ history: [receipt()] }); await ready.changes.replace('1', '7', input()); assert.equal(ready.state.history[0].note, receipt().note);
});

test('pending cancellation, legacy snapshot and stale plan fail closed without SQL writes', async () => {
  const scenarios = [[{ history: [{ note: JSON.stringify({ version: 1, type: 'CUSTOMER_CANCEL_REQUESTED' }) }] }, 'CANCELLATION_PENDING'], [{ booking: { required_staff_count: null, staffing_snapshot: null } }, 'STAFFING_POLICY_REQUIRED']];
  for (const [options, code] of scenarios) { const f = fixture(options); await assert.rejects(f.changes.replace('1', '7', input()), { code }); assert.equal(f.log.some(sql => sql.startsWith('UPDATE')), false); }
  const f = fixture(); await assert.rejects(f.changes.replace('1', '7', { ...input(), expectedPlanId: operationId }), { code: 'STAFFING_PLAN_CHANGED' });
});

test('invalid membership, duplicate employee, absent availability, skill mismatch and overlap cannot replace a worker', async () => {
  const scenarios = [[{ overlap: true }, 'SCHEDULE_CONFLICT'], [{ unavailable: true }, 'EMPLOYEE_NOT_AVAILABLE'], [{ missingSkill: true }, 'EMPLOYEE_SKILL_MISMATCH'], [{ inactive: true }, 'EMPLOYEE_UNAVAILABLE'], [{ inactivePeer: true }, 'TEAM_REPLACEMENT_REQUIRED'], [{ peerWrongBranch: true }, 'TEAM_REPLACEMENT_REQUIRED'], [{ peerUnverified: true }, 'TEAM_REPLACEMENT_REQUIRED'], [{ unverified: true }, 'SKILLS_UNVERIFIED'], [{ change(s) { s.assignments[1].employee_id = '99'; } }, 'STAFFING_POLICY_INVALID']];
  for (const [options, code] of scenarios) { const f = fixture(options); await assert.rejects(f.changes.replace('1', '7', input()), { code }); assert.equal(f.log.some(sql => sql.startsWith('UPDATE')), false); }
  for (const update of [{ replacementEmployeeId: '12' }, { assignmentId: '99' }]) { const f = fixture(); await assert.rejects(f.changes.replace('1', '7', { ...input(), ...update }), { code: 'REPLACEMENT_NOT_ELIGIBLE' }); }
});

test('a cancelled/rejected planned worker can be replaced without deleting their historical assignment', async () => {
  for (const status of ['CANCELLED', 'REJECTED']) { const f = fixture({ change(s) { s.assignments[0].status = status; } }); await f.changes.replace('1', '7', input()); assert.equal(f.state.assignments[0].status, 'CANCELLED'); assert.equal(f.state.assignments.length, 3); }
});

test('missing staffing/notification or mapping schema is a 503 before beginning any transaction', async () => {
  for (const options of [{ missingSchema: true }, { missingMapping: true }]) { const f = fixture(options); await assert.rejects(f.changes.replace('1', '7', input()), { status: 503, code: 'STAFFING_SCHEMA_NOT_READY' }); assert.equal(f.log.includes('BEGIN'), false); }
});

test('transaction guard refuses non-InnoDB audit history before any writes', async () => { const f = fixture({ nonTransactionalHistory: true }); await assert.rejects(f.changes.replace('1', '7', input()), { status: 503, code: 'STAFFING_SCHEMA_NOT_READY' }); assert.equal(f.log.some(sql => sql === 'BEGIN' || sql.startsWith('UPDATE') || sql.startsWith('INSERT')), false); });
