import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingDecision, canonicalRegionKey } from '../order-service/src/booking-auto-assignment.js';
import { automateBooking } from '../order-service/src/repository.portal.js';

const start = new Date('2030-01-02T02:00:00.000Z');
const valid = {
  regionKey: 'phuong 1',
  branchMatches: [{ id: '1', status: 'ACTIVE' }],
  serviceActive: true,
  serviceEnabled: true,
  skillsConfigured: true,
  durationMinutes: 60,
  scheduledStart: start,
  qualifiedEmployees: ['9'],
  availabilityConfigured: true,
  availableEmployees: ['9'],
};

test('region matching uses canonical Vietnamese keys without guessing from address text', () => {
  assert.equal(canonicalRegionKey('  Phường Đa Kao  '), 'phuong da kao');
  assert.equal(canonicalRegionKey(''), null);
  assert.equal(bookingDecision({ ...valid, regionKey: null }).state, 'NEEDS_ADMIN');
});

test('booking decision auto-confirms only when the complete server-verified inputs are present', () => {
  assert.deepEqual(bookingDecision(valid), {
    state: 'AUTO_CONFIRMED',
    reason: 'Đã xác minh dịch vụ, chi nhánh, thời lượng, kỹ năng và availability; hệ thống tự xác nhận và phân công.',
  });
});

test('an otherwise eligible booking without a qualified worker enters dispatch queue', () => {
  assert.equal(bookingDecision({ ...valid, qualifiedEmployees: [] }).state, 'NEEDS_DISPATCH');
  assert.equal(bookingDecision({ ...valid, availableEmployees: [] }).state, 'NEEDS_DISPATCH');
});

test('missing or ambiguous routing/configuration never auto-confirms', () => {
  const cases = [
    [{ branchMatches: [] }, 'NEEDS_ADMIN', 'Chưa có vùng phục vụ được xác nhận'],
    [{ branchMatches: [{ id: '1', status: 'ACTIVE' }, { id: '2', status: 'ACTIVE' }] }, 'NEEDS_ADMIN', 'khớp 2 chi nhánh'],
    [{ branchMatches: [{ id: '1', status: 'INACTIVE' }] }, 'NEEDS_ADMIN', 'không hoạt động'],
    [{ serviceActive: false }, 'NEEDS_ADMIN', 'đã ngừng hoạt động'],
    [{ serviceEnabled: false }, 'NEEDS_ADMIN', 'chưa xác nhận chi nhánh'],
    [{ skillsConfigured: false }, 'NEEDS_ADMIN', 'kỹ năng bắt buộc'],
    [{ durationMinutes: null }, 'NEEDS_ADMIN', 'thời lượng'],
    [{ scheduledStart: new Date(Number.NaN) }, 'NEEDS_ADMIN', 'Lịch thực hiện'],
    [{ availabilityConfigured: false }, 'NEEDS_ADMIN', 'availability'],
  ];
  for (const [changes, state, reason] of cases) {
    const result = bookingDecision({ ...valid, ...changes });
    assert.equal(result.state, state);
    assert.match(result.reason, new RegExp(reason, 'i'));
  }
});

test('Customer booking automation persists an automatic assignment in the same transaction', async () => {
  const calls = [];
  const scheduledStart = new Date('2030-01-02T02:00:00.000Z');
  const scheduledEnd = new Date('2030-01-02T03:00:00.000Z');
  const connection = {
    async execute(sql, values = []) {
      calls.push({ sql, values });
      if (sql.includes('SELECT DISTINCT b.id')) return [[{ id: '1', status: 'ACTIVE' }]];
      if (sql.includes('SELECT is_active FROM services')) return [[{ is_active: 1 }]];
      if (sql.includes('SELECT is_active FROM branch_services')) return [[{ is_active: 1 }]];
      if (sql.includes('SELECT skills_verified')) return [[{ skills_verified: 1 }]];
      if (sql.includes('SELECT e.id FROM employees')) return [[{ id: '9' }]];
      if (sql.includes('SELECT employee_id, starts_at, ends_at')) return [[{
        employee_id: '9', starts_at: new Date('2030-01-02T01:00:00Z'), ends_at: new Date('2030-01-02T04:00:00Z'),
      }]];
      if (sql.includes('SELECT DISTINCT a.employee_id')) return [[]];
      if (sql.startsWith('UPDATE bookings')) return [[{ affectedRows: 1 }]];
      if (sql.startsWith('INSERT INTO assignments')) return [[{ affectedRows: 1 }]];
      if (sql.startsWith('INSERT INTO booking_decision_history')) return [[{ affectedRows: 1 }]];
      if (sql.startsWith('INSERT INTO booking_status_history')) return [[{ affectedRows: 1 }]];
      throw new Error('Unexpected SQL: ' + sql);
    },
  };
  const decision = await automateBooking(connection, {
    bookingId: '17', customerId: '2', serviceId: '1', region: 'Nam Từ Liêm',
    scheduledStart, scheduledEnd, durationMinutes: 60,
  });
  assert.equal(decision.state, 'AUTO_CONFIRMED');
  const update = calls.find(({ sql }) => sql.startsWith('UPDATE bookings'));
  assert.deepEqual(update.values.slice(3, 7), [60, 'CONFIRMED', 'AUTO_CONFIRMED', 'Đã xác minh dịch vụ, chi nhánh, thời lượng, kỹ năng và availability; hệ thống tự xác nhận và phân công.']);
  assert.equal(calls.find(({ sql }) => sql.startsWith('INSERT INTO assignments')).values[1], '9');
});
