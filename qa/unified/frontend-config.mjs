import os from 'node:os';
import fs from 'node:fs/promises';
export function frontendResourceBlock(state, baseline) {
  if (!state || !baseline || !Number.isSafeInteger(baseline.cFree) || !Number.isSafeInteger(baseline.maximumCDrop)
    || baseline.maximumCDrop <= 0 || ![state.cFree, state.eFree, state.freeMemory].every(Number.isSafeInteger)) return 'QA_RESOURCE_STATE_INVALID';
  if (baseline.cFree - state.cFree >= baseline.maximumCDrop) return 'QA_C_DROP_LIMIT';
  if (state.cFree < 8 * 2 ** 30) return 'QA_C_BELOW_8_GIB';
  if (state.eFree < 2 ** 30) return 'QA_E_STORAGE_LOW';
  if (state.freeMemory < 768 * 2 ** 20) return 'QA_MEMORY_LOW';
  return null;
}
export async function readFrontendResources() {
  const [c, e] = await Promise.all([fs.statfs('C:/'), fs.statfs('E:/')]);
  return { at: new Date().toISOString(), cFree: c.bavail * c.bsize, eFree: e.bavail * e.bsize, freeMemory: os.freemem() };
}
export function frontendEnvironment(settings, role, mode, inherited = {}) {
  if (settings?.purpose !== 'cleanhome-unified-disposable-qa' || !['customer','admin','staff'].includes(role) || !['dev','build','start'].includes(mode)) throw Error('QA_FRONTEND_CONFIG_INVALID');
  const allowed = ['PATH','Path','SystemRoot','SYSTEMROOT','ComSpec','COMSPEC','USERPROFILE','LOCALAPPDATA','APPDATA','PATHEXT','WINDIR'];
  const env = Object.fromEntries(allowed.filter(k => inherited[k]).map(k => [k, inherited[k]]));
  const qa = 'E:/CleanHome_Unified_QA';
  return {...env, NODE_ENV:mode === 'dev' ? 'development':'production', TEMP:qa+'/temp', TMP:qa+'/temp', NPM_CONFIG_CACHE:qa+'/cache/npm', NPM_CONFIG_LOGS_DIR:qa+'/logs', NEXT_TELEMETRY_DISABLED:'1', NODE_OPTIONS:'--max-old-space-size=2048',
    NEXT_PUBLIC_APP_ROLE:role, NEXT_PUBLIC_API_URL:'http://localhost:'+settings.ports.gateway+'/api/v1', NEXT_PUBLIC_USE_MOCK:'false', NEXT_PUBLIC_PORTAL_API_ENABLED:'true',
    NEXT_PUBLIC_CUSTOMER_URL:'http://localhost:'+settings.ports.customerFrontend, NEXT_PUBLIC_ADMIN_URL:'http://localhost:'+settings.ports.adminFrontend, NEXT_PUBLIC_STAFF_URL:'http://localhost:'+settings.ports.staffFrontend,
    ...(role === 'staff' ? { STAFF_APP_ORIGIN:'http://localhost:'+settings.ports.staffFrontend, AUTH_SERVICE_URL:'http://127.0.0.1:'+settings.ports.nativeAuth, STAFF_SERVICE_URL:'http://127.0.0.1:'+settings.ports.nativeStaff,
      STAFF_SESSION_DIR:qa+'/sessions/staff', STAFF_SESSION_KEY_FILE:qa+'/config/staff-session.key', STAFF_SESSION_RENEWAL_ENABLED:'false', STAFF_SESSION_MAX_AGE_SECONDS:'900', STAFF_SUPPORT_AI_ENABLED:'false', STAFF_REVIEWS_API_ENABLED:'false', STAFF_MAPS_ENABLED:'false' } : {})};
}
export function matchesPreparedFrontendSource(prepared, sourceRoot) {
  const canonical = p => typeof p === 'string' ? p.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() : '';
  return Boolean(canonical(sourceRoot)) && [prepared?.sourceRoot, prepared?.runtimeRoot].some(p => canonical(p) === canonical(sourceRoot));
}
/** Production servers are lightweight; keep dev/build exclusive, never duplicate a role. */
export function frontendCoexistenceBlock(action, role, active) {
  if (active.some(p => p.role === role)) return 'QA_FRONTEND_ALREADY_RUNNING';
  if (active.length && (action !== 'start' || active.some(p => p.action !== 'start'))) return 'QA_ANOTHER_FRONTEND_ALREADY_RUNNING';
  if (active.length >= 3) return 'QA_FRONTEND_PROCESS_LIMIT';
  return null;
}