import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareTeamDatabase } from '../../scripts/prepare-team-database.mjs';
import { localCompletionFixturePlan, inspectLocalCompletionFixturePlan } from '../scripts/local-completion-fixture-plan.mjs';
import {unitTarget} from './fixtures/checkpoint-target.mjs';

const { sql } = await prepareTeamDatabase('cleanhome_team_local');
const now = Date.parse('2026-12-20T16:00:00Z');

test('offline fixture SQL binds new hashes and matches the real001–009 columns/parameter arity', () => {
  const plan = localCompletionFixturePlan({target:unitTarget});
  assert.deepEqual(inspectLocalCompletionFixturePlan(plan, sql, now), { seedRows: 29, seedTables: 16, maximumRowsAfterApi: Object.values(plan.acceptance.tableCaps).reduce((a,b)=>a+b,0), databaseConnections: 0, SQLExecuted: 0 });
  assert.ok(plan.seed.statements.every(item => !/bookings|assignments|payment|reviews|receipt/.test(item.table)));
  const users = plan.seed.statements.find(item => item.table === 'users');
  assert.equal(users.parameters.filter(value => value?.bind === 'NEW_NATIVE_SCRYPT_HASH').length, 3);
});

test('wrong target, unsupported column, plaintext hash and SQL scope expansion are rejected offline', () => {
  const changed = mutate => { const plan = localCompletionFixturePlan({target:unitTarget}); mutate(plan); return () => inspectLocalCompletionFixturePlan(plan, sql, now); };
  assert.throws(changed(plan => { plan.target.port = 3306; }), { code: 'FIXTURE_TARGET_NOT_APPROVED' });
  assert.throws(changed(plan => { plan.seed.statements[0].sql = plan.seed.statements[0].sql.replace('`email`', '`unknown_column`'); }), { code: 'FIXTURE_COLUMN_NOT_IN_SCHEMA' });
  assert.throws(changed(plan => { plan.seed.statements[0].parameters[4] = 'PLAINTEXT_UNIT_ONLY'; }), { code: 'FIXTURE_HASH_MUST_BE_BOUND' });
  assert.throws(changed(plan => { plan.seed.statements[0].sql += ';DELETE FROM users'; }), { code: 'FIXTURE_SEED_SQL_NOT_ALLOWLISTED' });
  assert.throws(changed(plan => { plan.proposalsApplied = ['010']; }), { code: 'FIXTURE_SCOPE_EXPANDED' });
  assert.throws(changed(plan => { plan.runtime.disable = plan.runtime.disable.filter(flag => flag !== 'STAFF_SESSION_RENEWAL_ENABLED'); }), { code: 'FIXTURE_SCOPE_EXPANDED' });
});

test('fixture references resolve within the new synthetic seed, without inventing completed work or receipts', () => {
  const plan = localCompletionFixturePlan({target:unitTarget});
  const ids = new Map(plan.seed.statements.map(item => {
    const columns = item.sql.match(/\(([^)]+)\)/)[1].replaceAll('`','').split(',');
    const rows = Array.from({ length: item.rows }, (_, index) => Object.fromEntries(columns.map((column, offset) => [column, item.parameters[index * columns.length + offset]])));
    return [item.table, rows];
  }));
  for (const [table, column, parent] of [['employees','user_id','users'],['employees','branch_id','branches'],['employee_skills','employee_id','employees'],['employee_skills','skill_id','skills'],['services','category_id','service_categories'],['products','category_id','product_categories'],['product_images','product_id','products'],['product_services','service_id','services']]) {
    for (const row of ids.get(table)) assert.ok(ids.get(parent).some(item => item.id === row[column]), `${table}.${column}`);
  }
  assert.equal(ids.get('product_inventory')[1].quantity, 0);
  assert.ok(ids.get('employee_availability').every(row => Date.parse(row.ends_at.replace(' ','T')+'Z') > Date.parse(plan.validUntil)));
  assert.throws(() => inspectLocalCompletionFixturePlan(plan, sql, Date.parse(plan.validUntil)), { code: 'FIXTURE_WINDOW_EXPIRED_OR_NOT_STARTED' });
  for (const table of ['refund_transactions','refund_obligations','payments','catalog_write_operations','product_delivery_assignments']) assert.equal(plan.acceptance.tableCaps[table], undefined);
});
