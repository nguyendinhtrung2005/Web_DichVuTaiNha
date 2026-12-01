import test from 'node:test';
import assert from 'node:assert/strict';
import {qaBackendPlan,startQaBackendPlan} from './backend-plan.mjs';
test('full QA preserves exactly all eight portal and three native services in their original order',()=>{
 const plan=qaBackendPlan();assert.deepEqual(plan.map(p=>p.portKey),['auth','user','catalog','order','staff','payment','review','gateway','nativeAuth','nativeOrder','nativeStaff']);assert.equal(new Set(plan.map(p=>p.portKey)).size,11);
});
test('portal and Staff profiles open only their actual dependencies without changing the full default',()=>{
 assert.equal(qaBackendPlan('portal').length,8);assert.ok(qaBackendPlan('portal').every(p=>p.kind==='portal'));assert.deepEqual(qaBackendPlan('staff').map(p=>p.portKey),['nativeAuth','nativeOrder','nativeStaff']);assert.equal(qaBackendPlan().length,11);
});
test('unknown and injected backend profile values fail closed',()=>{for(const profile of [null,'','production','portal,staff','__proto__',{},12])assert.throws(()=>qaBackendPlan(profile),/QA_BACKEND_PROFILE_INVALID/);});
test('every service is measured before/after and starts sequentially with one startup in flight',async()=>{
 const events=[];let running=0;
 const opened=await startQaBackendPlan('staff',{observe:async(phase,s)=>events.push(phase+':'+s.name),start:async s=>{assert.equal(running++,0);await Promise.resolve();running--;events.push('start:'+s.name);return{close:async()=>{}}}});
 assert.equal(opened.length,3);assert.deepEqual(events,qaBackendPlan('staff').flatMap(s=>['before:'+s.name,'start:'+s.name,'after:'+s.name]));
});
test('low resource after a service closes every owned service and never starts the next service',async()=>{
 const events=[],fault=Error('QA_MEMORY_LOW');await assert.rejects(startQaBackendPlan('staff',{observe:async(p,s)=>{if(p==='after'&&s.name==='nativeOrder')throw fault},start:async s=>{events.push('start:'+s.name);return{close:async()=>events.push('close:'+s.name)}}}),e=>e===fault);assert.deepEqual(events,['start:nativeAuth','start:nativeOrder','close:nativeOrder','close:nativeAuth']);
});
test('startup failure preserves its original error and closes previous owned services even if a close fails',async()=>{
 const events=[],fault=Error('QA_START_FAILURE');await assert.rejects(startQaBackendPlan('staff',{observe:async()=>{},start:async s=>{if(s.name==='nativeStaff')throw fault;return{close:async()=>{events.push(s.name);if(s.name==='nativeOrder')throw Error('CLOSE_FAILED')}}}}),e=>e===fault);assert.deepEqual(events,['nativeOrder','nativeAuth']);
});
test('blocked preflight starts no services',async()=>{let starts=0;await assert.rejects(startQaBackendPlan('portal',{observe:async()=>{throw Error('QA_C_DROP_LIMIT')},start:async()=>{starts++}}),/QA_C_DROP_LIMIT/);assert.equal(starts,0);});
