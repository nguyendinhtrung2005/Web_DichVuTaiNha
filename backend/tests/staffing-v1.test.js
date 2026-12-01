import test from 'node:test';
import assert from 'node:assert/strict';
import {staffingState,requireStaffingTransition,staffingSnapshot,cancellationPending,STAFFING_VERSION} from '../shared/staffing-v1.js';
const snapshot={version:STAFFING_VERSION,planId:'15e29582-0dd4-48cd-90ae-000000000001',source:'ADMIN_EXPLICIT',requiredStaffCount:2,employeeIds:['11','12'],assignmentIds:['21','22']};
const booking=()=>({id:'1',status:'CONFIRMED',requiredStaffCount:2,staffingSnapshot:JSON.stringify(snapshot)});
const roster=()=>[{id:'21',employeeId:'11',status:'ACCEPTED',userStatus:'ACTIVE',employeeStatus:'ACTIVE',userRole:'EMPLOYEE'},{id:'22',employeeId:'12',status:'ACCEPTED',userStatus:'ACTIVE',employeeStatus:'ACTIVE',userRole:'EMPLOYEE'}];
test('staffing is opt-in and legacy bookings remain blocked without invented counts',()=>{
 assert.equal(staffingState(booking(),roster()),null);assert.equal(staffingSnapshot({}),null);
 for(const options of [{},{enabled:true}])assert.throws(()=>requireStaffingTransition({},roster(),{assignmentId:'21'},options),{code:'STAFFING_POLICY_REQUIRED'});
});
test('both assigned workers must accept before either can start; assignment count is not a staffing policy',()=>{
 const rows=roster();rows[1].status='ASSIGNED';assert.equal(staffingState(booking(),rows,{enabled:true}).canStart,false);
 assert.throws(()=>requireStaffingTransition(booking(),rows,{assignmentId:'21'},{enabled:true}),{code:'TEAM_NOT_READY'});
 assert.equal(requireStaffingTransition(booking(),roster(),{assignmentId:'21'},{enabled:true}).canStart,true);
});
test('partial completion cannot finalize the booking, all physical assignments must be DONE',()=>{
 const rows=roster(),b=booking();b.status='IN_PROGRESS';rows[0].status='DONE';rows[1].status='IN_PROGRESS';
 assert.equal(staffingState(b,rows,{enabled:true}).canCompleteBooking,false);rows[1].status='DONE';assert.equal(staffingState(b,rows,{enabled:true}).canCompleteBooking,true);
});
test('missing/rejected, duplicate, inactive or replaced workers fail closed',()=>{
 for(const change of [r=>r.pop(),r=>r[1].employeeId='11',r=>r[1].status='REJECTED',r=>r[1].userStatus='LOCKED',r=>r[1].id='99',r=>{r[0].employeeId='12';r[1].employeeId='11';}]){
  const r=roster();change(r);assert.throws(()=>staffingState(booking(),r,{enabled:true}),{code:'TEAM_REPLACEMENT_REQUIRED'});
 }
});
test('malformed counts, source and snapshot fields cannot enable staffing',()=>{
 for(const change of [{requiredStaffCount:1},{source:'CLIENT'},{employeeIds:['11','11']},{assignmentIds:['21']},{version:'unknown'}])assert.throws(()=>staffingSnapshot({...booking(),staffingSnapshot:{...snapshot,...change}}),{code:'STAFFING_POLICY_INVALID'});
 assert.throws(()=>staffingSnapshot({...booking(),staffingSnapshot:'{'}),{code:'STAFFING_POLICY_INVALID'});
});
test('typed cancellation history is interpreted without exposing free-text notes or raw journals',()=>{
 const h=[{note:'Legacy note'},{note:JSON.stringify({version:1,type:'CUSTOMER_CANCEL_REQUESTED',reason:'Synthetic'})}];assert.equal(cancellationPending(h),true);
 h.push({note:JSON.stringify({version:1,type:'CUSTOMER_CANCEL_RESOLVED',status:'rejected'})});assert.equal(cancellationPending(h),false);
});

test('staffing activation is opt-in for QA and cannot be enabled by the environment in production',async()=>{
 const {createConfig,serviceNames}=await import('../shared/config.js');const {randomBytes}=await import('node:crypto');
 const env=Object.fromEntries(serviceNames.map(name=>['INTERNAL_'+name.toUpperCase()+'_TOKEN',randomBytes(32).toString('base64url')]));
 assert.equal(createConfig({...env,NODE_ENV:'test'}).staffingV1Enabled,false);
 assert.equal(createConfig({...env,NODE_ENV:'test',STAFFING_V1_ENABLED:'true'}).staffingV1Enabled,true);
 assert.equal(createConfig({...env,NODE_ENV:'production',STAFFING_V1_ENABLED:'true'}).staffingV1Enabled,false);
});
test('reschedule is separately opt-in and always OFF in production',async()=>{
 const {createConfig,serviceNames}=await import('../shared/config.js');const {randomBytes}=await import('node:crypto');const tokens=Object.fromEntries(serviceNames.map(n=>['INTERNAL_'+n.toUpperCase()+'_TOKEN',randomBytes(32).toString('base64url')]));
 const make=env=>createConfig({...tokens,...env});assert.equal(make({NODE_ENV:'test',STAFFING_V1_ENABLED:'true'}).staffingRescheduleEnabled,false);assert.equal(make({NODE_ENV:'test',STAFFING_RESCHEDULE_ENABLED:'true'}).staffingRescheduleEnabled,false);
 assert.equal(make({NODE_ENV:'test',STAFFING_V1_ENABLED:'true',STAFFING_RESCHEDULE_ENABLED:'true'}).staffingRescheduleEnabled,true);assert.equal(make({NODE_ENV:'production',STAFFING_V1_ENABLED:'true',STAFFING_RESCHEDULE_ENABLED:'true'}).staffingRescheduleEnabled,false);
});
