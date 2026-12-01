import {writeQaArtifact} from './task-storage.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { isolatedQaTarget } from '../../backend/shared/qa-fixture-target.js';

const root='E:/CleanHome_Unified_QA', sourceRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const require=createRequire(path.join(sourceRoot,'backend/package.json')), mysql=require('mysql2/promise');
const json=async file=>JSON.parse((await fs.readFile(root+'/'+file,'utf8')).replace(/^\uFEFF/,''));
const secret=await json('config/database-secret.json'), settings=await json('config/settings.json');
const canonical=p=>String(p).replaceAll('\\','/').replace(/\/+$/,'').toLowerCase();
let connection;
const fail=code=>{throw Object.assign(new Error(code),{code});};
async function assertInstance(){
  const [rows]=await connection.query('SELECT @@port AS port, @@datadir AS dataDirectory, @@server_uuid AS serverUuid');
  const row=rows[0];
  if(settings.purpose!=='cleanhome-unified-disposable-qa'||settings.instanceId!==secret.instanceId||row.port!==3309||canonical(row.dataDirectory)!==canonical(isolatedQaTarget.dataDirectory))fail('QA_INSTANCE_MISMATCH');
  return row;
}
// This runner accepts the audited source DDL only; never imports dumps or existing databases.
export function splitStatements(input){
  let quote=null,line=false,block=false,current='',result=[];
  for(let i=0;i<input.length;i++){
    const c=input[i],n=input[i+1];
    if(line){if(c==='\n'){line=false;current+='\n';}continue;}
    if(block){if(c==='*'&&n==='/'){block=false;i++;}continue;}
    if(quote){current+=c;if(c==='\\'&&i+1<input.length){current+=input[++i];continue;}if(c===quote){if(n===quote){current+=n;i++;}else quote=null;}continue;}
    if((c==='-'&&n==='-'&&/\s/.test(input[i+2]||''))||c==='#'){line=true;if(c==='-')i++;continue;}
    if(c==='/'&&n==='*'){block=true;i++;continue;}
    if(["'",'"','`'].includes(c)){quote=c;current+=c;continue;}
    if(c===';'){if(current.trim())result.push(current.trim());current='';}else current+=c;
  }
  if(quote||block)fail('QA_SQL_UNTERMINATED');if(current.trim())result.push(current.trim());return result;
}
try{
  connection=await mysql.createConnection({host:'127.0.0.1',port:3309,user:'root',password:secret.rootPassword,connectTimeout:5000,multipleStatements:false});
  const actual=await assertInstance();
  if(process.argv[2]==='stop-mysql'){
    await connection.query('SHUTDOWN');console.log(JSON.stringify({status:'STOPPED',port:3309,instanceId:secret.instanceId}));
  }else{
    const [existing]=await connection.execute('SELECT schema_name FROM information_schema.schemata WHERE schema_name=?',[settings.database]);
    if(existing.length)fail('QA_DATABASE_ALREADY_EXISTS_NO_REIMPORT');
    // Database identifier is fixed by the guard and never accepted from a browser or arbitrary env.
    if(settings.database!==isolatedQaTarget.database)fail('QA_SCHEMA_NAME_MISMATCH');
    await connection.query('CREATE DATABASE `cleanhome_unified_qa_20261123` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    await connection.changeUser({database:settings.database});
    const plan=['databases/schema.sql','databases/migrations/001_users_email.sql','databases/migrations/002_services_product_orders.sql','databases/migrations/003_booking_idempotency.sql','databases/migrations/004_product_checkout_payment.sql','databases/migrations/005_staff_assignment_transition_operations.sql','databases/migrations/006_service_order_auto_assignment.sql'];
    const journal=[];
    await connection.query('CREATE TABLE qa_migration_history (path VARCHAR(255) PRIMARY KEY, sha256 CHAR(64) NOT NULL, statements INT NOT NULL, completed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB');
    for(const file of plan){
      const content=await fs.readFile(path.join(sourceRoot,file),'utf8'), statements=splitStatements(content), hash=createHash('sha256').update(content).digest('hex');let count=0;
      for(const sql of statements){
        if(file==='databases/schema.sql'&&/^CREATE DATABASE IF NOT EXISTS dich_vu_ve_sinh\s/i.test(sql))continue;
        if(file==='databases/schema.sql'&&/^USE dich_vu_ve_sinh$/i.test(sql))continue;
        if(!/^(CREATE TABLE|ALTER TABLE|UPDATE bookings\b)/i.test(sql)||/\b(?:DROP|TRUNCATE|CREATE DATABASE|USE dich_vu_ve_sinh)\b/i.test(sql))fail('QA_SQL_OUTSIDE_MIGRATION_SCOPE');
        await assertInstance();await connection.query(sql);count++;
      }
      await connection.execute('INSERT INTO qa_migration_history(path,sha256,statements) VALUES(?,?,?)',[file,hash,count]);journal.push({path:file,sha256:hash,statements:count,status:'PASS'});
      await fs.writeFile(root+'/reports/migration-progress.json',JSON.stringify(journal,null,2));
    }
    await connection.query("CREATE USER 'cleanhome_qa'@'127.0.0.1' IDENTIFIED BY ?",[secret.appPassword]);
    await connection.query("CREATE USER 'cleanhome_qa'@'localhost' IDENTIFIED BY ?",[secret.appPassword]);
    for(const host of ['127.0.0.1','localhost'])await connection.query('GRANT SELECT,INSERT,UPDATE,DELETE,CREATE TEMPORARY TABLES ON `cleanhome_unified_qa_20261123`.* TO \'cleanhome_qa\'@?', [host]);
    const [tables]=await connection.execute('SELECT table_name AS name FROM information_schema.tables WHERE table_schema=? ORDER BY table_name',[settings.database]);
    const [counts]=await connection.query('SELECT (SELECT COUNT(*) FROM users) AS users,(SELECT COUNT(*) FROM bookings) AS bookings,(SELECT COUNT(*) FROM assignments) AS assignments');
    if(counts[0].users!==0||counts[0].bookings!==0||counts[0].assignments!==0)fail('QA_NEW_SCHEMA_NOT_EMPTY');
    const attestation={version:1,purpose:settings.purpose,host:'127.0.0.1',port:3309,database:settings.database,dataDirectory:actual.dataDirectory,serverUuid:actual.serverUuid,instanceId:secret.instanceId,allowFixtureWrites:true};
    await fs.writeFile(isolatedQaTarget.attestationFile,JSON.stringify(attestation,null,2),{flag:'wx',mode:0o600});
    const report={status:'PASS',database:settings.database,port:3309,tableCount:tables.length,applicationTables:tables.filter(t=>t.name!=='qa_migration_history').length,migrations:journal,automationEnabled:false,counts:counts[0],protectedInstancesContacted:false};
    await writeQaArtifact('database-initialization.json',JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify(report));
  }
}catch(error){
  // Never echo SQL, driver messages, connection options, passwords or tokens.
  console.error(JSON.stringify({status:'BLOCKED',code:typeof error.code==='string'?error.code:'QA_DATABASE_OPERATION_FAILED',database:'cleanhome_unified_qa_20261123',port:3309}));process.exitCode=1;
}finally{if(connection)await connection.end().catch(()=>{});}
