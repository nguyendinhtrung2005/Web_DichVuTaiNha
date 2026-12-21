import {createHash} from 'node:crypto';
import {checkpointTarget,sameCheckpointTarget} from './checkpoint-target.mjs';
export const approvedAccessSha256 = '9c21e07ba8f6d63e180d65bd8ecf17e8708d9f5161483272163cc1ddc5eaeae4';
const fail=code=>{throw Object.assign(Error(code),{code});};
const digest=value=>createHash('sha256').update(value).digest('hex');
const serialize=plan=>JSON.stringify(plan,null,2)+'\n';
const safeCode=error=>/^[A-Z][A-Z_0-9]+$/.test(error?.code||'')?error.code:'CHECKPOINT_B_FAILED';
export function beforeFirstDclProof(history, target) {
  if (history.length !== 2 || history[0].state !== 'CHECKPOINT_B_STARTING_EXISTING_OWNED_INSTANCE'
    || history[0].approvedSha256 !== approvedAccessSha256 || JSON.stringify(history[0].target) !== JSON.stringify(target)
    || history[1].state !== 'CHECKPOINT_B_STOPPED_PRESERVE_NO_RETRY' || history[1].code !== 'MYSQL_PID_NOT_OWNED_BY_TASK'
    || !Number.isFinite(Date.parse(history[0].at)) || !Number.isFinite(Date.parse(history[1].at)) || Date.parse(history[1].at) < Date.parse(history[0].at)) fail('CONTINUATION_NOT_PROVEN_BEFORE_FIRST_DCL');
  return { from: Date.parse(history[0].at), to: Date.parse(history[1].at) };
}

export function expectedPrivileges(principal) {
  const result = [];
  for (const [table, grants] of Object.entries(principal.permissions)) for (const grant of grants) {
    const match = /^(SELECT|INSERT|UPDATE|DELETE)(?: \(([^)]+)\))?$/.exec(grant);
    if (!match) fail('INVALID_REVIEWED_PRIVILEGE');
    for (const column of match[2] ? match[2].split(',').map(value => value.trim()) : ['']) result.push(`cleanhome_team_local.${table}:${match[1]}:${column}`);
  }
  return result.sort();
}

export function createAccessPlanExecutor({reviewedPlanSha256,expectedTarget}) {
  const target=Object.freeze(checkpointTarget(expectedTarget));
  if(!/^[a-f0-9]{64}$/.test(reviewedPlanSha256??''))fail('REVIEWED_PLAN_PIN_REQUIRED');
  return async function apply(plan,{approvedSha256,credentials,execute,checkpoint,attestTarget}) {
  if (!sameCheckpointTarget(plan.target,target)||approvedSha256 !== reviewedPlanSha256 || digest(serialize(plan)) !== reviewedPlanSha256 || typeof execute !== 'function' || typeof checkpoint !== 'function'||typeof attestTarget!=='function') fail('EXPLICIT_APPROVAL_OR_PLAN_MISMATCH');
  const reviewed=JSON.parse(serialize(plan));
  if(!sameCheckpointTarget(await attestTarget(),target))fail('LIVE_ACCESS_TARGET_NOT_ATTESTED');
  for (let index = 0; index < reviewed.statements.length; index++) {
    const statement = reviewed.statements[index];
    const values = statement.parameters.map(label => {
      const match = /^NEW_(PORTAL|AUTH|ORDER|STAFF)_SECRET_32_RANDOM_BYTES$/.exec(label);
      const value = match && credentials[match[1].toLowerCase()];
      if (typeof value !== 'string' || value.length < 32) fail('NEW_CREDENTIAL_NOT_READY');
      return value;
    });
    await checkpoint({ state: 'DCL_ATTEMPTING', index: index + 1 });
    try { await execute(statement.sql, values); }
    catch (error) { await checkpoint({ state: 'DCL_STOPPED_PARTIAL_NO_RETRY', index: index + 1, code: safeCode(error), preserveDatadir: true }); fail('DCL_STOPPED_PARTIAL_NO_RETRY'); }
    await checkpoint({ state: 'DCL_ACKNOWLEDGED', index: index + 1 });
  }
}
}
