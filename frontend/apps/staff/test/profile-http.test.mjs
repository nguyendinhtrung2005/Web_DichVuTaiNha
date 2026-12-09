import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { AuthBffError } from '../lib/server/auth-core.mjs'
import { createStaffProfileHttp } from '../lib/server/profile-http.mjs'

const origin = 'http://localhost:3002'
const accountId = '9007199254740993'
const sid = () => randomBytes(32).toString('base64url')
const profile = () => ({
  data: {
    fullName: 'Nhân viên kiểm thử', phone: '0900000000',
    employee: { status: 'ACTIVE', verificationStatus: 'VERIFIED', experienceYears: 2, responseRate: '95.00' },
    branch: { id: '20', name: 'Chi nhánh Quận 1', addressText: '12 Lê Lợi' },
    skills: [{ name: 'Vệ sinh nhà', level: 'ADVANCED' }],
    certificates: [{ skillName: 'Vệ sinh nhà', issuedAt: '2024-01-02', expiresAt: null, verificationStatus: 'VERIFIED' }],
  },
  timezone: 'Asia/Ho_Chi_Minh',
})
function fixture() {
  const config = { appOrigin: origin, secureCookie: false, cookieName: 'cleanhome_staff_session', staffUrl: 'http://127.0.0.1:4005', jobsTimeoutMs: 200 }
  const sessionId = sid(), calls = [], controls = { accountId, authError: null, upstream: () => Response.json(profile()), fetchError: null }
  const auth = {
    async inspect(value) {
      calls.push({ operation: 'inspect', sid: value })
      if (controls.authError) throw controls.authError
      if (value !== sessionId) throw new AuthBffError(401, 'SESSION_REQUIRED', 'Đăng nhập để tiếp tục.')
      return { user: { id: controls.accountId } }
    },
    async withAccessToken(value, callback) {
      calls.push({ operation: 'authorize', sid: value })
      if (controls.authError) throw controls.authError
      return await callback('server-only-profile-token')
    },
    async logout(value) { calls.push({ operation: 'logout', sid: value }) },
  }
  const fetchImpl = async (url, init) => {
    calls.push({ operation: 'fetch', url: new URL(url), init })
    if (controls.fetchError) throw controls.fetchError
    return await controls.upstream(url, init)
  }
  const handle = createStaffProfileHttp({ configFactory: () => config, authFactory: () => auth, fetchImpl })
  const request = (overrides = {}) => handle(new Request(overrides.url || origin + '/api/staff/profile', {
    method: overrides.method || 'GET',
    headers: {
      Cookie: 'cleanhome_staff_session=' + sessionId,
      'X-Staff-Account-Id': accountId,
      ...overrides.headers,
    },
  }))
  return { config, sessionId, calls, controls, handle, request }
}

test('profile BFF binds the displayed account to the session and calls only the fixed read-only upstream route', async () => {
  const f = fixture()
  const response = await f.request({ headers: { Authorization: 'Bearer browser-token', 'X-Employee-Id': '12' } })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), profile())
  const request = f.calls.find(call => call.operation === 'fetch')
  assert.equal(request.url.origin, 'http://127.0.0.1:4005')
  assert.equal(request.url.pathname, '/api/v1/staff/me/profile')
  assert.equal(request.url.search, '')
  assert.equal(new Headers(request.init.headers).get('authorization'), 'Bearer server-only-profile-token')
  assert.equal(new Headers(request.init.headers).get('cookie'), null)
  assert.equal(new Headers(request.init.headers).get('x-employee-id'), null)
  assert.equal(request.init.method, 'GET')
  assert.equal(request.init.cache, 'no-store')
  assert.equal(response.headers.get('cache-control'), 'no-store, max-age=0')
  assert.equal(response.headers.get('vary'), 'Cookie')
})

test('profile BFF rejects session/account changes and arbitrary inputs before fetching profile data', async () => {
  const mismatch = fixture()
  const mismatchResponse = await mismatch.request({ headers: { 'X-Staff-Account-Id': '100' } })
  assert.equal(mismatchResponse.status, 409)
  assert.equal((await mismatchResponse.json()).error.code, 'STAFF_SESSION_CHANGED')
  assert.equal(mismatch.calls.some(call => call.operation === 'fetch'), false)

  for (const headers of [{ 'X-Staff-Account-Id': undefined }, { 'X-Staff-Account-Id': '01' }, { 'X-Staff-Account-Id': '9223372036854775808' }]) {
    const f = fixture(), response = await f.request({ headers })
    assert.equal(response.status, 400)
    assert.equal(f.calls.some(call => call.operation === 'fetch'), false)
  }
  for (const url of [origin + '/api/staff/profile?employeeId=10', origin + '/api/staff/profile/10']) {
    const f = fixture(), response = await f.request({ url })
    assert.ok([400, 404].includes(response.status))
    assert.equal(f.calls.some(call => call.operation === 'fetch'), false)
  }
})

test('profile BFF permits only same-origin GET and does not forward browser credentials', async () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const f = fixture(), response = await f.request({ method })
    assert.equal(response.status, 405)
    assert.equal(response.headers.get('allow'), 'GET')
    assert.equal(f.calls.some(call => call.operation === 'fetch'), false)
  }
  for (const headers of [{ Origin: 'http://localhost:3001' }, { 'Sec-Fetch-Site': 'cross-site' }]) {
    const f = fixture(), response = await f.request({ headers })
    assert.equal(response.status, 403)
    assert.equal(f.calls.some(call => call.operation === 'fetch'), false)
  }
})

test('profile BFF maps missing upstream data and malformed response to explicit safe failures', async () => {
  const missing = fixture()
  missing.controls.upstream = () => Response.json({ error: { code: 'EMPLOYEE_PROFILE_NOT_FOUND', message: 'private' } }, { status: 404 })
  const missingResponse = await missing.request()
  assert.equal(missingResponse.status, 404)
  assert.equal((await missingResponse.json()).error.code, 'STAFF_PROFILE_NOT_FOUND')

  const extraField = fixture()
  extraField.controls.upstream = () => Response.json({ data: { ...profile().data, certificates: [{ ...profile().data.certificates[0], documentUrl: 'must-not-pass' }] }, timezone: 'Asia/Ho_Chi_Minh' })
  const clean = await extraField.request()
  assert.equal(clean.status, 200)
  assert.equal(JSON.stringify(await clean.json()).includes('documentUrl'), false)

  for (const upstream of [
    () => new Response('{', { headers: { 'content-type': 'application/json' } }),
    () => new Response('<html>', { headers: { 'content-type': 'text/html' } }),
  ]) {
    const f = fixture(); f.controls.upstream = upstream
    const response = await f.request()
    assert.equal(response.status, 502)
    assert.equal((await response.json()).error.code, 'STAFF_INVALID_RESPONSE')
  }
})

test('profile BFF returns an empty real skill/certificate list without inventing fields', async () => {
  const f = fixture()
  f.controls.upstream = () => Response.json({ ...profile(), data: { ...profile().data, skills: [], certificates: [] } })
  const response = await f.request(), result = await response.json()
  assert.equal(response.status, 200)
  assert.deepEqual(result.data.skills, [])
  assert.deepEqual(result.data.certificates, [])
  assert.equal(JSON.stringify(result).includes('documentUrl'), false)
})
