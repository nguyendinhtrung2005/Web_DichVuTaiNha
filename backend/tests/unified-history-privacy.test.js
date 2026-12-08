import test from 'node:test';
import assert from 'node:assert/strict';
import {createRepository} from '../order-service/src/repository.js';
async function readOrder(note){
 const booking={id:'1',customer_id:'2',branch_id:'5',status:'CONFIRMED',total_amount:'125000.00',scheduled_start:'2026-11-25T02:00:00Z',scheduled_end:'2026-11-25T03:00:00Z',address_snapshot:JSON.stringify({version:1,contact:{name:'Synthetic',phone:'0391234567',address:'Synthetic address',houseType:'can-ho',hasPets:false}})};
 const pool={async execute(sql){
  if(sql.includes('FROM bookings'))return [[booking]];
  if(sql.includes('FROM booking_items'))return [[{id:'3',booking_id:'1',service_id:'9',service_name_snapshot:'Synthetic service',service_category_snapshot:'Vệ sinh nhà ở',unit_snapshot:'hour',quantity:'1.00',unit_price:'125000.00'}]];
  if(sql.includes('FROM booking_status_history'))return [[{id:'4',booking_id:'1',changed_by:'7',status:'CONFIRMED',note,created_at:'2026-11-23T02:00:00Z'}]];
  throw Error('Unexpected read');
 }};
 return createRepository(pool).get('2','1');
}
test('Customer history strips native Staff journal internals and actor identifiers',async()=>{
 const note=JSON.stringify({kind:'cleanhome.staff-transition',version:1,operation:{id:'synthetic-operation',actorUserId:'7',toStatus:'ACCEPTED'},staffAcknowledged:true});
 const order=await readOrder(note);assert.equal(order.history[0].note,undefined);assert.equal(order.history[0].by,'Đội thực hiện');assert.equal(JSON.stringify(order.history).includes('synthetic-operation'),false);
});
test('staffing audit and completion become business labels without raw policy metadata',async()=>{
 for(const type of ['ADMIN_STAFFING_CONFIRMED','ADMIN_STAFF_REPLACED','ADMIN_STAFF_RESCHEDULED','STAFF_TEAM_COMPLETED']){const order=await readOrder(JSON.stringify({version:1,type,planId:'synthetic-plan-id',reason:'Internal synthetic reason'}));assert.equal(order.history[0].note,undefined);assert.equal(JSON.stringify(order.history).includes('synthetic-plan-id'),false);}
});
test('authorized Customer cancellation notes and legacy business notes remain readable',async()=>{
 const reason='Synthetic cancellation request';const request=await readOrder(JSON.stringify({version:1,type:'CUSTOMER_CANCEL_REQUESTED',reason}));assert.equal(request.history[0].note,reason);assert.equal(request.cancelRequest.status,'pending');
 const legacy=await readOrder('Synthetic legacy business note');assert.equal(legacy.history[0].note,'Synthetic legacy business note');
});

test('cancellation decisions expose only public reason, never receipt, hash, assignment or internal actor fields',async()=>{for(const kind of ['CANCELLED','REJECTED']){const reason='Synthetic public Admin response',order=await readOrder(JSON.stringify({version:1,type:'ADMIN_SERVICE_CANCELLATION_DECIDED',reason,operationId:'internal-operation',actorUserId:'7',requestHash:'internal-request-hash',cancellationReceipt:{kind,operationId:'internal-operation',cancelledAssignmentIds:['11','12'],staffingPlanId:'internal-plan'}}));assert.equal(order.history[0].note,reason);assert.equal(order.history[0].by,'Quản trị viên');for(const field of ['internal-operation','actorUserId','internal-request-hash','cancelledAssignmentIds','internal-plan','cancellationReceipt'])assert.equal(JSON.stringify(order.history).includes(field),false)}})
