import fs from 'node:fs/promises';
import { once } from 'node:events';
import { createMysqlPool } from '../../backend/shared/mysql-pool.js';
import { assertFixtureTarget } from '../../backend/scripts/customer-fixtures.js';
import { startCustomerStack } from '../../backend/scripts/customer-runtime.js';
import { closeServer } from '../../backend/shared/http.js';
import { loadQaEnvironment, qaRoot, readQaJson } from './runtime-config.mjs';
const {env,settings}=await loadQaEnvironment(),fixture=await readQaJson('reports/fixtures.json');
env.CUSTOMER_DEFAULT_BRANCH_ID=fixture.branchId;
// Preserve process-level OS variables only. No external service secret is inherited into this QA config.
for(const name of Object.keys(process.env))if(/^ALLOW_|^RUN_|^ORDER_|^STAFF_|^AUTH_|^REFRESH_|PASSWORD|SECRET|TOKEN|API_KEY|COOKIE|JWT|MYSQL|^DB_|GROQ/.test(name))delete process.env[name];
Object.assign(process.env,env);
let portal,stage='preflight',stopping=false,timer;const natives=[];
async function close(){
 if(stopping)return;stopping=true;if(timer)clearInterval(timer);
 await Promise.allSettled(natives.map(async r=>{if(r.server)await closeServer(r.server);await r.pool.end();}));
 if(portal)await portal.close();
 await fs.writeFile(qaRoot+'/reports/backend-stopped.json',JSON.stringify({at:new Date().toISOString(),instanceId:settings.instanceId,ownedServicesOnly:true}));
}
try{
 const pool=createMysqlPool(env);try{await assertFixtureTarget(pool,env);}finally{await pool.end();}
 // Preflight every declared backend port without killing or reusing an existing listener.
 const net=await import('node:net');
 for(const port of Object.entries(settings.ports).filter(([name])=>!name.endsWith('Frontend')).map(([,p])=>p)){
  await new Promise((resolve,reject)=>{const probe=net.createServer();probe.once('error',reject);probe.listen(port,'127.0.0.1',()=>probe.close(resolve));});
 }
 stage='portal-runtime';portal=await startCustomerStack({env});
 for(const [service,key] of [['auth-service','nativeAuth'],['order-service','nativeOrder'],['staff-service','nativeStaff']]){
  stage=service+'.schema';const {runtime}=await import('../../backend/'+service+'/src/runtime.js');
  const r=await runtime({...env,PORT:String(settings.ports[key])});natives.push(r);
  await r.repository.assertSchema();
  const {createApp}=await import('../../backend/'+service+'/src/app.js');
  r.server=createApp({...r,corsOrigins:r.config.corsOrigins,statusUpdatesConfigured:service==='staff-service'&&Boolean(r.config.order.baseUrl&&r.config.order.token)}).listen(settings.ports[key],'127.0.0.1');
  await once(r.server,'listening');r.server.requestTimeout=30000;r.server.headersTimeout=15000;
 }
 const ready={status:'READY',at:new Date().toISOString(),pid:process.pid,instanceId:settings.instanceId,ports:settings.ports,database:settings.database,automationEnabled:false,refreshEnabled:false,workersEnabled:false,syntheticOnly:true};
 await fs.writeFile(qaRoot+'/reports/backend-ready.json',JSON.stringify(ready,null,2));console.log(JSON.stringify(ready));
 timer=setInterval(async()=>{try{const stop=await readQaJson('config/backend-stop-request.json');if(stop.instanceId===settings.instanceId)await close();}catch(error){if(error.code!=='ENOENT')console.error(JSON.stringify({code:'QA_STOP_REQUEST_INVALID'}));}},1000);
 process.once('SIGINT',close);process.once('SIGTERM',close);
}catch(error){
 await close();console.error(JSON.stringify({status:'BLOCKED',stage,code:error.code||'QA_RUNTIME_START_FAILED',details:error.details?.missing||error.details?.incompatible||undefined}));process.exitCode=1;
}
