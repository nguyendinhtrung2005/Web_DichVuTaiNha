// HTTP/auth contracts with a signed-token introspection double; no live MySQL.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../order-service/src/app.js';
import { createConfig } from '../shared/config.js';
import { createSigningKeys, issueToken, verifyToken } from '../shared/auth-tokens.js';
import { HttpError, listen, closeServer } from '../shared/http.js';

async function fixture(t) {
  const config = createConfig({}, { generateLocalSecrets: true }); config.staffingV1Enabled = true; config.staffingRescheduleEnabled = true;
  const keys = createSigningKeys(config), calls = [];
  const auth = await listen(async (req, res) => {
    assert.equal(req.headers['x-internal-caller'], 'order'); assert.equal(req.headers['x-internal-token'], config.tokens.order);
    let data;
    if (req.url === '/api/v1/auth/jwks') data = keys.jwks;
    else { let body = ''; for await (const part of req) body += part; const token = JSON.parse(body).token; const claims = verifyToken(token, keys.jwks, config, ['ADMIN', 'EMPLOYEE', 'CUSTOMER']); data = { sub: claims.sub, role: claims.role }; }
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ data }));
  }, 0); t.after(() => closeServer(auth)); config.urls.auth = 'http://127.0.0.1:' + auth.address().port;
  let failure;
  const repository = { async rescheduleStaffing(id, actor, input) { calls.push({ id, actor, input }); if (failure) throw failure; return { bookingId: id, requiredStaffCount: 1, snapshot: { planId: input.operationId } }; } };
  const app = await listen(createApp({ repository, config }), 0); t.after(() => closeServer(app));
  const request = async ({ role = 'ADMIN', origin = config.origins.admin, body, cookie = true } = {}) => {
    const token = issueToken(keys, config, '7', 'synthetic-session', undefined, role);
    const response = await fetch('http://127.0.0.1:' + app.address().port + '/api/v1/admin/orders/1/staffing/reschedule', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: config.cookieName + '=' + token } : {}) }, body: JSON.stringify(body ?? valid()) });
    return { status: response.status, body: await response.json() };
  };
  return { config, request, calls, setFailure(value) { failure = value; } };
}

const valid = () => { const date = new Date(Date.now() + 4 * 86400000); date.setUTCHours(2,0,0,0); return {expectedPlanId:'15e29582-0dd4-48cd-90ae-000000000001',operationId:'15e29582-0dd4-48cd-90ae-000000000004',scheduledAt:date.toISOString(),reason:'Synthetic reschedule'}; };
test('reschedule route derives Admin actor and validates UTC before repository mutation',async t=>{
 const f=await fixture(t),body=valid(),r=await f.request({body});assert.equal(r.status,200);assert.deepEqual(f.calls,[{id:'1',actor:'7',input:body}]);assert.equal(r.body.data.capabilities.reschedule,true);
});
test('reschedule route denies Customer/Staff/missing session/Origin and rejects actor or worker overrides',async t=>{
 const f=await fixture(t);for(const options of [{cookie:false},{role:'CUSTOMER'},{role:'EMPLOYEE'},{origin:f.config.origins.customer}])assert.equal((await f.request(options)).status,options.cookie===false?401:403);
 for(const extra of [{actorUserId:'99'},{employeeIds:['99']},{requiredStaffCount:3},{scheduledAt:'2026-02-31T02:00:00Z'}])assert.equal((await f.request({body:{...valid(),...extra}})).status,400);assert.equal(f.calls.length,0);
});
test('reschedule stays disabled without separate opt-in and returns meaningful schema/pending guards',async t=>{
 const f=await fixture(t);f.config.staffingRescheduleEnabled=false;let r=await f.request();assert.equal(r.status,503);assert.equal(r.body.error.code,'STAFFING_RESCHEDULE_DISABLED');assert.equal(f.calls.length,0);
 f.config.staffingRescheduleEnabled=true;f.config.staffingV1Enabled=false;assert.equal((await f.request()).status,503);f.config.staffingV1Enabled=true;
 for(const [status,code]of [[503,'STAFFING_SCHEMA_NOT_READY'],[409,'STAFFING_ACK_PENDING'],[409,'STAFFING_CHANGE_NOT_ALLOWED']]){f.setFailure(new HttpError(status,code,'Synthetic safe refusal'));r=await f.request();assert.equal(r.status,status);assert.equal(r.body.error.code,code);}
});
