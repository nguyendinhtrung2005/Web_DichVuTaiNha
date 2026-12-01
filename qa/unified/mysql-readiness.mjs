// Existing QA instance only. This readiness path executes SELECT metadata, never DDL or fixture writes.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {readFrontendResources,frontendResourceBlock} from './frontend-config.mjs';
const transient=new Set(['ECONNREFUSED','ETIMEDOUT','PROTOCOL_CONNECTION_LOST','ER_SERVER_SHUTDOWN']);
export async function waitForMysqlReadiness({probe,assertResources=async()=>{},pause=ms=>new Promise(r=>setTimeout(r,ms)),now=Date.now,timeoutMs=20000,intervalMs=250}){
 const deadline=now()+timeoutMs;let attempts=0;
 while(true){
  await assertResources();attempts++;
  try{return{status:'READY',attempts,identity:await probe()}}
  catch(error){if(!transient.has(error?.code))throw error;if(now()>=deadline)throw Object.assign(Error('QA_MYSQL_READINESS_TIMEOUT'),{code:'QA_MYSQL_READINESS_TIMEOUT'});await pause(Math.min(intervalMs,deadline-now()));}
 }
}
export async function verifyExistingQaMysql(){
 const qa='E:/CleanHome_Unified_QA',read=async n=>JSON.parse((await fs.readFile(qa+'/'+n,'utf8')).replace(/^\uFEFF/,''));
 const settings=await read('config/settings.json'),attestation=await read('config/instance-attestation.json'),baseline=await read('config/disk-baseline.json');
 const assertResources=async()=>{const reason=frontendResourceBlock(await readFrontendResources(),baseline);if(reason)throw Object.assign(Error(reason),{code:reason})};
 await assertResources();
 if(settings.purpose!=='cleanhome-unified-disposable-qa'||settings.mysqlPort!==3309||settings.database!=='cleanhome_unified_qa_20261123'||settings.instanceId!==attestation.instanceId||attestation.port!==3309||attestation.dataDirectory.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()!=='e:/cleanhome_unified_qa/mysql/data')throw Error('QA_MYSQL_READINESS_TARGET_REJECTED');
 const prepared=await read('reports/prepared-runtime.json');if(!/^E:\/CleanHome_Unified_QA\/runtime\/[a-f0-9]{16}$/i.test(prepared.runtimeRoot.replaceAll('\\','/')))throw Error('QA_MYSQL_READINESS_RUNTIME_REJECTED');
 const secret=await read('config/database-secret.json');if(secret.instanceId!==settings.instanceId)throw Error('QA_MYSQL_READINESS_CREDENTIAL_SCOPE');
 const mysql=createRequire(path.join(prepared.runtimeRoot,'backend/package.json'))('mysql2/promise');
 return waitForMysqlReadiness({assertResources,probe:async()=>{
  let connection;
  try{
   connection=await mysql.createConnection({host:'127.0.0.1',port:3309,user:secret.appUser,password:secret.appPassword,database:settings.database,connectTimeout:1500,multipleStatements:false});
   const[[row]]=await connection.query('SELECT DATABASE() AS db,@@port AS port,@@server_uuid AS uuid,@@datadir AS datadir');
   if(row.db!==settings.database||String(row.port)!=='3309'||row.uuid!==attestation.serverUuid||row.datadir.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()!=='e:/cleanhome_unified_qa/mysql/data')throw Object.assign(Error('QA_MYSQL_READINESS_IDENTITY_MISMATCH'),{code:'QA_MYSQL_READINESS_IDENTITY_MISMATCH'});
   return{database:row.db,port:3309,serverUuid:row.uuid};
  }finally{await connection?.end().catch(()=>{});}
 }});
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{console.log(JSON.stringify(await verifyExistingQaMysql()))}
 catch(error){const code=String(error.code||error.message||'QA_MYSQL_READINESS_FAILED');console.error(JSON.stringify({status:'NOT_READY',code:/^[A-Z0-9_]+$/.test(code)?code:'QA_MYSQL_READINESS_FAILED',sqlWritesPerformed:false}));process.exitCode=2}
}
