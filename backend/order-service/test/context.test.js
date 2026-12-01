// Actual localhost HTTP with repository/SQL doubles. No MySQL credentials or writes.
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createApp } from '../src/app.js';
import { createInternalAuth } from '../src/internal-auth.js';
import { MysqlOrderRepository } from '../src/repository.js';
import { OrderError } from '../src/domain.js';
import { OrderClient } from '../../staff-service/src/order-client.js';

const now = '2026-11-23T01:00:00.000Z';
async function fixture(t) {
  const token = randomBytes(32).toString('base64url'), reads = [];
  const repository = { async findStaffContexts(ids, actor) {
    reads.push({ ids, actor });
    if (actor !== '7' || ids.some(id => !['80','81'].includes(id))) throw new OrderError(404, 'BOOKING_NOT_FOUND', 'Not found');
    return { bookings: ids.map(id => ({ id, status: 'CONFIRMED' })), history: ids.map(id => ({ bookingId: id, status: 'CONFIRMED', at: now, note: JSON.stringify({version:1,type:'CUSTOMER_CANCEL_REQUESTED',reason:'Sensitive synthetic note not for Staff context'}) })) };
  } };
  const app = createApp({ repository, service: {}, authenticate: createInternalAuth(token) });
  const server = app.listen(0, '127.0.0.1'); await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  const base='http://127.0.0.1:'+server.address().port;
  const request=async(path,{method='GET',body,actor='7',authenticated=true,origin}={})=>{
    const response=await fetch(base+path,{method,headers:{...(authenticated?{Authorization:'Bearer '+token}:{}),...(actor?{'X-Actor-User-Id':actor}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...(origin?{Origin:origin}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(3000)});
    return {status:response.status,body:await response.json()};
  };
  return {repository,reads,request,client:new OrderClient({baseUrl:base,token,timeoutMs:2000})};
}

test('Order serves actual Staff OrderClient detail and batch context without exposing raw journal or customer notes',async t=>{
  const f=await fixture(t),detail=await f.client.getBookingDetail({bookingId:'80',actorUserId:'7'});
  assert.equal(detail.id,'80');assert.equal(detail.status,'CONFIRMED');assert.equal(detail.cancellationPending,true);
  assert.equal(detail.history.length,1);assert.equal(detail.history[0].at,now);
  assert.equal(JSON.stringify(detail).includes('Sensitive synthetic'),false);
  assert.equal(Object.hasOwn(detail,'customerId'),false);assert.equal(Object.hasOwn(detail,'contact'),false);
  const batch=await f.client.getBookingContexts({bookingIds:['80','81','80'],actorUserId:'7'});
  assert.deepEqual([...batch.keys()],['80','81']);assert.equal(batch.get('81').cancellationPending,true);
});

test('context requires internal authentication, rejects browser Origin and verifies A/B ownership without partial batch disclosure',async t=>{
  const f=await fixture(t),url='/internal/v1/bookings/80/staff-context';
  assert.equal((await f.request(url,{authenticated:false})).status,401);
  assert.equal((await f.request(url,{origin:'http://localhost:3002'})).status,403);
  assert.equal((await f.request(url,{actor:'8'})).status,404);
  const mixed=await f.request('/internal/v1/bookings/staff-context/batch',{method:'POST',body:{bookingIds:['80','99'],actorUserId:'7'}});
  assert.equal(mixed.status,404);assert.equal(mixed.body.bookings,undefined);
});

test('context validates canonical ids, actor binding, strict fields and bounded batches before repository access',async t=>{
  const f=await fixture(t),base='/internal/v1/bookings/';
  for(const path of [base+'0/staff-context',base+'080/staff-context',base+'80/staff-context?role=ADMIN'])assert.equal((await f.request(path)).status,400);
  for(const body of [{bookingIds:[],actorUserId:'7'},{bookingIds:['80','80'],actorUserId:'7'},{bookingIds:Array.from({length:101},(_,i)=>String(i+1)),actorUserId:'7'},{bookingIds:['80'],actorUserId:'8'},{bookingIds:['80'],actorUserId:'7',role:'ADMIN'}])assert.equal((await f.request('/internal/v1/bookings/staff-context/batch',{method:'POST',body})).status,400);
  assert.equal(f.reads.length,0);
});

test('context SQL uses one read-only snapshot, bound ownership and active assignments; it never reads private contact fields or writes rows',async()=>{
  const log=[];
  const connection={async query(sql,values){log.push({sql,values});if(sql.includes('FROM booking_status_history'))return [[{bookingId:'80',status:'CONFIRMED',at:now,note:'legacy private note'}]];return [[]];},async execute(sql,values){log.push({sql,values});return [[{id:'80',status:'CONFIRMED'}]];},async beginTransaction(){log.push({sql:'BEGIN'});},async commit(){log.push({sql:'COMMIT'});},async rollback(){log.push({sql:'ROLLBACK'});},release(){log.push({sql:'RELEASE'});},destroy(){log.push({sql:'DESTROY'});}};
  const repo=new MysqlOrderRepository({async getConnection(){return connection;}});
  const result=await repo.findStaffContexts(['80'],'7');assert.equal(result.bookings[0].id,'80');
  const ownership=log.find(e=>e.sql.includes('FROM bookings b'));
  assert.match(ownership.sql,/e\.user_id\s*=\s*\?/);assert.ok(ownership.values.includes('7'));
  assert.match(ownership.sql,/u\.status\s*=\s*'ACTIVE'/);assert.match(ownership.sql,/e\.status\s*=\s*'ACTIVE'/);
  assert.match(ownership.sql,/a\.status IN/);assert.ok(!ownership.sql.includes('FOR UPDATE'));
  assert.ok(log.some(e=>e.sql==='SET TRANSACTION READ ONLY'));assert.ok(log.some(e=>e.sql==='COMMIT'));
  assert.ok(log.every(e=>!/^\s*(INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE)\b/i.test(e.sql)));
  assert.ok(log.every(e=>!/password_hash|phone|email|address_snapshot|total_amount/.test(e.sql)));
});

test('context refuses corrupted booking/history and cancellation events rather than inventing safe data',async t=>{
  const f=await fixture(t);
  f.repository.findStaffContexts=async()=>({bookings:[{id:'80',status:'UNKNOWN'}],history:[]});
  assert.equal((await f.request('/internal/v1/bookings/80/staff-context')).status,503);
  f.repository.findStaffContexts=async()=>({bookings:[{id:'80',status:'CONFIRMED'}],history:[{bookingId:'81',status:'CONFIRMED',at:now,note:'legacy'}]});
  assert.equal((await f.request('/internal/v1/bookings/80/staff-context')).status,503);
  f.repository.findStaffContexts=async()=>({bookings:[{id:'80',status:'CONFIRMED'}],history:[{bookingId:'80',status:'CONFIRMED',at:now,note:JSON.stringify({version:1,type:'CUSTOMER_CANCEL_RESOLVED',status:'unknown'})}]});
  assert.equal((await f.request('/internal/v1/bookings/80/staff-context')).status,503);
});

test('staffing context capability is server opt-in, scoped and disables start during Customer cancellation',async t=>{
 const token=randomBytes(32).toString('base64url'),snapshot={version:'STAFFING_V1',planId:'15e29582-0dd4-48cd-90ae-000000000001',source:'ADMIN_EXPLICIT',requiredStaffCount:1,employeeIds:['11'],assignmentIds:['21']};
 let cancelled=false;
 const repository={async findStaffContexts(){return{bookings:[{id:'80',status:'CONFIRMED',requiredStaffCount:1,staffingSnapshot:snapshot}],assignments:[{id:'21',bookingId:'80',employeeId:'11',status:'ACCEPTED',userRole:'EMPLOYEE',userStatus:'ACTIVE',employeeStatus:'ACTIVE'}],history:cancelled?[{bookingId:'80',status:'CONFIRMED',at:now,note:JSON.stringify({version:1,type:'CUSTOMER_CANCEL_REQUESTED',reason:'Synthetic'})}]:[]};}};
 const run=async enabled=>{const server=createApp({repository,service:{},authenticate:createInternalAuth(token),staffingEnabled:enabled}).listen(0,'127.0.0.1');await once(server,'listening');t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});const client=new OrderClient({baseUrl:'http://127.0.0.1:'+server.address().port,token,timeoutMs:2000});return {client,baseUrl:'http://127.0.0.1:'+server.address().port};};
 const off=await run(false),enabled=await run(true);
 assert.equal((await off.client.getBookingDetail({bookingId:'80',actorUserId:'7'})).staffing,undefined);
 // Provider DTO is checked here; the Staff client parser is extended in the next isolated step.
 const request=async()=>{const response=await fetch(enabled.baseUrl+'/internal/v1/bookings/80/staff-context',{headers:{Authorization:'Bearer '+token,'X-Actor-User-Id':'7'}});assert.equal(response.status,200);return response.json();};
 const first=await request();assert.equal(first.staffing.version,'STAFFING_V1');assert.equal(first.staffing.requiredStaffCount,1);assert.equal(first.staffing.canStart,true);assert.equal(first.staffing.employeeIds,undefined);
 cancelled=true;const blocked=await request();assert.equal(blocked.staffing.canStart,false);assert.equal(blocked.staffing.blockingReason,'CANCELLATION_PENDING');
});

test('MySQL UTC history strings preserve the same instant under UTC and Asia/Ho_Chi_Minh host timezones',()=>{

 for(const TZ of ['UTC','Asia/Ho_Chi_Minh']){
  const script=`import{OrderContextService}from${JSON.stringify(new URL('../src/context-service.js',import.meta.url).href)};const s=new OrderContextService({async findStaffContexts(){return{bookings:[{id:'80',status:'CONFIRMED'}],history:[{bookingId:'80',status:'CONFIRMED',at:'2026-11-24 00:56:23',note:null}]}}});console.log(JSON.stringify((await s.get({bookingIds:['80'],actorUserId:'7'})).bookings[0].history[0].at));`;
  const r=spawnSync(process.execPath,['--input-type=module','-e',script],{env:{...process.env,TZ},encoding:'utf8',timeout:5000});assert.equal(r.status,0);assert.equal(JSON.parse(r.stdout.trim()),'2026-11-24T00:56:23.000Z',TZ);
 }
});
test('context history preserves explicit offsets and rejects ambiguous or invalid calendar values',async()=>{
 const {OrderContextService}=await import('../src/context-service.js');
 const run=at=>new OrderContextService({async findStaffContexts(){return{bookings:[{id:'80',status:'CONFIRMED'}],history:[{bookingId:'80',status:'CONFIRMED',at,note:null}]};}}).get({bookingIds:['80'],actorUserId:'7'});
 for(const at of ['2026-11-24 00:56:23.123456','2026-11-24T07:56:23.123+07:00',new Date('2026-11-24T00:56:23.123Z')])assert.equal((await run(at)).bookings[0].history[0].at,'2026-11-24T00:56:23.123Z');
 for(const at of ['2026-11-24T00:56:23','2026-02-30 00:00:00','2026-11-24 24:00:00','2026-11-24T00:56:23+99:99',0,{}])await assert.rejects(run(at),{code:'CONTEXT_DATA_INVALID'});
});