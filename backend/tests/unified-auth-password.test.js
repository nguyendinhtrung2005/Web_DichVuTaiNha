// Generated passwords/keys stay in memory. Real crypto + localhost HTTP, repository doubles only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, generateKeyPairSync } from 'node:crypto';
import { once } from 'node:events';
import * as portal from '../shared/passwords.js';
import * as native from '../auth-service/src/password.js';
import { createApp as authApp } from '../auth-service/src/app.js';
import { AuthService, AuthError } from '../auth-service/src/service.js';
import { ScryptCapacityError } from '../shared/password-scrypt.js';
import { createTokenIssuer } from '../auth-service/src/tokens.js';
import { createConfig } from '../shared/config.js';
import { verifyToken } from '../shared/auth-tokens.js';
import { listen, closeServer } from '../shared/http.js';
const password = randomBytes(32).toString('base64url'), wrong = randomBytes(32).toString('base64url');
let hashPromise;
const hashes = () => hashPromise ??= (async () => ({ legacy: await portal.hashPassword(password), staff: await native.hashPassword(password) }))();

for (const format of ['legacy', 'staff']) test('both runtimes verify ' + format + ' scrypt without altering stored hashes', async () => {
  const encoded = (await hashes())[format], before = encoded;
  assert.equal(await portal.verifyPassword(password, encoded), true);
  assert.equal(await native.verifyPassword(password, encoded), true);
  assert.equal(await portal.verifyPassword(wrong, encoded), false);
  assert.equal(await native.verifyPassword(wrong, encoded), false);
  assert.equal(encoded === before, true);
});

test('hash allowlist rejects altered parameters, encoding and digests without an authentication fallback', async () => {
  const values = await hashes();
  for (const encoded of [values.legacy, values.staff]) {
    assert.equal(native.isSupportedPasswordHash(encoded), true);
    const canonicalParts = encoded.split('$');
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const canonicalKey = canonicalParts.at(-1), nonCanonicalLast = alphabet[alphabet.indexOf(canonicalKey.at(-1)) + 1];
    canonicalParts[canonicalParts.length - 1] = canonicalKey.slice(0, -1) + nonCanonicalLast;
    assert.equal(native.isSupportedPasswordHash(canonicalParts.join('$')), false);
    assert.equal(native.isSupportedPasswordHash(encoded + '='), false);
    for (const invalid of [encoded + '$extra', encoded + '\n', encoded + '\r\n', ' ' + encoded, encoded.replace('32768', '999999999').replace('131072', '999999999'), encoded.replace('r=8', 'r=128').replace('$8$1$', '$128$1$')]) {
      assert.equal(native.isSupportedPasswordHash(invalid), false);
    }
    const parts = encoded.split('$'), key = Buffer.from(parts.at(-1), 'base64url'); key[0] ^= 1; parts[parts.length - 1] = key.toString('base64url');
    assert.equal(await portal.verifyPassword(password, parts.join('$')), false);
    assert.equal(await native.verifyPassword(password, parts.join('$')), false);
  }
  for (const malformed of ['not-a-hash', '$scrypt$v=2$N=999999999,r=8,p=1$invalid', null]) {
    assert.equal(await portal.verifyPassword(password, malformed), false);
    assert.equal(await native.verifyPassword(password, malformed), false);
  }
});

test('creation format and per-flow password rules remain unchanged', async () => {
  const values = await hashes();
  assert.equal(values.legacy.startsWith('scrypt$32768$8$1$'), true);
  assert.equal(values.staff.startsWith('$scrypt$v=1$N=131072,r=8,p=1$'), true);
  assert.equal(portal.validatePassword('a'.repeat(8)).length, 8);
  assert.throws(() => portal.validatePassword('a'.repeat(7)), { status: 400 });
  assert.equal(native.passwordIsAcceptable('a'.repeat(15)), false);
  assert.equal(native.passwordIsAcceptable('a'.repeat(16)), true);
});

test('shared scrypt capacity bounds concurrent memory across both formats and releases every slot', async () => {
  const tasks = [native.hashPassword(password), native.hashPassword(password), portal.hashPassword(password)];
  const results = await Promise.allSettled(tasks);
  assert.deepEqual(results.map(item => item.status), ['fulfilled', 'fulfilled', 'rejected']);
  assert.equal(results[2].reason.code, 'AUTH_BUSY'); assert.equal(results[2].reason.status, 429);
  const legacy = await Promise.allSettled([portal.hashPassword(password), portal.hashPassword(password), portal.hashPassword(password), portal.hashPassword(password), native.hashPassword(password)]);
  assert.deepEqual(legacy.map(item => item.status), ['fulfilled', 'fulfilled', 'fulfilled', 'fulfilled', 'rejected']);
  assert.equal(legacy[4].reason.code, 'AUTH_BUSY');
  assert.equal(native.isSupportedPasswordHash(await native.hashPassword(password)), true);
  // A new runtime's first missing-account dummy must preserve typed overload errors and recover.
  const fresh = await import('../auth-service/src/password.js?dummy-capacity-regression');
  const startup = await Promise.allSettled([native.hashPassword(password), native.hashPassword(password), fresh.getDummyHash()]);
  assert.deepEqual(startup.map(item => item.status), ['fulfilled', 'fulfilled', 'rejected']);
  assert.equal(startup[2].reason.code, 'AUTH_BUSY'); assert.equal(startup[2].reason.status, 429);
  assert.equal(native.isSupportedPasswordHash(await fresh.getDummyHash()), true);

});

test('Customer/Admin/Staff HTTP logins accept both formats while preserving role, session and invalid-account checks', async t => {
  const values = await hashes(), users = new Map(), rows = [];
  for (const format of ['legacy', 'staff']) for (const role of ['CUSTOMER', 'EMPLOYEE', 'ADMIN']) {
    const id = String(rows.length + 1), row = { id, full_name: 'Synthetic account ' + id, phone: '03900001' + id.padStart(2, '0'), email: 'synthetic' + id + '@example.invalid', password_hash: values[format], role, status: 'ACTIVE', created_at: new Date(), employeeId: role === 'EMPLOYEE' ? '10' : null, employeeStatus: role === 'EMPLOYEE' ? 'ACTIVE' : null };
    rows.push(row); users.set(row.phone, row);
  }
  const before = new Map(rows.map(row => [row.id, row.password_hash]));
  const nativeUser = row => row ? { ...row, passwordHash: row.password_hash } : null;
  const config = createConfig({}, { generateLocalSecrets: true });
  const portalRepository = { async findByIdentifier(id) { return users.get(id) || rows.find(row => row.email === id) || null; }, async findById(id) { return rows.find(row => row.id === id) || null; }, async create() { assert.fail('Login must not write or rehash accounts'); } };
  const portalServer = await listen(authApp({ repository: portalRepository, config }), 0);
  t.after(() => closeServer(portalServer));
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const issuer = await createTokenIssuer({ issuer: 'http://synthetic-auth.test', audience: 'synthetic-staff', kid: 'ephemeral-compat', privateKeyPem: pair.privateKey.export({ format: 'pem', type: 'pkcs8' }) });
  const nativeRepository = { async assertSchema() {}, async findByPhone(phone) { return nativeUser(users.get(phone)); }, async findById(id) { return nativeUser(rows.find(row => row.id === id)); } };
  const logs = [], service = new AuthService({ repository: nativeRepository, issuer });
  const nativeServer = authApp({ service, repository: nativeRepository, issuer, logger: value => logs.push(value) }).listen(0, '127.0.0.1');
  await once(nativeServer, 'listening');
  t.after(async () => { nativeServer.closeAllConnections(); await new Promise(resolve => nativeServer.close(resolve)); });
  const nativeBase = 'http://127.0.0.1:' + nativeServer.address().port, portalBase = 'http://127.0.0.1:' + portalServer.address().port;
  const request = async (base, path, body, origin) => {
    const response = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie') };
  };
  const tokens = [];
  for (const row of rows) {
    const n = await request(nativeBase, '/api/v1/auth/login', { phone: row.phone, password, role: row.role });
    assert.equal(n.status, 200); assert.equal(n.body.user.role, row.role);
    const claims = await issuer.verify(n.body.accessToken); assert.equal(claims.role, row.role); tokens.push(n.body.accessToken);
    const customer = row.role === 'CUSTOMER', origin = customer ? config.origins.customer : row.role === 'EMPLOYEE' ? config.origins.staff : config.origins.admin;
    const path = customer ? '/api/v1/auth/login' : '/api/v1/portal-auth/login', role = row.role === 'EMPLOYEE' ? 'staff' : 'admin';
    const p = await request(portalBase, path, { identifier: row.phone, password, ...(customer ? {} : { role }) }, origin);
    assert.equal(p.status, 200); assert.equal(typeof p.cookie, 'string');
    const jwks = await (await fetch(portalBase + '/api/v1/auth/jwks')).json();
    const cookieToken = p.cookie.split(';')[0].slice(config.cookieName.length + 1);
    const portalClaims = verifyToken(cookieToken, jwks.data, config, [row.role]);
    assert.equal(portalClaims.role, row.role); assert.equal(portalClaims.exp - portalClaims.iat, config.sessionTtl);
    const bad = await request(nativeBase, '/api/v1/auth/login', { phone: row.phone, password: wrong, role: row.role });
    assert.equal(bad.status, 401); assert.equal(bad.body.accessToken, undefined);
    const denied = await request(portalBase, path, { identifier: row.phone, password: wrong, ...(customer ? {} : { role }) }, origin);
    assert.equal(denied.status, 401); assert.equal(denied.cookie, null);
    assert.equal(row.password_hash === before.get(row.id), true);
  }
  for (const row of rows.filter(row => row.role === 'EMPLOYEE')) {
    const badRole = await request(nativeBase, '/api/v1/auth/login', { phone: row.phone, password, role: 'ADMIN' });
    assert.equal(badRole.status, 403); assert.equal(badRole.body.accessToken, undefined);
    const p = await request(portalBase, '/api/v1/portal-auth/login', { identifier: row.phone, password, role: 'admin' }, config.origins.admin);
    assert.equal(p.status, 401); assert.equal(p.cookie, null);
  }
  for (const invalid of ['missing', 'malformed-hash']) {
    const row = rows[0], original = row.password_hash;
    const phone = invalid === 'missing' ? '0399999999' : row.phone;
    if (invalid === 'malformed-hash') row.password_hash = '!UNSUPPORTED_NO_LOGIN!';
    try {
      const n = await request(nativeBase, '/api/v1/auth/login', { phone, password }); assert.equal(n.status, 401); assert.equal(n.body.accessToken, undefined);
      const p = await request(portalBase, '/api/v1/auth/login', { identifier: phone, password }, config.origins.customer); assert.equal(p.status, 401); assert.equal(p.cookie, null);
    } finally { row.password_hash = original; }
  }
  const logged = JSON.stringify(logs); assert.equal(logged.includes(password), false);
  for (const value of Object.values(values).concat(tokens)) assert.equal(logged.includes(value), false);
  assert.ok(rows.every(row => row.password_hash === before.get(row.id)));
});

test('native Auth reports shared KDF saturation as safe HTTP 429 and releases the login guard', async t => {
  let busy = true;
  const service = { async login() { if (busy) throw new ScryptCapacityError(); throw new AuthError(401, 'INVALID_CREDENTIALS', 'Invalid credentials'); } };
  const logs = [], server = authApp({ service, repository: {}, issuer: {}, logger: event => logs.push(event) }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const url = 'http://127.0.0.1:' + server.address().port + '/api/v1/auth/login';
  const options = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: '0390000199', password }), signal: AbortSignal.timeout(5000) };
  const response = await fetch(url, options), body = await response.json();
  assert.equal(response.status, 429); assert.equal(body.error.code, 'AUTH_BUSY');
  assert.equal(response.headers.get('retry-after'), '1'); assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(body.accessToken, undefined); assert.equal(JSON.stringify(body).includes(password), false);
  busy = false;
  const retry = await fetch(url, { ...options, signal: AbortSignal.timeout(5000) });
  assert.equal(retry.status, 401); assert.equal((await retry.json()).error.code, 'INVALID_CREDENTIALS');
  assert.equal(JSON.stringify(logs).includes(password), false);
});
