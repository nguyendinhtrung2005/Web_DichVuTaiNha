import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRepository } from '../order-service/src/repository.js';
import { createApp } from '../order-service/src/app.js';
import { createConfig } from '../shared/config.js';
import { createSigningKeys, issueToken } from '../shared/auth-tokens.js';
import { createHttpApp, reply, listen, closeServer } from '../shared/http.js';
import { requireStaffingPolicy } from '../shared/staffing-policy.js';

const contact = { name: 'Synthetic recipient', phone: '0900000000', address: 'Synthetic test address', houseType: 'can-ho', hasPets: false };
const input = { serviceId: '1', quantity: 1, contact, scheduledAt: '2030-01-02T02:00:00.000Z', specialRequest: '', expectedUnitPrice: 1000 };
const service = { id: '1', name: 'Synthetic service', categoryName: 'Vệ sinh nhà ở', price: 1000, unit: 'job', minutesPerUnit: 60, baseMinutes: 0 };
const booking = () => ({ id: '1', customer_id: '1', branch_id: '1', address_snapshot: JSON.stringify({ version: 1, contact, specialRequest: '' }), scheduled_start: new Date(input.scheduledAt), scheduled_end: new Date('2030-01-02T03:00:00Z'), total_amount: '1000.00', status: 'PENDING', customer_request_hash: 'must-not-leak' });
const item = { id: '1', booking_id: '1', service_id: '1', service_name_snapshot: service.name, service_category_snapshot: service.categoryName, quantity: 1, unit_price: 1000, unit_snapshot: 'job' };
const history = { booking_id: '1', changed_by: '1', status: 'PENDING', note: JSON.stringify({ version: 1, type: 'CUSTOMER_ORDER_CREATED' }), created_at: new Date(input.scheduledAt) };
function readPool({ automation = false, row = booking(), products = true } = {}) {
  const calls = [];
  const pool = {
    calls, automation, products,
    async execute(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes('information_schema.tables')) return [[{ present: pool.automation ? 5 : 0 }]];
      if (sql.includes('information_schema.columns')) {
        if (params[0] === 'product_orders' || params[0] === 'product_order_items') return [[{ present: pool.products ? params.length - 1 : 0 }]];
        if (params.length && !['product_orders', 'product_order_items'].includes(params[0])) return [[{ present: pool.automation ? params.length - 1 - (pool.partial006 ? 1 : 0) : 0 }]];
        return [[{ present: pool.automation ? 4 : 0 }]];
      }
      if (sql.includes('COUNT(*) AS total FROM bookings')) return [[{ total: row ? 1 : 0 }]];
      if (sql.includes('SELECT bookings.* FROM bookings')) return [row ? [row] : []];
      if (sql.includes('FROM booking_items')) return [[item]];
      if (sql.includes('FROM booking_status_history')) return [[history]];
      if (sql.includes('FROM branches')) return [[{ id: '1', name: 'Synthetic branch' }]];
      if (sql.includes('FROM assignments')) return [[]];
      if (sql.includes('FROM booking_decision_history')) return [[]];
      if (sql.includes('FROM service_auto_assignment_config')) return [[]];
      if (sql.includes('SELECT scheduled_start, scheduled_end, duration_minutes')) return [[{ scheduled_start: row.scheduled_start, scheduled_end: row.scheduled_end, duration_minutes: null }]];
      throw Error('Unexpected read-only query: ' + sql);
    },
    async query(sql, params) { calls.push({ sql, params }); return [row ? [row] : []]; },
    async getConnection() { throw Error('No mutation allowed in read fixture'); },
  };
  return pool;
}

test('Customer create preserves the legacy flow when migration 006 is absent', async () => {
  const writes = [], state = { commit: 0, release: 0 };
  const connection = {
    async beginTransaction() {}, async commit() { state.commit++; }, async rollback() { assert.fail('Unexpected rollback'); }, release() { state.release++; },
    async execute(sql, params) {
      if (/^(INSERT|UPDATE|DELETE)/.test(sql.trim())) { writes.push(sql); return [{ insertId: '1' }]; }
      if (sql.includes('SELECT bookings.*')) return [[booking()]];
      if (sql.includes('FROM booking_items')) return [[item]];
      if (sql.includes('FROM booking_status_history')) return [[history]];
      throw Error('Unexpected legacy query');
    },
  };
  const repository = createRepository({
    async execute(sql) {
      if (sql.includes('information_schema')) return [[{ present: 0 }]];
      throw Error('Unexpected automation schema query');
    },
    async getConnection() { return connection; },
  });
  const result = await repository.create('1', input, service, '1');
  assert.equal(result.status, 'pending');
  assert.equal(result.price, 1000); assert.equal(result.durationMinutes, 60);
  assert.equal(Object.hasOwn(result, 'customer_request_hash'), false);
  assert.equal(writes.length, 3); assert.ok(writes.every(sql => !sql.includes('assignments') && !sql.includes('decision_history')));
  assert.deepEqual(state, { commit: 1, release: 1 });
});

test('Admin list/detail legacy reads work before 006 and expose dispatch=false without invented queue history', async () => {
  const pool = readPool(), repo = createRepository(pool);
  const result = await repo.listAdmin({ page: 1, limit: 20 });
  assert.equal(result.total, 1); assert.equal(result.items[0].decisionState, 'LEGACY');
  assert.deepEqual(result.capabilities, { dispatch: false });
  const detail = await repo.getAdmin('1');
  assert.equal(detail.capabilities.dispatch, false); assert.deepEqual(detail.decisionHistory, []);
  assert.ok(!pool.calls.some(c => c.sql.includes('FROM booking_decision_history')));
  assert.ok(pool.calls.filter(c => c.sql.includes('FROM users')).every(c => !c.sql.includes('display_name')));
});

test('006-only filters/options/mutations fail closed before a write connection and readiness can recover', async () => {
  const pool = readPool(), repo = createRepository(pool);
  for (const operation of [() => repo.listAdmin({ page: 1, limit: 20, decisionState: 'NEEDS_ADMIN' }), () => repo.getAdminOptions('1'), () => repo.mutateAdmin('1', '7', { action: 'cancel', reason: 'Synthetic reason' })]) {
    await assert.rejects(operation(), error => error.status === 503 && error.code === 'BOOKING_AUTOMATION_SCHEMA_NOT_READY');
  }
  pool.automation = true;
  assert.deepEqual(await repo.getAdminOptions('1'), { branches: [{ id: '1', name: 'Synthetic branch' }], employees: [] });
});

test('only explicit stored queue decisions allow unknown duration; corrupt legacy rows still fail', async () => {
  const row = { ...booking(), scheduled_end: null };
  await assert.rejects(createRepository(readPool({ row })).get('1', '1'), error => error.code === 'INVALID_ORDER_DATA');
  row.decision_state = 'NEEDS_ADMIN'; row.decision_source = 'ADMIN'; row.duration_minutes = null;
  const order = await createRepository(readPool({ row })).get('1', '1');
  assert.equal(order.durationMinutes, null); assert.equal(order.decisionState, 'NEEDS_ADMIN');
});

function mutationFixture({ assignments = [], status = 'PENDING', startedAssignment = false, requiredStaffCount } = {}) {
  const pool = readPool({ automation: true }), row = { ...booking(), status, decision_state: 'LEGACY', duration_minutes: null, ...(requiredStaffCount === undefined ? {} : { required_staff_count: requiredStaffCount }) };
  const events = [], state = { writes: 0, audits: 0, held: false, releases: 0 };
  pool.getConnection = async () => {
    state.held = true;
    return {
      async beginTransaction() {}, async commit() {}, async rollback() {},
      release() { assert.equal(state.held, true); state.held = false; state.releases++; },
      async execute(sql, params) {
        if (sql.includes('SELECT bookings.*')) return [[row]];
        if (sql.startsWith('SELECT note FROM booking_status_history')) return [events.map(note => ({ note }))];
        if (sql.includes('SELECT service_id FROM booking_items')) return [[{ service_id: '1' }]];
        if (sql.includes('SELECT employee_id, status FROM assignments')) return [assignments];
        if (sql.includes("status IN ('IN_PROGRESS', 'COMPLETED', 'DONE')")) return [startedAssignment ? [{ id: '1' }] : []];
        if (sql.startsWith('UPDATE bookings')) { state.writes++; return [{ affectedRows: 1 }]; }
        if (sql.includes('INSERT INTO booking_status_history')) { state.writes++; events.push(params[3]); return [{ insertId: String(events.length) }]; }
        if (sql.includes('INSERT INTO booking_decision_history')) { state.audits++; return [{ insertId: '1' }]; }
        throw Error('Unexpected mutation fixture query: ' + sql);
      },
    };
  };
  const repo = createRepository(pool);
  repo.getAdmin = async id => { assert.equal(state.held, false, 'Read-back must release the only pool slot first'); return { id, status: status.toLowerCase() }; };
  return { repo, state };
}

test('Admin operation replay does not write twice, binds actor/input, and releases pool before read-back', async () => {
  const { repo, state } = mutationFixture();
  const operationId = randomUUID(), action = { action: 'update', name: 'Synthetic name', reason: 'Synthetic update', operationId, expectedStatus: 'pending' };
  assert.equal((await repo.mutateAdmin('1', '7', action)).id, '1');
  const writes = state.writes, audits = state.audits;
  await repo.mutateAdmin('1', '7', action);
  assert.equal(state.writes, writes); assert.equal(state.audits, audits);
  await assert.rejects(repo.mutateAdmin('1', '7', { ...action, reason: 'Different' }), error => error.code === 'OPERATION_ID_REUSED');
  await assert.rejects(repo.mutateAdmin('1', '8', action), error => error.code === 'OPERATION_ID_REUSED');
  await assert.rejects(repo.mutateAdmin('1', '7', { ...action, operationId: randomUUID(), expectedStatus: 'confirmed' }), error => error.code === 'ORDER_VERSION_CONFLICT');
  assert.equal(state.writes, writes); assert.equal(state.held, false);
});

test('Admin cannot silently replace a team/accepted assignment or cancel started work', async () => {
  for (const options of [{ requiredStaffCount: 2 }, { assignments: [{ employee_id: '1', status: 'ASSIGNED' }, { employee_id: '2', status: 'ASSIGNED' }] }, { assignments: [{ employee_id: '1', status: 'ACCEPTED' }] }]) {
    const { repo, state } = mutationFixture(options);
    await assert.rejects(repo.mutateAdmin('1', '7', { action: 'assign', employeeId: '2', reason: 'Synthetic reassignment' }), error => error.code === 'STAFFING_POLICY_REQUIRED');
    assert.equal(state.writes, 0);
  }
  const { repo, state } = mutationFixture({ status: 'IN_PROGRESS' });
  await assert.rejects(repo.mutateAdmin('1', '7', { action: 'cancel', reason: 'Synthetic cancellation' }), error => error.code === 'CANCELLATION_NOT_ALLOWED');
  assert.equal(state.writes, 0);
});

test('staffing policy keeps acceptance but blocks new start/complete with the PR14 error', () => {
  assert.doesNotThrow(() => requireStaffingPolicy('accepted'));
  for (const next of ['in_progress', 'done', 'IN_PROGRESS', 'COMPLETED']) assert.throws(() => requireStaffingPolicy(next), error => error.status === 409 && error.code === 'STAFFING_POLICY_REQUIRED');
});

async function apiFixture(t, repository) {
  const config = createConfig({}, { generateLocalSecrets: true }), keys = createSigningKeys(config);
  let role = 'ADMIN';
  const auth = await listen(createHttpApp({ name: 'compat-auth', config, routes: [
    { method: 'GET', path: '/api/v1/auth/jwks', handler: () => reply(keys.jwks) },
    { method: 'POST', path: '/internal/v1/introspect', auth: 'internal', callers: ['order'], handler: () => reply({ sub: '7', role }) },
  ] }), 0);
  t.after(() => closeServer(auth)); config.urls.auth = 'http://127.0.0.1:' + auth.address().port;
  const server = await listen(createApp({ config, repository }), 0); t.after(() => closeServer(server));
  const base = 'http://127.0.0.1:' + server.address().port;
  return { config, setRole(value) { role = value; }, async send(path, { method = 'GET', body } = {}) {
    const cookie = config.cookieName + '=' + issueToken(keys, config, '7', 'synthetic-session', undefined, role);
    const response = await fetch(base + path, { method, headers: { Origin: config.origins.admin, Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json() };
  } };
}

test('Admin product API uses Customer states, rejects cross-role reads and never executes shipping mutations', async t => {
  let reads = 0;
  const fixture = await apiFixture(t, { async listAdminProductOrders(filters) { reads++; return { items: [], total: 0, ...filters }; }, async getAdminProductOrder() { reads++; return null; } });
  assert.equal((await fixture.send('/api/v1/admin/product-orders?status=PROCESSING')).status, 200);
  assert.equal((await fixture.send('/api/v1/admin/product-orders?status=COMPLETED')).status, 400);
  assert.equal((await fixture.send('/api/v1/admin/product-orders?page=1.5')).status, 400);
  const writesBefore = reads;
  const blocked = await fixture.send('/api/v1/admin/product-orders/1/status', { method: 'PATCH', body: { status: 'COMPLETED' } });
  assert.equal(blocked.status, 409); assert.equal(blocked.body.error.code, 'PRODUCT_FULFILLMENT_POLICY_REQUIRED'); assert.equal(reads, writesBefore);
  fixture.setRole('CUSTOMER'); assert.equal((await fixture.send('/api/v1/admin/product-orders')).status, 403);
  fixture.setRole('EMPLOYEE'); assert.equal((await fixture.send('/api/v1/admin/product-orders')).status, 403);
});

test('Admin product reader detects incompatible legacy schema and preserves unknown totals without inventing paid/delivered state', async () => {
  const bad = createRepository(readPool({ products: false }));
  await assert.rejects(bad.listAdminProductOrders({ page: 1, pageSize: 10 }), error => error.code === 'PRODUCT_SCHEMA_NOT_READY');
  const pool = readPool();
  const prior = pool.execute.bind(pool);
  pool.execute = async (sql, params) => {
    if (sql.includes('FROM product_orders po')) return [[{ id: '2', customer_id: '1', customer_name: 'Synthetic customer', status: 'PROCESSING', items_request: JSON.stringify([{ productId: '1', quantity: 1 }]), contact_snapshot: JSON.stringify({ name: contact.name, phone: contact.phone, address: contact.address }), total_amount: null, created_at: new Date(input.scheduledAt), updated_at: new Date(input.scheduledAt) }]];
    if (sql.includes('FROM product_order_items')) return [[]];
    return prior(sql, params);
  };
  const order = await createRepository(pool).getAdminProductOrder('2');
  assert.equal(order.status, 'PROCESSING'); assert.equal(order.totalAmount, null); assert.equal(order.completedAt, null); assert.equal(order.capabilities.statusMutation, false); assert.equal(order.payment, null);
  assert.ok(!Object.hasOwn(order, 'request_hash') && !Object.hasOwn(order, 'request_key'));
});

test('Staff completed operation replay is read-only even while new completion requires staffing policy', async () => {
  let writes = 0, commits = 0;
  const snapshot = { bookingId: '1', orderStatus: 'completed' };
  const connection = {
    async beginTransaction() {}, async commit() { commits++; }, async rollback() { assert.fail('Unexpected rollback'); }, release() {},
    async execute(sql) {
      if (/^(UPDATE|INSERT|DELETE)/.test(sql.trim())) { writes++; throw Error('Cached replay must not write'); }
      if (sql.includes('FROM staff_assignment_transition_operations')) return [[{ assignmentId: '2', employeeId: '3', bookingId: '1', fromStatus: 'IN_PROGRESS', toStatus: 'COMPLETED', phase: 'COMPLETED', resultSnapshot: JSON.stringify(snapshot) }]];
      throw Error('Cached replay must not re-read operational state');
    },
  };
  const result = await createRepository({ async getConnection() { return connection; } }).applyStaffTransition({ operationId: randomUUID(), assignmentId: '2', employeeId: '3', bookingId: '1', nextStatus: 'done' });
  assert.deepEqual(result, snapshot); assert.equal(writes, 0); assert.equal(commits, 1);
});


test('accepted assignment cannot be removed through address editing and completed work cannot be cancelled through a stale booking status', async () => {
  const accepted = mutationFixture({ assignments: [{ employee_id: '1', status: 'ACCEPTED' }] });
  await assert.rejects(accepted.repo.mutateAdmin('1', '7', { action: 'update', address: 'Different synthetic address', reason: 'Synthetic move' }), error => error.status === 409 && error.code === 'STAFFING_POLICY_REQUIRED');
  assert.equal(accepted.state.writes, 0);
  for (const action of ['needs-admin', 'needs-dispatch']) {
    const queued = mutationFixture({ assignments: [{ employee_id: '1', status: 'ACCEPTED' }] });
    await assert.rejects(queued.repo.mutateAdmin('1', '7', { action, reason: 'Synthetic requeue' }), error => error.code === 'STAFFING_POLICY_REQUIRED');
    assert.equal(queued.state.writes, 0);
  }
  const done = mutationFixture({ status: 'CONFIRMED', startedAssignment: true });
  await assert.rejects(done.repo.mutateAdmin('1', '7', { action: 'cancel', reason: 'Synthetic cancel' }), error => error.code === 'CANCELLATION_NOT_ALLOWED');
  assert.equal(done.state.writes, 0);
});


test('Admin dispatch requires all 006 query columns, not just matching table names', async () => {
  const pool = readPool({ automation: true }); pool.partial006 = true;
  let writes = 0; pool.getConnection = async () => { writes++; throw Error('Incomplete schema must not acquire a write connection'); };
  const repo = createRepository(pool);
  await assert.rejects(repo.mutateAdmin('1', '7', { action: 'cancel', reason: 'Synthetic reason' }), error => error.code === 'BOOKING_AUTOMATION_SCHEMA_NOT_READY');
  assert.equal(writes, 0);
  pool.partial006 = false;
  assert.equal((await repo.getAdmin('1')).capabilities.dispatch, true);
});

test('Admin service HTTP validates requests, preserves role authorization and reports missing 006 without any writes', async t => {
  const pool = readPool(); let writes = 0;
  pool.getConnection = async () => { writes++; throw Error('Schema rejection must happen before transaction acquisition'); };
  const fixture = await apiFixture(t, createRepository(pool));
  const path = '/api/v1/admin/orders/1/decisions';
  const result = await fixture.send(path, { method: 'POST', body: { action: 'cancel', reason: 'Synthetic reason', operationId: randomUUID(), expectedStatus: 'pending' } });
  assert.equal(result.status, 503); assert.equal(result.body.error.code, 'BOOKING_AUTOMATION_SCHEMA_NOT_READY');
  assert.equal((await fixture.send(path, { method: 'POST', body: { action: 'cancel', reason: 'Synthetic reason', operationId: 'invalid' } })).status, 400);
  assert.equal((await fixture.send(path, { method: 'POST', body: { action: 'cancel', reason: 'Synthetic reason', expectedStatus: 'unknown' } })).status, 400);
  for (const role of ['CUSTOMER', 'EMPLOYEE']) {
    fixture.setRole(role);
    assert.equal((await fixture.send(path, { method: 'POST', body: { action: 'cancel', reason: 'Synthetic reason' } })).status, 403);
    assert.equal((await fixture.send('/api/v1/admin/orders')).status, 403);
  }
  assert.equal(writes, 0);
});
