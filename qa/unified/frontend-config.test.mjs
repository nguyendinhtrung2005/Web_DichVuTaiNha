import test from 'node:test';import assert from 'node:assert/strict';
import {matchesGeneratedNextEnvReferences,matchesPublicFrontendSource,qaTaskRoot,qaBrowserStartupBlock,frontendResourceBlock,qaStartupResourceBlock,frontendEnvironment,matchesPreparedFrontendSource,frontendCoexistenceBlock} from './frontend-config.mjs';
const GiB=2**30,baseline={cFree:10*GiB,maximumCDrop:GiB/2},state={cFree:10*GiB,eFree:20*GiB,freeMemory:5*GiB};
test('resource gate requires C above8.63GiB, RAM3GiB and the fixed0.5GiB maximum drop',()=>{assert.equal(frontendResourceBlock(state,baseline),null);for(const change of [{cFree:9.5*GiB},{cFree:8.62*GiB},{eFree:GiB-1},{freeMemory:3*GiB-1}])assert.equal(typeof frontendResourceBlock({...state,...change},baseline),'string');});
test('resource gate fails closed for missing or malformed baseline/state',()=>{for(const pair of [[null,baseline],[state,null],[{...state,cFree:NaN},baseline],[state,{...baseline,maximumCDrop:-1}]])assert.equal(frontendResourceBlock(...pair),'QA_RESOURCE_STATE_INVALID');});
const settings={purpose:'cleanhome-unified-disposable-qa',ports:{gateway:4300,nativeAuth:4311,nativeStaff:4315,customerFrontend:3401,adminFrontend:3403,staffFrontend:3402}};
test('all frontend child environments exclude inherited DB, provider, JWT and service credentials',()=>{for(const role of ['admin','staff','customer']){const env=frontendEnvironment(settings,role,'dev',{PATH:'E:/node',DB_PASSWORD:'synthetic-private',STAFF_SUPPORT_AI_API_KEY:'synthetic-private',JWT_PRIVATE_KEY_FILE:'synthetic-private',ORDER_SERVICE_TOKEN:'synthetic-private',TEMP:'C:/Temp'});assert.equal(JSON.stringify(env).includes('synthetic-private'),false);assert.equal(env.TEMP,'E:/CleanHome_Unified_QA/temp');assert.equal(env.NEXT_PUBLIC_API_URL,'http://localhost:4300/api/v1');assert.equal(env.NEXT_PUBLIC_USE_MOCK,'false');}});
test('Staff BFF gets server-side isolated session paths while refresh and external AI stay disabled',()=>{const env=frontendEnvironment(settings,'staff','dev');assert.equal(env.AUTH_SERVICE_URL,'http://127.0.0.1:4311');assert.equal(env.STAFF_SERVICE_URL,'http://127.0.0.1:4315');assert.equal(env.STAFF_SESSION_RENEWAL_ENABLED,'false');assert.equal(env.STAFF_SUPPORT_AI_ENABLED,'false');assert.ok(!Object.keys(env).some(k=>k.startsWith('NEXT_PUBLIC_')&&/KEY|TOKEN|PASSWORD|SECRET/.test(k)));});
test('frontend config refuses unknown roles, mode and unrelated QA storage purpose',()=>{for(const input of [[settings,'unknown','dev'],[settings,'staff','unknown'],[{...settings,purpose:'production'},'admin','build']])assert.throws(()=>frontendEnvironment(...input));});
test('QA source attestation normalizes Windows separators and case, but refuses an unrelated checkout',()=>{
 const p={sourceRoot:'E:/Source/Unified',runtimeRoot:'E:/CleanHome_Unified_QA/runtime/abcd'},slash=String.fromCharCode(92);
 assert.equal(matchesPreparedFrontendSource(p,['e:','Source','Unified'].join(slash)),true);
 assert.equal(matchesPreparedFrontendSource(p,['E:','CleanHome_Unified_QA','runtime','abcd'].join(slash)),true);
 assert.equal(matchesPreparedFrontendSource(p,'E:/Different'),false);
});
test('browser API and all frontend origins share localhost so SameSite cookies survive navigation/F5',()=>{for(const role of ['admin','customer','staff']){const e=frontendEnvironment(settings,role,'dev');for(const site of ['NEXT_PUBLIC_CUSTOMER_URL','NEXT_PUBLIC_ADMIN_URL','NEXT_PUBLIC_STAFF_URL'])assert.equal(new URL(e.NEXT_PUBLIC_API_URL).hostname,new URL(e[site]).hostname);}});
test('only distinct built production servers can coexist; dev/build and duplicate roles fail closed',()=>{assert.equal(frontendCoexistenceBlock('start','staff',[{role:'admin',action:'start'},{role:'customer',action:'start'}]),null);for(const [action,role,active]of [['dev','staff',[{role:'admin',action:'start'}]],['build','staff',[{role:'admin',action:'start'}]],['start','staff',[{role:'admin',action:'dev'}]],['start','staff',[{role:'staff',action:'start'}]]])assert.equal(typeof frontendCoexistenceBlock(action,role,active),'string');});
test('startup and running watchdog enforce identical strict C8.63GiB and RAM3GiB boundaries',()=>{
 const floor=Math.floor(8.63*GiB),s={...state,cFree:floor+1,freeMemory:3*GiB},b={...baseline,cFree:floor+1};
 for(const guard of [frontendResourceBlock,qaStartupResourceBlock,qaBrowserStartupBlock]){
  assert.equal(guard(s,b),null);assert.equal(guard({...s,cFree:floor},b),'QA_C_BELOW_8_63_GIB');assert.equal(guard({...s,freeMemory:3*GiB-1},b),'QA_MEMORY_LOW');assert.equal(guard(s,null),'QA_RESOURCE_STATE_INVALID');assert.equal(guard({...state,cFree:9.5*GiB},baseline),'QA_C_DROP_LIMIT');
 }
});

test('isolated D task storage moves only new TEMP/cache/log while BFF secrets and sessions remain E',()=>{const taskStorageRoot='D:/CleanHome_Unified_QA_Tasks/reschedule-qa-123',setting={...settings,taskStorageRoot};const env=frontendEnvironment(setting,'staff','start');assert.equal(qaTaskRoot(setting),taskStorageRoot);assert.equal(env.TEMP,taskStorageRoot+'/temp');assert.equal(env.NPM_CONFIG_CACHE,taskStorageRoot+'/cache/npm');assert.equal(env.NPM_CONFIG_LOGS_DIR,taskStorageRoot+'/logs');assert.equal(env.STAFF_SESSION_DIR,'E:/CleanHome_Unified_QA/sessions/staff');assert.equal(env.STAFF_SESSION_KEY_FILE,'E:/CleanHome_Unified_QA/config/staff-session.key');});
test('task storage rejects shared roots, C, traversal, arbitrary D locations and malformed config',()=>{for(const value of [null,12,'C:/Temp','D:/','D:/Other/qa','D:/CleanHome_Unified_QA_Tasks/../escape','D:/CleanHome_Unified_QA_Tasks/a/child','D:/CleanHome_Unified_QA_Tasks/a/'])assert.throws(()=>qaTaskRoot({...settings,taskStorageRoot:value}),/QA_TASK_STORAGE_INVALID/);assert.equal(qaTaskRoot(settings),'E:/CleanHome_Unified_QA');});

test('Chrome startup refuses RAM below3GiB and C at or below8.63GiB without resetting baseline',()=>{assert.equal(qaBrowserStartupBlock({...state,freeMemory:3*GiB},baseline),null);for(const freeMemory of [3*GiB-1,2*GiB])assert.equal(qaBrowserStartupBlock({...state,freeMemory},baseline),'QA_MEMORY_LOW');assert.equal(qaBrowserStartupBlock({...state,cFree:Math.floor(8.63*GiB)},{...baseline,cFree:Math.floor(8.63*GiB)}),'QA_C_BELOW_8_63_GIB');assert.equal(qaBrowserStartupBlock(state,null),'QA_RESOURCE_STATE_INVALID');});

const frontA={path:'frontend/apps/customer/page.tsx',bytes:10,sha256:'a'.repeat(64)},frontB={path:'frontend/packages/ui/button.tsx',bytes:20,sha256:'b'.repeat(64)};
test('QA can reuse identical frontend inputs after backend/QA-only edits',()=>{assert.equal(matchesPublicFrontendSource({files:[frontA,{path:'backend/app.js'},frontB]},{publicFiles:[frontB,frontA],fingerprint:'previous-backend-version'}),true);});
test('QA build reuse rejects changed, missing or extra frontend input',()=>{for(const publicFiles of [[{...frontA,sha256:'c'.repeat(64)},frontB],[frontA],[frontA,frontB,{...frontA,path:'frontend/extra.ts'}]])assert.equal(matchesPublicFrontendSource({files:[frontA,frontB]},{publicFiles}),false);});
test('QA build reuse rejects duplicate, malformed and traversing manifest inputs',()=>{for(const publicFiles of [[frontA,frontA],[{...frontA,path:'frontend/../private.key'}],[{...frontA,sha256:'bad'}],[]])assert.equal(matchesPublicFrontendSource({files:publicFiles},{publicFiles}),false);assert.equal(matchesPublicFrontendSource(null,null),false);for(const files of [{},12,'bad'])assert.equal(matchesPublicFrontendSource({files},{publicFiles:[frontA]}),false);});

const generatedNextEnv=['/// <reference types="next" />','/// <reference types="next/image-types/global" />','import "./.next/types/routes.d.ts";','import "./.next/types/root-params.d.ts";','','// NOTE: This file should not be edited','// see https://nextjs.org/docs/app/api-reference/config/typescript for more information.',''].join('\n');
test('existing production build accepts only standard dev/prod Next generated type-reference differences',()=>{const dev=generatedNextEnv.replaceAll('./.next/types/','./.next/dev/types/');for(const role of ['customer','admin','staff'])assert.equal(matchesGeneratedNextEnvReferences('frontend/apps/'+role+'/next-env.d.ts',generatedNextEnv,dev),true);});
test('generated reference equivalence handles only CRLF normalization, without requiring output edits',()=>{assert.equal(matchesGeneratedNextEnvReferences('frontend/apps/customer/next-env.d.ts',generatedNextEnv.replaceAll('\n','\r\n'),generatedNextEnv),true);});
test('generated type-reference exception rejects extra code, foreign imports, missing marker and non-generated paths',()=>{for(const modified of [generatedNextEnv+'export {};\n',generatedNextEnv.replace('./.next/types/routes.d.ts','../../other/routes.d.ts'),generatedNextEnv.replace('// NOTE: This file should not be edited','// custom')])assert.equal(matchesGeneratedNextEnvReferences('frontend/apps/customer/next-env.d.ts',modified,modified),false);for(const path of ['frontend/apps/customer/tsconfig.json','frontend/packages/core/next-env.d.ts','frontend/apps/../next-env.d.ts'])assert.equal(matchesGeneratedNextEnvReferences(path,generatedNextEnv,generatedNextEnv),false);});


test('owner pause decision: Staff QA defaults to canonical Leaflet while Google remains disabled',async()=>{
 const {staffMapsConfig}=await import('../../frontend/apps/staff/lib/server/maps-config.mjs');
 for(const mode of ['dev','build','start']){
  const env=frontendEnvironment(settings,'staff',mode);
  assert.equal(env.STAFF_MAPS_ENABLED,'true');assert.equal(env.STAFF_MAPS_PROVIDER,'tiles');
  assert.equal(env.GOOGLE_MAPS_ENABLED,'false');
  const config=staffMapsConfig(env);assert.equal(config.tileUrl,'https://tile.openstreetmap.org/{z}/{x}/{y}.png');assert.equal('browserKey' in config,false);
 }
});
test('owner pause decision: inherited provider keys cannot activate Google or replace Leaflet QA tiles',async()=>{
 const {staffMapsConfig}=await import('../../frontend/apps/staff/lib/server/maps-config.mjs');
 const inherited={STAFF_MAPS_PROVIDER:'google',GOOGLE_MAPS_ENABLED:'true',GOOGLE_MAPS_BROWSER_API_KEY:'mock-only-not-valid-no-network',STAFF_MAP_TILE_URL:'https://tiles.invalid/{z}/{x}/{y}.png',VNPAY_ENABLED:'true',BANK_TRANSFER_ACCOUNT_NUMBER:'DO_NOT_INHERIT'};
 const env=frontendEnvironment(settings,'staff','start',inherited);
 assert.equal(env.STAFF_MAPS_PROVIDER,'tiles');assert.equal(env.GOOGLE_MAPS_ENABLED,'false');assert.equal(env.GOOGLE_MAPS_BROWSER_API_KEY,undefined);
 assert.equal(env.VNPAY_ENABLED,undefined);assert.equal(env.BANK_TRANSFER_ACCOUNT_NUMBER,undefined);assert.equal(staffMapsConfig(env).tileUrl,'https://tile.openstreetmap.org/{z}/{x}/{y}.png');
});
test('owner pause decision: Leaflet QA does not inject Staff provider/session settings into Customer or Admin',()=>{
 for(const role of ['customer','admin']){const env=frontendEnvironment(settings,role,'build');assert.equal(env.STAFF_MAPS_ENABLED,undefined);assert.equal(env.GOOGLE_MAPS_BROWSER_API_KEY,undefined);assert.equal(env.STAFF_SESSION_DIR,undefined);}
});
