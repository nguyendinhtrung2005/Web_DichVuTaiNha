import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { approvedContinuationSha256,checkpointCContinuationPlan,loadContinuationEvidence,beforeFirstStaffMutationProof } from './local-completion-continuation.mjs';
import {checkpointTarget,sameCheckpointTarget,readPrivateCheckpointEvidence} from './checkpoint-target.mjs';

export const reviewedStaffResumeSha256='540a34f8080a2ded7c7a8c1a88f44b45fedb930c12f7118ac35beafa1b84140a';
const fail=code=>{throw Object.assign(Error(code),{code});};
const digest=value=>createHash('sha256').update(value).digest('hex');
const events=text=>text.trim().split(/\r?\n/).map(line=>JSON.parse(line));

/** Proposal only: the stopped continuation never authorizes automatic write replay. */
export function checkpointCStaffResumePlan({sourcePins,evidencePins,target}){
  const original=checkpointCContinuationPlan({sourcePins:{},originalJournalSha256:'',target});
  return{
    version:1,status:'REVIEW_REQUIRED_NOT_EXECUTED',predecessorReviewSha256:approvedContinuationSha256,
    originalFixtureSha256:original.originalFixtureSha256,target:original.target,sourcePins,evidencePins,
    baseline:{rows:42,tablesWithRows:24,counts:{...original.baseline.counts,assignments:2,booking_status_history:3,booking_decision_history:1,payment_confirmations:1,payment_audit:2},allOtherTables:0},
    resume:{...original.resume,assignmentIds:['1','2'],skipCompletedAdminAndStaffLogin:true,inspectOnly:false},
    completedCases:['C01','C02','C03','C04'],remainingCases:'C05-C12 only',
    preconditions:{schema:{tables:50,foreignKeys:76,enforcedChecks:35},privilegesUnchanged:true,bookingStatus:'CONFIRMED',requiredStaffCount:2,staffingVersion:'STAFFING_V1',assignmentStatuses:['ASSIGNED','ASSIGNED'],staffMutationAttempts:0,paymentMethod:'CASH',paymentStatus:'PAID',amountVnd:'100000',receivedVnd:'100000',paymentEnvironment:'QA',paymentConfirmations:1},
    correction:'C05 harness now navigates canonical /don/:assignmentId; both real detail/status pages passed read-only inspection with no transition sent.',
    actions:{skipSeed:true,skipRegistrationC01:true,skipBookingC02:true,skipAdminDecisionsStaffingAndCashC03:true,skipOwnershipCaseC04:true,reuseProtectedIdentitiesKeysAndRuntimeConfig:true,loginExistingActorsOnly:true,firstStaffTransitionAfterExplicitReview:true},
    limits:original.limits,
    recovery:'On any error stop writes, preserve datadir, receipts and every journal; no suite replay, automatic mutation retry, reseed, DELETE, DROP or RESET. An uncertain COMMIT is never reported as rolled back.',
    validUntil:original.validUntil,
  };
}

export function assertStaffInspectionEvidence(journal,receipt,expectedTarget){
  const target=checkpointTarget(expectedTarget);
  const log=events(journal),done=log.filter(e=>e.state==='CHECKPOINT_C_STAFF_READONLY_VERIFIED');
  if(log[0]?.state!=='CHECKPOINT_C_STAFF_READONLY_STARTING'||log[0].businessMutationsAllowed!==false||log.at(-1)?.state!=='C_OWNED_MYSQL_STOPPED'||done.length!==1
    ||log.some(e=>['C_BROWSER_TRANSITION_ATTEMPT','CHECKPOINT_C_STOPPED_PRESERVE_NO_RETRY','C_OWNED_APP_STOP_UNCONFIRMED','C_MYSQL_SHUTDOWN_UNCONFIRMED'].includes(e.state)||e.state==='C_API_ATTEMPT'&&e.method!=='GET')
    ||receipt.state!=='CHECKPOINT_C_STAFF_READONLY_VERIFIED'||!sameCheckpointTarget(receipt.target,target)||receipt.finalRows?.total!==42||receipt.acceptance?.noStaffMutationSent!==true
    ||receipt.browser?.exceptions!==0||receipt.browser?.consoleErrors!==0||receipt.browser?.externalBlocked!==0||receipt.browser?.businessMutationsBlocked!==0||receipt.browser?.interceptorFailed!==false)fail('STAFF_READONLY_INSPECTION_NOT_ATTESTED');
  const proof=receipt.acceptance.cases.find(e=>e.name==='C05-readonly-canonical-staff-detail-and-status');
  if(proof?.status!=='PASS'||proof.result?.evidence?.length!==2||proof.result.evidence.some((e,i)=>e.assignmentId!==String(i+1)||e.status!=='ASSIGNED'||e.allowedStatus!=='ACCEPTED'||e.buttonEnabled!==true))fail('STAFF_READONLY_DETAIL_NOT_ATTESTED');
}

export async function loadReviewedStaffResume({root,privateRoot,approvedSha256}){
  if(approvedSha256!==reviewedStaffResumeSha256)fail('EXPLICIT_NEW_STAFF_RESUME_APPROVAL_REQUIRED');
  const raw=await readPrivateCheckpointEvidence(path.join(root,'backend/.test-artifacts/full-completion/checkpoint-c-staff-resume.review.json'));
  if(digest(raw)!==reviewedStaffResumeSha256)fail('STAFF_RESUME_REVIEW_PLAN_DRIFT');
  const plan=JSON.parse(raw);
  if(JSON.stringify(checkpointCStaffResumePlan(plan),null,2)+'\n'!==raw||Date.now()>=Date.parse(plan.validUntil))fail('STAFF_RESUME_SCOPE_OR_WINDOW_DRIFT');
  await loadContinuationEvidence({root,privateRoot,approvedSha256:approvedContinuationSha256});
  for(const[file,sha]of Object.entries(plan.sourcePins))if(digest(await fs.readFile(path.join(root,file)))!==sha)fail('STAFF_RESUME_SOURCE_DRIFT');
  const evidence={};for(const[file,sha]of Object.entries(plan.evidencePins)){evidence[file]=await readPrivateCheckpointEvidence(path.join(privateRoot,file));if(digest(evidence[file])!==sha)fail('STAFF_RESUME_EVIDENCE_DRIFT');}
  beforeFirstStaffMutationProof(events(evidence['checkpoint-c-continuation.jsonl']),plan.target);
  assertStaffInspectionEvidence(evidence['checkpoint-c-staff-readonly.jsonl'],JSON.parse(evidence['checkpoint-c-staff-readonly-result.json']),plan.target);
  for(const file of['checkpoint-c-staff-resume.jsonl','checkpoint-c-result.json','owned-processes-staff-resume.json','logs/mysql-process-staff-resume.log']){
    try{await fs.lstat(path.join(privateRoot,file));fail('STAFF_RESUME_ALREADY_ATTEMPTED_NO_RETRY');}catch(error){if(error.code!=='ENOENT')throw error;}
  }
  return plan;
}
