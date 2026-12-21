import { createHash } from 'node:crypto';
import { inspectLocalDatabasePlan } from '../../scripts/check-local-database-plan.mjs';
import { inspectLocalCompletionFixturePlan } from './local-completion-fixture-plan.mjs';
import { isSupportedPasswordHash } from '../auth-service/src/password.js';
import {checkpointTarget,sameCheckpointTarget} from './checkpoint-target.mjs';

export const approvedFixtureSha256 = '8c2619636115f6560ab6610213f107ae114c0c2c85ea71acaac0691c125ddab8';
const schemaSha256 = 'd57d05f557bffd46db8ce85a25599cfa3a67e69154f490d13b36c2136967e234';
const fail = code => { throw Object.assign(Error(code), { code }); };
const samePath = (a,b) => typeof a === 'string' && a.replaceAll('\\','/').replace(/\/$/,'').toLowerCase() === b.replaceAll('\\','/').replace(/\/$/,'').toLowerCase();

/** No CLI, process startup, credential generation or automatic invocation.
 * The operator must attest process ownership, private candidate persistence and A/B
 * receipts first. This helper rechecks the actual connection before its first DML.
 */
export function createFixtureSeedExecutor({reviewedPlanSha256,expectedTarget}){
  const target=Object.freeze(checkpointTarget(expectedTarget));
  if(!/^[a-f0-9]{64}$/.test(reviewedPlanSha256??''))fail('REVIEWED_PLAN_PIN_REQUIRED');
  return async function apply({ planText, schemaSql, approvedSha256, hashes, connection, checkpoint, attestation, now = Date.now() } = {}) {
  if (approvedSha256 !== reviewedPlanSha256 || typeof planText !== 'string'
    || createHash('sha256').update(planText).digest('hex') !== reviewedPlanSha256) fail('EXPLICIT_CHECKPOINT_C_APPROVAL_REQUIRED');
  const plan = JSON.parse(planText), schema = inspectLocalDatabasePlan(schemaSql);
  inspectLocalCompletionFixturePlan(plan, schemaSql, now);
  if(!sameCheckpointTarget(plan.target,target))fail('SEED_TARGET_NOT_ATTESTED');
  if (schema.sqlSha256 !== schemaSha256) fail('CHECKPOINT_A_SQL_DRIFT');
  if (typeof checkpoint !== 'function' || !attestation?.ownedProcess || !attestation.candidatesPersistedDpapi
    || !attestation.privateAclVerified || !attestation.exclusiveJournalCreated || !attestation.checkpointBVerified) fail('SEED_OPERATOR_PREFLIGHT_REQUIRED');
  for (const account of ['admin','staffA','staffB']) if (!isSupportedPasswordHash(hashes?.[account]) || !hashes[account].startsWith('$scrypt$v=1$N=131072,r=8,p=1$')) fail('SEED_SUPPORTED_HASH_REQUIRED');
  if (new Set(['admin','staffA','staffB'].map(account=>hashes[account])).size !== 3) fail('SEED_SUPPORTED_HASH_REQUIRED');
  const expected = new Map(plan.seed.statements.map(item => [item.table,item.rows]));
  const readCounts = async seeded => {
    for (const table of schema.tableNames) {
      const [[row]] = await connection.execute(`SELECT COUNT(*) AS total FROM \`cleanhome_team_local\`.\`${table}\``);
      if (Number(row.total) !== (seeded ? expected.get(table) ?? 0 : 0)) fail(seeded ? 'SEED_EXACT_ROWS_NOT_PROVEN' : 'EXISTING_DATA_STOP_NO_SEED');
    }
  };
  const endpoint=connection.config??connection.connection?.config;
  if(endpoint?.host!==target.host||Number(endpoint.port)!==target.port||endpoint.database!==target.database)fail('SEED_TARGET_NOT_ATTESTED');
  const [[identity]] = await connection.execute('SELECT @@port AS port,@@server_uuid AS serverUuid,@@datadir AS dataDirectory,DATABASE() AS databaseName,@@foreign_key_checks AS fkChecks');
  if (Number(identity.port) !== 3310 || identity.serverUuid !== plan.target.serverUuid || !samePath(identity.dataDirectory,plan.target.dataDirectory)
    || identity.databaseName !== plan.target.database || Number(identity.fkChecks) !== 1) fail('SEED_TARGET_NOT_ATTESTED');
  const [tables] = await connection.execute('SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE=?', [plan.target.database,'BASE TABLE']);
  const [[foreignKeys]] = await connection.execute('SELECT COUNT(*) AS total FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=?', [plan.target.database]);
  const [[checks]] = await connection.execute('SELECT COUNT(*) AS total,SUM(ENFORCED=?) AS enforced FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=? AND CONSTRAINT_TYPE=?', ['YES',plan.target.database,'CHECK']);
  if (tables.length !== 50 || new Set(tables.map(item=>item.name)).size !== 50 || tables.some(item=>item.engine !== 'InnoDB' || !schema.tableNames.includes(item.name))
    || Number(foreignKeys.total) !== 76 || Number(checks.total) !== 35 || Number(checks.enforced) !== 35) fail('SEED_SCHEMA_DRIFT');
  await readCounts(false);
  await checkpoint({ state:'SEED_PREFLIGHT_VERIFIED',sqlStatements:16,rows:29 });
  let beginSent=false,began=false,commitSent=false,commitAck=false;
  const discard = () => { try { connection.destroy(); } catch { /* The outcome is already unknown; never release or retry. */ } };
  const evidence = async entry => { try { await checkpoint(entry); } catch { /* Preserve the known database outcome even if journal storage failed. */ } };
  try {
    beginSent=true;await connection.beginTransaction();began=true;
    for (let index=0;index<plan.seed.statements.length;index++) {
      const item=plan.seed.statements[index],parameters=item.parameters.map(value=>value && typeof value === 'object' ? hashes[value.account] : value);
      const [result]=await connection.execute(item.sql,parameters);
      if (Number(result.affectedRows) !== item.rows) fail('SEED_AFFECTED_ROWS_NOT_PROVEN');
      await checkpoint({ state:'SEED_INSERT_ACKNOWLEDGED',index:index+1,table:item.table,rows:item.rows });
    }
    await readCounts(true);
    await checkpoint({ state:'SEED_COMMIT_ATTEMPTING',rows:29 });
    commitSent=true;await connection.commit();commitAck=true;began=false;
    await checkpoint({ state:'SEED_COMMIT_ACKNOWLEDGED',rows:29 });
    await readCounts(true);
    await checkpoint({ state:'SEED_VERIFIED',rows:29,tables:16 });
    return { state:'SEED_VERIFIED',database:plan.target.database,rows:29,tables:16,commitAcknowledged:true };
  } catch {
    if (commitAck) { await evidence({state:'SEED_COMMITTED_VERIFICATION_UNAVAILABLE',commitAcknowledged:true,preserveData:true});fail('SEED_COMMITTED_VERIFICATION_UNAVAILABLE'); }
    if (commitSent) { discard();await evidence({state:'SEED_COMMIT_OUTCOME_UNKNOWN',preserveData:true,noRetry:true});fail('SEED_COMMIT_OUTCOME_UNKNOWN'); }
    if (began) {
      try { await connection.rollback(); }
      catch { discard();await evidence({state:'SEED_ROLLBACK_UNCONFIRMED',preserveData:true,noRetry:true});fail('SEED_ROLLBACK_UNCONFIRMED'); }
      await evidence({state:'SEED_ROLLBACK_ACKNOWLEDGED',noRetry:true});fail('SEED_FAILED_ROLLBACK_ACKNOWLEDGED');
    }
    if (beginSent) { discard();await evidence({state:'SEED_BEGIN_OUTCOME_UNKNOWN',noRetry:true});fail('SEED_BEGIN_OUTCOME_UNKNOWN'); }
    fail('SEED_STOPPED_BEFORE_TRANSACTION');
  }
}
}

// Historical approval remains immutable; callers cannot replace its pin per request.
// A separate reviewed execution context is required after source/target changes.
export async function applyReviewedFixtureSeed(input={}){
  if(input.approvedSha256!==approvedFixtureSha256||typeof input.planText!=='string'||createHash('sha256').update(input.planText).digest('hex')!==approvedFixtureSha256)fail('EXPLICIT_CHECKPOINT_C_APPROVAL_REQUIRED');
  const expectedTarget=checkpointTarget(JSON.parse(input.planText).target);
  return createFixtureSeedExecutor({reviewedPlanSha256:approvedFixtureSha256,expectedTarget})(input);
}
