import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const migrations = Object.freeze([
  '001_users_email.sql', '002_services_product_orders.sql', '003_booking_idempotency.sql',
  '004_product_checkout_payment.sql', '005_staff_assignment_transition_operations.sql',
  '006_service_order_auto_assignment.sql', '007_booking_staffing_snapshot.sql',
  '008_payment_ledger.sql', '009_admin_crud_review_moderation.sql',
]);

// This module never imports a SQL driver, invokes a client, or connects to a database.
export async function prepareTeamDatabase(database) {
  if (typeof database !== 'string' || !/^cleanhome_team_[a-z0-9_]{1,40}$/.test(database)) {
    throw new Error('Use a NEW cleanhome_team_<name> database only.');
  }
  const base = await readFile(resolve(root, 'databases/schema_staff_test.sql'), 'utf8');
  const header = /CREATE DATABASE IF NOT EXISTS cleanhome_staff_test\s+DEFAULT CHARACTER SET utf8mb4\s+DEFAULT COLLATE utf8mb4_unicode_ci;\s*USE cleanhome_staff_test;/;
  if (!header.test(base)) throw new Error('Base schema header changed; review required.');
  const sources = [{ path: 'databases/schema_staff_test.sql', text: base }];
  let sql = '-- REVIEW ONLY: never apply over an existing database. DDL is not atomic.\n'
    + '-- No accounts, passwords, seed or production data are included.\n'
    + `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\nUSE \`${database}\`;\n`
    + base.replace(header, '');
  for (const name of migrations) {
    const path = 'databases/migrations/' + name;
    const text = await readFile(resolve(root, path), 'utf8');
    if (/\b(?:USE|CREATE\s+DATABASE|DROP|TRUNCATE|GRANT|REVOKE)\b/i.test(text.replace(/--[^\r\n]*/g, ''))) {
      throw new Error('Migration contains an operation requiring separate review: ' + name);
    }
    sources.push({ path, text }); sql += `\n-- MIGRATION ${name}\n${text}\n`;
  }
  return { sql, manifest: { database, planOnly: true, databaseConnections: 0, SQLExecuted: 0,
    schemaExpected: { tables: 50, foreignKeys: 76, checks: 35 },
    sqlSha256: createHash('sha256').update(sql).digest('hex'),
    sources: sources.map(({path, text}) => ({path, sha256: createHash('sha256').update(text).digest('hex')})),
    warnings: ['Owner must verify a NEW empty local target.', '006 includes a bookings UPDATE; intended only for the newly empty schema.',
      '010/011/012 are excluded.', 'MySQL DDL cannot be rolled back as one transaction.', 'No database or account has been created.'] } };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 4 || args[0] !== '--database' || args[2] !== '--output' || !args[3]) {
      throw new Error('Usage: node scripts/prepare-team-database.mjs --database cleanhome_team_local --output NEW_FILE.sql');
    }
    const plan = await prepareTeamDatabase(args[1]);
    await writeFile(resolve(args[3]), plan.sql, {encoding:'utf8', flag:'wx'});
    console.log(JSON.stringify({...plan.manifest, output: resolve(args[3])}, null, 2));
  } catch (error) {
    console.error(error.code === 'EEXIST' ? 'Output already exists; preserved without overwrite.' : error.message);
    process.exitCode = 1;
  }
}
