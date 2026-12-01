import {writeQaArtifact} from './task-storage.mjs';
// Actual localhost HTTP and isolated MySQL. Writes use Customer/Admin/Staff APIs only.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMysqlPool} from '../../backend/shared/mysql-pool.js';
import {assertFixtureTarget} from '../../backend/scripts/customer-fixtures.js';
import {loadQaEnvironment,qaRoot,readQaJson} from './runtime-config.mjs';
const {env,settings}=await loadQaEnvironment(),pool=createMysqlPool(env),fixture=await readQaJson('reports/fixtures.json'),accounts=(await readQaJson('config/accounts.json')).accounts;
const report={at:new Date().toISOString(),status:'NOT_RUN',classification:'Real HTTP services and MySQL3309; no browser or production claim',checks:[],bookings:[]};let stage='preflight';
const check=(name,condition,http)=>{report.checks.push({name,status:condition?'REAL_PASS':'FAIL',...(http?{http}:{})});if(!condition)throw Error('QA_STAFFING_ASSERTION_FAILED');};
const request=async(url,{method='GET',body,cookie,token,origin,headers={}}={})=>{const r=await fetch(url,{method,headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(origin?{Origin:origin}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});const parsed=await r.json();return{status:r.status,body:parsed,cookie:r.headers.get('set-cookie')?.split(';')[0]};};
try{
 await assertFixtureTarget(pool,env);check('QA exact port/schema/UUID/E verified',settings.staffingV1Enabled===true&&env.STAFFING_V1_ENABLED==='true');
 let state;try{state=await readQaJson('reports/staffing-scenario-state.json');}catch(e){if(e.code!=='ENOENT')throw e;state={version:1,cases:[2,1].map((count,i)=>({count,requestKey:randomUUID(),planId:randomUUID(),scheduledAt:new Date(new Date(Date.now()+(3+i)*86400000).setUTCHours(2,0,0,0)).toISOString(),keys:Array.from({length:count},()=>Object.fromEntries(['ACCEPTED','IN_PROGRESS','DONE'].map(s=>[s,'qa-staffing-'+randomUUID()])))}))};await fs.writeFile(qaRoot+'/reports/staffing-scenario-state.json',JSON.stringify(state,null,2),{flag:'wx'});}
 const base=env.GATEWAY_URL+'/api/v1',nativeAuth='http://127.0.0.1:'+settings.ports.nativeAuth,nativeOrder='http://127.0.0.1:'+settings.ports.nativeOrder,staffBase='http://127.0.0.1:'+settings.ports.nativeStaff+'/api/v1/staff/me';
 const portalLogin=async role=>{const row=accounts.find(a=>a.role===role),isCustomer=role==='CUSTOMER';const r=await request(base+'/'+(isCustomer?'auth/login':'portal-auth/login'),{method:'POST',origin:isCustomer?env.CUSTOMER_ORIGIN:env.ADMIN_ORIGIN,body:{identifier:row.phone,password:row.password,...(!isCustomer?{role:'admin'}:{})}});check(role+' actual login',r.status===200&&Boolean(r.cookie),r.status);return r.cookie;};
 const customerCookie=await portalLogin('CUSTOMER'),adminCookie=await portalLogin('ADMIN'),workers=[];
 for(const label of ['Staff A','Staff B']){const row=accounts.find(a=>a.label===label),r=await request(nativeAuth+'/api/v1/auth/login',{method:'POST',body:{phone:row.phone,password:row.password,role:'EMPLOYEE'}});check(label+' actual login',r.status===200&&Boolean(r.body.accessToken),r.status);workers.push({...row,token:r.body.accessToken});}
 const service=await request(base+'/catalog/services/'+fixture.serviceId);check('Real catalog service',service.status===200,service.status);
 for(const scenario of state.cases){
  stage='create-'+scenario.count;
  const input={requestKey:scenario.requestKey,serviceId:fixture.serviceId,quantity:1,expectedUnitPrice:service.body.data.price,scheduledAt:scenario.scheduledAt,specialRequest:fixture.marker+' staffing '+scenario.count,contact:{name:fixture.marker+' Contact',phone:'0391234567',address:fixture.marker+' synthetic test address',houseType:'can-ho',hasPets:false,area:60,rooms:2,floors:1}};
  const created=await request(base+'/orders',{method:'POST',origin:env.CUSTOMER_ORIGIN,cookie:customerCookie,body:input});report.lastHttp=created.status;report.lastErrorCode=created.body.error?.code||null;check(scenario.count+' workers: Customer create/replay',created.status===201||created.status===200,created.status);
  const id=String(created.body.data.id);scenario.bookingId=id;await fs.writeFile(qaRoot+'/reports/staffing-scenario-state.json',JSON.stringify(state,null,2));report.bookings.push({id,workers:scenario.count});
  const plan={requiredStaffCount:scenario.count,employeeIds:workers.slice(0,scenario.count).map(w=>String(w.employeeId)),operationId:scenario.planId,reason:fixture.marker+' explicit QA staffing'};
  stage='plan-'+scenario.count;
  const denied=await request(base+'/admin/orders/'+id+'/staffing',{method:'PUT',cookie:customerCookie,origin:env.CUSTOMER_ORIGIN,body:plan});check('Customer denied Admin staffing',denied.status===403,denied.status);
  const invalid=await request(base+'/admin/orders/'+id+'/staffing',{method:'PUT',cookie:adminCookie,origin:env.ADMIN_ORIGIN,body:{...plan,employeeIds:[workers[0].employeeId,workers[0].employeeId],requiredStaffCount:2}});check('Admin duplicate employees rejected',invalid.status===400,invalid.status);
  const planned=await request(base+'/admin/orders/'+id+'/staffing',{method:'PUT',cookie:adminCookie,origin:env.ADMIN_ORIGIN,body:plan});report.lastHttp=planned.status;report.lastErrorCode=planned.body.error?.code||null;check('Admin atomically persists explicit staffing plan',planned.status===200,planned.status);
  const replay=await request(base+'/admin/orders/'+id+'/staffing',{method:'PUT',cookie:adminCookie,origin:env.ADMIN_ORIGIN,body:plan});check('Admin same-key replay retains assignment IDs',replay.status===200&&JSON.stringify(replay.body.data.snapshot.assignmentIds)===JSON.stringify(planned.body.data.snapshot.assignmentIds),replay.status);
  const [assignments]=await pool.execute('SELECT id,employee_id,status FROM assignments WHERE booking_id=? ORDER BY employee_id',[id]);check('Exactly required assignments persisted',assignments.length===scenario.count);
  const [existing]=await pool.execute('SELECT status FROM bookings WHERE id=?',[id]);
  if(existing[0].status==='COMPLETED'){check('Prior completed scenario safely resumed',assignments.every(a=>a.status==='DONE'));continue;}
  const update=async(i,status,key=scenario.keys[i][status])=>{const assignmentId=String(assignments[i].id);return request(staffBase+'/jobs/'+assignmentId+'/status',{method:'PATCH',token:workers[i].token,body:{status},headers:{'Idempotency-Key':key}});};
  const readBooking=async()=>{const [rows]=await pool.execute('SELECT status,required_staff_count,staffing_snapshot FROM bookings WHERE id=?',[id]);return rows[0];};
  for(let i=0;i<scenario.count;i++){
   stage='accept-'+scenario.count+'-'+i;
   const assignmentId=String(assignments[i].id),detail=await request(staffBase+'/jobs/'+assignmentId,{token:workers[i].token});report.lastErrorCode=detail.body.error?.code||null;check('Staff gets real enforced private team detail',detail.status===200&&detail.body.data.team?.policy.enforced===true&&detail.body.data.team?.policy.version==='STAFFING_V1'&&detail.body.data.team.requiredStaffCount===scenario.count&&detail.body.data.team.members.length===1&&detail.body.data.team.memberVisibility==='SELF_ONLY',detail.status);
   const cross=await request(staffBase+'/jobs/'+assignmentId,{token:workers[1-i].token});check('A/B cannot read peer assignment',cross.status===404,cross.status);
   const accepted=await update(i,'ACCEPTED');report.lastErrorCode=accepted.body.error?.code||null;check('Staff acceptance durable ACK',accepted.status===200&&accepted.body.data.transition.synchronization==='SYNCHRONIZED',accepted.status);
   if(scenario.count===2&&i===0){const early=await update(0,'IN_PROGRESS');report.earlyError=early.body.error?.code;check('A cannot start while B has not accepted',early.status===409&&early.body.error.code==='TEAM_NOT_READY',early.status);check('Early start preserves booking CONFIRMED',(await readBooking()).status==='CONFIRMED');}
  }
  stage='start-'+scenario.count;
  for(let i=0;i<scenario.count;i++){const r=await update(i,'IN_PROGRESS');report.lastErrorCode=r.body.error?.code||null;check('All accepted: Staff starts own assignment',r.status===200&&r.body.data.status==='IN_PROGRESS',r.status);}
  stage='done-'+scenario.count;
  for(let i=0;i<scenario.count;i++){
   const r=await update(i,'DONE');report.lastErrorCode=r.body.error?.code||null;check('DONE commits own assignment and durable ACK',r.status===200&&r.body.data.status==='DONE'&&r.body.data.transition.synchronization==='SYNCHRONIZED',r.status);check('DONE immutable receipt still says IN_PROGRESS',r.body.data.orderAtTransition.status==='IN_PROGRESS');
   const booking=await readBooking();check(i+1<scenario.count?'First DONE cannot complete team booking':'Final DONE ACK completes booking',booking.status===(i+1<scenario.count?'IN_PROGRESS':'COMPLETED'));
  }
  const duplicate=await update(0,'DONE');check('Duplicate DONE safely replays after booking completed',duplicate.status===200&&duplicate.body.data.transition.replayed===true,duplicate.status);
  const [rows]=await pool.execute('SELECT id,note FROM booking_status_history WHERE booking_id=?',[id]);const events=rows.flatMap(row=>{try{return[JSON.parse(row.note)];}catch{return[];}});
  check('Exactly one completion event persisted',events.filter(e=>e.type==='STAFF_TEAM_COMPLETED').length===1);check('Every native transition journal acknowledged',events.filter(e=>e.kind==='cleanhome.staff-transition').length===scenario.count*3&&events.filter(e=>e.kind==='cleanhome.staff-transition').every(e=>e.staffAcknowledged===true));
  const customer=await request(base+'/orders/'+id,{cookie:customerCookie,origin:env.CUSTOMER_ORIGIN});check('Customer sees completed booking without internal journal data',customer.status===200&&customer.body.data.status==='completed'&&!JSON.stringify(customer.body).includes('staffingPlanId')&&!JSON.stringify(customer.body).includes('staffAcknowledged')&&!JSON.stringify(customer.body).includes('actorUserId'),customer.status);
 }
 stage='legacy-and-journal';
 const old=await readQaJson('reports/scenario-state.json'),legacy=await request(staffBase+'/jobs/1/status',{method:'PATCH',token:workers[0].token,body:{status:'IN_PROGRESS'},headers:{'Idempotency-Key':old.startKey}});check('Legacy snapshot-less booking still409',legacy.status===409&&legacy.body.error.code==='STAFFING_POLICY_REQUIRED',legacy.status);
 const pending=await request(nativeOrder+'/internal/v1/assignment-transitions/pending?limit=20',{token:env.ORDER_SERVICE_TOKEN});check('Actual pending journal empty after all ACKs',pending.status===200&&pending.body.operations.length===0,pending.status);
 for(const [method,url]of [['GET',nativeOrder+'/internal/v1/assignment-transitions/pending?limit=20'],['PUT',nativeOrder+'/internal/v1/bookings/1/assignment-transitions/'+'0'.repeat(64)],['GET',nativeOrder+'/internal/v1/bookings/1/assignment-transitions/'+'0'.repeat(64)],['POST',nativeOrder+'/internal/v1/bookings/1/assignment-transitions/'+'0'.repeat(64)+'/acknowledgement']]){const r=await request(url,{method,...(method!=='GET'?{body:{}}:{})});check('Journal '+method+' rejects missing internal credential',r.status===401,r.status);}
 report.status='PASS';delete report.lastErrorCode;delete report.lastHttp;
}catch(error){report.status='FAIL';report.stage=stage;report.failureCode=error.code||(/^[A-Z0-9_]+$/.test(error.message)?error.message:'QA_STAFFING_SCENARIO_FAILED');}
finally{await pool.end();await writeQaArtifact('staffing-scenario.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));if(report.status!=='PASS')process.exitCode=1;}