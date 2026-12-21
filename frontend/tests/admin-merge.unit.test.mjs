import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function moduleAt(relative, deps, globals = {}) {
  const source = readFileSync(new URL(relative, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { fileName: relative, compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, require(id) { if (!Object.hasOwn(deps, id)) throw Error('Unexpected module: ' + id); return deps[id]; }, Headers, URLSearchParams, AbortController, setTimeout, clearTimeout, ...globals }, { timeout: 2000 });
  return exports;
}
function fixture(respond = () => ({ ok: true, status: 200, body: { data: { items: [], total: 0, page: 1, pageSize: 10 } } })) {
  const requests = [];
  const core = moduleAt('../packages/core/src/api-client.ts', { './env': { API_URL: 'http://qa.invalid/api/v1' } }, {
    async fetch(url, init) { requests.push({ url, init }); const response = respond(); return { ok: response.ok, status: response.status, async json() { return response.body; } }; },
  });
  const catalogCommand = moduleAt('../packages/ui/src/components/admin/admin-catalog-command.tsx', {
    '@cleanhome/core': core, '../shared/use-browser-snapshot': {}, react: {}, 'react/jsx-runtime': {}, '../ui/button': {},
  });
  const products = moduleAt('../packages/ui/src/components/admin/admin-products-api.ts', { '@cleanhome/core': core, './admin-catalog-command': catalogCommand });
  const orders = moduleAt('../packages/ui/src/components/admin/admin-product-orders-api.ts', { '@cleanhome/core': core });
  const bookings = moduleAt('../packages/ui/src/components/admin/admin-bookings-api.ts', { '@cleanhome/core': core });
  return { requests, products, orders, bookings };
}

test('Admin catalog uses the shared versioned API base exactly once and retains cookie authentication', async () => {
  const { products, requests } = fixture();
  await products.listAdminProducts({ search: '', categoryId: '', status: '', page: 1, pageSize: 10 });
  assert.equal(new URL(requests[0].url).pathname, '/api/v1/admin/products');
  assert.equal(requests[0].init.credentials, 'include');
  assert.equal(requests[0].init.cache, 'no-store');
});

test('Admin product-order read uses Customer states without a duplicate v1 prefix', async () => {
  const { orders, requests } = fixture();
  await orders.listProductOrders({ search: '', status: 'PROCESSING', page: 1, pageSize: 10 });
  const url = new URL(requests[0].url);
  assert.equal(url.pathname, '/api/v1/admin/product-orders');
  assert.equal(url.searchParams.get('status'), 'PROCESSING');
  await orders.getProductOrder('9');
  assert.equal(new URL(requests[1].url).pathname, '/api/v1/admin/product-orders/9');
});

test('Admin adapters preserve meaningful server policy errors instead of returning a fabricated success', async () => {
  const { orders } = fixture(() => ({ ok: false, status: 409, body: { error: { code: 'PRODUCT_FULFILLMENT_POLICY_REQUIRED', message: 'Synthetic policy required' } } }));
  await assert.rejects(orders.updateProductOrderStatus('9', 'COMPLETED'), error => error.status === 409 && error.code === 'PRODUCT_FULFILLMENT_POLICY_REQUIRED');
});

test('Admin service adapter retains operation identity, expected status and read-only schema capability', async () => {
  const record = { id: '1', customerId: '1', contact: { name: 'Synthetic', phone: '0900000000', address: 'Synthetic address' }, status: 'pending', decisionState: 'LEGACY', branchId: '1', scheduledAt: '2030-01-02T02:00:00Z', durationMinutes: 60, price: 1000, specialRequest: '', items: [], createdAt: '2026-11-23T00:00:00Z', capabilities: { dispatch: false } };
  const { bookings, requests } = fixture(() => ({ ok: true, status: 200, body: { data: record } }));
  const id = '7ac2b220-95c7-4a2d-b184-322b1f76d9b8';
  const result = await bookings.mutateAdminBooking('1', { action: 'CANCEL', reason: 'Synthetic reason', operationId: id, expectedStatus: 'pending' });
  const body = JSON.parse(requests[0].init.body);
  assert.equal(body.operationId, id); assert.equal(body.expectedStatus, 'pending');
  assert.equal(new URL(requests[0].url).pathname, '/api/v1/admin/orders/1/decisions');
  assert.equal(result.canDispatch, false); assert.equal(result.status, 'PENDING');
});