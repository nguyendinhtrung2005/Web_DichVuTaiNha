import {writeQaArtifact} from './task-storage.mjs';
// Synthetic QA3309 writes only through existing Customer/Admin/Staff APIs. No SQL mutation or cleanup.
import fs from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import { createMysqlPool } from '../../backend/shared/mysql-pool.js';
import { assertFixtureTarget } from '../../backend/scripts/customer-fixtures.js';
import { loadQaEnvironment, readQaJson, qaRoot } from './runtime-config.mjs';
const action = process.argv[2]; if (!['prepare', 'verify'].includes(action)) throw Error('QA_REPLACEMENT_ACTION_INVALID');
const { env, settings } = await loadQaEnvironment(), pool = createMysqlPool(env), fixture = await readQaJson('reports/fixtures.json'), accounts = (await readQaJson('config/accounts.json')).accounts;
const report = { at: new Date().toISOString(), action, status: 'NOT_RUN', checks: [], writes: [] }; let state;
const check = (name, ok, http) => { report.checks.push({ name, status: ok ? 'REAL_PASS' : 'FAIL', ...(http ? { http } : {}) }); if (!ok) throw Error('QA_REPLACEMENT_ASSERTION_FAILED'); };
const request = async (url, { method = 'GET', body, cookie, token, origin, headers = {} } = {}) => { const r = await fetch(url, { method, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(origin ? { Origin: origin } : {}), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15000) }); return { status: r.status, body: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
const base = env.GATEWAY_URL + '/api/v1', staffBase = 'http://127.0.0.1:' + settings.ports.nativeStaff + '/api/v1/staff/me', orderBase = 'http://127.0.0.1:' + settings.ports.nativeOrder;
try {
  await assertFixtureTarget(pool, env); check('Exact isolated3309/schema/UUID/E and QA staffing enabled', settings.staffingV1Enabled === true);
  const backupPath = process.env.CLEANHOME_QA_BACKUP_REPORT;
  if (!backupPath || !/^E:[/\\]/i.test(backupPath)) throw Error('QA_VERIFIED_BACKUP_REQUIRED');
  const backup = JSON.parse((await fs.readFile(backupPath, 'utf8')).replace(/^\uFEFF/, '')), backupBytes = await fs.readFile(backup.backup);
  check('Verified private QA backup before business writes', backup.status === 'PASS' && backup.target.database === settings.database && backup.target.instanceId === settings.instanceId && createHash('sha256').update(backupBytes).digest('hex') === backup.sha256);
  const portal = async role => { const a = accounts.find(a => a.role === role), customer = role === 'CUSTOMER', r = await request(base + '/' + (customer ? 'auth/login' : 'portal-auth/login'), { method: 'POST', origin: customer ? env.CUSTOMER_ORIGIN : env.ADMIN_ORIGIN, body: { identifier: a.phone, password: a.password, ...(customer ? {} : { role: 'admin' }) } }); check(role + ' login', r.status === 200 && Boolean(r.cookie), r.status); return r.cookie; };
  const admin = await portal('ADMIN'), customer = await portal('CUSTOMER'), workers = [];
  for (const label of ['Staff A', 'Staff B']) { const a = accounts.find(a => a.label === label), r = await request('http://127.0.0.1:' + settings.ports.nativeAuth + '/api/v1/auth/login', { method: 'POST', body: { phone: a.phone, password: a.password, role: 'EMPLOYEE' } }); check(label + ' login', r.status === 200 && Boolean(r.body.accessToken), r.status); workers.push({ ...a, token: r.body.accessToken }); }
  try { state = await readQaJson('reports/staffing-replacement-state.json'); } catch (error) { if (error.code !== 'ENOENT' || action !== 'prepare') throw error; state = { version: 1, marker: fixture.marker, requestKey: randomUUID(), planId: randomUUID(), operationId: randomUUID(), phase: 'NEW' }; }
  if (state.marker !== fixture.marker) throw Error('QA_REPLACEMENT_MARKER_MISMATCH');
  const save = () => fs.writeFile(qaRoot + '/reports/staffing-replacement-state.json', JSON.stringify(state, null, 2));
  const mutate = (body, cookie = admin) => request(base + '/admin/orders/' + state.bookingId + '/staffing/replacements', { method: 'POST', body, cookie, origin: env.ADMIN_ORIGIN });
  if (action === 'prepare') {
    if (!['NEW', 'CREATED', 'PLANNED', 'READY_FOR_BROWSER'].includes(state.phase)) throw Error('QA_REPLACEMENT_ALREADY_PROGRESSING_NO_RESEED');
    if (!state.scheduledAt) {
      const [windows] = await pool.execute("SELECT employee_id,starts_at,ends_at FROM employee_availability WHERE employee_id IN (?,?) AND status='AVAILABLE' ORDER BY starts_at", workers.map(w => String(w.employeeId)));
      for (let days = 2; days <= 7 && !state.scheduledAt; days++) for (const hour of [2, 7]) { const start = new Date(Date.now() + days * 86400000); start.setUTCHours(hour, 0, 0, 0); const end = new Date(start.getTime() + 3600000);
        if (!workers.every(w => windows.some(a => String(a.employee_id) === String(w.employeeId) && new Date(a.starts_at) <= start && new Date(a.ends_at) >= end))) continue;
        const [busy] = await pool.execute("SELECT a.id FROM assignments a JOIN bookings b ON b.id=a.booking_id WHERE a.employee_id IN (?,?) AND a.status NOT IN ('CANCELLED','REJECTED','DONE','COMPLETED') AND (b.scheduled_end IS NULL OR (b.scheduled_start<? AND b.scheduled_end>?))", [...workers.map(w => String(w.employeeId)), end, start]);
        if (!busy.length) { state.scheduledAt = start.toISOString(); break; }
      }
      if (!state.scheduledAt) throw Error('QA_NO_SAFE_REPLACEMENT_SCHEDULE'); await save();
    }
    const service = await request(base + '/catalog/services/' + fixture.serviceId); check('Real service price for Customer contract', service.status === 200, service.status);
    if (state.phase === 'NEW') {
      const created = await request(base + '/orders', { method: 'POST', cookie: customer, origin: env.CUSTOMER_ORIGIN, body: { requestKey: state.requestKey, serviceId: fixture.serviceId, quantity: 1, expectedUnitPrice: service.body.data.price, scheduledAt: state.scheduledAt, specialRequest: fixture.marker + ' replacement isolated QA', contact: { name: fixture.marker + ' Contact', phone: '0391234567', address: fixture.marker + ' synthetic test address', houseType: 'can-ho', hasPets: false, area: 60, rooms: 2, floors: 1 } } });
      report.lastHttp = created.status; report.lastCode = created.body.error?.code; check('Customer creates/replays one synthetic booking', [200, 201].includes(created.status), created.status); state.bookingId = String(created.body.data.id); state.phase = 'CREATED'; report.writes.push({ type: 'CUSTOMER_BOOKING', id: state.bookingId }); await save();
    }
    if (state.phase === 'CREATED') {
      const planned = await request(base + '/admin/orders/' + state.bookingId + '/staffing', { method: 'PUT', cookie: admin, origin: env.ADMIN_ORIGIN, body: { requiredStaffCount: 1, employeeIds: [String(workers[0].employeeId)], operationId: state.planId, reason: fixture.marker + ' replacement original plan' } });
      report.lastHttp = planned.status; report.lastCode = planned.body.error?.code; check('Admin explicitly plans Staff A, count1', planned.status === 200, planned.status); state.oldAssignmentId = planned.body.data.snapshot.assignmentIds[0]; state.phase = 'PLANNED'; await save();
    }
    if (state.phase === 'PLANNED') {
      state.acceptKey ||= 'replacement-original-accept-' + randomUUID(); await save();
      const accepted = await request(staffBase + '/jobs/' + state.oldAssignmentId + '/status', { method: 'PATCH', token: workers[0].token, body: { status: 'ACCEPTED' }, headers: { 'Idempotency-Key': state.acceptKey } });
      check('Original Staff A accepts with durable journal ACK', accepted.status === 200 && accepted.body.data.transition.synchronization === 'SYNCHRONIZED', accepted.status); state.phase = 'READY_FOR_BROWSER';
      state.input = { expectedPlanId: state.planId, assignmentId: state.oldAssignmentId, replacementEmployeeId: String(workers[1].employeeId), operationId: state.operationId, reason: fixture.marker + ' browser replacement before start' }; await save();
    }
    const path = base + '/admin/orders/' + state.bookingId + '/staffing/replacements';
    const missing = await request(path, { method: 'POST', body: state.input, origin: env.ADMIN_ORIGIN }); check('Gateway replacement denies absent session', missing.status === 401, missing.status);
    const denied = await mutate(state.input, customer); check('Customer cannot replace a worker even using Admin origin', denied.status === 403, denied.status);
    const actor = await mutate({ ...state.input, actorUserId: '999' }); check('Browser cannot spoof actor', actor.status === 400, actor.status);
    const duplicate = await mutate({ ...state.input, replacementEmployeeId: String(workers[0].employeeId) }); check('Existing planned employee cannot be duplicated', duplicate.status === 422, duplicate.status);
    const legacy = await request(base + '/admin/orders/1/staffing/replacements', { method: 'POST', cookie: admin, origin: env.ADMIN_ORIGIN, body: state.input }); check('Legacy booking still409 without snapshot', legacy.status === 409 && legacy.body.error.code === 'STAFFING_POLICY_REQUIRED', legacy.status);
    const [before] = await pool.execute('SELECT id,employee_id,status FROM assignments WHERE booking_id=?', [state.bookingId]); check('Denied attempts preserve the original accepted assignment', before.length === 1 && before[0].status === 'ACCEPTED');
  } else {
    if (state.phase !== 'UI_REPLACED') throw Error('QA_BROWSER_REPLACEMENT_REQUIRED');
    const [rows] = await pool.execute('SELECT status,required_staff_count,staffing_snapshot,scheduled_start FROM bookings WHERE id=?', [state.bookingId]), [assignments] = await pool.execute('SELECT id,employee_id,status FROM assignments WHERE booking_id=? ORDER BY id', [state.bookingId]);
    const snapshot = typeof rows[0].staffing_snapshot === 'string' ? JSON.parse(rows[0].staffing_snapshot) : rows[0].staffing_snapshot;
    check('UI atomically replaces worker without changing count, booking state or schedule', rows[0].status === 'CONFIRMED' && Number(rows[0].required_staff_count) === 1 && assignments.length === 2 && assignments[0].status === 'CANCELLED' && assignments[1].status === 'ASSIGNED' && new Date(rows[0].scheduled_start).toISOString() === state.scheduledAt);
    const [notifications] = await pool.execute('SELECT user_id,content FROM notifications WHERE booking_id=? ORDER BY id', [state.bookingId]); check('Exactly old/new/Customer notifications persisted atomically', notifications.length === 3 && new Set(notifications.map(n => String(n.user_id))).size === 3);
    const [events] = await pool.execute('SELECT note FROM booking_status_history WHERE booking_id=? ORDER BY id', [state.bookingId]); check('One replacement audit, original acceptance journal retained', events.filter(row => JSON.parse(row.note)?.type === 'ADMIN_STAFF_REPLACED').length === 1 && events.filter(row => JSON.parse(row.note)?.kind === 'cleanhome.staff-transition').length === 1);
    state.input.operationId = snapshot.planId;
    const replay = await Promise.all([mutate(state.input), mutate(state.input)]); check('Concurrent same-key HTTP retries return one durable replacement', replay.every(r => r.status === 200 && r.body.data.snapshot.planId === snapshot.planId));
    const conflicting = await mutate({ ...state.input, reason: state.input.reason + ' changed' }); check('Changed payload cannot reuse operation identity', conflicting.status === 409 && conflicting.body.error.code === 'IDEMPOTENCY_CONFLICT', conflicting.status);
    const stale = await mutate({ ...state.input, operationId: randomUUID() }); check('Stale expected plan cannot replace a second time', stale.status === 409 && stale.body.error.code === 'STAFFING_PLAN_CHANGED', stale.status);
    const [after] = await pool.execute('SELECT id FROM notifications WHERE booking_id=?', [state.bookingId]); check('Retries create no extra notifications', after.length === notifications.length);
    const context = userId => request(orderBase + '/internal/v1/bookings/' + state.bookingId + '/staff-context', { token: env.ORDER_SERVICE_TOKEN, headers: { 'X-Actor-User-Id': String(userId) } });
    const oldContext = await context(workers[0].userId), newContext = await context(workers[1].userId); check('Order context removes old worker ownership and allows replacement only', oldContext.status === 404 && newContext.status === 200);
    const cross = await request(staffBase + '/jobs/' + state.newAssignmentId, { token: workers[0].token }); check('A cannot read B replacement assignment', cross.status === 404, cross.status);
    const oldDetail = await request(staffBase + '/jobs/' + state.oldAssignmentId, { token: workers[0].token }); check('A retains only own cancelled assignment history', oldDetail.status === 200 && oldDetail.body.data.databaseStatus === 'CANCELLED' && oldDetail.body.data.team?.memberVisibility === 'SELF_ONLY', oldDetail.status);
    const refused = await request(staffBase + '/jobs/' + state.oldAssignmentId + '/status', { method: 'PATCH', token: workers[0].token, body: { status: 'IN_PROGRESS' }, headers: { 'Idempotency-Key': 'cancelled-replacement-' + randomUUID() } }); check('Cancelled worker cannot start after replacement', refused.status === 409, refused.status);
    const update = async status => { state.keys ||= {}; state.keys[status] ||= 'replacement-new-' + randomUUID(); await save(); return request(staffBase + '/jobs/' + state.newAssignmentId + '/status', { method: 'PATCH', token: workers[1].token, body: { status }, headers: { 'Idempotency-Key': state.keys[status] } }); };
    for (const status of ['ACCEPTED', 'IN_PROGRESS', 'DONE']) {
      const r = await update(status); report.lastHttp = r.status; report.lastCode = r.body.error?.code; check('Replacement B ' + status + ' commits with durable ACK', r.status === 200 && r.body.data.transition.synchronization === 'SYNCHRONIZED', r.status);
      if (status === 'IN_PROGRESS') { const guard = await mutate({ ...state.input, expectedPlanId: snapshot.planId, assignmentId: state.newAssignmentId, replacementEmployeeId: String(workers[0].employeeId), operationId: randomUUID() }); check('Replacement after work starts remains409', guard.status === 409 && guard.body.error.code === 'STAFFING_CHANGE_NOT_ALLOWED', guard.status); }
    }
    const done = await request(base + '/orders/' + state.bookingId, { cookie: customer, origin: env.CUSTOMER_ORIGIN }); check('Customer sees completed replacement workflow without internal snapshot/audit data', done.status === 200 && done.body.data.status === 'completed' && !/requestHash|previousSnapshot|resultSnapshot|actorUserId|staffAcknowledged/.test(JSON.stringify(done.body)), done.status);
    const [final] = await pool.execute('SELECT status FROM bookings WHERE id=?', [state.bookingId]), [history] = await pool.execute('SELECT note FROM booking_status_history WHERE booking_id=?', [state.bookingId]); const notes = history.map(h => JSON.parse(h.note));
    check('MySQL completes once after replacement B DONE ACK, retaining old journal', final[0].status === 'COMPLETED' && notes.filter(n => n.type === 'STAFF_TEAM_COMPLETED').length === 1 && notes.filter(n => n.kind === 'cleanhome.staff-transition').length === 4 && notes.filter(n => n.kind === 'cleanhome.staff-transition').every(n => n.staffAcknowledged));
    state.phase = 'VERIFIED'; await save(); report.writes.push({ type: 'STAFF_B_ACCEPT_START_DONE', bookingId: state.bookingId, assignmentId: state.newAssignmentId });
  }
  report.status = 'PASS'; report.bookingId = state.bookingId; delete report.lastHttp; delete report.lastCode;
} catch (error) { report.status = 'FAIL'; report.code = error.code || (/^[A-Z0-9_]+$/.test(error.message) ? error.message : 'QA_REPLACEMENT_SCENARIO_FAILED'); process.exitCode = 1; }
finally { await pool.end(); await writeQaArtifact('staffing-replacement-' + action + '.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report)); }
