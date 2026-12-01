// HTTP transport + SQL memory double. These cases are MOCK_PASS, never MySQL REAL_PASS.
import test from'node:test';import assert from'node:assert/strict';
import{createHttpApp,listen,closeServer,HttpError}from'../shared/http.js';
import{createProductDeliveryRoutes}from'../order-service/src/product-delivery-routes.js';
import{createProductDeliveryRepository}from'../order-service/src/product-delivery-repository.js';
import{deliveryFixture}from'./fixtures/product-delivery-memory.js';
const origins={customer:'http://localhost:3401',staff:'http://localhost:3402',admin:'http://localhost:3403'};
const op=n=>'86a01f22-dbd7-4458-b652-'+String(n).padStart(12,'0');
const command={operationId:op(1),employeeId:'5',expectedFulfillmentRevision:1,reason:'Synthetic transport test'};
async function app(repository,run){
 const authCalls=[];const handler=createHttpApp({name:'order',config:{origins,allowedOrigins:Object.values(origins)},routes:createProductDeliveryRoutes(repository),authenticate:async(req,expected)=>{
  authCalls.push(expected);const id=req.headers['x-unit-actor'];
  if(expected==='admin'&&!['1','7'].includes(id)||expected==='native-staff'&&!['3','4'].includes(id))throw new HttpError(403,'ROLE_FORBIDDEN','Role denied');return{sub:id,role:expected==='admin'?'ADMIN':'EMPLOYEE'};
 }});
 const server=await listen(handler,0,'127.0.0.1'),base='http://127.0.0.1:'+server.address().port;
 const request=async(path,{method='GET',actor='1',origin=origins.admin,body}={})=>{
  const response=await fetch(base+path,{method,headers:{Origin:origin,'Content-Type':'application/json','X-Unit-Actor':actor},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:response.status,payload:await response.json()};
 };
 try{await run(request,authCalls)}finally{await closeServer(server)}
}
const context='/api/v1/admin/product-orders/9/delivery-context',assign='/api/v1/admin/product-orders/9/delivery-assignments',jobs='/api/v1/staff/me/product-deliveries';
test('Admin context honestly reports policy pending while DB stays unopened',async()=>{
 const repo=createProductDeliveryRepository({getConnection(){assert.fail('DB_MUST_STAY_OFF')}});
 await app(repo,async request=>{const r=await request(context);assert.equal(r.status,200);assert.equal(r.payload.data.enabled,false);assert.equal(r.payload.data.policyStatus,'PENDING_OWNER_DECISION')});
});
test('invalid route IDs are rejected even if policy is not configured',async()=>app(createProductDeliveryRepository(null),async request=>{assert.equal((await request(context.replace('/9/','/invalid/'))).status,400)}));
test('Admin assignment traverses real HTTP validation into the memory transaction and can be inspected read-only',async()=>{
 const f=deliveryFixture();await app(f.store(),async request=>{
  const r=await request(assign,{method:'POST',body:command});assert.equal(r.status,200);assert.equal(r.payload.data.state,'COMMITTED');assert.equal(f.state.commands.size,1);
  const before=f.events.filter(x=>/^(INSERT|UPDATE)/.test(x.sql??'')).length;
  const inspected=await request('/api/v1/admin/product-orders/9/delivery-operations/'+op(1));assert.equal(inspected.status,200);assert.equal(inspected.payload.data.assignmentId,'21');assert.equal(f.events.filter(x=>/^(INSERT|UPDATE)/.test(x.sql??'')).length,before);
 });
});
test('native Staff list/detail/progress keep employee binding and only ACK COMMITTED',async()=>{
 const f=deliveryFixture();await f.store().assign('9','1',command);
 await app(f.store(),async(request,calls)=>{
  const options={actor:'3',origin:origins.staff};
  assert.equal((await request(jobs,options)).payload.data.total,1);
  assert.equal((await request(jobs+'/21',options)).payload.data.contact.name,'Synthetic Customer');
  const r=await request(jobs+'/21/status',{...options,method:'PATCH',body:{operationId:op(2),expectedRevision:1,status:'ACCEPTED'}});assert.equal(r.status,200);assert.equal(r.payload.data.revision,2);assert.ok(calls.every(x=>x==='native-staff'));
  const ack=await request(jobs+'/21/operations/'+op(2),options);assert.equal(ack.status,200);assert.equal(ack.payload.data.state,'COMMITTED');
 });
});
test('wrong role, wrong employee and wrong mutation origin do not update delivery',async()=>{
 const f=deliveryFixture();await f.store().assign('9','1',command);const before=f.state.commands.size;
 await app(f.store(),async request=>{
  assert.equal((await request(assign,{method:'POST',actor:'3',body:command})).status,403);
  assert.equal((await request(jobs+'/21',{actor:'4',origin:origins.staff})).status,404);
  assert.equal((await request(jobs+'/21/status',{method:'PATCH',actor:'3',origin:origins.customer,body:{operationId:op(2),expectedRevision:1,status:'ACCEPTED'}})).status,403);
 });assert.equal(f.state.commands.size,before);
});
for(const body of[{...command,actorUserId:'7'},{...command,role:'ADMIN'},{...command,expectedFulfillmentRevision:'1'},{...command,employeeId:'01'},{...command,reason:'x'},{...command,operationId:'not-a-uuid'}])test('assignment validation rejects extra/coerced/invalid command before any DB mutation '+Object.keys(body).join(','),async()=>{const f=deliveryFixture();await app(f.store(),async request=>assert.equal((await request(assign,{method:'POST',body})).status,400));assert.equal(f.state.commands.size,0);assert.equal(f.state.assignments.size,0)});
test('unknown, duplicated and noncanonical list filters are explicit errors',async()=>{const f=deliveryFixture();await app(f.store(),async request=>{for(const q of['?employeeId=5','?page=1&page=2','?page=01','?limit=0','?status=COMPLETED'])assert.equal((await request(jobs+q,{actor:'3',origin:origins.staff})).status,400)})});
test('HTTP unknown COMMIT never becomes success or retries a new command automatically',async()=>{const f=deliveryFixture();f.commitUnknown=true;await app(f.store(),async request=>{const r=await request(assign,{method:'POST',body:command});assert.equal(r.status,503);assert.equal(r.payload.error.code,'PRODUCT_OPERATION_UNCONFIRMED');assert.equal(f.state.commands.size,1);assert.equal(f.events.filter(x=>x.event==='COMMIT').length,1);const r2=await request('/api/v1/admin/product-orders/9/delivery-operations/'+op(1));assert.equal(r2.status,200);assert.equal(r2.payload.data.state,'COMMITTED');assert.equal(f.state.commands.size,1)})});
