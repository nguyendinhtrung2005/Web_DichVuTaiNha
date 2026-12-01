import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareTeamDatabase, migrations } from './prepare-team-database.mjs';

test('plan keeps the isolated target and includes 001-009 only without execution', async () => {
  const {sql,manifest} = await prepareTeamDatabase('cleanhome_team_local');
  assert.equal(manifest.SQLExecuted,0);assert.equal(manifest.databaseConnections,0);
  assert.equal(manifest.planOnly,true);assert.equal(migrations.length,9);
  assert.match(sql,/CREATE DATABASE `cleanhome_team_local`/);
  assert.doesNotMatch(sql,/CREATE DATABASE IF NOT EXISTS|USE cleanhome_staff_test|USE dich_vu_ve_sinh/);
  assert.equal((sql.match(/\bCREATE TABLE\b/gi)||[]).length,50);
  assert.equal((sql.match(/\bFOREIGN KEY\b/gi)||[]).length,76);
  assert.equal((sql.match(/\bCHECK\s*\(/gi)||[]).length,35);
  assert.doesNotMatch(sql,/\b(?:INSERT INTO|GRANT|DROP TABLE|TRUNCATE TABLE)\b/i);
  assert.doesNotMatch(sql,/product_fulfillment_commands|product_delivery_assignments|catalog_write_receipts/);
  assert.equal(manifest.sources.length,10);assert.match(manifest.sqlSha256,/^[0-9a-f]{64}$/);
});

test('protected targets, missing input and SQL injection are rejected before output', async () => {
  for (const name of [undefined,'','dich_vu_ve_sinh','cleanhome_unified_qa_20261123','cleanhome_product010_ddlcheck_20261128_a73c9e12','cleanhome_team_a;DROP DATABASE x','cleanhome_team_`','cleanhome_team_'+ 'a'.repeat(41)]) {
    await assert.rejects(prepareTeamDatabase(name));
  }
});
