import test from 'node:test';
import assert from 'node:assert/strict';
import { assertFixtureTarget } from '../scripts/customer-fixtures.js';
import { assertProductFixtureTarget } from '../scripts/product-fixtures.js';
import { isolatedQaTarget, validateIsolatedQaTarget, fixtureRegistryMatchesTarget } from '../shared/qa-fixture-target.js';
const env = { ALLOW_CUSTOMER_DB_TEST: '1', NODE_ENV: 'test', DB_HOST: '127.0.0.1', DB_PORT: '3309', DB_NAME: isolatedQaTarget.database };
const actual = { databaseName: env.DB_NAME, port: 3309, dataDirectory: isolatedQaTarget.dataDirectory + '/', serverUuid: '15e29582-0dd4-48cd-90ae-000000000001' };
const attestation = { version: 1, purpose: 'cleanhome-unified-disposable-qa', ...isolatedQaTarget, serverUuid: actual.serverUuid, instanceId: '15e29582-0dd4-48cd-90ae-000000000002', allowFixtureWrites: true };

test('isolated fixture target accepts only the explicitly attested E/3309 instance', () => {
  const target = validateIsolatedQaTarget(env, actual, attestation);
  assert.equal(target.port, 3309); assert.equal(target.database, env.DB_NAME);
  assert.equal(validateIsolatedQaTarget(env, { ...actual, dataDirectory: 'E:\\CleanHome_Unified_QA\\mysql\\data\\' }, attestation).port, 3309);
});
test('Customer and product fixture guards reject 3306/3307/3308 before connecting to MySQL', async () => {
  let queries = 0; const pool = { async query() { queries++; throw new Error('Protected database must never be contacted'); } };
  for (const port of [3306,3307,3308]) for (const guard of [assertFixtureTarget,assertProductFixtureTarget]) {
    await assert.rejects(guard(pool, { ...env, DB_PORT: String(port), DB_NAME: 'dich_vu_ve_sinh' }), /QA_FIXTURE_TARGET_NOT_VERIFIED/);
  }
  assert.equal(queries, 0);
});
test('fixture guards require opt-in, exact isolated schema, loopback host and non-production mode', async () => {
  let queries = 0; const pool = { async query() { queries++; } };
  for (const value of [{ ...env, ALLOW_CUSTOMER_DB_TEST: '0' }, { ...env, DB_NAME: 'cleanhome_staff_qa_isolated' }, { ...env, DB_NAME: 'cleanhome_admin_staff_trial_20261109' }, { ...env, DB_HOST: 'example.invalid' }, { ...env, NODE_ENV: 'production' }, { ...env, DB_PORT: '' }]) await assert.rejects(assertFixtureTarget(pool,value),/QA_FIXTURE_TARGET_NOT_VERIFIED/);
  assert.equal(queries,0);
});
test('fixture attestation rejects a forwarded protected server, C datadir, wrong UUID or missing write grant', () => {
  for (const change of [{ port:3306 },{ dataDirectory:'C:/ProgramData/MySQL/Data' },{ dataDirectory:isolatedQaTarget.dataDirectory+'-other' },{ serverUuid:'15e29582-0dd4-48cd-90ae-000000000099' },{ serverUuid:'------------------------------------' }]) assert.throws(()=>validateIsolatedQaTarget(env,{...actual,...change},attestation),/QA_FIXTURE_TARGET_NOT_VERIFIED/);
  for (const change of [{ version:2 },{ purpose:'production' },{ database:'dich_vu_ve_sinh' },{ allowFixtureWrites:false },{ instanceId:'invalid' }]) assert.throws(()=>validateIsolatedQaTarget(env,actual,{...attestation,...change}),/QA_FIXTURE_TARGET_NOT_VERIFIED/);
});
test('fixture cleanup registries are bound to the verified instance and reject legacy or cross-instance manifests', () => {
  const target=validateIsolatedQaTarget(env,actual,attestation), registry={ version:2,...target };
  assert.equal(fixtureRegistryMatchesTarget(registry,target),true);
  for(const change of [{version:1},{port:3306},{database:'dich_vu_ve_sinh'},{instanceId:'other'},{serverUuid:'other'},{host:'localhost'}]) assert.equal(fixtureRegistryMatchesTarget({...registry,...change},target),false);
});
