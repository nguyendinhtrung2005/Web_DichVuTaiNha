// Real localhost Staff -> Order HTTP with explicit repository/auth doubles.
// MOCK_PASS only: no MySQL, Auth provider, shared fixture or background worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createApp as orderApp } from '../order-service/src/app.js';
import { OrderTransitionService } from '../order-service/src/service.js';
import { decodeJournal } from '../order-service/src/domain.js';
import { createInternalAuth } from '../order-service/src/internal-auth.js';
import { createApp as staffApp } from '../staff-service/src/app.js';
import { StaffJobService } from '../staff-service/src/job-service.js';
import { OrderClient } from '../staff-service/src/order-client.js';
import { HttpError } from '../staff-service/src/errors.js';

async function fixture(t) {
  const token = randomBytes(32).toString('base64url');
  const userTokens = { '7': randomBytes(32).toString('base64url'), '8': randomBytes(32).toString('base64url') };
  const state = {
    booking: { id: '80', status: 'CONFIRMED' },
    row: { id: '12', bookingId: '80', employeeId: '9', actorUserId: '7', status: 'ASSIGNED', userRole: 'EMPLOYEE', userStatus: 'ACTIVE', employeeStatus: 'ACTIVE', checkInAt: null, checkOutAt: null },
    history: [], failCommit: false, failAck: false, losePut: false,
  };
  let orderQueue = Promise.resolve(), staffQueue = Promise.resolve();
  const serialize = (kind, callback) => {
    const prior = kind === 'order' ? orderQueue : staffQueue;
    const next = prior.then(callback);
    if (kind === 'order') orderQueue = next.catch(() => {}); else staffQueue = next.catch(() => {});
    return next;
  };
  const orderRepository = {
    async assertSchema() {},
    transactOperation(op, callback) {
      return serialize('order', async () => {
        const booking = structuredClone(state.booking), history = structuredClone(state.history);
        const result = await callback({
          booking, assignments: [structuredClone(state.row)], historyRows: history,
          matchingHistoryRows: history.filter(row => decodeJournal(row)?.operation.id === op.id),
          async setBookingStatus(status) { booking.status = status; },
          async insertHistory(metadata) { history.push({ id: String(1000 + history.length), bookingId: op.bookingId, changedBy: op.actorUserId, status: metadata.ack.booking.status, note: JSON.stringify(metadata), createdAt: metadata.ack.occurredAt }); },
          async acknowledgeHistory(id, metadata) { history.find(row => row.id === id).note = JSON.stringify(metadata); },
        });
        state.booking = booking; state.history = history; return result;
      });
    },
    async listPendingRows(limit) { return state.history.filter(row => !decodeJournal(row).staffAcknowledged).slice(0, limit); },
  };
  const order = orderApp({ repository: orderRepository, service: new OrderTransitionService(orderRepository), authenticate: createInternalAuth(token) }).listen(0, '127.0.0.1');
  await once(order, 'listening');
  t.after(async () => { order.closeAllConnections(); await new Promise(resolve => order.close(resolve)); });
  const client = new OrderClient({ baseUrl: 'http://127.0.0.1:' + order.address().port, token, timeoutMs: 3000 }, {
    async fetchImpl(url, init) {
      if (state.failAck && String(url).endsWith('/acknowledgement')) throw Error('Synthetic lost ACK transport');
      const response = await fetch(url, init);
      if (state.losePut && init.method === 'PUT') { state.losePut = false; await response.body.cancel(); throw Error('Synthetic lost response after Order commit'); }
      return response;
    },
  });
  const staffRepository = {
    async assertSchema() {},
    async findEmployeeByUserId(userId) { return { id: userId === '7' ? '9' : '10', status: 'ACTIVE', userStatus: 'ACTIVE', userRole: 'EMPLOYEE', verificationStatus: 'VERIFIED' }; },
    withLockedAssignment(employeeId, assignmentId, callback) {
      return serialize('staff', async () => {
        if (state.row.employeeId !== employeeId || state.row.id !== assignmentId) throw new HttpError(404, 'JOB_NOT_FOUND', 'Synthetic ownership rejection');
        const row = { ...structuredClone(state.row), bookingStatus: state.booking.status };
        const result = await callback({ assignment: row, async updateStatus(status, occurredAt) { row.status = status; if (status === 'IN_PROGRESS') row.checkInAt = occurredAt; if (status === 'DONE') row.checkOutAt = occurredAt; return { ...row }; } });
        if (state.failCommit) { state.failCommit = false; throw new HttpError(503, 'DATABASE_UNAVAILABLE', 'Synthetic Staff commit failure'); }
        state.row = row; return result;
      });
    },
  };
  const service = new StaffJobService({ repository: staffRepository, orderClient: client });
  const authenticate = (req, _res, next) => {
    const userId = Object.keys(userTokens).find(id => req.headers.authorization === 'Bearer ' + userTokens[id]);
    if (!userId) return next(new HttpError(401, 'UNAUTHENTICATED', 'Synthetic test authentication required'));
    req.actor = { userId, role: 'staff' }; next();
  };
  const staff = staffApp({ repository: staffRepository, service, authenticate, statusUpdatesConfigured: true }).listen(0, '127.0.0.1');
  await once(staff, 'listening');
  t.after(async () => { staff.closeAllConnections(); await new Promise(resolve => staff.close(resolve)); });
  const patch = async (key, status = 'ACCEPTED', userId = '7') => {
    const response = await fetch('http://127.0.0.1:' + staff.address().port + '/api/v1/staff/me/jobs/12/status', { method: 'PATCH', headers: { Authorization: 'Bearer ' + userTokens[userId], 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify({ status }), signal: AbortSignal.timeout(5000) });
    return { status: response.status, body: await response.json() };
  };
  return { state, patch, client, service };
}

test('unified HTTP retries recover Order commit after Staff rollback, preserve A/B ownership and keep staffing blocked', async t => {
  const f = await fixture(t); f.state.failCommit = true;
  const failed = await f.patch('same-accept-operation');
  assert.equal(failed.status, 503); assert.equal(failed.body.error.code, 'RECONCILIATION_REQUIRED');
  assert.equal(f.state.row.status, 'ASSIGNED'); assert.equal(f.state.history.length, 1);
  assert.equal((await f.client.listPendingTransitions({ limit: 10 })).length, 1);
  const recovered = await f.patch('same-accept-operation');
  assert.equal(recovered.status, 200); assert.equal(recovered.body.data.transition.replayed, true);
  assert.equal(f.state.row.status, 'ACCEPTED'); assert.equal(f.state.history.length, 1);
  assert.deepEqual(await f.client.listPendingTransitions({ limit: 10 }), []);
  const results = await Promise.all([f.patch('same-accept-operation'), f.patch('same-accept-operation')]);
  assert.ok(results.every(result => result.status === 200)); assert.equal(f.state.history.length, 1);
  assert.equal((await f.patch('other-employee-operation', 'ACCEPTED', '8')).status, 404);
  const start = await f.patch('new-start-operation', 'IN_PROGRESS');
  assert.equal(start.status, 409); assert.equal(start.body.error.code, 'STAFFING_POLICY_REQUIRED');
  assert.equal(f.state.booking.status, 'CONFIRMED'); assert.equal(f.state.history.length, 1);
});

test('unified HTTP keeps pending ACK after transport failure and explicit reconciliation acknowledges the same journal', async t => {
  const f = await fixture(t); f.state.failAck = true;
  const pending = await f.patch('ack-transport-operation');
  assert.equal(pending.status, 202); assert.equal(pending.body.data.transition.synchronization, 'PENDING_ACKNOWLEDGEMENT');
  assert.equal(f.state.row.status, 'ACCEPTED'); assert.equal((await f.client.listPendingTransitions({ limit: 10 })).length, 1);
  f.state.failAck = false;
  const result = await f.service.reconcile(10);
  assert.equal(result.length, 1); assert.equal(result[0].synchronized, true);
  assert.deepEqual(await f.client.listPendingTransitions({ limit: 10 }), []);
  assert.equal(f.state.history.length, 1);
});

test('unified HTTP retry reads a committed receipt after the Order PUT response is lost', async t => {
  const f = await fixture(t); f.state.losePut = true;
  const failed = await f.patch('lost-order-response');
  assert.equal(failed.status, 503); assert.equal(failed.body.error.code, 'ORDER_UNAVAILABLE');
  assert.equal(f.state.row.status, 'ASSIGNED'); assert.equal(f.state.history.length, 1);
  const retried = await f.patch('lost-order-response');
  assert.equal(retried.status, 200); assert.equal(retried.body.data.transition.replayed, true);
  assert.equal(f.state.history.length, 1); assert.equal(f.state.row.status, 'ACCEPTED');
});