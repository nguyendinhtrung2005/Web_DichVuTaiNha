// Read-only staffing projection boundary tests; no FSM/journal writes and no MySQL connection.
import test from 'node:test';
import assert from 'node:assert/strict';
import {MysqlOrderRepository} from '../src/repository.js';
const snapshot={version:'STAFFING_V1',requiredStaffCount:1,planId:'15e29582-0dd4-48cd-90ae-000000000001',source:'ADMIN_EXPLICIT',employeeIds:['11'],assignmentIds:['21']};
function fixture(){
 const log=[];
 const connection={async query(sql,values){log.push({sql,values});if(sql.includes('FROM booking_status_history'))return [[]];return [[]];},async execute(sql,values){log.push({sql,values});
  if(sql.includes('GET_LOCK')||sql.includes('RELEASE_LOCK'))return [[{acquired:1,released:1}]];
  if(sql.includes('FROM bookings'))return [[{id:'1',status:'CONFIRMED',requiredStaffCount:1,staffingSnapshot:snapshot}]];
  if(sql.includes('FROM assignments a'))return [[{id:'21',bookingId:'1',employeeId:'11',actorUserId:'7',status:'ACCEPTED',userRole:'EMPLOYEE',userStatus:'ACTIVE',employeeStatus:'ACTIVE',checkInAt:null,checkOutAt:null}]];
  if(sql.includes('FROM booking_status_history'))return [[]];throw Error('Unexpected SQL');
 },async beginTransaction(){log.push({sql:'BEGIN'});},async commit(){log.push({sql:'COMMIT'});},async rollback(){log.push({sql:'ROLLBACK'});},release(){log.push({sql:'RELEASE'});},destroy(){log.push({sql:'DESTROY'});}};
 return{log,repo:new MysqlOrderRepository({async getConnection(){return connection;}})};
}
test('configured staffing projection adds optional booking columns without changing existing transaction lock/write boundaries',async()=>{
 const f=fixture();f.repo.staffingAvailable=true;
 await f.repo.transactOperation({id:'readonly-test',bookingId:'1'},tx=>{assert.equal(tx.booking.requiredStaffCount,1);assert.equal(tx.booking.staffingSnapshot.version,'STAFFING_V1');});
 const query=f.log.find(c=>c.sql.includes('FROM bookings'));assert.match(query.sql,/required_staff_count/);assert.match(query.sql,/staffing_snapshot/);assert.match(query.sql,/FOR UPDATE/);
 assert.equal(f.log.filter(c=>c.sql==='BEGIN').length,1);assert.equal(f.log.filter(c=>c.sql==='COMMIT').length,1);assert.equal(f.log.some(c=>/^\s*(INSERT|UPDATE|DELETE)/.test(c.sql)),false);
});
test('context reads the complete team in its existing read-only snapshot before commit without exposing personal fields',async()=>{
 const f=fixture();f.repo.staffingAvailable=true;const result=await f.repo.findStaffContexts(['1'],'7');
 assert.equal(result.assignments.length,1);assert.equal(result.assignments[0].employeeId,'11');
 const at=f.log.findIndex(c=>c.sql.includes('FROM assignments a')),commit=f.log.findIndex(c=>c.sql==='COMMIT');assert.ok(at>=0&&at<commit);
 assert.equal(f.log.some(c=>/password_hash|phone|email|address_snapshot|total_amount/.test(c.sql)),false);
 assert.equal(f.log.some(c=>/^\s*(INSERT|UPDATE|DELETE)/.test(c.sql)),false);
});
