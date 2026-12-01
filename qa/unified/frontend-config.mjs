import os from 'node:os';
import fs from 'node:fs/promises';
export function frontendResourceBlock(state, baseline) {
  if (!state || !baseline || !Number.isSafeInteger(baseline.cFree) || !Number.isSafeInteger(baseline.maximumCDrop)
    || baseline.maximumCDrop <= 0 || ![state.cFree, state.eFree, state.freeMemory].every(Number.isSafeInteger)) return 'QA_RESOURCE_STATE_INVALID';
  if (baseline.cFree - state.cFree >= baseline.maximumCDrop) return 'QA_C_DROP_LIMIT';
  if (state.cFree <= Math.floor(8.63 * 2 ** 30)) return 'QA_C_BELOW_8_63_GIB';
  if (state.eFree < 2 ** 30) return 'QA_E_STORAGE_LOW';
  if (state.freeMemory < 3 * 2 ** 30) return 'QA_MEMORY_LOW';
  return null;
}
/** One approved resource floor applies to startup and the running watchdog. */
export function qaStartupResourceBlock(state, baseline) {
  return frontendResourceBlock(state, baseline);
}
/** Chrome follows the same disk/RAM guard throughout acceptance. */
export function qaBrowserStartupBlock(state, baseline) {
  return qaStartupResourceBlock(state, baseline);
}
export async function readFrontendResources() {
  const [c, e] = await Promise.all([fs.statfs('C:/'), fs.statfs('E:/')]);
  return { at: new Date().toISOString(), cFree: c.bavail * c.bsize, eFree: e.bavail * e.bsize, freeMemory: os.freemem() };
}
/** Optional new task storage; existing database, credentials and sessions remain on E. */
export function qaTaskRoot(settings) {
  if (settings?.taskStorageRoot === undefined) return 'E:/CleanHome_Unified_QA';
  if (typeof settings.taskStorageRoot !== 'string') throw Error('QA_TASK_STORAGE_INVALID');
  const value = settings.taskStorageRoot.replaceAll('\\', '/');
  if (!/^D:\/CleanHome_Unified_QA_Tasks\/[a-z0-9-]{1,80}$/i.test(value)) throw Error('QA_TASK_STORAGE_INVALID');
  return value;
}
/** Reuse the configured task root; build outputs/database/session control remain on E. */
export function qaTaskPaths(settings) {
  const root = qaTaskRoot(settings);
  return {root, temp:root+'/temp', npmCache:root+'/cache/npm', logs:root+'/logs', browser:root+'/browser', artifacts:root+'/artifacts', mysqlTemp:root+'/temp/mysql', mysqlLogs:root+'/logs/mysql'};
}
export function qaTaskEnvironment(settings) {
  const paths = qaTaskPaths(settings);
  return {TEMP:paths.temp, TMP:paths.temp, NPM_CONFIG_CACHE:paths.npmCache, NPM_CONFIG_LOGS_DIR:paths.logs, CLEANHOME_QA_ARTIFACTS_DIR:paths.artifacts};
}
export function frontendEnvironment(settings, role, mode, inherited = {}, {publicSandbox=false} = {}) {
  if(typeof publicSandbox!=='boolean'||publicSandbox&&(role!=='customer'||!['build','start'].includes(mode)))throw Error('QA_PUBLIC_FRONTEND_PROFILE_INVALID');
  if (settings?.purpose !== 'cleanhome-unified-disposable-qa' || !['customer','admin','staff'].includes(role) || !['dev','build','start'].includes(mode)) throw Error('QA_FRONTEND_CONFIG_INVALID');
  const allowed = ['PATH','Path','SystemRoot','SYSTEMROOT','ComSpec','COMSPEC','USERPROFILE','LOCALAPPDATA','APPDATA','PATHEXT','WINDIR'];
  const env = Object.fromEntries(allowed.filter(k => inherited[k]).map(k => [k, inherited[k]]));
  const qa = 'E:/CleanHome_Unified_QA';
  return {...env, NODE_ENV:mode === 'dev' ? 'development':'production', ...qaTaskEnvironment(settings), NEXT_TELEMETRY_DISABLED:'1', NODE_OPTIONS:'--max-old-space-size=2048',
    NEXT_PUBLIC_APP_ROLE:role, NEXT_PUBLIC_API_URL:'http://localhost:'+settings.ports.gateway+'/api/v1', NEXT_PUBLIC_USE_MOCK:'false', NEXT_PUBLIC_PORTAL_API_ENABLED:'true',
    NEXT_PUBLIC_CUSTOMER_URL:'http://localhost:'+settings.ports.customerFrontend, NEXT_PUBLIC_ADMIN_URL:'http://localhost:'+settings.ports.adminFrontend, NEXT_PUBLIC_STAFF_URL:'http://localhost:'+settings.ports.staffFrontend,
    ...(publicSandbox ? {NEXT_PUBLIC_API_URL:'/api/v1',NEXT_PUBLIC_CUSTOMER_URL:'/'} : {}),
    ...(role === 'staff' ? { STAFF_APP_ORIGIN:'http://localhost:'+settings.ports.staffFrontend, AUTH_SERVICE_URL:'http://127.0.0.1:'+settings.ports.nativeAuth, STAFF_SERVICE_URL:'http://127.0.0.1:'+settings.ports.nativeStaff,
      STAFF_SESSION_DIR:qa+'/sessions/staff', STAFF_SESSION_KEY_FILE:qa+'/config/staff-session.key', STAFF_SESSION_RENEWAL_ENABLED:'false', STAFF_SESSION_MAX_AGE_SECONDS:'900', STAFF_SUPPORT_AI_ENABLED:'false', STAFF_REVIEWS_API_ENABLED:'false', STAFF_MAPS_ENABLED:'true', STAFF_MAPS_PROVIDER:'tiles', STAFF_MAP_TILE_URL:'https://tile.openstreetmap.org/{z}/{x}/{y}.png', GOOGLE_MAPS_ENABLED:'false' } : {})};
}
/** Build-time public API configuration is part of cache identity, independent of source SHA. */
export function matchesFrontendCompileProfile(built,publicSandbox=false){
 return typeof publicSandbox==='boolean'&&Boolean(built)&&(built.compileProfile||'local-v1')===(publicSandbox?'public-customer-same-origin-v1':'local-v1');
}
export function matchesPreparedFrontendSource(prepared, sourceRoot) {
  const canonical = p => typeof p === 'string' ? p.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() : '';
  return Boolean(canonical(sourceRoot)) && [prepared?.sourceRoot, prepared?.runtimeRoot].some(p => canonical(p) === canonical(sourceRoot));
}
/** Backend/QA-only edits may reuse a build only when every public frontend input is identical. */
export function matchesPublicFrontendSource(prepared, built) {
  const expected = Array.isArray(prepared?.files) ? prepared.files.filter(f => typeof f?.path === 'string' && f.path.startsWith('frontend/')) : null;
  const actual = built?.publicFiles;
  const keys = entries => {
    if (!Array.isArray(entries) || !entries.length) return null;
    const seen = new Set(), result = [];
    for (const file of entries) {
      if (typeof file?.path !== 'string' || !file.path.startsWith('frontend/') || file.path.includes('\\') || file.path.split('/').some(p => !p || p === '.' || p === '..') || !/^[a-f0-9]{64}$/.test(file.sha256) || !Number.isSafeInteger(file.bytes) || file.bytes < 0 || seen.has(file.path)) return null;
      seen.add(file.path); result.push(file.path + ':' + file.bytes + ':' + file.sha256);
    }
    return result.sort();
  };
  const a = keys(expected), b = keys(actual);
  return Boolean(a && b && a.length === b.length && a.every((key, index) => key === b[index]));
}
/** Next changes only these generated declaration references between dev and production. */
export function matchesGeneratedNextEnvReferences(relative, built, original) {
  if (!/^frontend\/apps\/(?:customer|admin|staff)\/next-env\.d\.ts$/.test(relative) || typeof built !== 'string' || typeof original !== 'string') return false;
  const template = [
    '/// <reference types="next" />',
    '/// <reference types="next/image-types/global" />',
    'import "./.next/types/routes.d.ts";',
    'import "./.next/types/root-params.d.ts";',
    '',
    '// NOTE: This file should not be edited',
    '// see https://nextjs.org/docs/app/api-reference/config/typescript for more information.',
    '',
  ].join('\n');
  const canonical = value => value.replaceAll('\r\n', '\n').replaceAll('import "./.next/dev/types/', 'import "./.next/types/');
  return canonical(built) === template && canonical(original) === template;
}
/** Production servers are lightweight; keep dev/build exclusive, never duplicate a role. */
export function frontendCoexistenceBlock(action, role, active) {
  if (active.some(p => p.role === role)) return 'QA_FRONTEND_ALREADY_RUNNING';
  if (active.length && (action !== 'start' || active.some(p => p.action !== 'start'))) return 'QA_ANOTHER_FRONTEND_ALREADY_RUNNING';
  if (active.length >= 3) return 'QA_FRONTEND_PROCESS_LIMIT';
  return null;
}