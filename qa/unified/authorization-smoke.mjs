import {writeQaArtifact} from './task-storage.mjs';
// Authorization denials and idempotent plan replays must leave business rows unchanged.
import fs from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {createMysqlPool} from '../../backend/shared/mysql-pool.js';
import {assertFixtureTarget} from '../../backend/scripts/customer-fixtures.js';
import {loadQaEnvironment,qaRoot,readQaJson} from './runtime-config.mjs';
const {env,settings}=await loadQaEnvironment(),pool=createMysqlPool(env),accounts=(await readQaJson('config/accounts.json')).accounts,fixture=await readQaJson('reports/fixtures.json'),state=await readQaJson('reports/staffing-scenario-state.json'),report={at:new Date().toISOString(),status:'NOT_RUN',checks:[]};
const check=(name,ok,http)=>{report.checks.push({name,status:ok?'REAL_PASS':'FAIL',...(http?{http}:{})});if(!ok)throw Error('QA_AUTHORIZATION_ASSERTION_FAILED');};
const request=async(url,{method='GET',cookie,origin,body,token,key}={})=>{const r=await fetch(url,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{}),...(origin?{Origin:origin}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(key?{'Idempotency-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});return{status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
const snapshot=async()=>{const rows=[];for(const name of ['bookings','assignments','booking_status_history']){const [data]=await pool.query('SELECT * FROM `'+name+'` ORDER BY id');rows.push(data);}return createHash('sha256').update(JSON.stringify(rows)).digest('hex');};
try{
 await assertFixtureTarget(pool,env);const before=await snapshot(),base=env.GATEWAY_URL+'/api/v1';
 const workers=[];for(const a of accounts.filter(a=>a.role==='EMPLOYEE')){const r=await request('http://127.0.0.1:'+settings.ports.nativeAuth+'/api/v1/auth/login',{method:'POST',body:{phone:a.phone,password:a.password,role:'EMPLOYEE'}});check(a.label+' login',r.status===200,r.status);workers.push({...a,token:r.body.accessToken});}
 const [assignments]=await pool.execute('SELECT id,employee_id FROM assignments WHERE booking_id=? ORDER BY employee_id',[state.cases[0].bookingId]);
 for(let i=0;i<2;i++){const denied=await request('http://127.0.0.1:'+settings.ports.nativeStaff+'/api/v1/staff/me/jobs/'+assignments[i].id+'/status',{method:'PATCH',token:workers[1-i].token,body:{status:'DONE'},key:'qa-forbidden-'+randomUUID()});check('Peer cannot PATCH owned assignment',denied.status===404,denied.status);}
 const admin=accounts.find(a=>a.role==='ADMIN'),login=await request(base+'/portal-auth/login',{method:'POST',origin:env.ADMIN_ORIGIN,body:{identifier:admin.phone,password:admin.password,role:'admin'}});check('Admin actual session',login.status===200,login.status);
 const plan=state.cases[0],body={requiredStaffCount:plan.count,employeeIds:workers.map(w=>w.employeeId),operationId:plan.planId,reason:fixture.marker+' explicit QA staffing'};
 const replays=await Promise.all([0,1].map(()=>request(base+'/admin/orders/'+plan.bookingId+'/staffing',{method:'PUT',cookie:login.cookie,origin:env.ADMIN_ORIGIN,body})));check('Concurrent Admin same-key replays preserve frozen plan',replays.every(r=>r.status===200&&r.body.data.snapshot.planId===plan.planId));
 const conflict=await request(base+'/admin/orders/'+plan.bookingId+'/staffing',{method:'PUT',cookie:login.cookie,origin:env.ADMIN_ORIGIN,body:{...body,reason:body.reason+' changed'}});check('Same Admin operation different payload409',conflict.status===409&&conflict.body.error.code==='IDEMPOTENCY_CONFLICT',conflict.status);
 const missing=await request(base+'/admin/orders/'+plan.bookingId+'/staffing');check('Missing Admin session401',missing.status===401,missing.status);
 const logout=await request(base+'/auth/logout',{method:'POST',cookie:login.cookie,origin:env.ADMIN_ORIGIN,body:{}});check('Admin logout actual200',logout.status===200,logout.status);
 const revoked=await request(base+'/admin/products',{cookie:login.cookie,origin:env.ADMIN_ORIGIN});check('Old Admin cookie is rejected after logout',revoked.status===401,revoked.status);
 check('Business booking/assignment/history SHA unchanged',before===await snapshot());report.status='PASS';
}catch(error){report.status='FAIL';report.code=error.code||(/^[A-Z0-9_]+$/.test(error.message)?error.message:'QA_AUTHORIZATION_FAILED');process.exitCode=1;}
finally{await pool.end();await writeQaArtifact('authorization-smoke.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}