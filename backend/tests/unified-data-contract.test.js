// Compatibility projections only. SQL doubles never access MySQL or change stored values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MysqlStaffRepository } from '../staff-service/src/repository.js';
import { MysqlOrderRepository } from '../order-service/src/repository.js';
import { jobDto } from '../staff-service/src/mapping.js';
import { StaffIncomeService } from '../staff-service/src/income-service.js';
import { transitionDecision } from '../order-service/src/domain.js';

const sample = (overrides = {}) => ({ id: '12', bookingId: '80', employeeId: '9', status: 'ASSIGNED', bookingStatus: 'CONFIRMED', scheduledStart: '2026-11-05 02:00:00', scheduledEnd: '2026-11-05 04:00:00', assignedAt: '2026-11-04 02:00:00', checkInAt: '2026-11-05 02:00:00', checkOutAt: '2026-11-05 04:00:00', ...overrides });
function staffRepository(rows) {
  const calls = [];
  const connection = {
    async query(sql, params) { calls.push({ sql, params }); return [sql.includes('FROM assignments') ? rows : []]; },
    async execute(sql, params) { calls.push({ sql, params }); if (/^(UPDATE|INSERT|DELETE)/.test(sql)) assert.fail('Read adapter must not write'); return [sql.includes('COUNT(*)') ? [{ total: rows.length }] : rows]; },
    release() {},
  };
  return { repository: new MysqlStaffRepository({ async getConnection() { return connection; } }), calls };
}

test('Staff reads Customer version1 contact snapshots without exposing phone on list cards and retains flat snapshots', () => {
  const contact = { name: 'Synthetic recipient', address: 'Synthetic Customer address', phone: 'fixture-contact' };
  const row = sample({ addressSnapshot: JSON.stringify({ version: 1, contact, specialRequest: 'synthetic-only' }), customerName: 'Account name', customerPhone: 'account-phone' });
  const detail = jobDto(row, [], true);
  assert.equal(detail.contact.name, contact.name); assert.equal(detail.contact.address, contact.address); assert.equal(detail.contact.phone, contact.phone);
  assert.equal(jobDto(row).contact.phone, undefined);
  const legacy = jobDto(sample({ addressSnapshot: { recipient: 'Legacy recipient', address_text: 'Legacy address' } }));
  assert.equal(legacy.contact.name, 'Legacy recipient'); assert.equal(legacy.contact.address, 'Legacy address');
});

test('native Staff projects canonical completed assignments into existing income eligibility without changing policy or stored rows', async () => {
  const raw = [sample({ status: 'COMPLETED' }), sample({ id: '13', status: 'DONE' }), sample({ id: '14', status: 'REJECTED' })];
  const before = structuredClone(raw), f = staffRepository(raw);
  const rows = await f.repository.findIncomeAssignments('9', { fromUtc: '2026-10-31 17:00:00', toUtc: '2026-11-30 17:00:00' });
  assert.deepEqual(rows.map(row => row.status), ['DONE', 'DONE', 'CANCELLED']);
  const service = new StaffIncomeService({ repository: f.repository, env: {} });
  assert.equal(service.classify(rows[0]).eligible, true); assert.equal(service.classify(rows[1]).eligible, true); assert.equal(service.classify(rows[2]).eligible, false);
  assert.deepEqual(raw, before); assert.ok(f.calls.every(call => !/^(UPDATE|INSERT|DELETE)/.test(call.sql)));
});

test('Staff roster/list completion filters support both stored dialects with bound ownership', async () => {
  const f = staffRepository([sample({ status: 'COMPLETED' }), sample({ id: '13', status: 'REJECTED' })]);
  assert.deepEqual((await f.repository.findTeamRoster('9', '12', '80')).map(row => row.status), ['DONE', 'CANCELLED']);
  const page = await f.repository.findJobs('9', { status: 'DONE', page: 1, pageSize: 20, sort: 'asc' });
  assert.equal(page.items[0].status, 'DONE');
  const query = f.calls.find(call => call.sql.includes('ORDER BY b.scheduled_start'));
  assert.deepEqual(query.params.slice(0, 3), ['9', 'DONE', 'COMPLETED']);
  assert.match(query.sql, /a\.status IN \(\?, \?\)/);
});

test('native Order accepts the assigned replacement when an older Admin assignment is REJECTED, using read projections only', async () => {
  const raw = [{ id: '12', bookingId: '80', employeeId: '9', actorUserId: '7', status: 'ASSIGNED', employeeStatus: 'ACTIVE', userStatus: 'ACTIVE', userRole: 'EMPLOYEE' }, { id: '13', bookingId: '80', employeeId: '10', actorUserId: '8', status: 'REJECTED', employeeStatus: 'ACTIVE', userStatus: 'ACTIVE', userRole: 'EMPLOYEE' }];
  const before = structuredClone(raw), op = { id: 'read-compatibility', bookingId: '80', assignmentId: '12', employeeId: '9', actorUserId: '7', fromStatus: 'ASSIGNED', toStatus: 'ACCEPTED' };
  const connection = {
    async query() { return [[]]; }, async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
    async execute(sql) {
      assert.ok(!/^(UPDATE|INSERT|DELETE)/.test(sql));
      if (sql.includes('GET_LOCK') || sql.includes('RELEASE_LOCK')) return [[{ acquired: 1, released: 1 }]];
      if (sql.includes('SELECT id, status FROM bookings')) return [[{ id: '80', status: 'CONFIRMED' }]];
      if (sql.includes('FROM assignments a')) return [raw];
      return [[]];
    },
  };
  const repository = new MysqlOrderRepository({ async getConnection() { return connection; } });
  await repository.transactOperation(op, async tx => {
    assert.equal(tx.assignments[1].status, 'CANCELLED');
    assert.equal(transitionDecision({ booking: tx.booking, assignments: tx.assignments, records: [] }, op).bookingStatus, 'CONFIRMED');
    assert.throws(() => transitionDecision({ booking: tx.booking, assignments: [{ ...tx.assignments[0], status: 'UNTRUSTED' }], records: [] }, op), error => error.code === 'DATA_INTEGRITY_ERROR');
  });
  assert.deepEqual(raw, before);
});