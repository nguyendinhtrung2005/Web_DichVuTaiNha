import {qaArtifactPath,writeQaArtifact} from './task-storage.mjs';
// Chrome/Admin -> Gateway -> Order -> QA3309. Fault-injected transport assertions are MOCK_PASS.
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createMysqlPool } from '../../backend/shared/mysql-pool.js';
import { assertFixtureTarget } from '../../backend/scripts/customer-fixtures.js';
import { loadQaEnvironment, readQaJson, qaRoot } from './runtime-config.mjs';
import { launchQaChrome } from './browser-cdp.mjs';
const recover = process.argv[2] === 'recover';
if (process.argv[2] && !recover) throw Error('QA_BROWSER_ACTION_INVALID');
const { env, settings } = await loadQaEnvironment(), pool = createMysqlPool(env), accounts = (await readQaJson('config/accounts.json')).accounts, fixture = await readQaJson('reports/fixtures.json'), state = await readQaJson('reports/staffing-replacement-state.json');
const report = { at: new Date().toISOString(), mode: recover ? 'Recover the already committed UI operation; blocked network probes cannot mutate DB' : 'One UI replacement, one injected network failure then actual retry', status: 'NOT_RUN', checks: [], javascriptExceptions: 0 }; let cdp, step = 'preflight';
const check = (name, ok, classification = 'REAL_PASS') => { report.checks.push({ name, status: ok ? classification : 'FAIL' }); if (!ok) throw Error('QA_REPLACEMENT_BROWSER_ASSERTION_FAILED'); };
try {
  await assertFixtureTarget(pool, env);
  if (state.phase !== 'READY_FOR_BROWSER' || state.marker !== fixture.marker) throw Error('QA_REPLACEMENT_BROWSER_PHASE_INVALID');
  const [before] = await pool.execute('SELECT status,staffing_snapshot FROM bookings WHERE id=?', [state.bookingId]);
  const snapshot = typeof before[0]?.staffing_snapshot === 'string' ? JSON.parse(before[0].staffing_snapshot) : before[0]?.staffing_snapshot;
  let draftAssignmentId = state.oldAssignmentId, draftEmployeeId = state.input.replacementEmployeeId, draftReason = state.input.reason;
  if (recover) {
    const [history] = await pool.execute('SELECT note FROM booking_status_history WHERE booking_id=? ORDER BY id', [state.bookingId]);
    const event = history.map(h => { try { return JSON.parse(h.note); } catch { return null; } }).find(e => e?.version === 1 && e.type === 'ADMIN_STAFF_REPLACED' && e.operationId === snapshot?.planId);
    if (!event || event.previousSnapshot.planId !== state.planId || event.actorUserId !== String(accounts.find(a => a.role === 'ADMIN').userId) || event.resultSnapshot.requiredStaffCount !== 1) throw Error('QA_RECOVERY_RECEIPT_NOT_VERIFIED');
    const original = { expectedPlanId: state.planId, assignmentId: state.oldAssignmentId, replacementEmployeeId: state.input.replacementEmployeeId, operationId: event.operationId, reason: state.input.reason };
    if (event.requestHash !== createHash('sha256').update(JSON.stringify(original)).digest('hex')) throw Error('QA_RECOVERY_REQUEST_HASH_MISMATCH');
    state.input = original; state.newAssignmentId = snapshot.assignmentIds[0];
    draftAssignmentId = state.newAssignmentId; draftEmployeeId = event.previousSnapshot.employeeIds[0]; draftReason = fixture.marker + ' blocked network probe only';
    report.diagnostic = 'The original UI confirmation committed once before the harness aborted on OPTIONS. Durable audit verified; no original mutation is resubmitted here.';
  }
  check('Only the attested synthetic booking and expected durable plan are used', before[0]?.status === 'CONFIRMED' && (recover ? snapshot?.previousPlanId === state.planId : snapshot?.planId === state.planId));
  const [draftBefore] = await pool.execute('SELECT status FROM assignments WHERE id=?', [draftAssignmentId]);
  const [countBefore] = await pool.execute('SELECT COUNT(*) AS count FROM notifications WHERE booking_id=?', [state.bookingId]);
  cdp = await launchQaChrome(); cdp.events.push(method => { if (method === 'Runtime.exceptionThrown') report.javascriptExceptions++; });
  const page = await cdp.newPage(), account = accounts.find(a => a.role === 'ADMIN'); step = 'login';
  await page.navigate('http://localhost:' + settings.ports.adminFrontend + '/dang-nhap'); await page.until('document.querySelector("input[type=password]")!==null');
  await page.input('input[type=text]', account.phone); await page.input('input[type=password]', account.password); await page.click('document.querySelector("button[type=submit]")'); await page.until('!location.pathname.includes("dang-nhap")&&document.querySelector("input[type=password]")===null');
  await page.navigate('http://localhost:' + settings.ports.adminFrontend + '/don/' + state.bookingId); await page.until('Array.from(document.querySelectorAll("button")).some(e=>e.innerText.trim()==="Thay nhân viên")');
  const button = label => 'Array.from(document.querySelectorAll("button")).find(e=>e.innerText.trim()===' + JSON.stringify(label) + ')';
  const oldSelector = 'select[aria-label="Nhân viên cần thay"]', newSelector = 'select[aria-label="Nhân viên thay thế"]';
  await page.click(button('Thay nhân viên')); await page.until('document.querySelector(' + JSON.stringify(oldSelector) + ')!==null');
  check('Replacement form opens with explicit before-start consequences', await page.evaluate('document.body.innerText.includes("Phân công cũ được hủy và giữ trong lịch sử")'));
  const select = async (label, value) => page.evaluate('(()=>{const e=document.querySelector('+JSON.stringify('select[aria-label="'+label+'"]')+');e.value='+JSON.stringify(value)+';e.dispatchEvent(new Event("change",{bubbles:true}));return e.value})()');
  step = 'draft'; await select('Nhân viên cần thay', draftAssignmentId); await select('Nhân viên thay thế', draftEmployeeId); await page.input('textarea[aria-label="Lý do thay nhân viên"]', draftReason);
  await page.click(button('Hủy thao tác')); await page.until('document.querySelector('+JSON.stringify(oldSelector)+')===null'); check('Cancel closes the draft without mutation', true);
  const [unchanged] = await pool.execute('SELECT status FROM assignments WHERE id=?', [draftAssignmentId]); check('Cancel preserves the current assignment state in MySQL', unchanged[0]?.status === draftBefore[0]?.status);
  await page.click(button('Thay nhân viên')); await page.until('document.querySelector('+JSON.stringify(oldSelector)+')!==null');
  step = 'responsive'; for (const width of [375, 390, 768, 1440]) { await page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 }); check('Replacement form no whole-page overflow ' + width, await page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')); await page.screenshot(await qaArtifactPath('admin-replacement-' + width + '.png')); }
  await page.send('Page.bringToFront'); await page.evaluate('document.querySelector('+JSON.stringify(oldSelector)+').focus()'); await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 }); await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
  check('Keyboard Tab moves between labelled replacement selects', await page.evaluate('document.activeElement?.getAttribute("aria-label")==="Nhân viên thay thế"'));
  await page.click(button('Kiểm tra thay nhân viên')); check('Explicit confirmation is required before a request', await page.evaluate('document.body.innerText.includes("Đơn dịch vụ vẫn được giữ")'));
  const captured = []; let injected = false, transportErrors = 0;
  cdp.events.push((method, params, sessionId) => {
    if (method !== 'Fetch.requestPaused' || sessionId !== page.sessionId) return;
    if (params.request.method !== 'POST') { void page.send('Fetch.continueRequest', { requestId: params.requestId }).catch(() => { transportErrors++; }); return; }
    let body; try { body = JSON.parse(params.request.postData); } catch { transportErrors++; void page.send('Fetch.failRequest', { requestId: params.requestId, errorReason: 'Failed' }).catch(() => {}); return; }
    captured.push(body); const fail = recover || !injected; injected = true;
    void page.send(fail ? 'Fetch.failRequest' : 'Fetch.continueRequest', { requestId: params.requestId, ...(fail ? { errorReason: 'Failed' } : {}) }).catch(() => { transportErrors++; });
  });
  await page.send('Fetch.enable', { patterns: [{ urlPattern: 'http://localhost:' + settings.ports.gateway + '/api/v1/admin/orders/' + state.bookingId + '/staffing/replacements', requestStage: 'Request' }] });
  step = 'network-fault'; await page.click(button('Xác nhận thay nhân viên')); const retryReady = 'Array.from(document.querySelectorAll("button")).some(e=>e.innerText.trim()==="Thử lại cùng yêu cầu"&&!e.disabled)'; await page.until(retryReady);
  check('Injected network failure shows error and locks the immutable draft', captured.length === 1 && await page.evaluate('document.querySelector("[role=alert]")!==null&&document.querySelector('+JSON.stringify(oldSelector)+').matches(":disabled")'), 'MOCK_PASS');
  step = 'retry'; await page.click(button('Thử lại cùng yêu cầu')); await page.until(recover ? retryReady : 'document.body.innerText.includes("Đã thay nhân viên")');
  check('Retry preserves the exact body and operation identity', captured.length === 2 && JSON.stringify(captured[0]) === JSON.stringify(captured[1]) && transportErrors === 0, recover ? 'MOCK_PASS' : 'REAL_PASS');
  const [saved] = await pool.execute('SELECT staffing_snapshot FROM bookings WHERE id=?', [state.bookingId]), next = typeof saved[0].staffing_snapshot === 'string' ? JSON.parse(saved[0].staffing_snapshot) : saved[0].staffing_snapshot;
  if (recover) { const [after] = await pool.execute('SELECT COUNT(*) AS count FROM notifications WHERE booking_id=?', [state.bookingId]); check('Blocked transport probes never create a second replacement or notification', JSON.stringify(next) === JSON.stringify(snapshot) && String(after[0].count) === String(countBefore[0].count)); }
  else { check('Real retry persists the exact replacement snapshot', next.planId === captured[0].operationId && next.employeeIds.length === 1 && next.employeeIds[0] === state.input.replacementEmployeeId && next.previousPlanId === state.planId); state.input = captured[0]; state.newAssignmentId = next.assignmentIds[0]; }
  state.phase = 'UI_REPLACED'; await fs.writeFile(qaRoot + '/reports/staffing-replacement-state.json', JSON.stringify(state, null, 2));
  step = 'f5'; await page.send('Fetch.disable'); await page.send('Page.reload', { ignoreCache: false }); await page.until('document.body.innerText.includes("Đã chốt 1 nhân viên")'); check('Admin F5 retains session and the saved replacement', !await page.evaluate('location.pathname.includes("dang-nhap")'));
  check('Browser has no application JavaScript exceptions', report.javascriptExceptions === 0); report.status = 'PASS'; report.bookingId = state.bookingId;
} catch (error) { report.status = 'FAIL'; report.step = step; report.code = error.code || (/^[A-Z0-9_]+$/.test(error.message) ? error.message : 'QA_REPLACEMENT_BROWSER_FAILED'); process.exitCode = 1; }
finally { await pool.end(); if (cdp) { try { await cdp.send('Browser.close'); } catch {} cdp.disconnect(); } await writeQaArtifact('staffing-replacement-browser.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report)); }
