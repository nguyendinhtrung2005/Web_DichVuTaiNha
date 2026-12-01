import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createApp as createGateway } from '../api-gateway/src/app.js';
import { createApp as createCatalog } from '../service-service/src/app.js';
import { createConfig } from '../shared/config.js';
import { listen, closeServer } from '../shared/http.js';
import { countFixtureTables } from '../scripts/product-fixtures.js';
import { createCustomerFixtures, cleanupCustomerFixtures } from '../scripts/customer-fixtures.js';

function config() { return createConfig({}, { generateLocalSecrets: true }); }
async function localServer(t, handler) {
  const server = createServer(handler);
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => closeServer(server));
  return 'http://127.0.0.1:' + server.address().port;
}

test('merged gateway preserves Customer, Admin and existing Staff routes and forwards origin/cookie to the correct upstream', async t => {
  const settings = config(), requests = [];
  for (const name of ['auth', 'user', 'catalog', 'order', 'staff', 'payment', 'review']) {
    settings.urls[name] = await localServer(t, (req, res) => {
      requests.push({ name, url: req.url, method: req.method, origin: req.headers.origin, cookie: req.headers.cookie });
      req.resume();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: { upstream: name, path: req.url } }));
    });
  }
  const gateway = await listen(createGateway({ config: settings }), 0);
  t.after(() => closeServer(gateway));
  const base = 'http://127.0.0.1:' + gateway.address().port;
  const routes = [
    ['GET', '/catalog/services', 'catalog'],
    ['GET', '/catalog/products?serviceId=1', 'catalog'],
    ['GET', '/admin/products', 'catalog'],
    ['PATCH', '/admin/products/1/inventory', 'catalog'],
    ['GET', '/admin/product-categories', 'catalog'],
    ['POST', '/orders', 'order'],
    ['POST', '/product-orders', 'order'],
    ['POST', '/product-orders/1/retry', 'order'],
    ['GET', '/admin/orders?decisionState=NEEDS_ADMIN', 'order'],
    ['GET', '/admin/orders/1/options', 'order'],
    ['POST', '/admin/orders/1/decisions', 'order'],
    ['POST', '/admin/orders/1/staffing/replacements', 'order'],
    ['POST', '/admin/orders/1/staffing/reschedule', 'order'],
    ['GET', '/admin/reports/service-orders', 'order'],
    ['GET', '/staff/jobs', 'staff'],
    ['POST', '/staff/jobs/1/transitions', 'staff'],
    ['POST', '/orders/1/payment-simulation', 'payment'],
    ['GET', '/reviews/service-summary?serviceId=1', 'review'],
  ];
  for (const [method, route, upstream] of routes) {
    const body = ['POST', 'PATCH'].includes(method) ? JSON.stringify({ reason: 'Synthetic regression only' }) : undefined;
    const response = await fetch(base + '/api/v1' + route, { method, headers: { Origin: settings.origins.admin, Cookie: 'synthetic_session=regression-only', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body } : {}) });
    assert.equal(response.status, 200, method + ' ' + route);
    assert.deepEqual((await response.json()).data, { upstream, path: '/api/v1' + route });
    assert.deepEqual(requests.at(-1), { name: upstream, url: '/api/v1' + route, method, origin: settings.origins.admin, cookie: 'synthetic_session=regression-only' });
  }
  const before = requests.length;
  assert.equal((await fetch(base + '/api/v1/admin/not-allowlisted')).status, 404);
  assert.equal(requests.length, before);
});

test('merged catalog preserves public Customer reads and keeps Admin writes closed without auth configuration', async t => {
  const settings = config();
  let databaseCalls = 0;
  const pool = { async execute() { databaseCalls++; throw Error('No database allowed'); } };
  const repository = { async categories() { return [{ id: '1', name: 'Synthetic category' }]; } };
  const server = await listen(createCatalog({ repository, config: settings, pool, authOptions: {} }), 0);
  t.after(() => closeServer(server));
  const base = 'http://127.0.0.1:' + server.address().port;
  const categories = await fetch(base + '/api/v1/catalog/categories');
  assert.equal(categories.status, 200);
  assert.deepEqual((await categories.json()).data, [{ id: '1', name: 'Synthetic category' }]);
  const admin = await fetch(base + '/api/v1/admin/products');
  assert.equal(admin.status, 503);
  assert.equal((await admin.json()).error.code, 'AUTH_NOT_CONFIGURED');
  assert.equal(databaseCalls, 0);
  const internal = await fetch(base + '/internal/v1/product-reservations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(internal.status, 403);
  assert.equal((await internal.json()).error.code, 'INTERNAL_FORBIDDEN');
  assert.equal(databaseCalls, 0);
});

for (const automationPresent of [false, true]) {
  test('fixture counts preserve product tables with optional automation table ' + automationPresent, async () => {
    const selects = [];
    const pool = {
      async execute(sql) { assert.match(sql, /information_schema\.tables/); return [[{ present: Number(automationPresent) }]]; },
      async query(sql) { assert.match(sql, /^SELECT COUNT\(\*\) AS total FROM /); selects.push(sql); return [[{ total: 0 }]]; },
    };
    const counts = await countFixtureTables(pool);
    for (const required of ['users', 'bookings', 'assignments', 'product_orders', 'product_inventory', 'product_stock_reservations']) assert.equal(counts[required], 0);
    assert.equal(Object.hasOwn(counts, 'booking_decision_history'), automationPresent);
    assert.equal(selects.length, Object.keys(counts).length);
  });
}

test('fixture create and cleanup refuse writes without explicit target approval before touching the pool or registry', async () => {
  let calls = 0;
  const pool = { async execute() { calls++; throw Error('No SQL allowed'); }, async getConnection() { calls++; throw Error('No transaction allowed'); } };
  await assert.rejects(createCustomerFixtures(pool, { env: {} }), /QA_FIXTURE_TARGET_NOT_VERIFIED/);
  await assert.rejects(cleanupCustomerFixtures(pool, 'must-not-read-private-registry', { env: {} }), /QA_FIXTURE_TARGET_NOT_VERIFIED/);
  assert.equal(calls, 0);
});
