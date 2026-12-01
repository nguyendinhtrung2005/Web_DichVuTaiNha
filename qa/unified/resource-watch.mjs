import fs from 'node:fs/promises';
import {readQaTaskSettings,applyQaTaskEnvironment,writeQaArtifact} from './task-storage.mjs';
import os from 'node:os';
import {frontendResourceBlock} from './frontend-config.mjs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const qa='E:/CleanHome_Unified_QA',runtimeRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const require=createRequire(path.join(runtimeRoot,'backend/package.json')),mysql=require('mysql2/promise');
const read=async p=>JSON.parse((await fs.readFile(qa+'/'+p,'utf8')).replace(/^\uFEFF/,''));
const baseline=await read('config/disk-baseline.json'),attestation=await read('config/instance-attestation.json');
await applyQaTaskEnvironment(await readQaTaskSettings());
let checking=false,stopped=false;
async function check(){
 if(checking||stopped)return;checking=true;
 try{
  const c=await fs.statfs('C:/'),e=await fs.statfs('E:/'),state={at:new Date().toISOString(),cFree:c.bavail*c.bsize,eFree:e.bavail*e.bsize,freeMemory:os.freemem(),cDrop:baseline.cFree-c.bavail*c.bsize};
  await fs.writeFile(qa+'/reports/resources-latest.json',JSON.stringify(state,null,2));
  const reason=frontendResourceBlock(state,baseline);
  if(reason){
   stopped=true;await fs.writeFile(qa+'/config/backend-stop-request.json',JSON.stringify({instanceId:attestation.instanceId,reason:'QA_RESOURCE_LIMIT_REACHED'}));
   await writeQaArtifact('resource-stop.json',JSON.stringify({...state,status:'QA_STOPPED',reason},null,2)).catch(()=>console.error('QA_STOP_EVIDENCE_WRITE_FAILED')); // Evidence failure must never prevent owned shutdown.
   const secret=await read('config/database-secret.json');
   const conn=await mysql.createConnection({host:'127.0.0.1',port:3309,user:'root',password:secret.rootPassword,connectTimeout:3000});
   try{const [rows]=await conn.query('SELECT @@port AS port,@@server_uuid AS uuid,@@datadir AS dir');const a=rows[0];if(a.port!==3309||a.uuid!==attestation.serverUuid||a.dir.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()!=='e:/cleanhome_unified_qa/mysql/data')throw Error('QA_STOP_INSTANCE_MISMATCH');await conn.query('SHUTDOWN');}finally{await conn.end().catch(()=>{});}
   clearInterval(timer);console.error('QA_RESOURCE_LIMIT_REACHED: managed QA shutdown requested');
  }
 }catch(error){console.error(JSON.stringify({event:'qa_resource_watch',code:error.code||'QA_WATCH_ERROR'}));if(stopped){clearInterval(timer);process.exitCode=1;}}
 finally{checking=false;}
}
const timer=setInterval(check,5000);await check();
console.log(JSON.stringify({status:'WATCHING',pid:process.pid,instanceId:attestation.instanceId,limitBytes:baseline.maximumCDrop}));
