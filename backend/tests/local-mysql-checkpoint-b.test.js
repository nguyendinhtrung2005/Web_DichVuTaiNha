import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {unitTarget} from './fixtures/checkpoint-target.mjs';
import { prepareTeamDatabase } from '../../scripts/prepare-team-database.mjs';
import { inspectLocalDatabasePlan } from '../../scripts/check-local-database-plan.mjs';
import { localAccessPlan } from '../scripts/local-mysql-access-plan.mjs';
import {approvedAccessSha256,createAccessPlanExecutor,expectedPrivileges,beforeFirstDclProof} from '../scripts/checkpoint-access.mjs';

const { sql } = await prepareTeamDatabase('cleanhome_team_local');
const plan = localAccessPlan(inspectLocalDatabasePlan(sql).tableNames,unitTarget);
const unitApproval=createHash('sha256').update(JSON.stringify(plan,null,2)+'\n').digest('hex');
const applyAccessPlanSequentially=createAccessPlanExecutor({reviewedPlanSha256:unitApproval,expectedTarget:unitTarget});
const credentials = Object.fromEntries(['portal', 'auth', 'order', 'staff'].map(role => [role, 'UNIT_ONLY_FAKE_' + role + '_'.repeat(32)]));

test('Checkpoint B refuses a changed plan or missing approval before executing any DCL', async () => {
  let calls = 0;
  const options = { credentials, execute: async () => { calls++; }, checkpoint: async () => {},attestTarget:async()=>unitTarget };
  await assert.rejects(applyAccessPlanSequentially(plan, options), { code: 'EXPLICIT_APPROVAL_OR_PLAN_MISMATCH' });
  await assert.rejects(applyAccessPlanSequentially({ ...plan, statements: [] }, { ...options, approvedSha256: unitApproval }), { code: 'EXPLICIT_APPROVAL_OR_PLAN_MISMATCH' });
  assert.equal(calls, 0);
});

test('unknown DCL result stops immediately and preserves recovery evidence without retry or revoke', async () => {
  const calls = [], evidence = [];
  await assert.rejects(applyAccessPlanSequentially(plan, { approvedSha256: unitApproval, credentials,attestTarget:async()=>unitTarget,
    execute: async (query, values) => { calls.push({ query, values }); if (calls.length === 3) throw Object.assign(Error('UNIT_LOST_ACK'), { code: 'UNIT_LOST_ACK' }); },
    checkpoint: async entry => evidence.push(entry),
  }), { code: 'DCL_STOPPED_PARTIAL_NO_RETRY' });
  assert.equal(calls.length, 3);
  assert.equal(calls[0].values[0], credentials.portal);
  assert.equal(evidence.filter(item => item.state === 'DCL_ACKNOWLEDGED').length, 2);
  assert.equal(evidence.at(-1).preserveDatadir, true);
  assert.ok(calls.every(item => !/DROP|REVOKE|RESET/.test(item.query)));
});

test('Staff privilege comparison expands only its approved update columns', () => {
  const rights = expectedPrivileges(plan.principals.find(item => item.role === 'staff'));
  assert.ok(rights.includes('cleanhome_team_local.assignments:UPDATE:status'));
  assert.ok(rights.includes('cleanhome_team_local.notifications:UPDATE:read_at'));
  assert.ok(!rights.includes('cleanhome_team_local.assignments:UPDATE:'));
  assert.ok(!rights.includes('cleanhome_team_local.bookings:UPDATE:status'));
});

test('continuation is possible only for the exact PID preflight stop with zero prior DCL', () => {
  const history = [
    { state: 'CHECKPOINT_B_STARTING_EXISTING_OWNED_INSTANCE', at: '2026-12-20T15:06:29.624Z', target: plan.target, approvedSha256: approvedAccessSha256 },
    { state: 'CHECKPOINT_B_STOPPED_PRESERVE_NO_RETRY', at: '2026-12-20T15:06:30.452Z', code: 'MYSQL_PID_NOT_OWNED_BY_TASK' },
  ];
  assert.ok(beforeFirstDclProof(history, plan.target).to > beforeFirstDclProof(history, plan.target).from);
  for (const changed of [
    [...history, { state: 'DCL_ATTEMPTING', index: 1 }],
    [history[0], { ...history[1], code: 'DCL_STOPPED_PARTIAL_NO_RETRY' }],
    [{ ...history[0], target: { ...plan.target, port: 3306 } }, history[1]],
    [{ ...history[0], approvedSha256: 'unapproved' }, history[1]],
  ]) assert.throws(() => beforeFirstDclProof(changed, plan.target), { code: 'CONTINUATION_NOT_PROVEN_BEFORE_FIRST_DCL' });
});

test('DCL cannot execute when live host/port/UUID/schema/datadir differs from the pinned target',async()=>{
  let calls=0;
  for(const patch of[{host:'198.51.100.1'},{port:3306},{port:3309},{serverUuid:'00000000-0000-4000-8000-000000000002'},{database:'mysql'},{dataDirectory:unitTarget.dataDirectory.replace('cleanhome-synthetic','other-synthetic')}])await assert.rejects(applyAccessPlanSequentially(plan,{approvedSha256:unitApproval,credentials,execute:async()=>{calls++;},checkpoint:async()=>{},attestTarget:async()=>({...unitTarget,...patch})}));
  assert.equal(calls,0);
});

test('DCL executes its pinned snapshot even when caller mutates the original plan during attestation',async()=>{
 const changed=structuredClone(plan),sent=[];
 await applyAccessPlanSequentially(changed,{approvedSha256:unitApproval,credentials,attestTarget:async()=>{changed.statements[0].sql='DROP DATABASE mysql';return unitTarget;},execute:async sql=>{sent.push(sql);},checkpoint:async()=>{}});
 assert.equal(sent.length,64);assert.ok(sent[0].startsWith('CREATE USER'));assert.ok(sent.every(sql=>!sql.startsWith('DROP')));
});
