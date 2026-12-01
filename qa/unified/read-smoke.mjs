import {writeQaArtifact} from './task-storage.mjs';
// Read-only module smoke through actual Native Staff HTTP and MySQL; no notification/booking mutations.
import fs from 'node:fs/promises';
import {loadQaEnvironment,qaRoot,readQaJson} from './runtime-config.mjs';
const {env,settings}=await loadQaEnvironment(),accounts=(await readQaJson('config/accounts.json')).accounts,report={at:new Date().toISOString(),checks:[],status:'NOT_RUN'};
const day=new Date().toISOString().slice(0,10),end=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
try{
 for(const row of accounts.filter(a=>a.role==='EMPLOYEE')){
  const login=await fetch('http://127.0.0.1:'+settings.ports.nativeAuth+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phone:row.phone,password:row.password,role:'EMPLOYEE'}),signal:AbortSignal.timeout(10000)}),auth=await login.json();if(login.status!==200)throw Error('QA_STAFF_LOGIN_FAILED');
  for(const resource of ['/jobs','/job-filters','/schedule?from='+day+'&to='+end,'/notifications','/notifications/unread-count','/branch','/availability?from='+day+'&to='+end,'/income/estimate?month='+day.slice(0,7)]){
   const response=await fetch('http://127.0.0.1:'+settings.ports.nativeStaff+'/api/v1/staff/me'+resource,{headers:{Authorization:'Bearer '+auth.accessToken},signal:AbortSignal.timeout(10000)}),body=await response.json();
   const income=resource.startsWith('/income/');report.checks.push({account:row.label,resource,http:response.status,status:response.status===200?'REAL_PASS':income&&response.status===503?'BLOCKED':'FAIL',...(body.error?.code?{code:body.error.code}:{})});
  }
 }
 report.status=report.checks.some(c=>c.status==='FAIL')?'FAIL':report.checks.some(c=>c.status==='BLOCKED')?'PARTIAL':'PASS';
}catch(error){report.status='FAIL';report.code=error.code||(/^[A-Z0-9_]+$/.test(error.message)?error.message:'QA_MODULE_READ_FAILED');}
await writeQaArtifact('staff-read-modules.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));if(report.status==='FAIL')process.exitCode=1;