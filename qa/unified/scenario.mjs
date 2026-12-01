import {writeQaArtifact} from './task-storage.mjs';
// Uses normal Customer/Admin/Staff APIs. SQL is read-only after fixture preflight.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createMysqlPool } from '../../backend/shared/mysql-pool.js';
import { assertFixtureTarget } from '../../backend/scripts/customer-fixtures.js';
import { loadQaEnvironment,qaRoot,readQaJson } from './runtime-config.mjs';
const {env,settings}=await loadQaEnvironment(),pool=createMysqlPool(env),fixture=await readQaJson('reports/fixtures.json'),accounts=(await readQaJson('config/accounts.json')).accounts;
const report={at:new Date().toISOString(),classification:'REAL_PASS for completed checks on actual services + isolated MySQL',checks:[]};
const request=async(url,{method='GET',body,cookie,token,origin,headers={}}={})=>{const r=await fetch(url,{method,headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(origin?{Origin:origin}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(10000)});return{status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
const check=(name,condition,http)=>{report.checks.push({name,status:condition?'REAL_PASS':'FAIL',...(http?{http}:{})});assert.ok(condition,name);};
try{
 await assertFixtureTarget(pool,env);
 let state;try{state=await readQaJson('reports/scenario-state.json');}catch(error){if(error.code!=='ENOENT')throw error;state={requestKey:randomUUID(),adminOperation:randomUUID(),acceptKey:'qa-accept-'+randomUUID(),startKey:'qa-start-'+randomUUID(),scheduledAt:new Date(new Date(Date.now()+2*86400000).setUTCHours(2,0,0,0)).toISOString()};await fs.writeFile(qaRoot+'/reports/scenario-state.json',JSON.stringify(state,null,2),{flag:'wx'});}
 const customer=accounts.find(a=>a.role==='CUSTOMER'),admin=accounts.find(a=>a.role==='ADMIN');
 const login=async account=>{const role=account.role==='CUSTOMER'?'customer':'admin';const r=await request(env.GATEWAY_URL+'/api/v1/'+(role==='customer'?'auth/login':'portal-auth/login'),{method:'POST',origin:env[role.toUpperCase()+'_ORIGIN'],body:{identifier:account.phone,password:account.password,...(role==='admin'?{role:'admin'}:{})}});check(role+' login',r.status===200&&Boolean(r.cookie),r.status);return r.cookie;};
 const customerCookie=await login(customer),adminCookie=await login(admin),base=env.GATEWAY_URL+'/api/v1';
 const service=await request(base+'/catalog/services/'+fixture.serviceId);check('Customer reads actual service',service.status===200,service.status);
 const input={requestKey:state.requestKey,serviceId:fixture.serviceId,quantity:1,expectedUnitPrice:service.body.data.price,scheduledAt:state.scheduledAt,specialRequest:fixture.marker+' service flow',contact:{name:fixture.marker+' Contact',phone:'0391234567',address:fixture.marker+' synthetic test address',houseType:'can-ho',hasPets:false,area:60,rooms:2,floors:1}};
 const created=await request(base+'/orders',{method:'POST',origin:env.CUSTOMER_ORIGIN,cookie:customerCookie,body:input});report.createError=created.body.error?.code||null;check('Customer creates or resumes actual booking',[200,201].includes(created.status),created.status);
 const id=String(created.body.data.id);state.bookingId=id;report.bookingId=id;await fs.writeFile(qaRoot+'/reports/scenario-state.json',JSON.stringify(state,null,2));
 const retry=await request(base+'/orders',{method:'POST',origin:env.CUSTOMER_ORIGIN,cookie:customerCookie,body:input});check('Customer idempotent retry returns same booking',retry.status===200&&String(retry.body.data.id)===id,retry.status);
 const options=await request(base+'/admin/orders/'+id+'/options',{cookie:adminCookie,origin:env.ADMIN_ORIGIN});check('Admin reads dispatch options',options.status===200,options.status);
 const staff=accounts.find(a=>a.label==='Staff A'),other=accounts.find(a=>a.label==='Staff B');
 let [assignments]=await pool.execute('SELECT id,status FROM assignments WHERE booking_id=? AND employee_id=? ORDER BY id',[id,staff.employeeId]);
 if(!assignments.length){const assigned=await request(base+'/admin/orders/'+id+'/decisions',{method:'POST',cookie:adminCookie,origin:env.ADMIN_ORIGIN,body:{action:'confirm',reason:fixture.marker+' explicit QA dispatch',employeeId:staff.employeeId,branchId:fixture.branchId,operationId:state.adminOperation}});report.adminDecisionError=assigned.body.error?.code||null;check('Admin explicitly dispatches synthetic Staff A',assigned.status===200,assigned.status);[assignments]=await pool.execute('SELECT id,status FROM assignments WHERE booking_id=? AND employee_id=? ORDER BY id',[id,staff.employeeId]);}
 check('Exactly one expected assignment',assignments.length===1);const assignmentId=String(assignments[0].id);report.assignmentId=assignmentId;
 const staffLogin=async row=>{const r=await request('http://127.0.0.1:'+settings.ports.nativeAuth+'/api/v1/auth/login',{method:'POST',body:{phone:row.phone,password:row.password,role:'EMPLOYEE'}});check(row.label+' login',r.status===200,r.status);return r.body.accessToken;};
 const token=await staffLogin(staff),otherToken=await staffLogin(other),staffBase='http://127.0.0.1:'+settings.ports.nativeStaff+'/api/v1/staff/me';
 const detail=await request(staffBase+'/jobs/'+assignmentId,{token});check('Staff reads owned assignment and live Order context',detail.status===200&&detail.body.data.historySource==='order-service',detail.status);
 const denied=await request(staffBase+'/jobs/'+assignmentId,{token:otherToken});check('Staff B cannot read A assignment',denied.status===404,denied.status);
 for(const label of ['accept','retry']){const accepted=await request(staffBase+'/jobs/'+assignmentId+'/status',{method:'PATCH',token,body:{status:'ACCEPTED'},headers:{'Idempotency-Key':state.acceptKey}});report.acceptError=accepted.body.error?.code||null;check('Staff '+label+' ACCEPTED with durable ACK',accepted.status===200&&accepted.body.data.transition.synchronization==='SYNCHRONIZED',accepted.status);}
 const pending=await request('http://127.0.0.1:'+settings.ports.nativeOrder+'/internal/v1/assignment-transitions/pending?limit=20',{token:env.ORDER_SERVICE_TOKEN});check('Actual Order pending endpoint empty after ACK',pending.status===200&&pending.body.operations.length===0,pending.status);
 const blocked=await request(staffBase+'/jobs/'+assignmentId+'/status',{method:'PATCH',token,body:{status:'IN_PROGRESS'},headers:{'Idempotency-Key':state.startKey}});check('Missing staffing snapshot still fails closed',blocked.status===409&&blocked.body.error.code==='STAFFING_POLICY_REQUIRED',blocked.status);
 const [bookings]=await pool.execute('SELECT status FROM bookings WHERE id=?',[id]),[after]=await pool.execute('SELECT status FROM assignments WHERE id=?',[assignmentId]),[history]=await pool.execute('SELECT note FROM booking_status_history WHERE booking_id=?',[id]);
 const journals=history.flatMap(row=>{try{const event=JSON.parse(row.note);return event.kind==='cleanhome.staff-transition'?[event]:[];}catch{return[];}});
 check('MySQL persists ACCEPTED once, booking CONFIRMED and one acknowledged journal',after[0].status==='ACCEPTED'&&bookings[0].status==='CONFIRMED'&&journals.length===1&&journals[0].staffAcknowledged===true);
 const tracking=await request(base+'/orders/'+id,{cookie:customerCookie,origin:env.CUSTOMER_ORIGIN});check('Customer tracks real confirmed booking',tracking.status===200&&tracking.body.data.status==='confirmed',tracking.status);
 report.status='PARTIAL';report.remaining='Full progress/completion intentionally BLOCKED_STAFFING_POLICY_REQUIRED; no guard bypass or fake DONE.';
}catch(error){report.status='FAIL';report.failureCode=error.code||'QA_SCENARIO_ASSERTION_FAILED';}
finally{await pool.end();await writeQaArtifact('service-scenario.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));if(report.status==='FAIL')process.exitCode=1;}
