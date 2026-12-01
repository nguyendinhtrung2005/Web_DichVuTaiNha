// One storage policy for the existing QA wrappers. No database/credentials are read here.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {qaTaskPaths,qaTaskEnvironment} from './frontend-config.mjs';
const qa='E:/CleanHome_Unified_QA';
export async function readQaTaskSettings() {
  const settings=JSON.parse((await fs.readFile(qa+'/config/settings.json','utf8')).replace(/^\uFEFF/,''));
  if(settings.purpose!=='cleanhome-unified-disposable-qa')throw Error('QA_TASK_SETTINGS_INVALID');
  return settings;
}
/** Create only missing directories; never follow a junction or replace an existing object. */
export async function prepareQaTaskStorage(settings,{filesystem=fs}={}) {
  if(settings?.purpose!=='cleanhome-unified-disposable-qa')throw Error('QA_TASK_SETTINGS_INVALID');
  const paths=qaTaskPaths(settings);
  const checked=new Set();
  for(const target of Object.values(paths)) {
    const root=path.win32.parse(target).root;
    let current=root;
    for(const part of ['',...path.win32.relative(root,target).split(/[\\/]/).filter(Boolean)]) {
      if(part)current=path.win32.join(current,part);
      const key=current.toLowerCase();if(checked.has(key))continue;
      let stat;
      try{stat=await filesystem.lstat(current);}catch(error){
        if(error.code!=='ENOENT'||!part)throw error;
        try{await filesystem.mkdir(current);}catch(next){if(next.code!=='EEXIST')throw next;}
        stat=await filesystem.lstat(current);
      }
      if(stat.isSymbolicLink()||!stat.isDirectory())throw Error('QA_TASK_STORAGE_UNSAFE_OBJECT');
      checked.add(key);
    }
  }
  return paths;
}
export async function applyQaTaskEnvironment(settings) {
  const paths=await prepareQaTaskStorage(settings);
  Object.assign(process.env,qaTaskEnvironment(settings));
  return paths;
}
export function qaArtifactName(name) {
  if(typeof name!=='string'||!/^[a-z0-9][a-z0-9._-]{0,180}\.(?:json|log|png|md)$/i.test(name)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name))throw Error('QA_ARTIFACT_NAME_INVALID');
  return name;
}
export async function qaArtifactPath(name) {
  qaArtifactName(name);
  const paths=await prepareQaTaskStorage(await readQaTaskSettings());
  const target=paths.artifacts+'/'+name;
  try{const stat=await fs.lstat(target);if(stat.isSymbolicLink()||!stat.isFile())throw Error('QA_ARTIFACT_UNSAFE_OBJECT');}catch(error){if(error.code!=='ENOENT')throw error;}
  return target;
}
export async function writeQaArtifact(name,data,options) {
  const target=await qaArtifactPath(name);
  await fs.writeFile(target,data,options);
  return target;
}
/** New evidence is on D; retain read-only access to historical evidence on E. */
export async function readQaArtifact(name,{settings,filesystem=fs}={}) {
  qaArtifactName(name);
  settings??=await readQaTaskSettings();
  const target=qaTaskPaths(settings).artifacts+'/'+name;
  let text;
  try{
    const stat=await filesystem.lstat(target);if(stat.isSymbolicLink()||!stat.isFile())throw Error('QA_ARTIFACT_UNSAFE_OBJECT');
    text=await filesystem.readFile(target,'utf8');
  }catch(error){if(error.code!=='ENOENT')throw error;text=await filesystem.readFile(qa+'/reports/'+name,'utf8');}
  return JSON.parse(text.replace(/^\uFEFF/,''));
}
export function qaTaskChildEnvironment(settings,inherited={}) {
  const keys=['PATH','Path','SystemRoot','SYSTEMROOT','ComSpec','COMSPEC','PATHEXT','USERPROFILE','LOCALAPPDATA','APPDATA','WINDIR'];
  return {...Object.fromEntries(keys.filter(key=>inherited[key]).map(key=>[key,inherited[key]])),...qaTaskEnvironment(settings)};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const action=process.argv[2],settings=await readQaTaskSettings();
    if(!['--prepare','--verify','--info'].includes(action))throw Error('QA_TASK_ACTION_INVALID');
    const paths=action==='--info'?qaTaskPaths(settings):await prepareQaTaskStorage(settings),env=qaTaskEnvironment(settings);
    let child;
    if(action==='--verify') {
      const runId=randomUUID(),code=`const fs=require('node:fs'),os=require('node:os'),path=require('node:path');const file=path.join(os.tmpdir(),${JSON.stringify('storage-check-'+runId+'.json')});const result={temp:os.tmpdir(),tmp:process.env.TMP,npmCache:process.env.NPM_CONFIG_CACHE,npmLogs:process.env.NPM_CONFIG_LOGS_DIR,artifacts:process.env.CLEANHOME_QA_ARTIFACTS_DIR,probe:file};fs.writeFileSync(file,JSON.stringify(result),{flag:'wx'});process.stdout.write(JSON.stringify(result));`;
      const result=spawnSync(process.execPath,['--max-old-space-size=96','-e',code],{cwd:paths.temp,env:qaTaskChildEnvironment(settings,process.env),windowsHide:true,encoding:'utf8',timeout:10000,maxBuffer:16384});
      if(result.status!==0)throw Error('QA_TASK_CHILD_PROBE_FAILED');
      child=JSON.parse(result.stdout);
      if(path.win32.normalize(child.temp)!==path.win32.normalize(paths.temp)||child.npmCache!==paths.npmCache||child.tmp!==paths.temp||child.npmLogs!==paths.logs||child.artifacts!==paths.artifacts)throw Error('QA_TASK_CHILD_PATH_MISMATCH');
      await fs.writeFile(paths.logs+'/storage-check-'+runId+'.log','QA storage child environment PASS\n',{flag:'wx'});
      await writeQaArtifact('storage-check-'+runId+'.json',JSON.stringify({status:'PASS',paths,child},null,2),{flag:'wx'});
    }
    console.log(JSON.stringify({status:action==='--verify'?'PASS':action==='--prepare'?'PREPARED':'CONFIGURED',paths,env,...(child?{child}:{}),parentEnvironmentChanged:false,mysqlStarted:false,chromeStarted:false}));
  }catch(error){console.error(JSON.stringify({status:'BLOCKED',code:/^QA_[A-Z0-9_]+$/.test(error.message)?error.message:error.code||'QA_TASK_STORAGE_FAILED'}));process.exitCode=1;}
}
