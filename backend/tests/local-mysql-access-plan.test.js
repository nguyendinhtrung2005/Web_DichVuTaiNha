import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareTeamDatabase } from '../../scripts/prepare-team-database.mjs';
import { inspectLocalDatabasePlan } from '../../scripts/check-local-database-plan.mjs';
import { localAccessPlan } from '../scripts/local-mysql-access-plan.mjs';
import {unitTarget} from './fixtures/checkpoint-target.mjs';

const { sql } = await prepareTeamDatabase('cleanhome_team_local');
const plan = localAccessPlan(inspectLocalDatabasePlan(sql).tableNames,unitTarget);

test('local runtime access is loopback-only, schema-specific and has no administrative privilege', () => {
  assert.equal(plan.target.port, 3310);
  assert.equal(plan.principals.length, 4);
  for (const item of plan.statements) {
    assert.doesNotMatch(item.sql, /\*|\b(?:ALL|SUPER|FILE|PROCESS|SHUTDOWN|RELOAD|DROP|ALTER|TRUNCATE|REVOKE)\b|GRANT OPTION/i);
    assert.match(item.sql, /'@'127\.0\.0\.1'(?: IDENTIFIED BY \?)?$/);
    if (item.sql.startsWith('GRANT')) assert.match(item.sql, / ON `cleanhome_team_local`\.`[a-z_]+` TO /);
  }
  assert.equal(plan.seedRows, 0);
  assert.equal(plan.applicationWrites, 0);
  assert.equal(plan.featureActivation, false);
});

test('native services cannot mutate identities, catalog, payment or another service-owned aggregate', () => {
  const role = name => plan.principals.find(item => item.role === name).permissions;
  assert.deepEqual(role('auth'), { users: ['SELECT'], employees: ['SELECT'] });
  assert.deepEqual(role('order').assignments, ['SELECT']);
  assert.deepEqual(role('order').bookings, ['SELECT', 'UPDATE (status)']);
  assert.deepEqual(role('staff').bookings, ['SELECT']);
  assert.deepEqual(role('staff').users, ['SELECT']);
  assert.deepEqual(role('staff').notifications, ['SELECT', 'UPDATE (read_at)']);
  for (const name of ['auth', 'order', 'staff']) for (const table of Object.keys(role(name))) {
    assert.doesNotMatch(table, /^(?:payment|refund|product)/);
  }
});

test('an unknown proposal table cannot acquire runtime privileges; partial DCL never retries or deletes', () => {
  assert.throws(() => localAccessPlan(['users'],unitTarget), /ACCESS_PLAN_TABLE_NOT_IN_APPROVED_SCHEMA/);
  assert.equal(plan.failure.automaticRetry, false);
  assert.equal(plan.failure.automaticDropOrRevoke, false);
  assert.equal(plan.failure.preserveDatadirAndLog, true);
  assert.ok(plan.statements.filter(item => item.sql.startsWith('CREATE USER')).every(item => item.parameters[0].startsWith('NEW_')));
});
