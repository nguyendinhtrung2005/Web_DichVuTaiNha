// Owner-local controller. Never starts MySQL/backend, loads DB secrets, or sends valid payment callbacks.
import fs from'node:fs';import path from'node:path';import{fileURLToPath}from'node:url';import{spawn,execFileSync}from'node:child_process';import{createHash,randomUUID}from'node:crypto';import{createInterface}from'node:readline';
import{publicSandboxOrigin,publicSandboxPorts as ports}from'./public-sandbox-policy.mjs';
import{createPublicSandboxProxy}from'./public-sandbox-proxy.mjs';
import{verifyPublicUpstreams,verifyPublicAccess}from'./public-sandbox-probes.mjs';
import{readFrontendResources,frontendResourceBlock,qaTaskEnvironment,matchesFrontendCompileProfile,matchesPublicFrontendSource,matchesGeneratedNextEnvReferences}from'./frontend-config.mjs';
const repo='E:/DACN/du an chinh/CleanHome_Unified_Integration',qa='E:/CleanHome_Unified_QA';
export const publicSandboxTask='D:/CleanHome_Unified_QA_Tasks/vnpay-public-20261129-bfae0c16';
export const publicSandboxPrivate='D:/CleanHome_QA.private/VnpayPublicSandbox';
const fixed='D:/CleanHome_Unified_QA_Tasks/fullflow-e2e-20261126-6c4ce949/task-resource-baseline.json',fixedSHA='657ae06f58d0bb89130689ee09e547bb2bc15ea67e4d86e4ee2c988c8383a36d';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'')),hash=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
export const safePublicCode=e=>/^PUBLIC_[A-Z0-9_]+$/.test(e?.message)?e.message:'PUBLIC_OPERATION_FAILED';
function regular(p){let current=path.resolve(p);while(current){const stat=fs.lstatSync(current);if(stat.isSymbolicLink())throw Error('PUBLIC_REPARSE_POINT_DENIED');const parent=path.dirname(current);if(parent===current)break;current=parent}if(!fs.lstatSync(p).isFile())throw Error('PUBLIC_CONFIG_NOT_REGULAR')}
export function verifyPublicPackage(){
 const manifest=read(publicSandboxTask+'/PUBLIC_SANDBOX_PACKAGE.json');
 if(manifest.purpose!=='CLEANHOME_NGROK_READONLY_WEBSITE_IPN'||manifest.SQLWrites!==0||manifest.mysqlStart!==false||!Array.isArray(manifest.pins)||!manifest.pins.length)throw Error('PUBLIC_PACKAGE_INVALID');
 for(const p of manifest.pins){if(/credential|database-secret|\.xml$/i.test(p.path))throw Error('PUBLIC_PACKAGE_SECRET_PIN_DENIED');regular(p.path);if(hash(p.path)!==p.sha256)throw Error('PUBLIC_PACKAGE_SOURCE_CHANGED')}
 return manifest;
}
export async function verifyPublicResources({samples=3,build=false,observe=()=>{}}={}){
 if(!Number.isInteger(samples)||samples<1||samples>3)throw Error('PUBLIC_RESOURCE_SAMPLE_INVALID');
 const values=[];for(let i=0;i<samples;i++){
  if(hash(fixed)!==fixedSHA)throw Error('PUBLIC_FIXED_BASELINE_CHANGED');
  const r=await readFrontendResources(),d=fs.statfsSync('D:/');r.dFree=d.bavail*d.bsize;
  const reason=frontendResourceBlock(r,read(fixed))||frontendResourceBlock(r,read(qa+'/config/disk-baseline.json'))||(r.dFree<2*2**30?'D_STORAGE_LOW':null);
  values.push(r);observe(r);if(reason)throw Error('PUBLIC_RESOURCE_GATE_'+reason);if(build&&r.freeMemory<5*2**30)throw Error('PUBLIC_BUILD_RAM_HEADROOM');
  if(i<samples-1)await new Promise(r=>setTimeout(r,10000));
 }return values;
}
function ownerConfig(){
 const name=publicSandboxPrivate+'/public-config.json';if(!fs.existsSync(name))throw Error('PUBLIC_OWNER_CONFIG_MISSING');regular(name);const c=read(name);
 if(c.version!==1||c.purpose!=='CLEANHOME_NGROK_READONLY_WEBSITE_IPN'||c.readOnly!==true||c.credentialPath.replaceAll('\\','/')!==publicSandboxPrivate+'/authtoken.xml'||typeof c.ngrokExe!=='string'||!path.win32.isAbsolute(c.ngrokExe)||!/^[a-f0-9]{64}$/.test(c.ngrokSHA256))throw Error('PUBLIC_OWNER_CONFIG_INVALID');
 c.origin=publicSandboxOrigin(c.origin);regular(c.ngrokExe);if(hash(c.ngrokExe)!==c.ngrokSHA256)throw Error('PUBLIC_NGROK_BINARY_CHANGED');return c;
}
function processIdentity(pid){if(!Number.isSafeInteger(pid)||pid<=0)throw Error('PUBLIC_CUSTOMER_PROCESS_ID_INVALID');
 const command='Get-CimInstance Win32_Process -Filter "ProcessId='+pid+'" | Select-Object ProcessId,ExecutablePath,CommandLine,CreationDate | ConvertTo-Json -Compress';
 let s;try{s=execFileSync('powershell.exe',['-NoProfile','-Command',command],{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:10000}).trim()}catch{throw Error('PUBLIC_CUSTOMER_PROCESS_NOT_PROVEN')}
 return s?createHash('sha256').update(s).digest('hex'):null;
}
export function verifyPublicCustomerBuild(){
 const state=read(qa+'/config/frontend-customer-process.json'),prepared=read(qa+'/reports/prepared-runtime.json'),settings=read(qa+'/config/settings.json');
 if(state.instanceId!==settings.instanceId||state.role!=='customer'||state.action!=='start'||state.port!==ports.customer||state.compileProfile!=='public-customer-same-origin-v1'||!state.identity||processIdentity(state.pid)!==state.identity||processIdentity(state.childPid)!==state.childIdentity)throw Error('PUBLIC_CUSTOMER_PROCESS_OR_COMPILE_PROFILE_NOT_PROVEN');
 const app=state.app.replaceAll('\\','/'),snapshot=path.posix.dirname(path.posix.dirname(app));
 if(!/^E:\/CleanHome_Unified_QA\/frontend-runtime\/[a-f0-9]{16}-public-customer-v1\/apps\/customer$/.test(app))throw Error('PUBLIC_CUSTOMER_RUNTIME_PATH_DENIED');
 regular(app+'/.next/BUILD_ID');const manifest=read(prepared.runtimeRoot+'/runtime-manifest.json'),built=read(snapshot+'/qa-source-manifest.json');
 if(!matchesFrontendCompileProfile(built,true)||!matchesPublicFrontendSource(manifest,built))throw Error('PUBLIC_CUSTOMER_BUILD_SOURCE_CHANGED');
 for(const f of built.publicFiles){
  const original=repo+'/'+f.path;if(hash(original)!==f.sha256)throw Error('PUBLIC_FRONTEND_SOURCE_CHANGED');
  const relative=f.path.slice(9),name=/^apps\/(?:customer|admin|staff)\/next\.config\.mjs$/.test(relative)?relative.replace('next.config.mjs','next.worktree.config.mjs'):relative,actual=snapshot+'/'+name;regular(actual);
  if(hash(actual)!==f.sha256&&!matchesGeneratedNextEnvReferences(f.path,fs.readFileSync(actual,'utf8'),fs.readFileSync(original,'utf8')))throw Error('PUBLIC_CUSTOMER_ARTIFACT_SOURCE_CHANGED');
 }
 return{status:'PUBLIC_CUSTOMER_BUILD_AND_PROCESS_VERIFIED',sourceFingerprint:built.fingerprint};
}

/** Read-only attestation: prevent exposing an unrelated process that happens to occupy QA ports. */
export function assertPublicBackendAttestation({ready,process:info,settings,listeners,runtimeSourceMatched,expectedOrigin}){
 const expectedDB='cleanhome_unified_qa_20261123';
 if(ready?.registrationReadOnly!==true||ready.publicSandboxOrigin!==publicSandboxOrigin(expectedOrigin))throw Error('PUBLIC_BACKEND_HTTPS_ORIGIN_NOT_CONFIGURED');
 if(ready?.status!=='READY'||ready.instanceId!==settings?.instanceId||settings?.database!==expectedDB||ready.database!==expectedDB||!['portal','full'].includes(ready.profile)||ready.workersEnabled!==false||ready.automationEnabled!==false||ready.syntheticOnly!==true||!['gateway','payment','catalog','auth','user','order','review'].every(n=>ready.services?.includes(n)))throw Error('PUBLIC_BACKEND_QA_ATTESTATION_REQUIRED');
 if(!Number.isSafeInteger(ready.pid)||info?.ProcessId!==ready.pid||runtimeSourceMatched!==true||ready.ports?.gateway!==ports.gateway||ready.ports?.payment!==ports.payment)throw Error('PUBLIC_BACKEND_PROCESS_BINDING_INVALID');
 const executable=String(info.ExecutablePath||'').replaceAll('\\','/').toLowerCase();
 if(executable!==process.execPath.replaceAll('\\','/').toLowerCase())throw Error('PUBLIC_BACKEND_EXECUTABLE_INVALID');
 const match=String(info.CommandLine||'').match(/(?:^|[" ])(E:[\\/]CleanHome_Unified_QA[\\/]runtime[\\/][a-f0-9]{16})[\\/]qa[\\/]unified[\\/]backend-runtime\.mjs(?:[" ]|$)/i);
 if(!match)throw Error('PUBLIC_BACKEND_COMMAND_NOT_QA');
 const created=typeof info.CreationDate==='string'&&info.CreationDate.match(/^\/Date\((\d+)(?:[+-]\d+)?\)\/$/),creation=created?Number(created[1]):Date.parse(info.CreationDate),at=Date.parse(ready.at);
 if(!Number.isFinite(creation)||!Number.isFinite(at)||creation>at||at-creation>15*60000)throw Error('PUBLIC_BACKEND_PID_REUSED_OR_CREATION_UNKNOWN');
 if(!Array.isArray(listeners)||listeners.length!==2||![ports.gateway,ports.payment].every(port=>listeners.some(x=>x.LocalPort===port&&x.OwningProcess===ready.pid&&x.LocalAddress==='127.0.0.1')))throw Error('PUBLIC_BACKEND_PORT_OWNER_INVALID');
 return{status:'PUBLIC_BACKEND_QA_PROCESS_VERIFIED',pid:ready.pid,runtimeRoot:match[1].replaceAll('\\','/')};
}
/** Fixed read-only Windows metadata queries always emit JSON, including an absent process/listener. */
export function readPublicBackendMetadata(pid,{execute=execFileSync}={}){
 if(!Number.isSafeInteger(pid)||pid<=0)throw Error('PUBLIC_BACKEND_READY_NOT_PROVEN');
 const query=command=>{try{return JSON.parse(execute('powershell.exe',['-NoProfile','-Command',command],{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:10000}).replace(/^\uFEFF/,'').trim())}catch{throw Error('PUBLIC_BACKEND_PROCESS_METADATA_UNKNOWN')}};
 const info=query('$ErrorActionPreference="Stop";$p=Get-CimInstance Win32_Process -Filter "ProcessId='+pid+'";if($null -eq $p){"null"}else{$p | Select-Object ProcessId,ExecutablePath,CommandLine,CreationDate | ConvertTo-Json -Compress}');
 if(info===null)throw Error('PUBLIC_BACKEND_NOT_RUNNING');
 const listeners=query('$ErrorActionPreference="Stop";$items=@(Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -in @(4300,4306) } | Select-Object LocalAddress,LocalPort,OwningProcess);ConvertTo-Json -InputObject $items -Compress');
 return{info,listeners};
}
export function verifyPublicBackendProcess(expectedOrigin){
 const settings=read(qa+'/config/settings.json'),ready=read(qa+'/reports/backend-ready.json');
 if(!Number.isSafeInteger(ready.pid)||ready.pid<=0)throw Error('PUBLIC_BACKEND_READY_NOT_PROVEN');
 const {info,listeners}=readPublicBackendMetadata(ready.pid);
 const partial=assertPublicBackendAttestation({ready,process:info,settings,listeners,runtimeSourceMatched:true,expectedOrigin}),files=['qa/unified/backend-runtime.mjs','qa/unified/runtime-config.mjs','backend/shared/config.js','backend/shared/mysql-pool.js','backend/api-gateway/src/app.js','backend/payment-service/src/payment-v2-routes.js','backend/payment-service/src/payment-v2-config.js','backend/payment-service/src/payment-v2-service.js','backend/payment-service/src/vnpay-sandbox.js'];
 for(const relative of files){const target=partial.runtimeRoot+'/'+relative;regular(target);if(hash(target)!==hash(repo+'/'+relative))throw Error('PUBLIC_BACKEND_RUNTIME_SOURCE_CHANGED')}
 if(fs.statSync(qa+'/config/settings.json').mtimeMs>Date.parse(ready.at))throw Error('PUBLIC_QA_SETTINGS_CHANGED_AFTER_BACKEND_START');
 return partial;
}

export async function publicOwnerPreflight({samples=3}={}){
 verifyPublicPackage();const c=ownerConfig(),s=read(qa+'/config/settings.json');
 if(s.purpose!=='cleanhome-unified-disposable-qa'||s.mysqlPort!==3309||s.ports.customerFrontend!==ports.customer||s.ports.gateway!==ports.gateway||s.ports.payment!==ports.payment)throw Error('PUBLIC_QA_PORTS_OR_PURPOSE_CHANGED');
 // Registration profile may not activate any payment provider. Valid-money E2E requires a later approved scope.
 if(s.paymentV2Enabled===true||s.vnpaySandboxEnabled===true)throw Error('PUBLIC_REGISTRATION_REQUIRES_PAYMENT_FLAGS_OFF');
 const resources=await verifyPublicResources({samples}),build=verifyPublicCustomerBuild(),backend=verifyPublicBackendProcess(c.origin),upstream=await verifyPublicUpstreams();
 return{status:'PUBLIC_PREFLIGHT_PASS',readOnly:true,resources,build,backend,upstream,config:c};
}
export function ngrokProcessOptions(config,token,settings){
 if(typeof token!=='string'||token.length<16||token.length>512||/[\u0000-\u0020\u007f]/.test(token))throw Error('PUBLIC_NGROK_TOKEN_INVALID');
 const inherited=['PATH','Path','SystemRoot','SYSTEMROOT','WINDIR','ComSpec','COMSPEC','PATHEXT','USERPROFILE','LOCALAPPDATA','APPDATA'],env={...Object.fromEntries(inherited.filter(k=>process.env[k]).map(k=>[k,process.env[k]])),...qaTaskEnvironment(settings),NGROK_AUTHTOKEN:token};
 return{file:config.ngrokExe,args:['http','127.0.0.1:'+ports.proxy,'--url='+publicSandboxOrigin(config.origin),'--config='+repo+'/qa/unified/ngrok-public.yml','--inspect=false'],options:{env,windowsHide:true,stdio:['ignore','ignore','ignore']}};
}
export async function stopPublicComponents(proxy,child,{waitMs=6000}={}){
 const errors=[];
 // Close the allowlist listener first. Only this freshly spawned ChildProcess handle can be terminated.
 if(proxy)try{await proxy.close()}catch{errors.push('PROXY_CLOSE_FAILED')}
 if(child&&Number.isSafeInteger(child.pid)&&child.pid>0&&child.exitCode===null&&child.signalCode===null){
  try{child.kill('SIGTERM')}catch{errors.push('NGROK_STOP_REQUEST_FAILED')}
  if(child.exitCode===null&&child.signalCode===null)await Promise.race([new Promise(r=>child.once('exit',r)),new Promise(r=>setTimeout(r,waitMs))]);
  if(child.exitCode===null&&child.signalCode===null)errors.push('NGROK_STILL_RUNNING');
 }
 return{status:errors.length?'PARTIAL':'PUBLIC_SESSION_OFF_VERIFIED',errors,mysqlShutdownPerformed:false};
}
async function runOwnerSession(){
 const proof=await publicOwnerPreflight({samples:1}),config=proof.config,settings=read(qa+'/config/settings.json'),runId=randomUUID(),folder=publicSandboxTask+'/runs/'+runId;fs.mkdirSync(path.dirname(folder),{recursive:true});fs.mkdirSync(folder);
 let proxy,child,timer,doneResolve,closing,stopping=false,resourcesBusy=false,stopReason=null,pass=null,cleanup=null;const done=new Promise(r=>doneResolve=r),samples=proof.resources;
 const save=value=>fs.writeFileSync(folder+'/RESULT.json',JSON.stringify({...value,runId,SQLWrites:0,MySQLStarted:false,resources:samples,productionTouched:false,at:new Date().toISOString()},null,2));
 const close=()=>closing??=stopPublicComponents(proxy,child);
 const stop=reason=>{if(!stopping){stopping=true;stopReason=reason;void close().finally(doneResolve)}};
 const lines=createInterface({input:process.stdin,terminal:false});lines.once('close',()=>stop('OWNER_PIPE_CLOSED'));process.once('SIGINT',()=>stop('OWNER_SIGNAL'));process.once('SIGTERM',()=>stop('OWNER_SIGNAL'));
 try{
  process.stdout.write(JSON.stringify({status:'PUBLIC_PREFLIGHT_PASS',SQLWrites:0,awaitingOwnerToken:true})+'\n');
  let token=await Promise.race([new Promise((resolve,reject)=>{lines.once('line',line=>{if(line.length>2048)return reject(Error('PUBLIC_OWNER_INPUT_TOO_LARGE'));try{const value=JSON.parse(line);if(Object.keys(value).length!==1||typeof value.authtoken!=='string')throw Error();resolve(value.authtoken)}catch{reject(Error('PUBLIC_OWNER_INPUT_INVALID'))}})}),new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('PUBLIC_OWNER_INPUT_TIMEOUT')),30000);t.unref()})]);
  lines.on('line',line=>stop(line==='STOP'?'OWNER_STOP':'OWNER_CONTROL_INVALID'));if(stopping)throw Error('PUBLIC_OWNER_PIPE_CLOSED');
  proxy=createPublicSandboxProxy({origin:config.origin,runId});await new Promise((resolve,reject)=>{proxy.server.once('error',reject);proxy.server.listen(ports.proxy,'127.0.0.1',()=>{proxy.server.off('error',reject);resolve()})});
  if(stopping){await proxy.close();throw Error('PUBLIC_SESSION_STOPPED')}
  const spec=ngrokProcessOptions(config,token,settings);child=spawn(spec.file,spec.args,spec.options);token='';delete spec.options.env.NGROK_AUTHTOKEN;
  await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',()=>reject(Error('PUBLIC_NGROK_START_FAILED')))});
  child.once('exit',()=>stop('NGROK_EXITED'));child.on('error',()=>stop('NGROK_PROCESS_ERROR'));
  timer=setInterval(async()=>{if(resourcesBusy||stopping)return;resourcesBusy=true;try{samples.push(...await verifyPublicResources({samples:1}));if(samples.length>60)samples.splice(0,samples.length-60)}catch(e){stop(safePublicCode(e))}finally{resourcesBusy=false}},2000);
  // Wait for edge readiness, without replaying any payment/auth/write request.
  let probeError;for(let i=0;i<6&&!stopping;i++){try{const result=await verifyPublicAccess({origin:config.origin,runId});if(stopping)throw Error('PUBLIC_SESSION_STOPPED');pass=result;break}catch(e){probeError=e;if(/INTERSTITIAL|REDIRECT|NOT_DENIED|UNSIGNED_IPN/.test(e.message))throw e;await new Promise(r=>setTimeout(r,2000))}}
  if(!pass)throw probeError||Error('PUBLIC_ACCESS_NOT_PROVEN');
  save({...pass,status:'PUBLIC_ACCESS_REAL_PASS_RUNNING',providerSandbox:'NOT_RUN',cleanup:'PENDING_OWNER_STOP'});process.stdout.write(JSON.stringify({...pass,results:undefined,reportPath:folder+'/RESULT.json'})+'\n');
  const deadline=setTimeout(()=>stop('OWNER_SESSION_ONE_HOUR_LIMIT'),60*60*1000);await done;clearTimeout(deadline);
 }catch(e){stopReason=safePublicCode(e);save({status:'BLOCKED',reason:stopReason,WEBSITE_URL:null,VNPAY_IPN_URL:null,providerSandbox:'NOT_RUN'})}
 finally{if(timer)clearInterval(timer);cleanup=await close();lines.close();save({status:cleanup.status==='PARTIAL'?'PARTIAL':pass?'PUBLIC_ACCESS_REAL_PASS_SESSION_CLOSED':'BLOCKED',reason:stopReason,accessVerified:!!pass,...(pass?{WEBSITE_URL:pass.WEBSITE_URL,VNPAY_IPN_URL:pass.VNPAY_IPN_URL}:{}),cleanup,providerSandbox:'NOT_RUN'});process.stdout.write(JSON.stringify({status:cleanup.status,reason:stopReason,accessVerified:!!pass,reportPath:folder+'/RESULT.json'})+'\n');if(cleanup.status==='PARTIAL'||!pass)process.exitCode=1;}
}
const main=process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url);
if(main){
 try{
  if(process.argv.length!==3)throw Error('PUBLIC_OWNER_ACTION_INVALID');const action=process.argv[2];
  if(action==='--plan'){const p=verifyPublicPackage();console.log(JSON.stringify({status:'PUBLIC_OWNER_LAUNCHER_READY',SQLWrites:0,MySQLStarted:false,ownerConfigPresent:fs.existsSync(publicSandboxPrivate+'/public-config.json'),sourcePins:p.pins.length,required:['Owner ngrok dev domain/authtoken','Public Customer build/start','Gateway4300/Payment4306 and read APIs already running under approved QA scope'],URLsReported:false}));}
  else if(action==='--resources'||action==='--build-resources'){const samples=await verifyPublicResources({build:action==='--build-resources'});console.log(JSON.stringify({status:'RESOURCE_GATE_PASS',samples,baselineReset:false}));}
  else if(action==='--preflight'){const p=await publicOwnerPreflight();console.log(JSON.stringify({status:p.status,SQLWrites:0,readOnly:true,build:p.build,backend:p.backend,upstream:p.upstream}));}
  else if(action==='--run')await runOwnerSession();
  else throw Error('PUBLIC_OWNER_ACTION_INVALID');
 }catch(e){console.log(JSON.stringify({status:'BLOCKED',reason:safePublicCode(e),SQLWrites:0,MySQLStarted:false,WEBSITE_URL:null,VNPAY_IPN_URL:null}));process.exitCode=1}
}
