import test from 'node:test';
import assert from 'node:assert/strict';
import {unitTarget} from './fixtures/checkpoint-target.mjs';
import {checkpointCServiceResumePlan,loadReviewedServiceResume,serviceResumeStopProof,verifyServiceResumeBaseline} from '../scripts/local-completion-service-resume.mjs';
import {reviewedStaffResumeSha256} from '../scripts/local-completion-staff-resume.mjs';
import {runCompletionAcceptance} from '../scripts/local-completion-acceptance.mjs';
import {version} from '../shared/admin-write.js';
import {prepareTeamDatabase} from '../../scripts/prepare-team-database.mjs';
import {inspectLocalDatabasePlan} from '../../scripts/check-local-database-plan.mjs';
const marker='FULL_COMPLETION_20261220';
const own={id:'9001403',categoryId:'9001301',name:marker+' CRUD service',description:marker,unit:'lan',price:110000,durationMinutes:60,status:'active',customerConfig:{version:1,group:'ve-sinh',cleaningType:'khac',pricingMode:'fixed',minQuantity:1,defaultQuantity:1,baseMinutes:0,quantityLabel:'Lan'}};
const existingReceipts=['account.create:9001005','account.update:9001005','account.disable:9001005','account.create:9001006','account.verify-staff:9001006','service.create:9001403'].map((tag,i)=>({operationId:'unit-'+i,kind:i===5?'service':'account',action:tag.split(':')[0],resourceId:tag.split(':')[1],state:'COMMITTED',result:{version:i===5?version(own):'a'.repeat(64)},beforeVersion:null,afterVersion:null}));
const plan=checkpointCServiceResumePlan({sourcePins:{},evidencePins:{},existingReceipts,target:unitTarget});
test('C08 recovery preserves63 rows and all acknowledged operations within the original budget',()=>{
 assert.equal(Object.values(plan.baseline.counts).reduce((a,b)=>a+b,0),63);assert.equal(Object.keys(plan.baseline.counts).length,28);assert.equal(plan.limits.maximumTotalRows,237);assert.equal(plan.limits.maximumNonemptyTables,34);
 assert.equal(plan.resume.skipStaffAndProducts,true);assert.equal(plan.resume.serviceUpdateResume.body.operationId,'444052b3-c4d8-4b02-a6aa-9edb5627905c');assert.equal(plan.resume.serviceUpdateResume.body.price,120000);assert.equal(plan.resume.serviceUpdateResume.body.expectedVersion,version(own));
 assert.throws(()=>checkpointCServiceResumePlan({sourcePins:{},evidencePins:{},existingReceipts:existingReceipts.slice(1),target:unitTarget}));
});
test('the previous Staff approval cannot start the C08 write continuation',async()=>{
 await assert.rejects(loadReviewedServiceResume({root:'/DO_NOT_READ_UNIT',privateRoot:'/DO_NOT_READ_UNIT',approvedSha256:reviewedStaffResumeSha256}),{code:'EXPLICIT_NEW_SERVICE_RESUME_APPROVAL_REQUIRED'});
});
test('C08 stop proof refuses unknown outcome, missing ACK or changed diagnostic counts',()=>{
 const log=[{state:'CHECKPOINT_C_STAFF_RESUME_APPROVED_STARTING',approvedSha256:reviewedStaffResumeSha256,seedWillRun:false},...['C00-login-existing-customer-no-registration','C00-restore-existing-role-sessions','C05-staff-team-fsm-and-order-ack','C06-staff-session-restart','C07-product-purchase-reservation-duplicates'].map(name=>({state:'C_CASE_ACKNOWLEDGED',name,status:'PASS',rows:53})),{state:'C_API_ATTEMPT',method:'PUT',path:'/api/v1/admin/services/9001403',operationId:plan.resume.serviceUpdateResume.body.operationId},{state:'CHECKPOINT_C_STOPPED_PRESERVE_NO_RETRY',http:{method:'PUT',path:'/api/v1/admin/services/9001403',status:503},commitOutcomeUnknown:false},{state:'C_OWNED_MYSQL_STOPPED'}];
 const diagnostic={status:'SERVICE_LOCK_READONLY_DIAGNOSIS_VERIFIED',totalRows:63,tablesWithRows:28,countsUnchanged:true,failedReceiptAbsent:true,ownedMysqlStopped:true,failedOperationId:plan.resume.serviceUpdateResume.body.operationId,receipts:existingReceipts,nativeJournal:Array.from({length:6},()=>({acknowledged:true}))};
 const jsonl=rows=>rows.map(row=>JSON.stringify(row)).join('\n');assert.equal(serviceResumeStopProof(jsonl(log),diagnostic).rows,63);
 for(const patch of[{totalRows:64},{failedReceiptAbsent:false},{ownedMysqlStopped:false}])assert.throws(()=>serviceResumeStopProof(jsonl(log),{...diagnostic,...patch}));
 const changed=structuredClone(log);changed.at(-2).commitOutcomeUnknown=true;assert.throws(()=>serviceResumeStopProof(jsonl(changed),diagnostic));
});
test('resumed harness first sends only the old service update, without repeating Staff, purchase or account writes',async()=>{
 const sent=[],recorded=[],accounts=Object.fromEntries(['customer','admin','staffA','staffB'].map(name=>[name,{phone:'UNIT_ONLY',password:'UNIT_ONLY'}]));
 const pages=new Map(),browser={state:{exceptions:0,interceptorFailed:false},async page(name){if(pages.has(name))return pages.get(name);const page={async navigate(){},async until(){},async set(){},async submit(){},async request(method,url,body){
  if(method==='GET')return{status:200,data:{id:name==='customer'?'9001004':'9001001'},body:{session:{user:{id:name==='staffA'?'9001002':'9001003'}}}};
  sent.push({method,url,body});throw Object.assign(Error('FIRST_WRITE_CAPTURED'),{code:'FIRST_WRITE_CAPTURED'});
 }};pages.set(name,page);return page;}};
 await assert.rejects(runCompletionAcceptance({browser,accounts,resume:plan.resume,onCase(){},record:async e=>{recorded.push(e);},healthy(){},checkCaps:async()=>({total:63}),restartStaff:async()=>{throw Error('Must not restart again');},connection:{execute(){throw Error('Must not enter old Staff case');}}}),{code:'FIRST_WRITE_CAPTURED'});
 assert.equal(sent.length,1);assert.equal(sent[0].method,'PUT');assert.equal(sent[0].url,'http://localhost:4000/api/v1/admin/services/9001403');assert.deepEqual(sent[0].body,plan.resume.serviceUpdateResume.body);assert.ok(!recorded.some(e=>e.state==='C_BROWSER_TRANSITION_ATTEMPT'));
});
test('C08 baseline uses only SELECT and rejects changed counts, service version or unfinished assignments',async()=>{
 const{sql}=await prepareTeamDatabase('cleanhome_team_local'),schema=inspectLocalDatabasePlan(sql);
 const fixture=(changed={})=>({async execute(query){assert.match(query,/^SELECT /);
  if(query.includes('information_schema.TABLES'))return[schema.tableNames.map(name=>({name,engine:'InnoDB'}))];
  if(query.includes('REFERENTIAL_CONSTRAINTS'))return[[{total:76}]];
  if(query.includes('TABLE_CONSTRAINTS'))return[[{total:35,enforced:35}]];
  if(query.startsWith('SELECT COUNT')){const table=query.match(/`([a-z_]+)`$/)[1];return[[{total:(plan.baseline.counts[table]??0)+(changed.extra===table?1:0)}]];}
  if(query.includes('FROM bookings WHERE'))return[[{customerId:'9001004',status:'COMPLETED',requiredCount:2,snapshot:{version:'STAFFING_V1',assignmentIds:['1','2'],employeeIds:['9001101','9001102']}}]];
  if(query.includes('FROM assignments WHERE'))return[[1,2].map(id=>({id:String(id),employeeId:String(9001100+id),status:changed.status??'DONE',checkIn:new Date(0),checkOut:new Date(1000)}))];
  if(query.includes('FROM product_inventory WHERE'))return[[{quantity:20,reserved:2}]];
  if(query.includes('FROM payment_intents WHERE'))return[[{method:'CASH',status:'PAID',environment:'QA',amount:'100000',received:'100000'}]];
  if(query.includes('FROM booking_status_history WHERE'))return[[1,2].flatMap(id=>['ACCEPTED','IN_PROGRESS','DONE'].map(toStatus=>({note:JSON.stringify({kind:'cleanhome.staff-transition',staffAcknowledged:true,operation:{assignmentId:String(id),toStatus}})})))];
  if(query.includes('FROM product_orders ORDER'))return[[{id:'1',customerId:'9001004',status:'PENDING'},{id:'2',customerId:'9001004',status:'FAILED'}]];
  if(query.includes('FROM users WHERE'))return[[{id:'9001005',role:'CUSTOMER',status:'INACTIVE'},{id:'9001006',role:'EMPLOYEE',status:'ACTIVE'}]];
  if(query.includes('FROM admin_change_receipts ORDER'))return[existingReceipts];
  if(query.startsWith('SELECT s.id'))return[[{id:own.id,category_id:own.categoryId,name:own.name,description:own.description,unit:own.unit,base_price:changed.price??own.price,duration_minutes:60,is_active:1,customer_config:own.customerConfig,category_name:'Unit category',category_active:1}]];
  throw Error('UNEXPECTED_BASELINE_READ');
 }});
 assert.equal((await verifyServiceResumeBaseline(fixture(),plan,schema)).rows,63);
 for(const changed of[{extra:'reviews'},{price:120000},{status:'IN_PROGRESS'}])await assert.rejects(verifyServiceResumeBaseline(fixture(changed),plan,schema));
});
