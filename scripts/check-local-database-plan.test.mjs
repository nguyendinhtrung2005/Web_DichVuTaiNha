import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareTeamDatabase } from './prepare-team-database.mjs';
import { inspectLocalDatabasePlan, executeApprovedPlan } from './check-local-database-plan.mjs';

const { sql } = await prepareTeamDatabase('cleanhome_team_local');

test('offline inspection verifies statement scope, true DDL counts and session-only FK settings', () => {
  const plan = inspectLocalDatabasePlan(sql);
  assert.deepEqual([plan.tables, plan.foreignKeys, plan.checks], [50, 76, 35]);
  assert.deepEqual(plan.sessionForeignKeyChecks, [0, 1]);
  assert.deepEqual(plan.updateTables, ['bookings']);
  assert.equal(plan.databaseConnections, 0); assert.equal(plan.SQLExecuted, 0);
});

test('foreign schemas, broad writes, global settings and unapproved statements are rejected offline', () => {
  for (const changed of [sql.replace('USE `cleanhome_team_local`', 'USE other_database'), sql.replace('CREATE TABLE users', 'CREATE TABLE other_database.users'),
    sql + '\nDROP DATABASE other_database;', sql + '\nGRANT ALL ON *.* TO some_user;', sql + '\nUPDATE users SET role=\'ADMIN\';',
    sql.replace('SET FOREIGN_KEY_CHECKS = 0', 'SET GLOBAL FOREIGN_KEY_CHECKS = 0'), sql + '\n/*! SELECT 1 */;', sql + '\nSELECT \'unterminated']) {
    assert.throws(() => inspectLocalDatabasePlan(changed));
  }
});

test('execution helper cannot write without matching explicit approval and checkpoint callback', async () => {
  let writes = 0;
  await assert.rejects(executeApprovedPlan(sql, { execute: async () => { writes++; } }), { code: 'EXPLICIT_APPROVAL_REQUIRED' });
  assert.equal(writes, 0);
});

test('a mid-DDL failure stops immediately, records partial outcome and never retries/drops/cleans data', async () => {
  const plan = inspectLocalDatabasePlan(sql), calls = [], progress = [];
  await assert.rejects(executeApprovedPlan(sql, { approvedSha256: plan.sqlSha256,
    execute: async statement => { calls.push(statement); if (calls.length === 3) throw new Error('MOCK_DDL_FAILURE'); },
    checkpoint: async entry => { progress.push(entry); },
  }), { code: 'DDL_STOPPED_REVIEW_METADATA_REQUIRED' });
  assert.equal(calls.length, 3);
  assert.ok(calls.every(statement => !/^\s*(DROP|TRUNCATE|DELETE)/i.test(statement)));
  assert.equal(progress.at(-1).state, 'STOPPED_PARTIAL'); assert.equal(progress.at(-1).retryAllowed, false); assert.equal(progress.at(-1).preserveDatadir, true);
  assert.equal(progress.at(-1).completed, 2);
});
