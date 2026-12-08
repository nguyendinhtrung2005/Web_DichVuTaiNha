import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { verifyPassword } from '../shared/passwords.js'
import { isSupportedPasswordHash } from '../auth-service/src/password.js'

const seedPath = fileURLToPath(new URL('../../seed_database.sql', import.meta.url))

test('demo account hashes in seed_database.sql support backend login with the documented password', async () => {
  const sql = readFileSync(seedPath, 'utf8')
  const usersInsert = sql.match(/INSERT INTO users[\s\S]*?VALUES\s*([\s\S]*?);/)
  assert.ok(usersInsert, 'users seed insert must exist')

  const accounts = [...usersInsert[1].matchAll(
    /\(\d+,\s*'[^']*',\s*'(\d{10})',\s*'([^']+)',\s*'(?:ADMIN|CUSTOMER|EMPLOYEE)'/g,
  )]
  assert.equal(accounts.length, 8)

  const salts = new Set()
  for (const [, phone, hash] of accounts) {
    assert.match(phone, /^(0900000001|091234560[123]|098700000[1-4])$/)
    assert.equal(isSupportedPasswordHash(hash), true)
    assert.equal(await verifyPassword('123456', hash), true)
    salts.add(hash.split('$')[4])
  }
  assert.equal(salts.size, accounts.length, 'each demo account must use a unique salt')
})
