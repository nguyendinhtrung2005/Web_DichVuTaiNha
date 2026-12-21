import test from 'node:test';
import assert from 'node:assert/strict';
import { createRepository } from '../order-service/src/repository.portal.js';

test('Admin set-branch can read SELECT-only dependencies and retains exclusive aggregate locks',async()=>{
 const calls=[];
 const execute=async(sql,values=[])=>{
  calls.push(sql);
  if(sql.includes('information_schema.tables'))return[[{present:5}]];
  if(sql.includes('information_schema.columns'))return[[{present:values.length?values.length-1:4}]];
  if(sql.includes('SELECT bookings.*'))return[[{id:'1',status:'PENDING',decision_state:'LEGACY',branch_id:'5',scheduled_start:new Date(Date.now()+86400000),scheduled_end:new Date(Date.now()+86400000+3600000),duration_minutes:60,staffing_snapshot:null,required_staff_count:null}]];
  if(sql.startsWith('SELECT note FROM booking_status_history'))return[[]];
  if(sql.startsWith('SELECT service_id FROM booking_items'))return[[{service_id:'9'}]];
  if(sql.includes('FROM assignments'))return[[]];
  if(sql.includes('FROM branches')){if(!sql.trim().endsWith('FOR SHARE'))throw Object.assign(Error('Synthetic SELECT-only reference privilege'),{code:'ER_TABLEACCESS_DENIED_ERROR'});return[[{id:'5'}]];}
  if(/^(UPDATE|INSERT|DELETE)/.test(sql.trim()))throw Object.assign(Error('Unit stops before a data change'),{code:'UNIT_STOP_BEFORE_DML'});
  throw Error('Unexpected read query');
 };
 const connection={execute,async beginTransaction(){calls.push('BEGIN');},async rollback(){calls.push('ROLLBACK');},release(){calls.push('RELEASE');}};
 const repo=createRepository({execute,async getConnection(){return connection;}});
 await assert.rejects(repo.mutateAdmin('1','7',{action:'set-branch',branchId:'5',reason:'Synthetic reference validation',operationId:'15e29582-0dd4-48cd-90ae-000000000001',expectedStatus:'pending'}),{code:'UNIT_STOP_BEFORE_DML'});
 assert.ok(calls.some(sql=>sql.includes('SELECT bookings.*')&&sql.endsWith('FOR UPDATE')));
 assert.ok(calls.some(sql=>sql.includes('FROM assignments')&&sql.trim().endsWith('FOR UPDATE')));
 assert.ok(calls.some(sql=>sql.includes('FROM branches')&&sql.trim().endsWith('FOR SHARE')));
 assert.equal(calls.filter(sql=>sql==='ROLLBACK').length,1);assert.equal(calls.at(-1),'RELEASE');
});
