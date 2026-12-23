import test from 'node:test'
import assert from 'node:assert/strict'
import { MysqlStaffRepository } from '../src/repository.js'
import { StaffProfileService } from '../src/profile-service.js'
import { createApp } from '../src/app.staff.js'

const actor = Object.freeze({ userId: '100', role: 'staff' })
const employee = { id: '10', userId: '100', branchId: '20', status: 'ACTIVE', verificationStatus: 'VERIFIED', userStatus: 'ACTIVE', userRole: 'EMPLOYEE' }
const profile = {
  employeeId: '10', userId: '100', branchId: '20', employeeStatus: 'ACTIVE', verificationStatus: 'VERIFIED',
  experienceYears: 4, responseRate: '95.00', fullName: 'Nhân viên kiểm thử', phone: '0900000000',
  userRole: 'EMPLOYEE', userStatus: 'ACTIVE', branchName: 'Chi nhánh Quận 1',
  branchAddress: '12 Lê Lợi', serviceArea: { districts: ['Quận 1'] }, branchStatus: 'ACTIVE',
}
function fixture(answers) {
  const calls = []
  const connection = {
    async query(sql) { calls.push({ kind: 'query', sql }); return [[], []] },
    async execute(sql, values) {
      calls.push({ kind: 'execute', sql, values })
      const answer = answers.shift()
      if (answer instanceof Error) throw answer
      return [answer || [], []]
    },
    release() {},
  }
  return { calls, repository: new MysqlStaffRepository({ async getConnection() { return connection } }) }
}

test('profile repository binds only the signed-in employee and reads whitelisted fields without document URLs', async () => {
  const f = fixture([[profile], [{ name: 'Vệ sinh nhà', level: 'ADVANCED' }], [{
    skillName: 'Vệ sinh nhà', issuedAt: '2024-01-02', expiresAt: null, verificationStatus: 'VERIFIED', documentUrl: 'must-not-be-selected',
  }]])
  const result = await f.repository.findStaffProfileByEmployeeId('10')
  assert.equal(result.employeeId, '10')
  assert.deepEqual(result.skills, [{ name: 'Vệ sinh nhà', level: 'ADVANCED' }])
  assert.equal(f.calls[1].values[0], '10')
  assert.equal(f.calls[2].values[0], '10')
  assert.doesNotMatch(f.calls.map(call => call.sql).join(' '), /SELECT\s+\*|password|document_url/i)
  assert.ok(f.calls.every(call => !/\b(?:INSERT|UPDATE|DELETE|REPLACE)\b/i.test(call.sql)))
})

test('profile service requires verified current employee and returns personal profile, branch, skills and certificate dates', async () => {
  const repository = {
    async findEmployeeByUserId(id) { assert.equal(id, actor.userId); return employee },
    async findStaffProfileByEmployeeId(id) {
      assert.equal(id, employee.id)
      return { ...profile, skills: [{ name: 'Vệ sinh nhà', level: 'ADVANCED' }], certificates: [{
        skillName: 'Vệ sinh nhà', issuedAt: '2024-01-02', expiresAt: null, verificationStatus: 'VERIFIED', documentUrl: 'must-not-leak',
      }] }
    },
  }
  const result = await new StaffProfileService({ repository }).profile(actor)
  assert.equal(result.data.fullName, profile.fullName)
  assert.equal(result.data.phone, profile.phone)
  assert.equal(result.data.branch.name, profile.branchName)
  assert.deepEqual(result.data.skills, [{ name: 'Vệ sinh nhà', level: 'ADVANCED' }])
  assert.deepEqual(result.data.certificates, [{ skillName: 'Vệ sinh nhà', issuedAt: '2024-01-02', expiresAt: null, verificationStatus: 'VERIFIED' }])
  assert.doesNotMatch(JSON.stringify(result), /document|password|email|must-not-leak/i)
  assert.equal(result.timezone, 'Asia/Ho_Chi_Minh')
})

test('profile service denies unverified or inactive records before reading extended profile fields', async () => {
  for (const state of [{ ...employee, verificationStatus: 'PENDING' }, { ...employee, status: 'SUSPENDED' }, { ...employee, userStatus: 'LOCKED' }]) {
    let profileRead = false
    const service = new StaffProfileService({ repository: {
      async findEmployeeByUserId() { return state },
      async findStaffProfileByEmployeeId() { profileRead = true; throw Error('must not read') },
    } })
    await assert.rejects(service.profile(actor), error => error.status === 403)
    assert.equal(profileRead, false)
  }
})

test('profile service surfaces missing records, branch and invalid stored data instead of fabricating fields', async () => {
  await assert.rejects(new StaffProfileService({ repository: { async findEmployeeByUserId() { return null } } }).profile(actor),
    { status: 404, code: 'EMPLOYEE_PROFILE_NOT_FOUND' })
  await assert.rejects(new StaffProfileService({ repository: {
    async findEmployeeByUserId() { return employee },
    async findStaffProfileByEmployeeId() { return { ...profile, branchName: null, skills: [], certificates: [] } },
  } }).profile(actor), { status: 404, code: 'BRANCH_NOT_FOUND' })
})

test('authenticated Staff profile route returns only the profile service result', async t => {
  const expected = { data: { fullName: 'Nhân viên kiểm thử' }, timezone: 'Asia/Ho_Chi_Minh' }
  const calls = []
  const app = createApp({
    service: {}, notificationService: {}, areaService: {}, incomeService: {},
    profileService: { async profile(currentActor) { calls.push(currentActor); return expected } },
    repository: { async assertSchema() { return true } },
    authenticate(req, res, next) { req.actor = actor; next() },
  })
  const server = await new Promise(resolve => {
    const listening = app.listen(0, () => resolve(listening))
  })
  t.after(() => new Promise(resolve => server.close(resolve)))
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/staff/me/profile`)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), expected)
  const invalid = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/staff/me/profile?employeeId=11`)
  assert.equal(invalid.status, 400)
  assert.deepEqual(calls, [actor])
})
