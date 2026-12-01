// Creates synthetic fixtures only after exact port/schema/UUID/E-datadir attestation.
import fs from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { createMysqlPool } from '../../backend/shared/mysql-pool.js';
import { hashPassword as legacyHash } from '../../backend/shared/passwords.js';
import { hashPassword as staffHash } from '../../backend/auth-service/src/password.js';
import { createCustomerFixtures, assertFixtureTarget } from '../../backend/scripts/customer-fixtures.js';
import { loadQaEnvironment, qaRoot } from './runtime-config.mjs';
const {env}=await loadQaEnvironment(),pool=createMysqlPool(env);
try{
 await assertFixtureTarget(pool,env);
 try{await fs.access(qaRoot+'/config/accounts.json');throw Object.assign(Error('QA_FIXTURE_ALREADY_EXISTS_NO_RESEED'),{code:'QA_FIXTURE_ALREADY_EXISTS_NO_RESEED'});}catch(error){if(error.code!=='ENOENT')throw error;}
 const fixture=await createCustomerFixtures(pool,{env}),accounts=[];
 for(const [label,role,format] of [['Customer','CUSTOMER','legacy'],['Admin','ADMIN','legacy'],['Staff A','EMPLOYEE','staff'],['Staff B','EMPLOYEE','legacy']]){
  const account=fixture.account(label.replaceAll(' ','-')),password=randomBytes(32).toString('base64url'),hash=await(format==='staff'?staffHash(password):legacyHash(password));
  let userId,employeeId;
  if(label==='Staff A'){
   userId=fixture.employeeUserId;employeeId=fixture.employeeId;
   const [update]=await pool.execute('UPDATE users SET full_name=?,phone=?,email=?,password_hash=? WHERE id=? AND LEFT(full_name,CHAR_LENGTH(?))=?',[account.name,account.phone,account.email,hash,userId,fixture.marker+' ',fixture.marker+' ']);if(update.affectedRows!==1)throw Error('QA_EMPLOYEE_MARKER_MISMATCH');
  }else{
   const [result]=await pool.execute('INSERT INTO users(full_name,phone,email,password_hash,role,status) VALUES(?,?,?,?,?,\'ACTIVE\')',[account.name,account.phone,account.email,hash,role]);userId=await fixture.record('users',result.insertId);
   if(role==='EMPLOYEE'){const [employee]=await pool.execute("INSERT INTO employees(user_id,branch_id,verification_status,status) VALUES(?,?,'VERIFIED','ACTIVE')",[userId,fixture.branchId]);employeeId=await fixture.record('employees',employee.insertId);}
  }
  accounts.push({label,role,userId,employeeId:employeeId||null,phone:account.phone,password,hashFormat:format});
 }
 const report={status:'PASS',synthetic:true,marker:fixture.marker,branchId:fixture.branchId,serviceId:fixture.serviceId,employees:accounts.filter(a=>a.employeeId).map(a=>({label:a.label,id:a.employeeId,userId:a.userId})),accountCount:accounts.length,registryPath:fixture.registryPath};
 await fs.writeFile(qaRoot+'/config/accounts.json',JSON.stringify({warning:'SYNTHETIC QA ONLY. Never share, log or commit.',accounts},null,2),{flag:'wx',mode:0o600});
 await fs.writeFile(qaRoot+'/reports/fixtures.json',JSON.stringify(report,null,2),{flag:'wx'});
 console.log(JSON.stringify(report));
}catch(error){console.error(JSON.stringify({status:'BLOCKED',code:error.code||'QA_FIXTURE_CREATION_FAILED'}));process.exitCode=1;}finally{await pool.end();}
