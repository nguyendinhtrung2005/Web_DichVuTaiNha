// Planner/component tests only: SQL doubles, no real MySQL and no native Order/ACK changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createStaffingPlanner} from '../order-service/src/staffing-planner.js';
const valid=()=>({requiredStaffCount:2,employeeIds:['12','11'],operationId:'15e29582-0dd4-48cd-90ae-000000000001',reason:'Synthetic explicit plan'});
function fixture(options={}){
 const log=[];let writes=0;
 const connection={async query(sql){log.push({sql});return [[]];},async execute(sql,values){
  log.push({sql,values});
  if(options.readOnlyDependencies&&/FROM (?:branches|service_auto_assignment_config)\b/.test(sql)&&/FOR UPDATE/.test(sql))throw Object.assign(Error('Synthetic missing write privilege on dependency'),{code:'ER_TABLEACCESS_DENIED_ERROR'});
  if(sql.includes('information_schema.columns'))return [[{name:'required_staff_count'},{name:'staffing_snapshot'}]];
  if(sql.includes('information_schema.tables'))return [[{name:'branch_services'},{name:'service_auto_assignment_config'},{name:'service_required_skills'}]];
  if(sql==='SELECT * FROM bookings WHERE id=? FOR UPDATE')return [[{id:'1',status:'PENDING',branch_id:'5',scheduled_start:new Date(Date.now()+2*86400000),scheduled_end:new Date(Date.now()+2*86400000+3600000),staffing_snapshot:null,...options.booking}]];
  if(sql==='SELECT id FROM assignments WHERE booking_id=?')return [options.existingAssignments||[]];
  if(sql.startsWith('SELECT DISTINCT service_id'))return [[{serviceId:'9'}]];
  if(sql.startsWith('SELECT b.id FROM branches'))return [[{id:'5'}]];
  if(sql.startsWith('SELECT skills_verified'))return [[{skills_verified:1}]];
  if(sql.startsWith('SELECT e.id FROM employees'))return [[{id:values[0]}]];
  if(sql.startsWith('SELECT r.skill_id'))return [[]];
  if(sql.startsWith('SELECT id FROM employee_availability'))return [[{id:'50'}]];
  if(sql.startsWith('SELECT a.id FROM assignments'))return [options.overlap?[{id:'99'}]:[]];
  if(sql.startsWith('INSERT INTO assignments')){writes++;if(options.failSecond&&writes===2)throw Error('Synthetic insertion failure');return [{insertId:String(20+writes),affectedRows:1}];}
  if(sql.startsWith('UPDATE bookings')||sql.startsWith('INSERT INTO booking_status_history'))return [{affectedRows:1}];
  throw Error('Unexpected planner SQL');
 },async beginTransaction(){log.push({sql:'BEGIN'});},async commit(){log.push({sql:'COMMIT'});},async rollback(){log.push({sql:'ROLLBACK'});if(options.rollbackFails)throw Error('Synthetic rollback failure');},release(){log.push({sql:'RELEASE'});},destroy(){log.push({sql:'DESTROY'});}};
 const pool={async getConnection(){log.push({sql:'CHECKOUT'});return connection;}};
 return {log,planner:createStaffingPlanner(pool)};
}
test('planner validates duplicate/count/id input before acquiring a SQL connection',async()=>{
 for(const change of [{employeeIds:['11','11']},{requiredStaffCount:1},{requiredStaffCount:0},{employeeIds:['0','12']},{operationId:'bad'}]){const f=fixture();await assert.rejects(f.planner.put('1','7',{...valid(),...change}),{status:400});assert.equal(f.log.length,0);}
});
test('planner atomically creates exactly two unique assignments, locks employees in stable order and freezes the explicit snapshot',async()=>{
 const f=fixture(),result=await f.planner.put('1','7',valid());
 assert.equal(result.requiredStaffCount,2);assert.deepEqual(result.snapshot.employeeIds,['11','12']);assert.deepEqual(result.snapshot.assignmentIds,['21','22']);
 assert.equal(f.log.filter(c=>c.sql==='COMMIT').length,1);assert.equal(f.log.filter(c=>c.sql.startsWith('INSERT INTO assignments')).length,2);
 assert.deepEqual(f.log.filter(c=>c.sql.startsWith('SELECT e.id FROM employees')).map(c=>c.values[0]),['11','12']);
 assert.equal(f.log.some(c=>/UPDATE assignments|DELETE|ALTER|DROP/.test(c.sql)),false);
});
test('planner never overwrites an existing assignment or accepts an employee schedule overlap',async()=>{
 for(const option of [{existingAssignments:[{id:'8'}]},{overlap:true}]){const f=fixture(option);await assert.rejects(f.planner.put('1','7',valid()),e=>['STAFFING_PLAN_FROZEN','SCHEDULE_CONFLICT'].includes(e.code));assert.equal(f.log.some(c=>c.sql.startsWith('INSERT INTO assignments')),false);assert.equal(f.log.some(c=>c.sql==='ROLLBACK'),true);}
});

test('planner works with SELECT-only reference tables while keeping exclusive booking/employee locks',async()=>{
 const f=fixture({readOnlyDependencies:true}),result=await f.planner.put('1','7',valid());
 assert.equal(result.requiredStaffCount,2);
 const referenceReads=f.log.filter(c=>/FROM (?:branches|service_auto_assignment_config)\b/.test(c.sql));
 assert.equal(referenceReads.length,2);assert.ok(referenceReads.every(c=>c.sql.endsWith('FOR SHARE')));
 assert.ok(f.log.some(c=>c.sql==='SELECT * FROM bookings WHERE id=? FOR UPDATE'));
 assert.equal(f.log.filter(c=>c.sql.startsWith('SELECT e.id FROM employees')&&c.sql.endsWith('FOR UPDATE')).length,2);
});
test('planner rolls back a failed second assignment and discards a connection whose rollback failed',async()=>{
 for(const rollbackFails of [false,true]){const f=fixture({failSecond:true,rollbackFails});await assert.rejects(f.planner.put('1','7',valid()));assert.equal(f.log.some(c=>c.sql==='COMMIT'),false);assert.equal(f.log.some(c=>c.sql==='ROLLBACK'),true);assert.equal(f.log.some(c=>c.sql==='DESTROY'),rollbackFails);assert.equal(f.log.some(c=>c.sql==='RELEASE'),!rollbackFails);}
});
test('a frozen plan rejects a different operation before any assignment write',async()=>{
 const f=fixture({booking:{staffing_snapshot:JSON.stringify({planId:'15e29582-0dd4-48cd-90ae-000000000099'})}});await assert.rejects(f.planner.put('1','7',valid()),{code:'STAFFING_PLAN_FROZEN'});assert.equal(f.log.some(c=>c.sql.startsWith('INSERT')),false);
});

test('missing staffing or verified service schema fails503 before starting a transaction or writing assignments',async()=>{
 let released=false,began=false;
 const connection={async execute(sql){if(sql.includes('information_schema.columns'))return [[]];if(sql.includes('information_schema.tables'))return [[]];throw Error('Unexpected data query');},async beginTransaction(){began=true;},release(){released=true;}};
 const planner=createStaffingPlanner({async getConnection(){return connection;}});
 await assert.rejects(planner.put('1','7',valid()),{status:503,code:'STAFFING_SCHEMA_NOT_READY'});assert.equal(began,false);assert.equal(released,true);
});
