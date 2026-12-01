// Service model regression with serializable memory transactions. Not MySQL concurrency proof.
import test from 'node:test';
import assert from 'node:assert/strict';
import {OrderTransitionService} from '../src/service.js';
import {decodeJournal} from '../src/domain.js';
export function fixture(count=2,{enabled=true}={}){
 const ids=Array.from({length:count},(_,i)=>String(21+i)),employees=Array.from({length:count},(_,i)=>String(11+i));
 let state={booking:{id:'1',status:'CONFIRMED',requiredStaffCount:count,staffingSnapshot:{version:'STAFFING_V1',planId:'15e29582-0dd4-48cd-90ae-000000000001',source:'ADMIN_EXPLICIT',requiredStaffCount:count,employeeIds:employees,assignmentIds:ids}},assignments:ids.map((id,i)=>({id,bookingId:'1',employeeId:employees[i],actorUserId:String(7+i),status:'ACCEPTED',userRole:'EMPLOYEE',userStatus:'ACTIVE',employeeStatus:'ACTIVE',checkInAt:null,checkOutAt:null})),history:[]};
 let queue=Promise.resolve();const controls={failAck:false,failCommit:false};
 const repository={get state(){return state;},controls,
  transactOperation(operation,callback){const run=queue.then(async()=>{const work=structuredClone(state);const tx={booking:work.booking,assignments:work.assignments,historyRows:work.history,matchingHistoryRows:work.history.filter(r=>decodeJournal(r)?.operation.id===operation.id),
    async setBookingStatus(status){work.booking.status=status;},
    async insertHistory(metadata){work.history.push({id:String(100+work.history.length),bookingId:'1',changedBy:operation.actorUserId,status:metadata.ack.booking.status,note:JSON.stringify(metadata),createdAt:metadata.ack.occurredAt});},
    async acknowledgeHistory(id,metadata){if(controls.failAck)throw Error('Synthetic ACK failure');work.history.find(r=>r.id===id).note=JSON.stringify(metadata);},
    async insertTeamCompletion(staffing){work.history.push({id:String(100+work.history.length),bookingId:'1',changedBy:operation.actorUserId,status:'COMPLETED',note:JSON.stringify({version:1,type:'STAFF_TEAM_COMPLETED',planId:staffing.planId}),createdAt:new Date().toISOString()});}
   };const result=await callback(tx);if(controls.failCommit)throw Error('Synthetic commit failure');state=work;return result;});queue=run.catch(()=>{});return run;},
  async listPendingRows(){return state.history.filter(r=>decodeJournal(r)?.staffAcknowledged===false);}
 };
 const service=new OrderTransitionService(repository,{staffingEnabled:enabled});
 const operation=(index,toStatus)=>({id:'staff-'+index+'-'+toStatus,bookingId:'1',assignmentId:ids[index],employeeId:employees[index],actorUserId:String(7+index),fromStatus:{IN_PROGRESS:'ACCEPTED',DONE:'IN_PROGRESS'}[toStatus],toStatus});
 const commit=(op,ack)=>{const row=state.assignments.find(r=>r.id===op.assignmentId);row.status=op.toStatus;if(op.toStatus==='IN_PROGRESS')row.checkInAt=ack.occurredAt;if(op.toStatus==='DONE')row.checkOutAt=ack.occurredAt;};
 return{repository,service,operation,commit};
}
test('staffing capability is OFF by default even when a valid snapshot exists',async()=>{
 const f=fixture(1,{enabled:false});await assert.rejects(f.service.apply(f.operation(0,'IN_PROGRESS')),{code:'STAFFING_POLICY_REQUIRED'});assert.equal(f.repository.state.history.length,0);
});
test('A cannot start while B is still ASSIGNED, both ACCEPTED allow the same step',async()=>{
 const f=fixture();f.repository.state.assignments[1].status='ASSIGNED';await assert.rejects(f.service.apply(f.operation(0,'IN_PROGRESS')),{code:'TEAM_NOT_READY'});
 f.repository.state.assignments[1].status='ACCEPTED';const ack=await f.service.apply(f.operation(0,'IN_PROGRESS'));assert.equal(ack.booking.status,'IN_PROGRESS');assert.equal(f.repository.state.assignments[0].status,'ACCEPTED');
});
for(const count of [1,2])test(count+' worker DONE receipt leaves booking IN_PROGRESS before the local DONE commit/ACK',async()=>{
 const f=fixture(count);
 for(let i=0;i<count;i++){const start=f.operation(i,'IN_PROGRESS'),started=await f.service.apply(start);f.commit(start,started);await f.service.acknowledge(start);}
 for(let i=0;i<count;i++){const done=f.operation(i,'DONE'),receipt=await f.service.apply(done);assert.equal(receipt.booking.status,'IN_PROGRESS');assert.equal(f.repository.state.booking.status,'IN_PROGRESS');f.commit(done,receipt);}
 assert.equal(f.repository.state.booking.status,'IN_PROGRESS');
});
test('missing snapshot never falls back to the observed one-worker roster',async()=>{
 const f=fixture(1);f.repository.state.booking.requiredStaffCount=null;f.repository.state.booking.staffingSnapshot=null;await assert.rejects(f.service.apply(f.operation(0,'IN_PROGRESS')),{code:'STAFFING_POLICY_REQUIRED'});
});
test('pending Customer cancellation blocks a new command but does not erase an immutable receipt',async()=>{
 const f=fixture(1),op=f.operation(0,'IN_PROGRESS'),receipt=await f.service.apply(op);
 f.repository.state.history.push({id:'999',bookingId:'1',changedBy:'2',status:'IN_PROGRESS',createdAt:new Date().toISOString(),note:JSON.stringify({version:1,type:'CUSTOMER_CANCEL_REQUESTED',reason:'Synthetic'})});
 assert.deepEqual(await f.service.apply(op),receipt);
 const other=fixture(1);other.repository.state.history=f.repository.state.history.filter(r=>r.id==='999');await assert.rejects(other.service.apply(other.operation(0,'IN_PROGRESS')),{code:'CANCELLATION_PENDING'});
});
test('concurrent duplicate operations share one immutable receipt without an extra journal',async()=>{
 const f=fixture(1),op=f.operation(0,'IN_PROGRESS');const result=await Promise.all([f.service.apply(op),f.service.apply(op)]);assert.deepEqual(result[0],result[1]);assert.equal(f.repository.state.history.length,1);
});

async function preparedDone(count=2){
 const f=fixture(count),done=[];
 for(let i=0;i<count;i++){const op=f.operation(i,'IN_PROGRESS'),ack=await f.service.apply(op);f.commit(op,ack);await f.service.acknowledge(op);}
 for(let i=0;i<count;i++){const op=f.operation(i,'DONE'),ack=await f.service.apply(op);f.commit(op,ack);done.push(op);}
 return{...f,done};
}
for(const count of [1,2])test(count+' worker completion waits for every durable DONE ACK and creates one completion event',async()=>{
 const f=await preparedDone(count);
 for(let i=0;i<count;i++){await f.service.acknowledge(f.done[i]);assert.equal(f.repository.state.booking.status,i===count-1?'COMPLETED':'IN_PROGRESS');}
 const completed=()=>f.repository.state.history.filter(r=>{try{return JSON.parse(r.note).type==='STAFF_TEAM_COMPLETED';}catch{return false;}}).length;
 assert.equal(completed(),1);for(const op of f.done)await f.service.acknowledge(op);assert.equal(completed(),1);
});
test('ACK failure and uncertain completion commit preserve pending state, retry atomically completes once',async()=>{
 const f=await preparedDone();f.repository.controls.failAck=true;await assert.rejects(f.service.acknowledge(f.done[0]));assert.equal(f.repository.state.booking.status,'IN_PROGRESS');
 f.repository.controls.failAck=false;await f.service.acknowledge(f.done[0]);
 f.repository.controls.failCommit=true;await assert.rejects(f.service.acknowledge(f.done[1]));assert.equal(f.repository.state.booking.status,'IN_PROGRESS');assert.equal((await f.service.pending(20)).operations.some(o=>o.id===f.done[1].id),true);
 f.repository.controls.failCommit=false;await f.service.acknowledge(f.done[1]);assert.equal(f.repository.state.booking.status,'COMPLETED');assert.equal((await f.service.pending(20)).operations.length,0);
});
test('a DONE receipt cannot acknowledge or finalize before the actual Staff DONE commit',async()=>{
 const f=fixture(1),start=f.operation(0,'IN_PROGRESS'),started=await f.service.apply(start);f.commit(start,started);await f.service.acknowledge(start);
 const done=f.operation(0,'DONE'),receipt=await f.service.apply(done);await assert.rejects(f.service.acknowledge(done),{code:'STALE_ASSIGNMENT'});assert.equal(f.repository.state.booking.status,'IN_PROGRESS');
 f.commit(done,receipt);await f.service.acknowledge(done);assert.equal(f.repository.state.booking.status,'COMPLETED');
});
test('concurrent ACKs and duplicate retries finalize one booking once (memory transaction model)',async()=>{
 const f=await preparedDone();await Promise.all([f.service.acknowledge(f.done[0]),f.service.acknowledge(f.done[1]),f.service.acknowledge(f.done[1])]);
 assert.equal(f.repository.state.booking.status,'COMPLETED');assert.equal(f.repository.state.history.filter(r=>{try{return JSON.parse(r.note).type==='STAFF_TEAM_COMPLETED';}catch{return false;}}).length,1);
});
test('service reconstruction recovers the same durable pending records without a new operation',async()=>{
 const f=await preparedDone();await f.service.acknowledge(f.done[0]);const restarted=new OrderTransitionService(f.repository,{staffingEnabled:true});
 assert.equal((await restarted.pending(20)).operations.length,1);const receipt=await restarted.lookup(f.done[1]);assert.equal(receipt.booking.status,'IN_PROGRESS');await restarted.acknowledge(f.done[1]);assert.equal(f.repository.state.booking.status,'COMPLETED');assert.deepEqual(await restarted.lookup(f.done[1]),receipt);
});
test('disabling staffing mid-flight must not swallow a pending completion ACK',async()=>{
 const f=await preparedDone(1),disabled=new OrderTransitionService(f.repository,{staffingEnabled:false});await assert.rejects(disabled.acknowledge(f.done[0]),{code:'STAFFING_POLICY_REQUIRED'});assert.equal(f.repository.state.booking.status,'IN_PROGRESS');assert.equal((await f.service.pending(20)).operations.length,1);
});
