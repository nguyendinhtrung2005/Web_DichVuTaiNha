// One isolated frontend at a time. Public source only; dependencies and other worktrees stay untouched.
import fs from 'node:fs/promises';
import {applyQaTaskEnvironment,writeQaArtifact} from './task-storage.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {spawn,execFileSync} from 'node:child_process';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {matchesFrontendCompileProfile,matchesGeneratedNextEnvReferences,matchesPublicFrontendSource,qaTaskRoot,frontendEnvironment,frontendResourceBlock,qaStartupResourceBlock,readFrontendResources,matchesPreparedFrontendSource,frontendCoexistenceBlock} from './frontend-config.mjs';
const qa='E:/CleanHome_Unified_QA',sourceRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),[role,action='dev',profile]=process.argv.slice(2);
const publicSandbox=profile==='--public-sandbox',compileProfile=publicSandbox?'public-customer-same-origin-v1':'local-v1';
if(process.argv.slice(2).length>3||profile!==undefined&&!publicSandbox||publicSandbox&&(role!=='customer'||!['build','start','stop'].includes(action)))throw Error('QA_PUBLIC_FRONTEND_PROFILE_INVALID');
const read=async p=>JSON.parse((await fs.readFile(qa+'/'+p,'utf8')).replace(/^\uFEFF/,''));
const settings=await read('config/settings.json');
if(!['customer','admin','staff'].includes(role)||!['dev','build','start','stop'].includes(action)||settings.purpose!=='cleanhome-unified-disposable-qa')throw Error('QA_FRONTEND_ACTION_INVALID');
const statePath='config/frontend-'+role+'-process.json';
function identity(pid){try{const command='Get-CimInstance Win32_Process -Filter "ProcessId='+Number(pid)+'" | Select-Object ProcessId,ExecutablePath,CommandLine,CreationDate | ConvertTo-Json -Compress';const s=execFileSync('powershell.exe',['-NoProfile','-Command',command],{windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();return s?createHash('sha256').update(s).digest('hex'):null;}catch{return null;}}
if(action==='stop'){
 const state=await read(statePath);if(state.instanceId!==settings.instanceId)throw Error('QA_FRONTEND_INSTANCE_MISMATCH');
 const actual=identity(state.pid);if(actual&&actual!==state.identity)throw Error('QA_FRONTEND_PID_REUSED');
 if(actual)await fs.writeFile(qa+'/config/frontend-stop-'+state.runId+'.json',JSON.stringify({instanceId:settings.instanceId,runId:state.runId}));
 console.log(JSON.stringify({status:actual?'STOP_REQUESTED':'ALREADY_STOPPED',role}));
}else{
 const baseline=await read('config/disk-baseline.json'),startResources=await readFrontendResources();
 let publicBaseline=null;if(publicSandbox){const bytes=await fs.readFile('D:/CleanHome_Unified_QA_Tasks/fullflow-e2e-20261126-6c4ce949/task-resource-baseline.json');if(createHash('sha256').update(bytes).digest('hex')!=='657ae06f58d0bb89130689ee09e547bb2bc15ea67e4d86e4ee2c988c8383a36d')throw Error('QA_PUBLIC_FIXED_BASELINE_CHANGED');publicBaseline=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));const reason=frontendResourceBlock(startResources,publicBaseline);if(reason||action==='build'&&startResources.freeMemory<5*2**30)throw Error(reason||'QA_PUBLIC_BUILD_RAM_HEADROOM');}
 const blocked=qaStartupResourceBlock(startResources,baseline);if(blocked||startResources.freeMemory<2*2**30)throw Error(blocked||'QA_FRONTEND_START_MEMORY_LOW');
 await applyQaTaskEnvironment(settings);
 const taskStorage=await fs.statfs(qaTaskRoot(settings));if(taskStorage.bavail*taskStorage.bsize<2**30)throw Error('QA_TASK_STORAGE_LOW');
 const prepared=await read('reports/prepared-runtime.json'),manifest=JSON.parse(await fs.readFile(prepared.runtimeRoot+'/runtime-manifest.json','utf8'));
 if(!matchesPreparedFrontendSource(prepared,sourceRoot)||manifest.fingerprint!==prepared.fingerprint)throw Error('QA_FRONTEND_SOURCE_ATTESTATION_MISMATCH');
 const active=[];for(const other of ['customer','admin','staff']){try{const s=await read('config/frontend-'+other+'-process.json');if(identity(s.pid)===s.identity){if(s.instanceId!==settings.instanceId)throw Error('QA_FOREIGN_FRONTEND_STATE');active.push(s);}}catch(error){if(error.code!=='ENOENT')throw error;}}
 const coexist=frontendCoexistenceBlock(action,role,active);if(coexist)throw Error(coexist);
 let frontendRoot=qa+'/frontend-runtime/'+prepared.fingerprint.slice(0,16)+(publicSandbox?'-public-customer-v1':''),buildSourceFingerprint=prepared.fingerprint;
 if(action==='start'){
  let hasBuild=false;try{await fs.access(frontendRoot+'/apps/'+role+'/.next/BUILD_ID');hasBuild=true;}catch(error){if(error.code!=='ENOENT')throw error;}
  if(!hasBuild){
   for(const entry of (await fs.readdir(qa+'/frontend-runtime',{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
    if(!entry.isDirectory()||!/^[a-f0-9]{16}(?:-public-customer-v1)?$/.test(entry.name))continue;
    const candidate=qa+'/frontend-runtime/'+entry.name;
    let built;try{built=JSON.parse(await fs.readFile(candidate+'/qa-source-manifest.json','utf8'));await fs.access(candidate+'/apps/'+role+'/.next/BUILD_ID');}catch(error){if(error.code==='ENOENT')continue;throw error;}
    if(!matchesFrontendCompileProfile(built,publicSandbox)||!matchesPublicFrontendSource(manifest,built))continue;
    for(const file of built.publicFiles){
     const relative=file.path.slice(9),source=/^apps\/(?:customer|admin|staff)\/next\.config\.mjs$/.test(relative)?relative.replace('next.config.mjs','next.worktree.config.mjs'):relative;
     const filePath=candidate+'/'+source,stat=await fs.lstat(filePath);
     if(!stat.isFile()||stat.isSymbolicLink())throw Error('QA_REUSED_FRONTEND_SOURCE_SHA_MISMATCH');
     const bytes=await fs.readFile(filePath);
     if(createHash('sha256').update(bytes).digest('hex')!==file.sha256){
      const original=await fs.readFile(prepared.runtimeRoot+'/'+file.path);
      if(createHash('sha256').update(original).digest('hex')!==file.sha256||!matchesGeneratedNextEnvReferences(file.path,bytes.toString('utf8'),original.toString('utf8')))throw Error('QA_REUSED_FRONTEND_SOURCE_SHA_MISMATCH');
     }
    }
    frontendRoot=candidate;buildSourceFingerprint=built.fingerprint;break;
   }
  }
 }
 const app=frontendRoot+'/apps/'+role,configFile=app+'/next.config.mjs';
 let complete=false;try{const old=JSON.parse(await fs.readFile(frontendRoot+'/qa-source-manifest.json','utf8'));if(!matchesFrontendCompileProfile(old,publicSandbox)||old.fingerprint!==prepared.fingerprint&&!matchesPublicFrontendSource(manifest,old))throw Error('QA_FRONTEND_SNAPSHOT_MISMATCH');complete=true;}catch(error){if(error.code!=='ENOENT')throw error;}
 if(!complete){
  await fs.mkdir(frontendRoot,{recursive:true});
  for(const entry of manifest.files.filter(f=>f.path.startsWith('frontend/'))){const file=path.join(prepared.runtimeRoot,entry.path),bytes=await fs.readFile(file);if(createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw Error('QA_PUBLIC_SOURCE_SHA_MISMATCH');const relative=entry.path.slice(9),dest=frontendRoot+'/'+relative;await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,bytes,{flag:'wx'});}
  const deps=await read('config/dependency-roots.json');
  const junction=async(target,dest)=>{await fs.mkdir(path.dirname(dest),{recursive:true});await fs.symlink(target,dest,'junction');};
  await junction(deps.frontend,frontendRoot+'/node_modules');
  for(const workspace of ['apps/customer','apps/admin','apps/staff','packages/ui'])for(const name of ['core','ui'])await junction(frontendRoot+'/packages/'+name,frontendRoot+'/'+workspace+'/node_modules/@cleanhome/'+name);
  for(const [name,key]of [['leaflet','leaflet'],['@types/leaflet','typesLeaflet'],['@types/geojson','typesGeojson']])await junction(deps[key],frontendRoot+'/packages/ui/node_modules/'+name);
  for(const name of ['customer','admin','staff']){const folder=frontendRoot+'/apps/'+name,original=await fs.readFile(folder+'/next.config.mjs','utf8');await fs.writeFile(folder+'/next.worktree.config.mjs',original,{flag:'wx'});
   const wrapper='import source from "./next.worktree.config.mjs"\nexport default {...source, agentRules:false, outputFileTracingRoot:'+JSON.stringify(frontendRoot)+', experimental:{...source.experimental, cpus:2, webpackMemoryOptimizations:true}, webpack(config,ctx){const result=source.webpack?source.webpack(config,ctx):config;if(ctx.dev)result.cache=false;return result}}\n';await fs.writeFile(folder+'/next.config.mjs',wrapper);
  }
  await fs.writeFile(frontendRoot+'/qa-source-manifest.json',JSON.stringify({compileProfile,fingerprint:prepared.fingerprint,publicFiles:manifest.files.filter(f=>f.path.startsWith('frontend/')),qaOverrides:'Only private Next config, tracing/cpus/devcache/agentRules; no business source changes',privateConfigCopied:false},null,2),{flag:'wx'});
 }
 if(action==='start')await fs.access(app+'/.next/BUILD_ID');
 const env=frontendEnvironment(settings,role,action,process.env,{publicSandbox});
 if(role==='staff'){
  await fs.mkdir(qa+'/sessions/staff',{recursive:true});try{const stat=await fs.lstat(env.STAFF_SESSION_KEY_FILE);if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==32)throw Error('QA_STAFF_SESSION_KEY_INVALID');}catch(error){if(error.code!=='ENOENT')throw error;const key=randomBytes(32);try{await fs.writeFile(env.STAFF_SESSION_KEY_FILE,key,{flag:'wx',mode:0o600});}finally{key.fill(0);}}
 }
 const require=createRequire(frontendRoot+'/package.json'),entry=require.resolve('next/dist/bin/next'),port=settings.ports[role+'Frontend'],runId=randomUUID();
 if(action!=='build'){const net=await import('node:net');await new Promise((resolve,reject)=>{const server=net.createServer();server.once('error',reject);server.listen(port,'127.0.0.1',()=>server.close(resolve));});}
 const logDir=qaTaskRoot(settings)+'/logs/frontend-'+role+'-'+runId;await fs.mkdir(logDir,{recursive:false});const out=await fs.open(logDir+'/stdout.log','wx'),err=await fs.open(logDir+'/stderr.log','wx');
 const args=[entry,action==='dev'?'dev':action,app,...(action==='start'?['--hostname','127.0.0.1','--port',String(port)]:action==='dev'?['--webpack','--hostname','127.0.0.1','--port',String(port)]:['--webpack'])];
 const child=spawn(process.execPath,args,{cwd:app,env,windowsHide:true,stdio:['ignore',out.fd,err.fd]});const exited=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal})));await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});await out.close();await err.close();
 const state={pid:process.pid,identity:identity(process.pid),childPid:child.pid,childIdentity:identity(child.pid),instanceId:settings.instanceId,runId,role,action,compileProfile,port,app,sourceFingerprint:prepared.fingerprint,buildSourceFingerprint,logDir};
 if(!state.identity||!state.childIdentity)throw Error('QA_FRONTEND_PROCESS_IDENTITY_FAILED');await fs.writeFile(qa+'/'+statePath,JSON.stringify(state,null,2));
 let stopping=false,timer;const stop=reason=>{if(stopping)return;stopping=true;const now=identity(child.pid);if(now&&now===state.childIdentity){try{execFileSync('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'pipe'});}catch{}}void writeQaArtifact('frontend-'+runId+'-stop.json',JSON.stringify({role,reason,at:new Date().toISOString()})).catch(()=>console.error('QA_STOP_EVIDENCE_WRITE_FAILED'));};
 timer=setInterval(async()=>{try{const resources=await readFrontendResources();await writeQaArtifact('frontend-resources-'+role+'-latest.json',JSON.stringify(resources));const reason=frontendResourceBlock(resources,baseline)||(publicBaseline&&frontendResourceBlock(resources,publicBaseline));if(reason)stop(reason);try{const r=await read('config/frontend-stop-'+runId+'.json');if(r.runId===runId&&r.instanceId===settings.instanceId)stop('USER_REQUEST');}catch(error){if(error.code!=='ENOENT')stop('QA_FRONTEND_STOP_STATE_INVALID');}}catch{stop('QA_RESOURCE_MONITOR_FAILED');}},5000);
 process.once('SIGINT',()=>stop('SIGNAL'));process.once('SIGTERM',()=>stop('SIGNAL'));
 console.log(JSON.stringify({status:'STARTED',role,action,port,pid:process.pid,runId,sourceFingerprint:prepared.fingerprint}));
 const exit=await exited;clearInterval(timer);await writeQaArtifact('frontend-'+runId+'-result.json',JSON.stringify({...state,...exit,status:exit.code===0?'PASS':stopping?'STOPPED':'FAIL',at:new Date().toISOString()}));if(exit.code!==0&&!stopping)process.exitCode=1;
}