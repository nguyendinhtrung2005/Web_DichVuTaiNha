import {writeQaArtifact} from './task-storage.mjs';
import fs from 'node:fs/promises';
import { createMysqlPool } from '../../backend/shared/mysql-pool.js';
import { assertFixtureTarget } from '../../backend/scripts/customer-fixtures.js';
import { loadQaEnvironment,qaRoot,readQaJson } from './runtime-config.mjs';
const {env}=await loadQaEnvironment(),pool=createMysqlPool(env),fixture=await readQaJson('reports/fixtures.json');
try{
 await assertFixtureTarget(pool,env);
 const [services]=await pool.execute('SELECT name FROM services WHERE id=?',[fixture.serviceId]),[branches]=await pool.execute('SELECT name FROM branches WHERE id=?',[fixture.branchId]);
 if(!services[0]?.name.startsWith(fixture.marker+' ')||!branches[0]?.name.startsWith(fixture.marker+' '))throw Error('QA_SCENARIO_MARKER_MISMATCH');
 const [mapping]=await pool.execute('SELECT is_active FROM branch_services WHERE branch_id=? AND service_id=?',[fixture.branchId,fixture.serviceId]);
 if(!mapping.length)await pool.execute('INSERT INTO branch_services(branch_id,service_id,is_active) VALUES(?,?,TRUE)',[fixture.branchId,fixture.serviceId]);
 else if(Number(mapping[0].is_active)!==1)throw Error('QA_EXISTING_MAPPING_NOT_CHANGED');
 const [configs]=await pool.execute('SELECT skills_verified FROM service_auto_assignment_config WHERE service_id=?',[fixture.serviceId]);
 if(!configs.length)await pool.execute('INSERT INTO service_auto_assignment_config(service_id,skills_verified) VALUES(?,TRUE)',[fixture.serviceId]);
 else if(Number(configs[0].skills_verified)!==1)throw Error('QA_EXISTING_CONFIG_NOT_CHANGED');
 const startsAt=new Date(Date.now()-60000),endsAt=new Date(Date.now()+7*86400000);
 for(const employee of fixture.employees){
  const [owners]=await pool.execute('SELECT u.full_name FROM employees e JOIN users u ON u.id=e.user_id WHERE e.id=? AND e.branch_id=?',[employee.id,fixture.branchId]);
  if(!owners[0]?.full_name.startsWith(fixture.marker+' '))throw Error('QA_EMPLOYEE_MARKER_MISMATCH');
  const [rows]=await pool.execute("SELECT id FROM employee_availability WHERE employee_id=? AND status='AVAILABLE' AND starts_at<=? AND ends_at>=?",[employee.id,startsAt,new Date(Date.now()+6*86400000)]);
  if(!rows.length)await pool.execute("INSERT INTO employee_availability(employee_id,starts_at,ends_at,status) VALUES(?,?,?,'AVAILABLE')",[employee.id,startsAt,endsAt]);
 }
 const report={status:'PASS',synthetic:true,scope:'Only marker-owned new QA branch/service/employees',skillRequirement:'Explicit synthetic general-service fixture has a verified empty required skill set; not production policy',employees:fixture.employees.map(e=>e.id),automationEnabled:false};
 await writeQaArtifact('scenario-preparation.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(error){console.error(JSON.stringify({status:'BLOCKED',code:error.code||'QA_SCENARIO_PREPARATION_FAILED'}));process.exitCode=1;}finally{await pool.end();}
