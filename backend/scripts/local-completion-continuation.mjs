import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {checkpointTarget,sameCheckpointTarget,readPrivateCheckpointEvidence} from './checkpoint-target.mjs';

export const approvedContinuationSha256 = '6d5cb17e26b23d78cda517e583430eb93510cabdf0fa6d531bfd1a4a5fc529e1';
const fail=code=>{throw Object.assign(Error(code),{code});};
const digest=value=>createHash('sha256').update(value).digest('hex');
export function checkpointCContinuationPlan({sourcePins,originalJournalSha256,target}){
  return{
    version:1,status:'UNAPPROVED_CONTINUATION_ONLY',originalFixtureSha256:'8c2619636115f6560ab6610213f107ae114c0c2c85ea71acaac0691c125ddab8',
    target:checkpointTarget(target),
    originalJournalSha256,sourcePins,
    baseline:{rows:35,tablesWithRows:21,counts:{users:4,branches:1,employees:2,employee_availability:2,service_categories:1,services:2,skills:1,employee_skills:2,bookings:1,booking_items:1,booking_status_history:1,product_categories:1,products:2,product_images:2,product_inventory:2,product_services:2,branch_services:2,service_auto_assignment_config:2,service_required_skills:2,payment_intents:1,payment_audit:1},allOtherTables:0},
    resume:{customerId:'9001004',bookingId:'1',paymentId:'c974798022844d9f8efd464ad87daf28',failedOperationId:'3feffad8-a175-45b7-a837-c7751cfc4b54'},
    preconditions:{bookingStatus:'PENDING',decisionState:'LEGACY',branchId:'9001201',scheduledAt:'2026-12-22T01:00:00.000Z',paymentMethod:'CASH',paymentStatus:'UNPAID',amountVnd:'100000',receivedVnd:'0',paymentEnvironment:'QA',assignments:0,paymentConfirmations:0},
    sourceFix:'SELECT-only branch/config dependencies use FOR SHARE; bookings/assignment/employee locks remain FOR UPDATE; no GRANT change',
    actions:{skipSeed:true,skipRegistrationC01:true,skipBookingC02:true,reuseProtectedIdentitiesKeysAndRuntimeConfig:true,loginExistingCustomerAndAdmin:true,resumeFromCase:'C03',reuseFailedAdminOperationId:true,remainingCases:'C03-C12 from existing acceptance script'},
    limits:{maximumTotalRows:237,maximumNonemptyTables:34,originalPerTableCapsUnchanged:true,newFixtureRows:0,newDatabasePrincipals:0,newGrants:0,newSchemaDDL:0,proposalsApplied:[],externalProviderRequests:0,realMoney:false},
    recovery:'On any unexpected failure stop writes, preserve old/new journals and datadir; no suite replay/reseed/DELETE/DROP/RESET. Read-only diagnosis remains available.',
    validUntil:'2026-12-22T00:00:00.000Z',
  };
}

export function beforeFirstStaffMutationProof(events,expectedTarget){
  const target=checkpointTarget(expectedTarget);
  const first=events[0],passed=events.filter(e=>e.state==='C_CASE_ACKNOWLEDGED'),stops=events.filter(e=>e.state==='CHECKPOINT_C_STOPPED_PRESERVE_NO_RETRY');
  if(first?.state!=='CHECKPOINT_C_CONTINUATION_APPROVED_STARTING'||first.approvedSha256!==approvedContinuationSha256||first.seedWillRun!==false||!sameCheckpointTarget(first.target,target)
    ||passed.length!==3||passed.map(e=>e.name).join(',')!=='C00-login-existing-customer-no-registration,C03-admin-login-branch-team-cash,C04-staff-native-bff-login-ownership'||passed.some(e=>e.status!=='PASS')||passed[1].rows!==42||passed[2].rows!==42
    ||stops.length!==1||stops[0].code!=='CHECKPOINT_C_OPERATION_FAILED'||stops[0].http!==undefined||stops[0].seedCommitted!==true||stops[0].commitOutcomeUnknown!==false||events.at(-1)?.state!=='C_OWNED_MYSQL_STOPPED'
    ||events.filter(e=>e.state==='C_CASE_STARTED').at(-1)?.name!=='C05-staff-team-fsm-and-order-ack'
    ||events.some(e=>e.state==='C_BROWSER_TRANSITION_ATTEMPT'||e.state==='C_API_ATTEMPT'&&e.method!=='GET'&&/^\/api\/staff\//.test(e.path)))fail('FIRST_STAFF_WRITE_NOT_PROVEN_UNATTEMPTED');
  const ids=[passed[2].result?.staffA,passed[2].result?.staffB];
  if(ids.join(',')!=='1,2'||passed[1].result?.bookingId!=='1'||passed[1].result?.cashConfirmations!==1)fail('FIRST_STAFF_BASELINE_NOT_ATTESTED');
  return{assignmentIds:ids,rows:42,staffMutationAttempts:0};
}

export async function loadContinuationEvidence({root,privateRoot,approvedSha256}){
  if(approvedSha256!==approvedContinuationSha256)fail('EXPLICIT_CONTINUATION_APPROVAL_REQUIRED');
  const raw=await readPrivateCheckpointEvidence(path.join(root,'backend/.test-artifacts/full-completion/checkpoint-c-continuation.review.json'));
  if(digest(raw)!==approvedContinuationSha256)fail('CONTINUATION_REVIEW_PLAN_DRIFT');
  const plan=JSON.parse(raw);
  if(JSON.stringify(checkpointCContinuationPlan(plan),null,2)+'\n'!==raw||Date.now()>=Date.parse(plan.validUntil))fail('CONTINUATION_SCOPE_OR_WINDOW_DRIFT');
  for(const [file,sha]of Object.entries(plan.sourcePins))if(digest(await fs.readFile(path.join(root,file)))!==sha)fail('CONTINUATION_SOURCE_FIX_DRIFT');
  const journal=await readPrivateCheckpointEvidence(path.join(privateRoot,'checkpoint-c.jsonl'));
  if(digest(journal)!==plan.originalJournalSha256)fail('CONTINUATION_ORIGINAL_JOURNAL_DRIFT');
  const events=journal.trim().split(/\r?\n/).map(line=>JSON.parse(line)),stopped=events.find(e=>e.state==='CHECKPOINT_C_STOPPED_PRESERVE_NO_RETRY');
  if(events.at(-1)?.state!=='C_OWNED_MYSQL_STOPPED'||stopped?.seedCommitted!==true||stopped?.commitOutcomeUnknown!==false||stopped?.http?.method!=='POST'||stopped?.http?.path!=='/api/v1/admin/orders/1/decisions'||stopped?.http?.status!==503)fail('CONTINUATION_ORIGINAL_STOP_NOT_ATTESTED');
  return plan;
}

export async function loadReviewedContinuation({root,privateRoot,approvedSha256,beforeFirstStaff=false,inspectOnly=false}){
  if(approvedSha256!==approvedContinuationSha256)fail('EXPLICIT_CONTINUATION_APPROVAL_REQUIRED');
  if(beforeFirstStaff&&!inspectOnly)fail('STAFF_RESUMPTION_REAPPROVAL_REQUIRED');
  const plan=await loadContinuationEvidence({root,privateRoot,approvedSha256});
  let progress;
  if(beforeFirstStaff)progress=beforeFirstStaffMutationProof((await readPrivateCheckpointEvidence(path.join(privateRoot,'checkpoint-c-continuation.jsonl'))).trim().split(/\r?\n/).map(line=>JSON.parse(line)),plan.target);
  const prefix=inspectOnly?'staff-readonly':'staff-first';
  const absent=beforeFirstStaff?['checkpoint-c-result.json','checkpoint-c-'+prefix+'.jsonl','owned-processes-'+prefix+'.json',...(!inspectOnly?['logs/mysql-process-staff-first.log']:[])]:['checkpoint-c-continuation.jsonl','checkpoint-c-result.json','owned-processes-continuation.json'];
  for(const name of absent){
    try{await fs.lstat(path.join(privateRoot,name));fail('CONTINUATION_ALREADY_ATTEMPTED_NO_RETRY');}catch(e){if(e.code!=='ENOENT')throw e;}
  }
  return progress?{...plan,resume:{...plan.resume,assignmentIds:progress.assignmentIds,skipCompletedAdminAndStaffLogin:true,inspectOnly},progress}:plan;
}

export async function verifyBeforeFirstStaffBaseline(connection,plan,schema){
  const counts={...plan.baseline.counts,assignments:2,booking_status_history:3,booking_decision_history:1,payment_confirmations:1,payment_audit:2};
  const [tables]=await connection.execute('SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE=?',[plan.target.database,'BASE TABLE']);
  const [[fk]]=await connection.execute('SELECT COUNT(*) AS total FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=?',[plan.target.database]);
  const [[checks]]=await connection.execute('SELECT COUNT(*) AS total,SUM(ENFORCED=?) AS enforced FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=? AND CONSTRAINT_TYPE=?',['YES',plan.target.database,'CHECK']);
  if(tables.length!==50||new Set(tables.map(r=>r.name)).size!==50||tables.some(r=>r.engine!=='InnoDB'||!schema.tableNames.includes(r.name))||Number(fk.total)!==76||Number(checks.total)!==35||Number(checks.enforced)!==35)fail('FIRST_STAFF_SCHEMA_DRIFT');
  for(const table of schema.tableNames){const[[row]]=await connection.execute(`SELECT COUNT(*) AS total FROM \`cleanhome_team_local\`.\`${table}\``);if(Number(row.total)!==(counts[table]??0))fail('FIRST_STAFF_BASELINE_ROWS_DRIFT');}
  const [[booking]]=await connection.execute('SELECT customer_id AS customerId,status,required_staff_count AS requiredCount,staffing_snapshot AS snapshot FROM bookings WHERE id=?',[plan.resume.bookingId]);
  const [assignments]=await connection.execute('SELECT id,employee_id AS employeeId,status,check_in_at AS checkIn,check_out_at AS checkOut FROM assignments WHERE booking_id=? ORDER BY id',[plan.resume.bookingId]);
  const [[payment]]=await connection.execute('SELECT method,status,amount_vnd AS amount,received_vnd AS received,environment FROM payment_intents WHERE id=?',[plan.resume.paymentId]);
  const snapshot=typeof booking?.snapshot==='string'?JSON.parse(booking.snapshot):booking?.snapshot;
  if(String(booking?.customerId)!=='9001004'||booking?.status!=='CONFIRMED'||Number(booking?.requiredCount)!==2||snapshot?.version!=='STAFFING_V1'||snapshot.assignmentIds?.join(',')!=='1,2'||snapshot.employeeIds?.join(',')!=='9001101,9001102'
    ||assignments.length!==2||assignments.some((r,i)=>String(r.id)!==String(i+1)||String(r.employeeId)!==String(9001101+i)||r.status!=='ASSIGNED'||r.checkIn!==null||r.checkOut!==null)
    ||payment?.method!=='CASH'||payment.status!=='PAID'||String(payment.amount)!=='100000'||String(payment.received)!=='100000'||payment.environment!=='QA')fail('FIRST_STAFF_BUSINESS_STATE_DRIFT');
  return{rows:42,staffMutationAttempts:0,seedWillNotRun:true};
}

export async function verifyContinuationBaseline(connection,plan,schema,now=Date.now()){
  const [tables]=await connection.execute('SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE=?',[plan.target.database,'BASE TABLE']);
  const [[fk]]=await connection.execute('SELECT COUNT(*) AS total FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=?',[plan.target.database]);
  const [[checks]]=await connection.execute('SELECT COUNT(*) AS total,SUM(ENFORCED=?) AS enforced FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=? AND CONSTRAINT_TYPE=?',['YES',plan.target.database,'CHECK']);
  if(tables.length!==50||new Set(tables.map(row=>row.name)).size!==50||tables.some(row=>row.engine!=='InnoDB'||!schema.tableNames.includes(row.name))||Number(fk.total)!==76||Number(checks.total)!==35||Number(checks.enforced)!==35)fail('CONTINUATION_SCHEMA_DRIFT');
  for(const table of schema.tableNames){const[[row]]=await connection.execute(`SELECT COUNT(*) AS total FROM \`cleanhome_team_local\`.\`${table}\``);if(Number(row.total)!==(plan.baseline.counts[table]??0))fail('CONTINUATION_BASELINE_ROWS_DRIFT');}
  const [[booking]]=await connection.execute('SELECT id,customer_id AS customerId,branch_id AS branchId,status,decision_state AS decisionState,staffing_snapshot AS snapshot,required_staff_count AS requiredCount,scheduled_start AS scheduledAt FROM bookings WHERE id=?',[plan.resume.bookingId]);
  const [[payment]]=await connection.execute('SELECT id,booking_id AS bookingId,customer_id AS customerId,status,method,amount_vnd AS amount,received_vnd AS received,environment FROM payment_intents WHERE id=?',[plan.resume.paymentId]);
  if(!booking||String(booking.customerId)!==plan.resume.customerId||String(booking.branchId)!==plan.preconditions.branchId||booking.status!=='PENDING'||booking.decisionState!=='LEGACY'||booking.snapshot!==null||booking.requiredCount!==null||new Date(booking.scheduledAt).toISOString()!==plan.preconditions.scheduledAt||Date.parse(plan.preconditions.scheduledAt)<=now
    ||!payment||String(payment.bookingId)!==plan.resume.bookingId||String(payment.customerId)!==plan.resume.customerId||payment.status!=='UNPAID'||payment.method!=='CASH'||String(payment.amount)!=='100000'||String(payment.received)!=='0'||payment.environment!=='QA')fail('CONTINUATION_BUSINESS_STATE_DRIFT');
  return{rows:35,bookingId:plan.resume.bookingId,paymentId:plan.resume.paymentId,seedWillNotRun:true};
}
