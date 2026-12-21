import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs/promises';
import { elementExists,nativeTransitionAcknowledged,staffDetailUrl } from '../scripts/local-completion-acceptance.mjs';
import { readOnlyInspectionRequestAllowed } from '../scripts/local-completion-browser.mjs';
test('C05 opens the Staff detail route accepted by the actual frontend route policy',async()=>{
  const source=await fs.readFile(new URL('../../frontend/packages/ui/src/components/shared/route-policy.ts',import.meta.url),'utf8');
  const policy=source.slice(source.indexOf('export function validAreaPath'),source.indexOf('/** Return URLs')).replace('export function validAreaPath(role: Role, path: string[]): boolean','function validAreaPath(role, path)');
  const valid=vm.runInNewContext(policy+';validAreaPath');
  for(const id of['1','2','9223372036854775807'])assert.equal(valid('staff',new URL(staffDetailUrl(id)).pathname.slice(1).split('/')),true);
  assert.equal(valid('staff',['cong-viec','1']),false);
});
test('read-only browser inspection permits existing-actor logins and blocks business writes',()=>{
  for(const url of['http://localhost:4000/api/v1/auth/login','http://localhost:4000/api/v1/portal-auth/login','http://localhost:3002/api/auth/login'])assert.equal(readOnlyInspectionRequestAllowed({url,method:'POST'}),true);
  for(const[method,url]of[['PATCH','http://localhost:3002/api/staff/jobs/1/status'],['POST','http://localhost:4000/api/v1/orders'],['POST','http://localhost:4000/api/v1/auth/register'],['POST','http://localhost:4000/api/v1/auth/login?extra=1'],['POST','http://foreign.invalid/api/auth/login']])assert.equal(readOnlyInspectionRequestAllowed({url,method}),false);
  assert.equal(readOnlyInspectionRequestAllowed({url:staffDetailUrl('1'),method:'GET'}),true);
});
test('CDP selectors with attribute quotes compile and preserve the complete CSS selector',()=>{
  for(const selector of ['select[id$="-serviceId"]','textarea[id$="-address"]','input[id$="-date"]']){
    let actual;assert.equal(vm.runInNewContext(elementExists(selector),{document:{querySelector:value=>{actual=value;return{};}}}),true);assert.equal(actual,selector);
  }
});
test('Native UC12 proof requires its acknowledged Order history journal, not the separate Portal006 table',()=>{
  const metadata={version:1,kind:'cleanhome.staff-transition',staffAcknowledged:true,operation:{id:'a'.repeat(64),assignmentId:'1',toStatus:'DONE'}};
  assert.equal(nativeTransitionAcknowledged(JSON.stringify(metadata),'1','DONE'),true);
  for(const changed of [{...metadata,staffAcknowledged:false},{...metadata,operation:{...metadata.operation,assignmentId:'2'}},{...metadata,kind:'OTHER'}])assert.equal(nativeTransitionAcknowledged(JSON.stringify(changed),'1','DONE'),false);
  assert.equal(nativeTransitionAcknowledged('legacy note','1','DONE'),false);
});
