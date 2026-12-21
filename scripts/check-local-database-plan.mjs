import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const fail = code => { throw Object.assign(new Error(code), { code }); };

// Offline lexer only: comments/quoted values cannot masquerade as DDL keywords.
function statements(sql) {
  const result = []; let tokens = [], at = 0, start = 0, depth = 0;
  while (at < sql.length) {
    if (/\s/.test(sql[at])) { at++; continue; }
    if (sql.startsWith('--', at) || sql[at] === '#') { while (at < sql.length && sql[at] !== '\n') at++; continue; }
    if (sql.startsWith('/*', at)) {
      if (sql[at + 2] === '!') fail('EXECUTABLE_SQL_COMMENT');
      const end = sql.indexOf('*/', at + 2); if (end < 0) fail('UNTERMINATED_SQL_COMMENT'); at = end + 2; continue;
    }
    if (!tokens.length) start = at;
    const quote = sql[at];
    if (["'", '"', '`'].includes(quote)) {
      const begin = at++; let closed = false;
      while (at < sql.length) {
        if (sql[at] === '\\') { at += 2; continue; }
        if (sql[at++] === quote) { if (sql[at] === quote) at++; else { closed = true; break; } }
      }
      if (!closed) fail('UNTERMINATED_SQL_QUOTE');
      tokens.push({ value: quote === '`' ? sql.slice(begin + 1, at - 1) : '', kind: quote === '`' ? 'word' : 'string' }); continue;
    }
    const word = /^[A-Za-z_][A-Za-z_0-9]*/.exec(sql.slice(at));
    const number = /^\d+(?:\.\d+)?/.exec(sql.slice(at));
    if (word || number) { const value = (word || number)[0]; tokens.push({ value, kind: word ? 'word' : 'number' }); at += value.length; continue; }
    const value = sql[at++];
    if (value === '(') depth++;
    if (value === ')' && --depth < 0) fail('UNBALANCED_SQL');
    if (value === ';') { if (depth) fail('UNBALANCED_SQL'); if (tokens.length) result.push({ tokens, sql: sql.slice(start, at) }); tokens = []; }
    else tokens.push({ value, kind: 'symbol' });
  }
  if (depth || tokens.length) fail('INCOMPLETE_SQL_STATEMENT');
  return result;
}

export function inspectLocalDatabasePlan(sql, database = 'cleanhome_team_local') {
  if (typeof sql !== 'string' || !/^cleanhome_team_[a-z0-9_]{1,40}$/.test(database)) fail('INVALID_LOCAL_PLAN');
  const parsed = statements(sql), tables = new Set(), foreignKeys = [], checks = [], references = [], updates = [], settings = [];
  let created = false, selected = false;
  for (const item of parsed) {
    const t = item.tokens, words = t.map(x => x.value.toUpperCase());
    for (let i = 0; i < t.length; i++) if (t[i].value === '.' && t[i - 1]?.kind === 'word' && t[i + 1]?.kind === 'word') fail('QUALIFIED_SQL_TARGET');
    if (words[0] === 'CREATE' && words[1] === 'DATABASE') {
      if (created || t[2]?.value !== database) fail('DATABASE_SCOPE_MISMATCH'); created = true;
    } else if (words[0] === 'USE') {
      if (!created || selected || t.length !== 2 || t[1].value !== database) fail('DATABASE_SCOPE_MISMATCH'); selected = true;
    } else {
      if (!selected) fail('DATABASE_NOT_SELECTED');
      if (words[0] === 'SET') {
        if (words[1] !== 'FOREIGN_KEY_CHECKS' || t[2]?.value !== '=' || !['0', '1'].includes(t[3]?.value) || t.length !== 4) fail('UNAPPROVED_SESSION_SETTING');
        settings.push(Number(t[3].value));
      } else if (words[0] === 'CREATE' && words[1] === 'TABLE') {
        if (t[2]?.kind !== 'word' || tables.has(t[2].value)) fail('INVALID_TABLE_SET'); tables.add(t[2].value);
      } else if (words[0] === 'ALTER' && words[1] === 'TABLE') {
        if (!tables.has(t[2]?.value)) fail('UNKNOWN_ALTER_TARGET');
      } else if (words[0] === 'CREATE' && words[1] === 'INDEX') {
        const on = words.indexOf('ON');
        if (on !== 3 || !tables.has(t[on + 1]?.value)) fail('UNKNOWN_INDEX_TARGET');
      } else if (words[0] === 'UPDATE') {
        if (t[1]?.value !== 'bookings' || updates.length) fail('UNAPPROVED_DATA_WRITE'); updates.push('bookings');
      } else fail('UNAPPROVED_SQL_STATEMENT');
    }
    for (let i = 0; i < words.length; i++) {
      if (words[i] === 'FOREIGN' && words[i + 1] === 'KEY') foreignKeys.push(i);
      if (words[i] === 'CHECK' && words[i + 1] === '(') checks.push(i);
      if (words[i] === 'REFERENCES') references.push(t[i + 1]?.value);
    }
  }
  if (!created || !selected || tables.size !== 50 || foreignKeys.length !== 76 || checks.length !== 35 || updates.length !== 1) fail('PLAN_OBJECT_COUNTS_MISMATCH');
  if (settings.join(',') !== '0,1' || references.some(name => !tables.has(name))) fail('PLAN_CONSTRAINT_SCOPE_MISMATCH');
  return { database, tables: tables.size, foreignKeys: foreignKeys.length, checks: checks.length, statements: parsed.length,
    sessionForeignKeyChecks: settings, updateTables: updates, sqlSha256: createHash('sha256').update(sql).digest('hex'),
    databaseConnections: 0, SQLExecuted: 0, tableNames: [...tables], statementsToReview: parsed.map(item => item.sql) };
}

// Execution is available only to a separately approved caller with an attested
// connection. The CLI below intentionally has no apply/connect option.
export async function executeApprovedPlan(sql, { database = 'cleanhome_team_local', approvedSha256, execute, checkpoint } = {}) {
  const plan = inspectLocalDatabasePlan(sql, database);
  if (approvedSha256 !== plan.sqlSha256 || typeof execute !== 'function' || typeof checkpoint !== 'function') fail('EXPLICIT_APPROVAL_REQUIRED');
  for (let index = 0; index < plan.statementsToReview.length; index++) {
    const progress = { database, sqlSha256: plan.sqlSha256, statement: index + 1, completed: index };
    await checkpoint({ ...progress, state: 'ATTEMPTING' });
    try { await execute(plan.statementsToReview[index]); }
    catch {
      await checkpoint({ ...progress, state: 'STOPPED_PARTIAL', retryAllowed: false, preserveDatadir: true });
      fail('DDL_STOPPED_REVIEW_METADATA_REQUIRED');
    }
    await checkpoint({ ...progress, state: 'ACKNOWLEDGED', completed: index + 1 });
  }
  return { database, completed: plan.statements, state: 'APPLIED_PENDING_METADATA_VERIFICATION' };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    if (process.argv.length !== 3) fail('USAGE_CHECK_LOCAL_DATABASE_PLAN_SQL_FILE');
    const result = inspectLocalDatabasePlan(await readFile(resolve(process.argv[2]), 'utf8'));
    const { statementsToReview, ...summary } = result;
    console.log(JSON.stringify({ ...summary, reviewedStatements: statementsToReview.length, engineSyntaxVerified: false }, null, 2));
  } catch (error) { console.error(error.code || 'PLAN_CHECK_FAILED'); process.exitCode = 1; }
}
