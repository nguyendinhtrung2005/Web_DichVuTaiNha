// HTTP/auth contracts with a signed-token introspection double; no live MySQL.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../order-service/src/app.js';
import { createConfig } from '../shared/config.js';
import { createSigningKeys, issueToken, verifyToken } from '../shared/auth-tokens.js';
import { HttpError, listen, closeServer } from '../shared/http.js';

async function fixture(t) {
  const config = createConfig({}, { generateLocalSecrets: true }); config.staffingV1Enabled = true;
  const keys = createSigningKeys(config), calls = [];
  const auth = await listen(async (req, res) => {
    assert.equal(req.headers['x-internal-caller'], 'order'); assert.equal(req.headers['x-internal-token'], config.tokens.order);
    let data;
    if (req.url === '/api/v1/auth/jwks') data = keys.jwks;
    else { let body = ''; for await (const part of req) body += part; const token = JSON.parse(body).token; const claims = verifyToken(token, keys.jwks, config, ['ADMIN', 'EMPLOYEE', 'CUSTOMER']); data = { sub: claims.sub, role: claims.role }; }
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ data }));
  }, 0); t.after(() => closeServer(auth)); config.urls.auth = 'http://127.0.0.1:' + auth.address().port;
  let failure;
  const repository = { async replaceStaffingWorker(id, actor, input) { calls.push({ id, actor, input }); if (failure) throw failure; return { bookingId: id, requiredStaffCount: 1, snapshot: { planId: input.operationId } }; } };
  const app = await listen(createApp({ repository, config }), 0); t.after(() => closeServer(app));
  const request = async ({ role = 'ADMIN', origin = config.origins.admin, body, cookie = true } = {}) => {
    const token = issueToken(keys, config, '7', 'synthetic-session', undefined, role);
    const response = await fetch('http://127.0.0.1:' + app.address().port + '/api/v1/admin/orders/1/staffing/replacements', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: config.cookieName + '=' + token } : {}) }, body: JSON.stringify(body ?? valid()) });
    return { status: response.status, body: await response.json() };
  };
  return { config, request, calls, setFailure(value) { failure = value; } };
}
const valid = () => ({ expectedPlanId: '15e29582-0dd4-48cd-90ae-000000000001', assignmentId: '21', replacementEmployeeId: '13', operationId: '15e29582-0dd4-48cd-90ae-000000000002', reason: 'Synthetic replacement' });

test('replacement HTTP authenticates Admin, derives actor from session and forwards exact validated input', async t => {
  const f = await fixture(t), response = await f.request(); assert.equal(response.status, 200); assert.deepEqual(f.calls, [{ id: '1', actor: '7', input: valid() }]);
});
test('replacement HTTP denies missing session, Customer/Staff and wrong origin before any repository write', async t => {
  const f = await fixture(t);
  for (const [options, status] of [[{ cookie: false }, 401], [{ role: 'CUSTOMER' }, 403], [{ role: 'EMPLOYEE' }, 403], [{ origin: f.config.origins.customer }, 403]]) assert.equal((await f.request(options)).status, status);
  assert.equal(f.calls.length, 0);
});
test('replacement HTTP rejects spoofed actor, count, invalid identifiers and unknown fields', async t => {
  const f = await fixture(t);
  for (const change of [{ actorUserId: '99' }, { requiredStaffCount: 5 }, { assignmentId: '0' }, { operationId: 'bad' }, { reason: 'x' }]) assert.equal((await f.request({ body: { ...valid(), ...change } })).status, 400);
  assert.equal(f.calls.length, 0);
});
test('replacement HTTP stays disabled by default and returns meaningful schema/concurrency guards', async t => {
  const f = await fixture(t); f.config.staffingV1Enabled = false;
  const disabled = await f.request(); assert.equal(disabled.status, 503); assert.equal(disabled.body.error.code, 'STAFFING_FEATURE_DISABLED'); assert.equal(f.calls.length, 0);
  f.config.staffingV1Enabled = true;
  for (const [status, code] of [[503, 'STAFFING_SCHEMA_NOT_READY'], [409, 'STAFFING_ACK_PENDING'], [409, 'STAFFING_PLAN_CHANGED'], [409, 'STAFFING_CHANGE_NOT_ALLOWED']]) {
    f.setFailure(new HttpError(status, code, 'Synthetic safe refusal')); const r = await f.request(); assert.equal(r.status, status); assert.equal(r.body.error.code, code);
  }
});
