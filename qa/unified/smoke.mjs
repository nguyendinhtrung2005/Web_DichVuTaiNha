import {writeQaArtifact} from './task-storage.mjs';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createMysqlPool } from '../../backend/shared/mysql-pool.js';
import { assertFixtureTarget } from '../../backend/scripts/customer-fixtures.js';
import { loadQaEnvironment,qaRoot,readQaJson } from './runtime-config.mjs';
const {env,settings}=await loadQaEnvironment(),pool=createMysqlPool(env),accounts=(await readQaJson('config/accounts.json')).accounts;
const report={at:new Date().toISOString(),database:settings.database,port:3309,classification:'REAL_PASS when checks pass: actual HTTP + isolated MySQL',checks:[]};
const request=async(url,{method='GET',body,cookie,token,origin,headers={}}={})=>{
 const response=await fetch(url,{method,headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(origin?{Origin:origin}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(10000)});
 const result=await response.json();return {status:response.status,body:result,cookie:response.headers.get('set-cookie')?.split(';')[0]};
};
const check=(name,condition,http)=>{report.checks.push({name,status:condition?'REAL_PASS':'FAIL',...(http?{http}: {})});assert.ok(condition,name);};
try{
 await assertFixtureTarget(pool,env);check('verified isolated port/schema/UUID/E datadir',true);
 for(const key of ['gateway','auth','user','catalog','order','staff','payment','review','nativeAuth','nativeOrder','nativeStaff']){
  const result=await request('http://127.0.0.1:'+settings.ports[key]+(key.startsWith('native')?'/health/ready':'/health'));
  check(key+' readiness',result.status===200,result.status);
 }
 const customer=accounts.find(a=>a.role==='CUSTOMER'),admin=accounts.find(a=>a.role==='ADMIN');
 for(const row of [customer,admin]){
  const portal=row.role==='CUSTOMER'?'customer':'admin',origin=env[portal.toUpperCase()+'_ORIGIN'];
  const r=await request(env.GATEWAY_URL+'/api/v1/'+(portal==='customer'?'auth/login':'portal-auth/login'),{method:'POST',origin,body:{identifier:row.phone,password:row.password,...(portal==='admin'?{role:'admin'}:{})}});
  check(portal+' real portal login with legacy scrypt',r.status===200&&Boolean(r.cookie),r.status);
  const session=await request(env.GATEWAY_URL+'/api/v1/'+(portal==='customer'?'auth/session':'portal-auth/session'),{cookie:r.cookie,origin});check(portal+' session',session.status===200,session.status);
  if(portal==='admin'){
   const products=await request(env.GATEWAY_URL+'/api/v1/admin/products',{cookie:r.cookie,origin});
   report.checks.push({name:'Admin product route unified session compatibility',status:products.status===200?'REAL_PASS':'FAIL',http:products.status,code:products.body.error?.code||null});
  }
 }
 for(const row of accounts.filter(a=>a.role==='EMPLOYEE')){
  const login=await request('http://127.0.0.1:'+settings.ports.nativeAuth+'/api/v1/auth/login',{method:'POST',body:{phone:row.phone,password:row.password,role:'EMPLOYEE'}});
  check(row.label+' real native login '+row.hashFormat,login.status===200&&typeof login.body.accessToken==='string',login.status);
  const jobs=await request('http://127.0.0.1:'+settings.ports.nativeStaff+'/api/v1/staff/me/jobs',{token:login.body.accessToken});check(row.label+' real jobs',jobs.status===200,jobs.status);
 }
 const [counts]=await pool.query('SELECT (SELECT COUNT(*) FROM users) AS users,(SELECT COUNT(*) FROM bookings) AS bookings,(SELECT COUNT(*) FROM assignments) AS assignments');report.counts=counts[0];
 report.status=report.checks.some(c=>c.status==='FAIL')?'PARTIAL':'PASS';
}catch(error){report.status='FAIL';report.failureCode=error.code||'QA_SMOKE_ASSERTION_FAILED';}
finally{await pool.end();await writeQaArtifact('initial-smoke.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));if(report.status!=='PASS')process.exitCode=1;}
