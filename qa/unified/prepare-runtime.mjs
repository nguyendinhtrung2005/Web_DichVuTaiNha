// Copy public source only into a versioned E runtime; do not change Git or installed dependencies.
import fs from 'node:fs/promises';
import {applyQaTaskEnvironment} from './task-storage.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const sourceRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),qa='E:/CleanHome_Unified_QA';
const git=(...args)=>execFileSync('git',['-c','safe.directory='+sourceRoot,'-C',sourceRoot,...args],{env:{...process.env,GIT_OPTIONAL_LOCKS:'0'},stdio:['ignore','pipe','pipe'],encoding:'utf8',maxBuffer:32*1024*1024});
if(git('branch','--show-current').trim()!=='fix/cleanhome-unified-integration'||git('ls-files','-u').trim())throw Error('QA_SOURCE_BRANCH_OR_CONFLICT_INVALID');
const settings=JSON.parse(await fs.readFile(qa+'/config/settings.json','utf8'));if(settings.purpose!=='cleanhome-unified-disposable-qa')throw Error('QA_STORAGE_INVALID');
await applyQaTaskEnvironment(settings);
const excluded=/(^|\/)(?:node_modules|\.next|dist|\.private|secrets?|credentials|\.test-artifacts)(\/|$)|(?:^|\/)\.env(?:$|\.(?!example$|sample$|template$))|\.(?:key|pem|p12|pfx|log|dump)$/i;
const files=[...new Set([...git('ls-files','-z').split('\0'),...git('ls-files','--others','--exclude-standard','-z').split('\0')].filter(Boolean))].filter(p=>!excluded.test(p)).sort();
const manifest=[];
for(const file of files){const stat=await fs.lstat(path.join(sourceRoot,file));if(!stat.isFile()||stat.isSymbolicLink())continue;const bytes=await fs.readFile(path.join(sourceRoot,file));manifest.push({path:file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});}
const fingerprint=createHash('sha256').update(JSON.stringify(manifest)).digest('hex'),runtimeRoot=qa+'/runtime/'+fingerprint.slice(0,16);
let dependencies;try{dependencies=JSON.parse(await fs.readFile(qa+'/config/dependency-roots.json','utf8'));}catch(error){if(error.code!=='ENOENT')throw error;dependencies={backend:sourceRoot+'/backend/node_modules',frontend:sourceRoot+'/frontend/node_modules',native:Object.fromEntries(['auth-service','order-service','staff-service'].map(name=>[name,sourceRoot+'/backend/'+name+'/node_modules'])),leaflet:sourceRoot+'/frontend/packages/ui/node_modules/leaflet',typesLeaflet:sourceRoot+'/frontend/packages/ui/node_modules/@types/leaflet',typesGeojson:sourceRoot+'/frontend/packages/ui/node_modules/@types/geojson'};}
for(const target of [dependencies.backend,dependencies.frontend,...Object.values(dependencies.native),dependencies.leaflet,dependencies.typesLeaflet,dependencies.typesGeojson]){if(path.parse(path.resolve(target)).root.toLowerCase()!=='e:\\')throw Error('QA_DEPENDENCIES_MUST_BE_ON_E');await fs.access(target);}
try{await fs.mkdir(runtimeRoot,{recursive:false});}catch(error){if(error.code!=='ENOENT'&&error.code!=='EEXIST')throw error;await fs.mkdir(qa+'/runtime',{recursive:true});try{await fs.mkdir(runtimeRoot);}catch(next){if(next.code!=='EEXIST')throw next;}}
for(const entry of manifest){const dest=path.join(runtimeRoot,entry.path);await fs.mkdir(path.dirname(dest),{recursive:true});const bytes=await fs.readFile(path.join(sourceRoot,entry.path));try{await fs.writeFile(dest,bytes,{flag:'wx'});}catch(error){if(error.code!=='EEXIST'||!bytes.equals(await fs.readFile(dest)))throw Error('QA_EXISTING_RUNTIME_FILE_DIFFERS');}}
async function junction(target,dest){await fs.mkdir(path.dirname(dest),{recursive:true});try{await fs.symlink(target,dest,'junction');}catch(error){if(error.code!=='EEXIST'||(await fs.realpath(target)).toLowerCase()!==(await fs.realpath(dest)).toLowerCase())throw Error('QA_DEPENDENCY_LINK_MISMATCH');}}
await junction(dependencies.backend,runtimeRoot+'/backend/node_modules');await junction(dependencies.frontend,runtimeRoot+'/frontend/node_modules');
for(const name of Object.keys(dependencies.native))await junction(dependencies.native[name],runtimeRoot+'/backend/'+name+'/node_modules');
for(const workspace of ['apps/admin','apps/customer','apps/staff','packages/ui'])for(const name of ['core','ui'])await junction(runtimeRoot+'/frontend/packages/'+name,runtimeRoot+'/frontend/'+workspace+'/node_modules/@cleanhome/'+name);
for(const [name,key]of [['leaflet','leaflet'],['@types/leaflet','typesLeaflet'],['@types/geojson','typesGeojson']])await junction(dependencies[key],runtimeRoot+'/frontend/packages/ui/node_modules/'+name);
const attestation={version:1,sourceRoot,runtimeRoot,fingerprint,createdAt:new Date().toISOString(),files:manifest,containsPrivateConfig:false};
try{await fs.writeFile(runtimeRoot+'/runtime-manifest.json',JSON.stringify(attestation,null,2),{flag:'wx'});}catch(error){if(error.code!=='EEXIST')throw error;const prior=JSON.parse(await fs.readFile(runtimeRoot+'/runtime-manifest.json','utf8'));if(prior.fingerprint!==fingerprint)throw Error('QA_RUNTIME_MANIFEST_MISMATCH');}
await fs.writeFile(qa+'/reports/prepared-runtime.json',JSON.stringify({runtimeRoot,fingerprint,sourceFiles:manifest.length,sourceRoot,privateConfigCopied:false},null,2));
console.log(JSON.stringify({runtimeRoot,fingerprint,sourceFiles:manifest.length,status:'PREPARED',privateConfigCopied:false}));
