import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function load(file,deps={}){const source=fs.readFileSync(new URL(file,import.meta.url),'utf8'),out=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;const exports={};vm.runInNewContext(out,{exports,require(id){if(!(id in deps))throw Error('Unexpected dependency');return deps[id];},AbortController,URLSearchParams,Headers});return exports;}
const model=load('../packages/ui/src/components/admin/admin-staffing-model.ts'),choices=[{id:'11',branchId:'5',available:true},{id:'12',branchId:'5',available:true},{id:'13',branchId:'6',available:true},{id:'14',branchId:'5',available:false}];
const snapshot=()=>({bookingId:'1',requiredStaffCount:2,snapshot:{version:'STAFFING_V1',planId:'15e29582-0dd4-48cd-90ae-000000000001',requiredStaffCount:2,employeeIds:['11','12'],assignmentIds:['21','22'],requestHash:'not-needed-in-browser'}});
test('Admin must explicitly choose a valid count, exact unique available employees and reason',()=>{
 assert.equal(model.staffingDraftError('2',['11','12'],'Synthetic verified choice',choices,'5'),null);
 for(const [count,ids,reason,branch]of [['',['11'],'Synthetic','5'],['0',[],'Synthetic','5'],['01',['11'],'Synthetic','5'],['21',[],'Synthetic','5'],['2',['11'],'Synthetic','5'],['2',['11','11'],'Synthetic','5'],['1',['13'],'Synthetic','5'],['1',['14'],'Synthetic','5'],['1',['11'],'x','5'],['1',['11'],'Synthetic',null]])assert.equal(typeof model.staffingDraftError(count,ids,reason,choices,branch),'string');
});
test('network uncertainty retries the original immutable choice and key, never the current edited draft',()=>{
 let generated=0;const selected=['11','12'],first=model.staffingRetryInput(null,'2',selected,'  Synthetic reason  ',()=>{generated++;return 'stable-operation';});selected[0]='99';
 const retry=model.staffingRetryInput(first,'1',['99'],'Changed',()=>{generated++;return 'unsafe-new-key';});assert.equal(retry,first);assert.equal(generated,1);assert.equal(JSON.stringify(retry.employeeIds),'["11","12"]');assert.equal(retry.reason,'Synthetic reason');assert.equal(retry.requiredStaffCount,2);
});
test('Admin staffing adapter forwards exact PUT body with operation identity and reads owned booking path',async()=>{
 const calls=[],api=load('../packages/core/src/admin-service-orders.ts',{'./api-client':{async apiRequest(path,init){calls.push({path,init});return snapshot();}}});
 const input={requiredStaffCount:2,employeeIds:['11','12'],operationId:'15e29582-0dd4-48cd-90ae-000000000001',reason:'Synthetic'};
 await api.putAdminStaffingPlan('1',input);assert.equal(calls[0].path,'/admin/orders/1/staffing');assert.equal(calls[0].init.method,'PUT');assert.deepEqual(JSON.parse(calls[0].init.body),input);const signal=new AbortController().signal;await api.getAdminStaffingPlan('1',signal);assert.equal(calls[1].init.signal,signal);
});
test('Admin plan parser rejects mismatched booking, duplicate members, count or unknown policy without inventing readiness',()=>{
 const api=load('../packages/core/src/admin-service-orders.ts',{'./api-client':{}});assert.equal(api.parseAdminStaffingPlan({bookingId:'1',requiredStaffCount:null,snapshot:null},'1').snapshot,null);
 for(const mutate of [r=>r.bookingId='2',r=>r.requiredStaffCount=1,r=>r.snapshot.employeeIds=['11','11'],r=>r.snapshot.assignmentIds=['21'],r=>r.snapshot.version='UNKNOWN',r=>r.snapshot.planId='bad']){const r=snapshot();mutate(r);assert.throws(()=>api.parseAdminStaffingPlan(r,'1'));}
 const accepted=api.parseAdminStaffingPlan(snapshot(),'1');assert.equal('requestHash' in accepted.snapshot,false);assert.equal(accepted.snapshot.employeeIds.length,2);
});
test('provider feature/schema/auth refusal remains a rejected operation, never fabricated staffing success',async()=>{
 for(const [status,code]of [[503,'STAFFING_FEATURE_DISABLED'],[503,'STAFFING_SCHEMA_NOT_READY'],[403,'FORBIDDEN'],[409,'STAFFING_PLAN_FROZEN']]){const failure=Object.assign(Error('Synthetic safe failure'),{status,code});const api=load('../packages/core/src/admin-service-orders.ts',{'./api-client':{async apiRequest(){throw failure;}}});await assert.rejects(api.putAdminStaffingPlan('1',{}),e=>e===failure);}
});