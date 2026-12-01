import test from 'node:test';
import assert from 'node:assert/strict';
import { createRepository } from '../user-service/src/repository.js';

function fixture(fault = {}) {
  const events = [];
  const row = { id: '901', full_name: 'Synthetic profile', phone: 'QA_TEST_ONLY', email: null, role: 'CUSTOMER', status: 'ACTIVE', created_at: '2026-11-30T00:00:00Z' };
  const connection = {
    async beginTransaction() { events.push('BEGIN'); if (fault.begin) throw Error('SYNTHETIC_BEGIN_UNKNOWN'); },
    async commit() { events.push('COMMIT'); if (fault.commit) throw Error('SYNTHETIC_COMMIT_UNKNOWN'); },
    async rollback() { events.push('ROLLBACK'); if (fault.rollback) throw Error('SYNTHETIC_ROLLBACK_UNKNOWN'); },
    release() { events.push('RELEASE'); },
    destroy() { events.push('DESTROY'); if (fault.destroy) throw Error('SYNTHETIC_DESTROY'); },
    async execute(sql) {
      events.push(sql);
      if (sql.startsWith('SELECT email')) return [fault.missing ? [] : [{ email: null }]];
      if (sql.startsWith('UPDATE')) {
        if (fault.write) throw Object.assign(Error('SYNTHETIC_WRITE'), { code: fault.duplicate ? 'ER_DUP_ENTRY' : 'ER_SYNTHETIC' });
        return [{ affectedRows: 1 }];
      }
      if (sql.startsWith('SELECT id,')) { if (fault.read) throw Error('SYNTHETIC_READ'); return [[row]]; }
      if (sql.startsWith('SELECT address_text')) return [[{ address_text: 'Synthetic fixture only' }]];
      throw Error('UNEXPECTED_SQL');
    },
  };
  const pool = { getConnection: async () => connection, execute() { throw Error('POOL_READ_AFTER_COMMIT_FORBIDDEN'); } };
  return { repo: createRepository(pool), events };
}
const patch = { name: 'Synthetic profile', phone: 'QA_TEST_ONLY' };
const unknown = e => e.status === 503 && e.code === 'USER_PROFILE_OUTCOME_UNKNOWN';

test('profile DTO is read on the same connection before a single acknowledged COMMIT', async () => {
  const f = fixture(); const result = await f.repo.update('901', patch);
  assert.equal(result.id, '901'); assert.equal(result.address, 'Synthetic fixture only');
  const read = f.events.findIndex(s => s.startsWith('SELECT id,'));
  assert.ok(read > 0 && read < f.events.indexOf('COMMIT'));
  assert.equal(f.events.filter(s => s === 'COMMIT').length, 1);
  assert.equal(f.events.filter(s => s === 'RELEASE').length, 1);
});
for (const fault of [{ begin: true }, { commit: true }, { commit: true, destroy: true }]) {
  test('uncertain BEGIN/COMMIT discards without rollback, release, or retry ' + JSON.stringify(fault), async () => {
    const f = fixture(fault); await assert.rejects(() => f.repo.update('901', patch), unknown);
    assert.ok(f.events.includes('DESTROY')); assert.ok(!f.events.includes('RELEASE')); assert.ok(!f.events.includes('ROLLBACK'));
    if (fault.begin) assert.ok(!f.events.some(s => s.startsWith('UPDATE')));
    assert.ok(f.events.filter(s => s === 'COMMIT').length <= 1);
  });
}
test('failed rollback discards the session and reports an unknown result', async () => {
  const f = fixture({ write: true, rollback: true }); await assert.rejects(() => f.repo.update('901', patch), unknown);
  assert.ok(f.events.includes('ROLLBACK')); assert.ok(f.events.includes('DESTROY')); assert.ok(!f.events.includes('RELEASE'));
});
for (const fault of [{ write: true }, { read: true }]) test('acknowledged rollback preserves a known failure ' + JSON.stringify(fault), async () => {
  const f = fixture(fault); await assert.rejects(() => f.repo.update('901', patch), /SYNTHETIC_/);
  assert.ok(f.events.includes('ROLLBACK')); assert.ok(f.events.includes('RELEASE')); assert.ok(!f.events.includes('COMMIT'));
});
test('duplicate contact becomes 409 only after an acknowledged rollback', async () => {
  const f = fixture({ write: true, duplicate: true });
  await assert.rejects(() => f.repo.update('901', patch), e => e.status === 409 && e.code === 'ACCOUNT_EXISTS');
  assert.ok(f.events.includes('RELEASE'));
});
test('missing/inactive Customer rolls back with the original 404 and never mutates', async () => {
  const f = fixture({ missing: true }); await assert.rejects(() => f.repo.update('901', patch), e => e.status === 404);
  assert.ok(!f.events.some(s => s.startsWith('UPDATE'))); assert.ok(f.events.includes('ROLLBACK'));
});
