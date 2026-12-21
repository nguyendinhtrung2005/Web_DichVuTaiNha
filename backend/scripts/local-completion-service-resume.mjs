import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {checkpointCStaffResumePlan,reviewedStaffResumeSha256} from './local-completion-staff-resume.mjs';
import {approvedContinuationSha256,loadContinuationEvidence} from './local-completion-continuation.mjs';
import {createAdminServices} from '../service-service/src/admin-services.js';
import {readPrivateCheckpointEvidence} from './checkpoint-target.mjs';

export const reviewedServiceResumeSha256='471e65d7289d83a0e9abbba1cca7d8a4ae161a7f5c00803d772452a67e0f4c6f';
const fail=code=>{throw Object.assign(Error(code),{code});};
const digest=raw=>createHash('sha256').update(raw).digest('hex');
const marker='FULL_COMPLETION_20261220';
export function checkpointCServiceResumePlan({sourcePins,evidencePins,existingReceipts,target}){
 const previous=checkpointCStaffResumePlan({sourcePins:{},evidencePins:{},target});
 const expected=['account.create:9001005','account.update:9001005','account.disable:9001005','account.create:9001006','account.verify-staff:9001006','service.create:9001403'];
 if(!Array.isArray(existingReceipts)||existingReceipts.length!==6||existingReceipts.some(r=>r.state!=='COMMITTED')||existingReceipts.map(r=>r.action+':'+r.resourceId).sort().join(',')!==expected.sort().join(','))fail('C08_ACKNOWLEDGED_RECEIPTS_REQUIRED');
 const created=existingReceipts.find(r=>r.action==='service.create'&&r.resourceId==='9001403');
 if(!created||!/^[a-f0-9]{64}$/.test(created.result?.version??''))fail('SERVICE_CREATE_RECEIPT_REQUIRED');
 return{
  version:1,status:'REVIEW_REQUIRED_NOT_EXECUTED',predecessorReviewSha256:reviewedStaffResumeSha256,originalFixtureSha256:previous.originalFixtureSha256,target:previous.target,sourcePins,evidencePins,
  baseline:{rows:63,tablesWithRows:28,counts:{...previous.baseline.counts,users:6,employees:3,services:3,booking_status_history:10,product_stock_reservations:1,product_orders:2,product_order_items:1,admin_change_receipts:6},allOtherTables:0,existingReceipts},
  resume:{...previous.resume,skipStaffAndProducts:true,serviceUpdateResume:{crudCustomerId:'9001005',crudStaffId:'9001006',serviceId:'9001403',body:{categoryId:'9001301',name:marker+' CRUD service updated',description:marker,unit:'lan',price:120000,durationMinutes:60,customerConfig:{group:'ve-sinh',cleaningType:'khac',pricingMode:'fixed',minQuantity:1,defaultQuantity:1,baseMinutes:0,quantityLabel:'Lan'},expectedVersion:created.result.version,operationId:'444052b3-c4d8-4b02-a6aa-9edb5627905c',reason:marker+' synthetic local acceptance'}}},
  completedCases:['C01','C02','C03','C04','C05','C06','C07'],completedC08Actions:['create/update/lock Customer9001005','create/verify Staff9001006 employee9001103','create Service9001403'],remainingCases:'C08 service update/status only; C09-C12',
  preconditions:{schema:{tables:50,foreignKeys:76,enforcedChecks:35},privilegesUnchanged:true,bookingStatus:'COMPLETED',assignmentStatuses:['DONE','DONE'],nativeTransitionsAcknowledged:6,productOrders:2,reservedQuantity:2,adminReceipts:6,failedServiceReceiptAbsent:true,servicePrice:110000,serviceActive:true},
  sourceFixes:['Service mutation locks services exclusively and service_categories shared; no GRANT change','Moderation locks immutable reviews shared and its mutable review_moderation projection exclusively; no GRANT change'],
  actions:{skipSeed:true,skipC01ThroughC07:true,skipAcknowledgedC08Actions:true,reuseProtectedIdentitiesKeysAndRuntimeConfig:true,retryOnlyFailedServiceUpdateUsingSameBodyVersionAndOperationId:true,noStaffTransitionOrProductOrderReplay:true},
  limits:previous.limits,recovery:previous.recovery,validUntil:previous.validUntil,
 };
}

export function serviceResumeStopProof(log,diagnostic){
 const events=log.trim().split(/\r?\n/).map(line=>JSON.parse(line)),first=events[0],stop=events.find(e=>e.state==='CHECKPOINT_C_STOPPED_PRESERVE_NO_RETRY');
 const passed=events.filter(e=>e.state==='C_CASE_ACKNOWLEDGED'),last=events.filter(e=>e.state==='C_API_ATTEMPT').at(-1);
 if(first?.state!=='CHECKPOINT_C_STAFF_RESUME_APPROVED_STARTING'||first.approvedSha256!==reviewedStaffResumeSha256||first.seedWillRun!==false||events.at(-1)?.state!=='C_OWNED_MYSQL_STOPPED'
  ||passed.map(e=>e.name).join(',')!=='C00-login-existing-customer-no-registration,C00-restore-existing-role-sessions,C05-staff-team-fsm-and-order-ack,C06-staff-session-restart,C07-product-purchase-reservation-duplicates'||passed.some(e=>e.status!=='PASS')||passed.at(-1).rows!==53
  ||stop?.http?.method!=='PUT'||stop.http.path!=='/api/v1/admin/services/9001403'||stop.http.status!==503||stop.commitOutcomeUnknown!==false
  ||last?.operationId!=='444052b3-c4d8-4b02-a6aa-9edb5627905c'||last.path!==stop.http.path||last.method!=='PUT'
  ||diagnostic?.status!=='SERVICE_LOCK_READONLY_DIAGNOSIS_VERIFIED'||diagnostic.totalRows!==63||diagnostic.tablesWithRows!==28||diagnostic.countsUnchanged!==true||diagnostic.failedReceiptAbsent!==true||diagnostic.ownedMysqlStopped!==true
  ||diagnostic.failedOperationId!==last.operationId||diagnostic.receipts?.length!==6||diagnostic.receipts.some(r=>r.state!=='COMMITTED')||diagnostic.nativeJournal?.length!==6||diagnostic.nativeJournal.some(r=>r.acknowledged!==true))fail('SERVICE_RESUME_STOP_NOT_ATTESTED');
 return{rows:63,failedOperationId:last.operationId,completedStaffTransitions:6};
}

export async function loadReviewedServiceResume({root,privateRoot,approvedSha256}){
 if(approvedSha256!==reviewedServiceResumeSha256)fail('EXPLICIT_NEW_SERVICE_RESUME_APPROVAL_REQUIRED');
 const raw=await readPrivateCheckpointEvidence(path.join(root,'backend/.test-artifacts/full-completion/checkpoint-c-service-resume.review.json'));
 if(digest(raw)!==reviewedServiceResumeSha256)fail('SERVICE_RESUME_PLAN_DRIFT');
 const plan=JSON.parse(raw);
 if(JSON.stringify(checkpointCServiceResumePlan({...plan,existingReceipts:plan.baseline.existingReceipts}),null,2)+'\n'!==raw||Date.now()>=Date.parse(plan.validUntil))fail('SERVICE_RESUME_SCOPE_OR_WINDOW_DRIFT');
 await loadContinuationEvidence({root,privateRoot,approvedSha256:approvedContinuationSha256});
 if(digest(await readPrivateCheckpointEvidence(path.join(root,'backend/.test-artifacts/full-completion/checkpoint-c-staff-resume.review.json')))!==reviewedStaffResumeSha256)fail('SERVICE_RESUME_PREDECESSOR_DRIFT');
 for(const[file,sha]of Object.entries(plan.sourcePins))if(digest(await fs.readFile(path.join(root,file)))!==sha)fail('SERVICE_RESUME_SOURCE_DRIFT');
 const evidence={};for(const[file,sha]of Object.entries(plan.evidencePins)){evidence[file]=await readPrivateCheckpointEvidence(path.join(privateRoot,file));if(digest(evidence[file])!==sha)fail('SERVICE_RESUME_EVIDENCE_DRIFT');}
 serviceResumeStopProof(evidence['checkpoint-c-staff-resume.jsonl'],JSON.parse(evidence['checkpoint-c-service-readonly-v3-result.json']));
 for(const file of['checkpoint-c-service-resume.jsonl','checkpoint-c-result.json','owned-processes-service-resume.json','logs/mysql-process-service-resume.log']){try{await fs.lstat(path.join(privateRoot,file));fail('SERVICE_RESUME_ALREADY_ATTEMPTED_NO_RETRY');}catch(error){if(error.code!=='ENOENT')throw error;}}
 return plan;
}

export async function verifyServiceResumeBaseline(connection,plan,schema){
 const[tables]=await connection.execute('SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE=?',[plan.target.database,'BASE TABLE']);
 const[[fk]]=await connection.execute('SELECT COUNT(*) AS total FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=?',[plan.target.database]);
 const[[checks]]=await connection.execute('SELECT COUNT(*) AS total,SUM(ENFORCED=?) AS enforced FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=? AND CONSTRAINT_TYPE=?',['YES',plan.target.database,'CHECK']);
 if(tables.length!==50||new Set(tables.map(r=>r.name)).size!==50||tables.some(r=>r.engine!=='InnoDB'||!schema.tableNames.includes(r.name))||Number(fk.total)!==76||Number(checks.total)!==35||Number(checks.enforced)!==35)fail('SERVICE_RESUME_SCHEMA_DRIFT');
 for(const table of schema.tableNames){const[[row]]=await connection.execute(`SELECT COUNT(*) AS total FROM \`cleanhome_team_local\`.\`${table}\``);if(Number(row.total)!==(plan.baseline.counts[table]??0))fail('SERVICE_RESUME_ROWS_DRIFT');}
 const[[booking]]=await connection.execute('SELECT customer_id AS customerId,status,required_staff_count AS requiredCount,staffing_snapshot AS snapshot FROM bookings WHERE id=?',['1']);
 const[assignments]=await connection.execute('SELECT id,employee_id AS employeeId,status,check_in_at AS checkIn,check_out_at AS checkOut FROM assignments WHERE booking_id=? ORDER BY id',['1']);
 const[[stock]]=await connection.execute('SELECT quantity,reserved_quantity AS reserved FROM product_inventory WHERE product_id=?',['9001601']);
 const[[payment]]=await connection.execute('SELECT method,status,amount_vnd AS amount,received_vnd AS received,environment FROM payment_intents WHERE id=?',[plan.resume.paymentId]);
 const snapshot=typeof booking?.snapshot==='string'?JSON.parse(booking.snapshot):booking?.snapshot;
 if(String(booking?.customerId)!=='9001004'||booking.status!=='COMPLETED'||Number(booking.requiredCount)!==2||snapshot?.version!=='STAFFING_V1'||snapshot.assignmentIds?.join(',')!=='1,2'||snapshot.employeeIds?.join(',')!=='9001101,9001102'
  ||assignments.length!==2||assignments.some((r,i)=>String(r.id)!==String(i+1)||String(r.employeeId)!==String(9001101+i)||r.status!=='DONE'||!r.checkIn||!r.checkOut)||Number(stock?.quantity)!==20||Number(stock.reserved)!==2
  ||payment?.method!=='CASH'||payment.status!=='PAID'||payment.environment!=='QA'||String(payment.amount)!=='100000'||String(payment.received)!=='100000')fail('SERVICE_RESUME_BUSINESS_DRIFT');
 const[history]=await connection.execute('SELECT note FROM booking_status_history WHERE booking_id=?',['1']);const native=history.flatMap(row=>{try{const m=JSON.parse(row.note);return m.kind==='cleanhome.staff-transition'?[m]:[];}catch{return[];}});
 if(native.length!==6||native.some(m=>m.staffAcknowledged!==true)||native.map(m=>m.operation?.assignmentId+':'+m.operation?.toStatus).sort().join(',')!==['1:ACCEPTED','1:IN_PROGRESS','1:DONE','2:ACCEPTED','2:IN_PROGRESS','2:DONE'].sort().join(','))fail('SERVICE_RESUME_NATIVE_ACK_DRIFT');
 const[orders]=await connection.execute('SELECT id,customer_id AS customerId,status FROM product_orders ORDER BY id');
 const[users]=await connection.execute('SELECT id,role,status FROM users WHERE id IN (?,?) ORDER BY id',['9001005','9001006']);
 if(orders.length!==2||orders.some((r,i)=>String(r.id)!==String(i+1)||String(r.customerId)!=='9001004'||r.status!==['PENDING','FAILED'][i])||users.length!==2||users.some((r,i)=>String(r.id)!==String(9001005+i)||r.role!==['CUSTOMER','EMPLOYEE'][i]||r.status!==['INACTIVE','ACTIVE'][i]))fail('SERVICE_RESUME_EXISTING_ACTORS_OR_ORDERS_DRIFT');
 const[receipts]=await connection.execute('SELECT operation_id AS operationId,resource_kind AS kind,action,resource_id AS resourceId,state,result_json AS result,before_version AS beforeVersion,after_version AS afterVersion FROM admin_change_receipts ORDER BY created_at,operation_id');
 const safe=receipts.map(r=>({...r,result:typeof r.result==='string'?JSON.parse(r.result):r.result}));
 if(JSON.stringify(safe)!==JSON.stringify(plan.baseline.existingReceipts))fail('SERVICE_RESUME_RECEIPT_DRIFT');
 const detail=await createAdminServices(connection).detail('9001403');
 if(detail.version!==plan.resume.serviceUpdateResume.body.expectedVersion||detail.status!=='active'||detail.price!==110000||detail.name!==marker+' CRUD service')fail('SERVICE_RESUME_VERSION_DRIFT');
 return{rows:63,seedWillNotRun:true,completedCasesWillNotReplay:true,failedOperationId:plan.resume.serviceUpdateResume.body.operationId};
}
