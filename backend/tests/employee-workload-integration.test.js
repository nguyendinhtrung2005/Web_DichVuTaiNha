import test from'node:test';import assert from'node:assert/strict';
import{MysqlOrderRepository}from'../order-service/src/repository.js';
import{OrderTransitionService}from'../order-service/src/service.js';
import{withEmployeeWorkloadLease,employeeWorkloadLockName}from'../order-service/src/employee-workload.js';
const op={id:'synthetic-order-start',bookingId:'81',assignmentId:'91',employeeId:'5',actorUserId:'41',fromStatus:'ACCEPTED',toStatus:'IN_PROGRESS'};
function nativeFixture(fault={}){
 const events=[];let discarded=false;
 const c={
  async query(sql){events.push(sql);return[[]]},
  async execute(sql,args){const q=sql.replace(/\s+/g,' ');events.push(q);
   if(q==='SELECT DATABASE() AS db')return[[{db:'qa_shared'}]];
   if(q.includes('GET_LOCK')){events.push({lock:args[0]});return[[{acquired:1}]]}
   if(q.includes('RELEASE_LOCK'))return[[{released:1}]];
   if(q.includes('FROM bookings WHERE'))return[[{id:'81',status:'CONFIRMED'}]];
   if(q.includes('FROM assignments a'))return[[{id:'91',bookingId:'81',employeeId:'5',actorUserId:'41',userRole:'EMPLOYEE',userStatus:'ACTIVE',employeeStatus:'ACTIVE',status:'ACCEPTED'}]];
   if(q.includes('FROM booking_status_history'))return[[]];
   throw Error('UNEXPECTED_SQL');
  },
  async beginTransaction(){events.push('BEGIN');if(fault.begin)throw Error('SYNTHETIC_BEGIN_UNKNOWN')},
  async commit(){events.push('COMMIT');if(fault.commit)throw Error('SYNTHETIC_COMMIT_UNKNOWN')},
  async rollback(){events.push('ROLLBACK')},
  release(){events.push('RELEASE')},
  destroy(){discarded=true;events.push('DESTROY')},
 };
 const protocol={version:1,assertReady(){},withLease(c,{actorUserId},work,{discard}){return withEmployeeWorkloadLease(c,{schema:'qa_shared',userId:actorUserId},work,{discard})},async assertAvailable(_c,scope){events.push({checked:scope});return{available:true}}};
 return{repo:new MysqlOrderRepository({getConnection:async()=>c},{employeeWorkload:protocol}),events,get discarded(){return discarded}};
}
test('native Order acquires employee lease before operation/booking locks on the SAME connection',async()=>{
 const f=nativeFixture();await f.repo.transactOperation(op,async tx=>{await tx.assertEmployeeAvailable();return'KNOWN'});
 const locks=f.events.filter(x=>typeof x==='object'&&x.lock);assert.equal(locks.length,2);assert.equal(locks[0].lock,employeeWorkloadLockName('qa_shared','41'));
 const checked=f.events.find(x=>typeof x==='object'&&x.checked).checked;assert.deepEqual(checked,{employeeId:'5',userId:'41',excludeBookingAssignmentId:'91'});
 assert.equal(f.events.filter(x=>typeof x==='string'&&x.includes('RELEASE_LOCK')).length,2);assert.equal(f.events.filter(x=>x==='RELEASE').length,1);
 assert.ok(f.events.indexOf('BEGIN')>f.events.indexOf('SELECT GET_LOCK(?,1) AS acquired'));
});
for(const fault of[{begin:true},{commit:true}])test('native '+Object.keys(fault)[0]+' unknown discards both leases without pooled reuse or blind rollback',async()=>{
 const f=nativeFixture(fault);await assert.rejects(()=>f.repo.transactOperation(op,async()=>true),e=>e.status===503);
 assert.equal(f.discarded,true);assert.equal(f.events.includes('RELEASE'),false);assert.equal(f.events.includes('ROLLBACK'),false);assert.equal(f.events.some(x=>typeof x==='string'&&x.includes('RELEASE_LOCK')),false);
});
function serviceFixture(guard){
 let writes=0;
 const tx={booking:{id:'81',status:'CONFIRMED'},assignments:[{id:'91',bookingId:'81',employeeId:'5',actorUserId:'41',status:'ACCEPTED',userRole:'EMPLOYEE',userStatus:'ACTIVE',employeeStatus:'ACTIVE',checkInAt:null,checkOutAt:null}],historyRows:[],matchingHistoryRows:[],setBookingStatus:async()=>{writes++},insertHistory:async()=>{writes++},...(guard?{assertEmployeeAvailable:guard}:{})};
 return{service:new OrderTransitionService({transactOperation:async(_o,work)=>work(tx)},{staffingEnabled:false,workloadRequired:true}),get writes(){return writes}};
}
test('an integrated START cannot silently omit the required workload participant',async()=>{const f=serviceFixture();await assert.rejects(()=>f.service.apply(op),e=>e.code==='EMPLOYEE_WORKLOAD_PROTOCOL_NOT_READY');assert.equal(f.writes,0)});
test('pending delivery workload rejects a booking START before any booking/history write',async()=>{const f=serviceFixture(async()=>{throw Object.assign(Error('BUSY'),{status:409,code:'EMPLOYEE_WORKLOAD_BUSY'})});await assert.rejects(()=>f.service.apply(op),e=>e.code==='EMPLOYEE_WORKLOAD_BUSY');assert.equal(f.writes,0)});
test('an available lease never bypasses the existing staffing contract',async()=>{let calls=0;const f=serviceFixture(async()=>{calls++});await assert.rejects(()=>f.service.apply(op),e=>e.code==='STAFFING_POLICY_REQUIRED');assert.equal(calls,1);assert.equal(f.writes,0)});
