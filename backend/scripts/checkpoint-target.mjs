import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

const fail=code=>{throw Object.assign(Error(code),{code});};
const keys=['host','port','database','serverUuid','dataDirectory'];
/** Explicit metadata only. No default instance, discovery, connection or SQL. */
export function checkpointTarget(value){
  const directory=value?.dataDirectory;
  if(!value||Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key))
    ||value.host!=='127.0.0.1'||value.port!==3310||value.database!=='cleanhome_team_local'
    ||typeof value.serverUuid!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value.serverUuid)
    ||typeof directory!=='string'||(!path.isAbsolute(directory)&&!path.win32.isAbsolute(directory))
    ||/^[\\/]{2}|[\r\n\0]/.test(directory)||directory.split(/[\\/]/).some(part=>part==='.'||part==='..')
    ||!directory.replaceAll('\\','/').endsWith('/backend/.private/mysql-3310/data'))fail('EXPLICIT_CHECKPOINT_TARGET_REQUIRED');
  return Object.fromEntries(keys.map(key=>[key,value[key]]));
}
export function sameCheckpointTarget(left,right){
  const a=checkpointTarget(left),b=checkpointTarget(right);
  return keys.every(key=>key==='dataDirectory'?a[key].replaceAll('\\','/').toLowerCase()===b[key].replaceAll('\\','/').toLowerCase():a[key]===b[key]);
}
export function checkpointPrivateRuntime(target){
  const value=checkpointTarget(target).dataDirectory,p=value.includes('\\')?path.win32:path;
  return p.join(p.dirname(p.dirname(value)),'full-completion');
}
/** Missing owner evidence is a refusal, never a synthetic PASS or implicit seed. */
export async function readPrivateCheckpointEvidence(file){
  try{
    const absolute=path.resolve(file);let parent=path.parse(absolute).root;
    for(const part of absolute.slice(parent.length).split(path.sep).filter(Boolean)){parent=path.join(parent,part);if((await fs.lstat(parent)).isSymbolicLink())fail('PRIVATE_CHECKPOINT_EVIDENCE_NOT_REGULAR');}
    const stat=await fs.lstat(absolute);if(!stat.isFile()||stat.size>8*1024*1024)fail('PRIVATE_CHECKPOINT_EVIDENCE_NOT_REGULAR');
    return await fs.readFile(absolute,'utf8');
  }catch(error){if(error.code==='ENOENT')fail('PRIVATE_CHECKPOINT_EVIDENCE_REQUIRED');throw error;}
}
export async function readCheckpointProfile(file,approvedSha256){
  if(typeof file!=='string'||!path.isAbsolute(file)||!/^[a-f0-9]{64}$/.test(approvedSha256??''))fail('EXPLICIT_PROFILE_PATH_AND_SHA256_REQUIRED');
  const raw=await readPrivateCheckpointEvidence(file);
  if(createHash('sha256').update(raw).digest('hex')!==approvedSha256)fail('CHECKPOINT_PROFILE_PIN_MISMATCH');
  let profile;try{profile=JSON.parse(raw);}catch{fail('CHECKPOINT_PROFILE_INVALID_JSON');}
  if(!profile||typeof profile!=='object'||Array.isArray(profile)||Object.keys(profile).length!==1||!profile.target)fail('CHECKPOINT_PROFILE_TARGET_ONLY');
  return{target:checkpointTarget(profile.target)};
}
