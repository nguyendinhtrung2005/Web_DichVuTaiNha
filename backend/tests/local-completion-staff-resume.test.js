import test from 'node:test';
import assert from 'node:assert/strict';
import {unitTarget} from './fixtures/checkpoint-target.mjs';
import { approvedContinuationSha256 } from '../scripts/local-completion-continuation.mjs';
import { checkpointCStaffResumePlan,assertStaffInspectionEvidence,loadReviewedStaffResume } from '../scripts/local-completion-staff-resume.mjs';

test('C05 proposal keeps all42 existing rows within the original237-row budget and skips completed commands',()=>{
  const plan=checkpointCStaffResumePlan({sourcePins:{},evidencePins:{},target:unitTarget});
  assert.equal(Object.values(plan.baseline.counts).reduce((a,b)=>a+b,0),42);assert.equal(Object.keys(plan.baseline.counts).length,24);
  assert.deepEqual(plan.completedCases,['C01','C02','C03','C04']);assert.equal(plan.remainingCases,'C05-C12 only');assert.equal(plan.actions.skipAdminDecisionsStaffingAndCashC03,true);
  assert.equal(plan.limits.maximumTotalRows,237);assert.equal(plan.limits.newFixtureRows,0);assert.equal(plan.limits.newDatabasePrincipals,0);assert.equal(plan.limits.newGrants,0);assert.equal(plan.limits.newSchemaDDL,0);
});
test('the prior C03 approval is refused before reading any private path for the next write run',async()=>{
  await assert.rejects(loadReviewedStaffResume({root:'/DO_NOT_READ_UNIT',privateRoot:'/DO_NOT_READ_UNIT',approvedSha256:approvedContinuationSha256}),{code:'EXPLICIT_NEW_STAFF_RESUME_APPROVAL_REQUIRED'});
});
function inspection(){return{
  log:[{state:'CHECKPOINT_C_STAFF_READONLY_STARTING',businessMutationsAllowed:false},{state:'CHECKPOINT_C_STAFF_READONLY_VERIFIED'},{state:'C_OWNED_MYSQL_STOPPED'}],
  receipt:{state:'CHECKPOINT_C_STAFF_READONLY_VERIFIED',target:unitTarget,finalRows:{total:42},browser:{exceptions:0,consoleErrors:0,externalBlocked:0,businessMutationsBlocked:0,interceptorFailed:false},acceptance:{noStaffMutationSent:true,cases:[{name:'C05-readonly-canonical-staff-detail-and-status',status:'PASS',result:{evidence:['1','2'].map(assignmentId=>({assignmentId,status:'ASSIGNED',allowedStatus:'ACCEPTED',buttonEnabled:true}))}}]}},
};}
const jsonl=log=>log.map(row=>JSON.stringify(row)).join('\n')+'\n';
test('inspection proof rejects a mutation attempt, changed business state or incomplete shutdown',()=>{
  const good=inspection();assert.doesNotThrow(()=>assertStaffInspectionEvidence(jsonl(good.log),good.receipt,unitTarget));
  for(const edit of[
    f=>{f.log.splice(1,0,{state:'C_API_ATTEMPT',method:'PATCH',path:'/api/staff/jobs/1/status'});},
    f=>{f.receipt.finalRows.total=43;},f=>{f.receipt.acceptance.cases[0].result.evidence[0].status='ACCEPTED';},
    f=>{f.log.pop();},f=>{f.receipt.browser.businessMutationsBlocked=1;},
  ]){const f=inspection();edit(f);assert.throws(()=>assertStaffInspectionEvidence(jsonl(f.log),f.receipt,unitTarget));}
});
