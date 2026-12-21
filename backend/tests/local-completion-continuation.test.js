import test from 'node:test';
import assert from 'node:assert/strict';
import {unitTarget} from './fixtures/checkpoint-target.mjs';
import { prepareTeamDatabase } from '../../scripts/prepare-team-database.mjs';
import { inspectLocalDatabasePlan } from '../../scripts/check-local-database-plan.mjs';
import { approvedContinuationSha256,checkpointCContinuationPlan,loadReviewedContinuation,verifyContinuationBaseline,beforeFirstStaffMutationProof,verifyBeforeFirstStaffBaseline } from '../scripts/local-completion-continuation.mjs';
const {sql}=await prepareTeamDatabase('cleanhome_team_local'),schema=inspectLocalDatabasePlan(sql);
const plan=checkpointCContinuationPlan({sourcePins:{},originalJournalSha256:'a'.repeat(64),target:unitTarget}),now=Date.parse('2026-12-21T03:00:00Z');
function fixture(options={}){
 const calls=[];
 const connection={async execute(query){
  calls.push(query);assert.match(query,/^SELECT /);
  if(query.includes('information_schema.TABLES'))return[schema.tableNames.map(name=>({name,engine:'InnoDB'}))];
  if(query.includes('REFERENTIAL_CONSTRAINTS'))return[[{total:76}]];
  if(query.includes('TABLE_CONSTRAINTS'))return[[{total:35,enforced:35}]];
  if(query.startsWith('SELECT COUNT')){const table=query.match(/`([a-z_]+)`$/)[1];return[[{total:(plan.baseline.counts[table]??0)+(options.extra===table?1:0)}]];}
  if(query.includes('FROM bookings WHERE'))return[[{id:'1',customerId:'9001004',branchId:'9001201',status:options.bookingStatus??'PENDING',decisionState:'LEGACY',snapshot:null,requiredCount:null,scheduledAt:new Date(plan.preconditions.scheduledAt)}]];
  if(query.includes('FROM payment_intents WHERE'))return[[{bookingId:'1',customerId:'9001004',status:'UNPAID',method:'CASH',amount:'100000',received:options.received??'0',environment:'QA'}]];
  throw Error('Unexpected continuation read');
 }};return{calls,connection};
}
test('continuation preserves the35-row baseline and the original237-row cap without seed/re-registration',()=>{
 assert.equal(Object.values(plan.baseline.counts).reduce((a,b)=>a+b,0),35);assert.equal(Object.keys(plan.baseline.counts).length,21);
 assert.equal(plan.actions.skipSeed,true);assert.equal(plan.actions.skipRegistrationC01,true);assert.equal(plan.actions.skipBookingC02,true);assert.equal(plan.limits.newFixtureRows,0);assert.equal(plan.limits.maximumTotalRows,237);assert.equal(plan.limits.newGrants,0);
});
test('missing explicit continuation approval fails before reading any runtime/credential path',async()=>{
 await assert.rejects(loadReviewedContinuation({root:'/DO_NOT_READ_UNIT',privateRoot:'/DO_NOT_READ_UNIT',approvedSha256:'wrong'}),{code:'EXPLICIT_CONTINUATION_APPROVAL_REQUIRED'});
});
test('a matching continuation baseline is proved using SELECT-only operations',async()=>{
 const f=fixture();assert.equal((await verifyContinuationBaseline(f.connection,plan,schema,now)).seedWillNotRun,true);assert.ok(f.calls.every(query=>query.startsWith('SELECT')));
});
test('any extra row, changed booking/payment value or expired schedule refuses continuation',async()=>{
 for(const options of[{extra:'assignments'},{bookingStatus:'CONFIRMED'},{received:'1'}]){const f=fixture(options);await assert.rejects(verifyContinuationBaseline(f.connection,plan,schema,now),{code:options.extra?'CONTINUATION_BASELINE_ROWS_DRIFT':'CONTINUATION_BUSINESS_STATE_DRIFT'});}
 const f=fixture();await assert.rejects(verifyContinuationBaseline(f.connection,plan,schema,Date.parse(plan.preconditions.scheduledAt)),{code:'CONTINUATION_BUSINESS_STATE_DRIFT'});
});
function haltedBeforeStaff(){return[
 {state:'CHECKPOINT_C_CONTINUATION_APPROVED_STARTING',approvedSha256:approvedContinuationSha256,seedWillRun:false,target:plan.target},
 ...['C00-login-existing-customer-no-registration','C03-admin-login-branch-team-cash','C04-staff-native-bff-login-ownership'].flatMap((name,i)=>[
  {state:'C_CASE_STARTED',name},
  {state:'C_CASE_ACKNOWLEDGED',name,status:'PASS',rows:i?42:35,result:i===1?{bookingId:'1',cashConfirmations:1}:i===2?{staffA:'1',staffB:'2'}:{}},
 ]),
 {state:'C_CASE_STARTED',name:'C05-staff-team-fsm-and-order-ack'},
 {state:'CHECKPOINT_C_STOPPED_PRESERVE_NO_RETRY',code:'CHECKPOINT_C_OPERATION_FAILED',seedCommitted:true,commitOutcomeUnknown:false},
 {state:'C_OWNED_MYSQL_STOPPED'},
];}
test('journal proof distinguishes an unattempted Staff case from any prior Staff write intent',()=>{
 assert.deepEqual(beforeFirstStaffMutationProof(haltedBeforeStaff(),unitTarget),{assignmentIds:['1','2'],rows:42,staffMutationAttempts:0});
 for(const extra of[{state:'C_BROWSER_TRANSITION_ATTEMPT'},{state:'C_API_ATTEMPT',method:'PATCH',path:'/api/staff/jobs/1/status'}]){
  const events=haltedBeforeStaff();events.splice(-2,0,extra);assert.throws(()=>beforeFirstStaffMutationProof(events,unitTarget),{code:'FIRST_STAFF_WRITE_NOT_PROVEN_UNATTEMPTED'});
 }
 for(const edit of[events=>{events[4].rows=43;},events=>{events.at(-2).commitOutcomeUnknown=true;},events=>{events.pop();}]){const events=haltedBeforeStaff();edit(events);assert.throws(()=>beforeFirstStaffMutationProof(events,unitTarget));}
});
test('the stopped continuation approval cannot authorize another Staff write run',async()=>{
 await assert.rejects(loadReviewedContinuation({root:'/DO_NOT_READ_UNIT',privateRoot:'/DO_NOT_READ_UNIT',approvedSha256:approvedContinuationSha256,beforeFirstStaff:true}),{code:'STAFF_RESUMPTION_REAPPROVAL_REQUIRED'});
});
function staffBaseline(options={}){
 const counts={...plan.baseline.counts,assignments:2,booking_status_history:3,booking_decision_history:1,payment_confirmations:1,payment_audit:2};
 const f=fixture(),execute=f.connection.execute;
 f.connection.execute=async query=>{
  if(query.startsWith('SELECT COUNT(*) AS total FROM `')){f.calls.push(query);const table=query.match(/`([a-z_]+)`$/)[1];return[[{total:(counts[table]??0)+(options.extra===table?1:0)}]];}
  if(query.includes('FROM bookings WHERE')){f.calls.push(query);return[[{customerId:'9001004',status:'CONFIRMED',requiredCount:2,snapshot:{version:'STAFFING_V1',assignmentIds:['1','2'],employeeIds:['9001101','9001102']}}]];}
  if(query.includes('FROM assignments WHERE')){f.calls.push(query);return[[1,2].map(id=>({id:String(id),employeeId:String(9001100+id),status:options.status??'ASSIGNED',checkIn:null,checkOut:null}))];}
  if(query.includes('FROM payment_intents WHERE')){f.calls.push(query);return[[{method:'CASH',status:'PAID',amount:'100000',received:options.received??'100000',environment:'QA'}]];}
  return execute(query);
 };return f;
}
test('post-C04 read-only preflight proves42 rows, two untouched assignments and the QA Cash receipt',async()=>{
 const f=staffBaseline();assert.equal((await verifyBeforeFirstStaffBaseline(f.connection,plan,schema)).rows,42);assert.ok(f.calls.every(query=>query.startsWith('SELECT ')));
 for(const options of[{extra:'booking_status_history'},{status:'ACCEPTED'},{received:'99999'}])await assert.rejects(verifyBeforeFirstStaffBaseline(staffBaseline(options).connection,plan,schema));
});
