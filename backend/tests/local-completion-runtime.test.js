import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { localCompletionEnvironments } from '../scripts/local-completion-runtime.mjs';
const options={root:path.resolve('unit-completion-runtime'),dbCredentials:Object.fromEntries(['portal','auth','order','staff'].map(role=>[role,'UNIT_'+role+'_'.repeat(40)])),internalTokens:Object.fromEntries(['auth','user','catalog','order','staff','payment','review','gateway'].map(role=>[role,'UNIT_'+role+'_'.repeat(40)])),nativeOrderToken:'u'.repeat(43),inherited:{PATH:'UNIT_PATH',DB_PORT:'3306',MYSQL_PASSWORD:'OLD_UNIT_DO_NOT_INHERIT',VNPAY_ENABLED:'true',VNPAY_HASH_SECRET:'OLD_UNIT_PROVIDER',STAFF_SESSION_RENEWAL_ENABLED:'true'}};
test('local environments cannot inherit old MySQL/provider credentials or activate external payment/renewal',()=>{
  const all=localCompletionEnvironments(options);
  for(const env of Object.values(all)){assert.equal(env.VNPAY_ENABLED,'false');assert.equal(env.BANK_TRANSFER_ENABLED,'false');assert.equal(env.STAFF_SESSION_RENEWAL_ENABLED,'false');assert.equal(env.VNPAY_HASH_SECRET,undefined);assert.ok(!Object.values(env).includes('OLD_UNIT_DO_NOT_INHERIT'));}
  for(const key of ['nativeAuth','nativeOrder','nativeStaff']){assert.equal(all[key].MYSQL_PORT,'3310');assert.equal(all[key].MYSQL_DATABASE,'cleanhome_team_local');assert.equal(all[key].MYSQL_CONNECTION_LIMIT,'2');assert.notEqual(all[key].MYSQL_USER,'root');}
  assert.equal(all.portal.DB_PORT,'3310');assert.equal(all.portal.DB_CONNECTION_LIMIT,'1');assert.equal(all.webStaff.AUTH_SERVICE_URL,'http://127.0.0.1:4401');assert.equal(all.webStaff.NODE_ENV,'production');
  assert.ok(Object.values(all).every(env=>!Object.hasOwn(env,'ROOT_PASSWORD')));
});
test('runtime rejects missing new credentials or internal authentication before application startup',()=>{
  assert.throws(()=>localCompletionEnvironments({...options,dbCredentials:{...options.dbCredentials,portal:''}}),{code:'CHECKPOINT_B_CREDENTIAL_REQUIRED'});
  assert.throws(()=>localCompletionEnvironments({...options,nativeOrderToken:'short'}),{code:'NATIVE_ORDER_TOKEN_REQUIRED'});
});
