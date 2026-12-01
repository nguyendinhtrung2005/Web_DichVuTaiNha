import test from'node:test';import assert from'node:assert/strict';
import{employeeWorkloadLockName,withEmployeeWorkloadLease,assessEmployeeWorkload,createEmployeeWorkloadProtocol,readEmployeeWorkload}from'../order-service/src/employee-workload.js';
const scope={employeeId:'5',userId:'41'};
const assignment=(status='ACCEPTED')=>({id:'91',bookingId:'81',employeeId:'5',status});
function journal({to='IN_PROGRESS',ack=false,historyId='51',operationId='synthetic-start'}={}){
 const operation={id:operationId,bookingId:'81',assignmentId:'91',employeeId:'5',actorUserId:'41',fromStatus:to==='DONE'?'IN_PROGRESS':'ACCEPTED',toStatus:to};
 const result={operationId,bookingId:'81',assignmentId:'91',assignmentStatus:to,occurredAt:'2026-11-30T00:00:00Z',booking:{id:'81',status:'IN_PROGRESS',cancellationPending:null}};
 return{id:historyId,bookingId:'81',changedBy:'41',status:'IN_PROGRESS',note:JSON.stringify({kind:'cleanhome.staff-transition',version:1,operation,ack:result,staffAcknowledged:ack})};
}
const snap=(change={})=>({assignments:[assignment()],journalRows:[],deliveries:[],...change});
test('durable START awaiting Staff ACK blocks delivery before assignment projection changes',()=>{const s=snap({journalRows:[journal()]});const r=assessEmployeeWorkload(s,scope);assert.equal(r.available,false);assert.equal(r.blockers[0].reason,'PENDING_DURABLE_ACK');assert.equal(s.assignments[0].status,'ACCEPTED')});
test('durable DONE awaiting ACK is not mistaken for a free employee',()=>assert.equal(assessEmployeeWorkload(snap({assignments:[assignment('DONE')],journalRows:[journal({to:'DONE'})]}),scope).available,false));
test('fully acknowledged DONE frees the employee without editing history',()=>assert.equal(assessEmployeeWorkload(snap({assignments:[assignment('DONE')],journalRows:[journal({to:'DONE',ack:true})]}),scope).available,true));
test('active booking or product work blocks the other domain',()=>{assert.equal(assessEmployeeWorkload(snap({assignments:[assignment('IN_PROGRESS')]}),scope).available,false);assert.equal(assessEmployeeWorkload(snap({deliveries:[{id:'101',employeeId:'5',status:'IN_PROGRESS',voidedAt:null}]}),scope).available,false)});
test('own booking START can exclude only its bound assignment; another assignment remains a blocker',()=>{const s=snap({assignments:[assignment('IN_PROGRESS'),{...assignment('IN_PROGRESS'),id:'92'}]});assert.equal(assessEmployeeWorkload(s,{...scope,excludeBookingAssignmentId:'91'}).available,false);assert.equal(assessEmployeeWorkload(snap({assignments:[assignment('IN_PROGRESS')]}),{...scope,excludeBookingAssignmentId:'91'}).available,true)});
test('VOID does not consume workload; queued ASSIGNED is not IN_PROGRESS',()=>assert.equal(assessEmployeeWorkload(snap({deliveries:[{id:'101',employeeId:'5',status:'ACCEPTED',voidedAt:'2026-11-30 00:00:00'}]}),scope).available,true));
test('corrupt/missing/duplicated durable journal never turns into an empty workload',()=>{for(const change of[
 s=>s.journalRows=[{...journal(),note:'{"kind":"cleanhome.staff-transition","version":7}'}],
 s=>s.journalRows=[journal(),journal({historyId:'52'})],
 s=>{s.assignments=[];s.journalRows=[journal()]},
 s=>s.assignments[0].status='UNKNOWN',
 s=>s.assignments[0].employeeId='6',
]){const s=snap();change(s);assert.throws(()=>assessEmployeeWorkload(s,scope),e=>e.status===503)}});
test('workload bounds fail closed instead of dropping older pending records',()=>assert.throws(()=>assessEmployeeWorkload(snap({journalRows:Array(1001).fill(journal())}),scope),e=>e.status===503));
test('lease namespace binds schema and authenticated user, not operation/order',()=>{assert.equal(employeeWorkloadLockName('qa_clone','41').length,64);assert.notEqual(employeeWorkloadLockName('qa_clone','41'),employeeWorkloadLockName('qa_other','41'));assert.notEqual(employeeWorkloadLockName('qa_clone','41'),employeeWorkloadLockName('qa_clone','42'));for(const s of['','other;DROP','QA_CLONE'])assert.throws(()=>employeeWorkloadLockName(s,'41'))});
function session({lock=1,lockThrows=false,release=1,releaseThrows=false,db='qa_clone'}={}){
 const events=[];let discarded=false;
 const c={async execute(sql,args){events.push(sql);if(sql==='SELECT DATABASE() AS db')return[[{db}]];assert.equal(args[0],employeeWorkloadLockName('qa_clone','41'));if(sql.includes('GET_LOCK')){if(lockThrows)throw Error('SYNTHETIC_LOCK_ACK');return[[{acquired:lock}]]}if(sql.includes('RELEASE_LOCK')){if(releaseThrows)throw Error('SYNTHETIC_RELEASE_ACK');return[[{released:release}]]}assert.fail('UNEXPECTED_SQL')}};
 return{c,events,discard(){discarded=true;events.push('DISCARD')},get discarded(){return discarded}};
}
test('lease is released once after the transaction callback; it does not begin an extra transaction',async()=>{const s=session();assert.equal(await withEmployeeWorkloadLease(s.c,{schema:'qa_clone',userId:'41'},async()=>{s.events.push('DOMAIN_TRANSACTION');return'COMMITTED'},{discard:s.discard}),'COMMITTED');assert.deepEqual(s.events,['SELECT DATABASE() AS db','SELECT GET_LOCK(?,1) AS acquired','DOMAIN_TRANSACTION','SELECT RELEASE_LOCK(?) AS released']);assert.equal(s.discarded,false)});
test('lock contention cannot execute a mutation',async()=>{const s=session({lock:0});let writes=0;await assert.rejects(()=>withEmployeeWorkloadLease(s.c,{schema:'qa_clone',userId:'41'},async()=>{writes++},{discard:s.discard}),e=>e.status===409);assert.equal(writes,0);assert.equal(s.discarded,false)});
for(const options of[{lock:null},{lockThrows:true},{release:0},{releaseThrows:true}])test('unknown advisory lock state discards, never auto-retries '+JSON.stringify(options),async()=>{const s=session(options);await assert.rejects(()=>withEmployeeWorkloadLease(s.c,{schema:'qa_clone',userId:'41'},async()=>null,{discard:s.discard}));assert.equal(s.discarded,true);assert.ok(s.events.filter(x=>x.includes('GET_LOCK')).length<=1)});
test('unknown COMMIT can discard the session before lease cleanup',async()=>{const s=session();await assert.rejects(()=>withEmployeeWorkloadLease(s.c,{schema:'qa_clone',userId:'41'},async lease=>{lease.discard();throw Error('SYNTHETIC_COMMIT_UNKNOWN')},{discard:s.discard}));assert.equal(s.discarded,true);assert.ok(!s.events.some(x=>x.includes('RELEASE_LOCK')))});
test('wrong database is rejected before advisory locking',async()=>{const s=session({db:'other'});await assert.rejects(()=>withEmployeeWorkloadLease(s.c,{schema:'qa_clone',userId:'41'},async()=>assert.fail(),{discard:s.discard}),e=>e.status===503);assert.equal(s.events.length,1)});
test('protocol remains unavailable without owner decision and all participant capabilities',()=>{for(const p of[{}, {schema:'qa_clone',approved:true,participants:{nativeOrder:1,productOrder:1}}])assert.throws(()=>createEmployeeWorkloadProtocol(p).assertReady(),e=>e.code==='EMPLOYEE_WORKLOAD_PROTOCOL_NOT_READY')});
test('workload reader uses nonlocking bounded projections and never sends REST or SQL writes',async()=>{const calls=[];const c={execute:async(sql)=>{calls.push(sql);assert.ok(sql.startsWith('SELECT '));assert.ok(!/FOR (UPDATE|SHARE)/.test(sql));return[[]]}};const s=await readEmployeeWorkload(c,scope);assert.deepEqual(s,{assignments:[],journalRows:[],deliveries:[]});assert.equal(calls.length,3);assert.ok(calls.some(x=>x.includes('booking_status_history')))});
