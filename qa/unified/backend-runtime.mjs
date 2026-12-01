import fs from 'node:fs/promises';
import {prepareQaTaskStorage,writeQaArtifact} from './task-storage.mjs';
import {once} from 'node:events';
import {randomUUID,createHash} from 'node:crypto';
import{publicSandboxBackendEnvironment}from'./public-sandbox-policy.mjs';
import {createMysqlPool} from '../../backend/shared/mysql-pool.js';
import {assertFixtureTarget} from '../../backend/scripts/customer-fixtures.js';
import {createConfig} from '../../backend/shared/config.js';
import {checkCustomerEmailSchema} from '../../backend/shared/database-checks.js';
import {listen,closeServer} from '../../backend/shared/http.js';
import {loadQaEnvironment,qaRoot,readQaJson} from './runtime-config.mjs';
import {qaBackendPlan,startQaBackendPlan} from './backend-plan.mjs';
import {qaTaskRoot,readFrontendResources,frontendResourceBlock} from './frontend-config.mjs';
const profile=process.env.CLEANHOME_QA_BACKEND_PROFILE||'full',plan=qaBackendPlan(profile);
if(profile==='product')throw Error('PRODUCT010_OWNER_LOCAL_CLONE_PROFILE_REQUIRED');
const publicOrigin=process.env.CLEANHOME_QA_PUBLIC_ORIGIN;
if(publicOrigin!==undefined&&profile!=='portal')throw Error('PUBLIC_BACKEND_PORTAL_PROFILE_REQUIRED');
const {env,settings}=await loadQaEnvironment(),fixture=await readQaJson('reports/fixtures.json'),baseline=await readQaJson('config/disk-baseline.json');
let publicBaseline=null;
if(publicOrigin!==undefined){Object.assign(env,publicSandboxBackendEnvironment(settings,publicOrigin));const b=await fs.readFile('D:/CleanHome_Unified_QA_Tasks/fullflow-e2e-20261126-6c4ce949/task-resource-baseline.json');if(createHash('sha256').update(b).digest('hex')!=='657ae06f58d0bb89130689ee09e547bb2bc15ea67e4d86e4ee2c988c8383a36d')throw Error('PUBLIC_FIXED_BASELINE_CHANGED');publicBaseline=JSON.parse(b.toString('utf8').replace(/^\uFEFF/,''));}
env.CUSTOMER_DEFAULT_BRANCH_ID=fixture.branchId;
for(const name of Object.keys(process.env))if(/^PRODUCT_FULFILLMENT_|^PAYMENT_|^VNPAY_|^BANK_TRANSFER_|^ALLOW_|^RUN_|^ORDER_|^STAFF_|^AUTH_|^REFRESH_|PASSWORD|SECRET|TOKEN|API_KEY|COOKIE|JWT|MYSQL|^DB_|GROQ/.test(name))delete process.env[name];
Object.assign(process.env,env);
await prepareQaTaskStorage(settings);
const runId=randomUUID(),telemetryFile=qaTaskRoot(settings)+'/logs/backend-startup-'+runId+'.jsonl';
let components=[],stage='preflight',stopping=false,timer;
async function observe(phase,service){
 const resources=await readFrontendResources(),memory=process.memoryUsage(),reason=frontendResourceBlock(resources,baseline)||(publicBaseline&&frontendResourceBlock(resources,publicBaseline));
 const event={event:'qa_backend_stage',runId,pid:process.pid,profile,phase,service:service?.name||null,...resources,rss:memory.rss,heapUsed:memory.heapUsed,external:memory.external,...(reason?{blocked:reason}:{})};
 await fs.appendFile(telemetryFile,JSON.stringify(event)+'\n');
 if(reason)throw Error(reason);
}
async function start(service){
 stage=service.name;let pool,server;
 const close=async()=>{if(server)await closeServer(server);if(pool)await pool.end();};
 try{
  if(service.kind==='portal'){
   const config=createConfig(env);
   let repository;
   if(service.name!=='gateway'){
    pool=createMysqlPool(env);await pool.query('SELECT 1');
    if(service.name==='auth'&&!await checkCustomerEmailSchema(pool))throw Error('QA_CUSTOMER_EMAIL_SCHEMA_REQUIRED');
    const {createRepository}=await import('../../backend/'+service.folder+'/src/repository.js');repository=createRepository(pool,config);
   }
   const {createApp}=await import('../../backend/'+service.folder+'/src/app.js');
   server=await listen(createApp({repository,config,pool}),settings.ports[service.portKey],config.host);
  }else{
   const {runtime}=await import('../../backend/'+service.folder+'/src/runtime.js');
   const runtimeState=await runtime({...env,PORT:String(settings.ports[service.portKey])});pool=runtimeState.pool;
   await runtimeState.repository.assertSchema();
   const {createApp}=await import('../../backend/'+service.folder+'/src/app.js');
   server=createApp({...runtimeState,corsOrigins:runtimeState.config.corsOrigins,statusUpdatesConfigured:service.name==='nativeStaff'&&Boolean(runtimeState.config.order.baseUrl&&runtimeState.config.order.token)}).listen(settings.ports[service.portKey],'127.0.0.1');
   await once(server,'listening');server.requestTimeout=30000;server.headersTimeout=15000;
  }
  return{service:service.name,close};
 }catch(error){await close().catch(()=>{});throw error;}
}
async function close(){
 if(stopping)return;stopping=true;if(timer)clearInterval(timer);
 for(const component of [...components].reverse())await component.close().catch(()=>{});
 await writeQaArtifact('backend-stopped.json',JSON.stringify({at:new Date().toISOString(),instanceId:settings.instanceId,profile,ownedServicesOnly:true}));
}
try{
 await observe('preflight');
 const pool=createMysqlPool(env);try{await assertFixtureTarget(pool,env);}finally{await pool.end();}
 const net=await import('node:net');
 for(const service of plan)await new Promise((resolve,reject)=>{const probe=net.createServer();probe.once('error',reject);probe.listen(settings.ports[service.portKey],'127.0.0.1',()=>probe.close(resolve));});
 components=await startQaBackendPlan(profile,{observe,start});
 const ready={status:'READY',at:new Date().toISOString(),pid:process.pid,instanceId:settings.instanceId,profile,services:plan.map(s=>s.name),ports:Object.fromEntries(plan.map(s=>[s.portKey,settings.ports[s.portKey]])),database:settings.database,publicSandboxOrigin:publicOrigin===undefined?null:env.CUSTOMER_ORIGIN,registrationReadOnly:publicOrigin!==undefined,telemetryFile,automationEnabled:false,refreshEnabled:false,workersEnabled:false,syntheticOnly:true};
 await fs.writeFile(qaRoot+'/reports/backend-ready.json',JSON.stringify(ready,null,2));console.log(JSON.stringify(ready));
 timer=setInterval(async()=>{try{if(publicBaseline)await observe('running');const stop=await readQaJson('config/backend-stop-request.json');if(stop.instanceId===settings.instanceId)await close();}catch(error){if(error.code!=='ENOENT'){if(publicBaseline)await close();console.error(JSON.stringify({code:publicBaseline?'PUBLIC_BACKEND_RESOURCE_OR_STOP_GUARD_FAILED':'QA_STOP_REQUEST_INVALID'}));}}},1000);
 process.once('SIGINT',close);process.once('SIGTERM',close);
}catch(error){await close();console.error(JSON.stringify({status:'BLOCKED',stage,profile,code:error.code||(/^[A-Z0-9_]+$/.test(error.message)?error.message:'QA_RUNTIME_START_FAILED'),details:error.details?.missing||error.details?.incompatible||undefined}));process.exitCode=1;}
