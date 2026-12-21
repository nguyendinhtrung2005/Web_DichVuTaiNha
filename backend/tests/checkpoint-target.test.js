import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {checkpointTarget,sameCheckpointTarget,readCheckpointProfile} from '../scripts/checkpoint-target.mjs';
import {loadContinuationEvidence,approvedContinuationSha256} from '../scripts/local-completion-continuation.mjs';
import {loadReviewedStaffResume,reviewedStaffResumeSha256} from '../scripts/local-completion-staff-resume.mjs';
import {loadReviewedServiceResume,reviewedServiceResumeSha256} from '../scripts/local-completion-service-resume.mjs';
import {unitTarget} from './fixtures/checkpoint-target.mjs';

test('checkpoint target has no defaults and protected ports, remote hosts or changed attestation fields are refused',()=>{
  assert.throws(()=>checkpointTarget());
  for(const patch of[{port:3306},{port:3309},{host:'localhost'},{host:'198.51.100.1'},{database:'mysql'},{serverUuid:''},{dataDirectory:'relative/data'},{password:'UNIT_NOT_ALLOWED'}])assert.throws(()=>checkpointTarget({...unitTarget,...patch}));
  assert.equal(sameCheckpointTarget(unitTarget,{...unitTarget}),true);
  for(const patch of[{serverUuid:'00000000-0000-4000-8000-000000000002'},{dataDirectory:unitTarget.dataDirectory.replace('cleanhome-synthetic','another-synthetic')}])assert.equal(sameCheckpointTarget(unitTarget,{...unitTarget,...patch}),false);
});
test('profile requires an explicit path and pin; malformed private data never appears in errors',async t=>{
  const parent=path.resolve(os.tmpdir()),dir=await fs.mkdtemp(path.join(parent,'cleanhome-profile-unit-'));
  t.after(async()=>{assert.equal(path.dirname(path.resolve(dir)),parent);assert.ok(path.basename(dir).startsWith('cleanhome-profile-unit-'));await fs.rm(dir,{recursive:true});});
  const file=path.join(dir,'profile.json'),raw=JSON.stringify({target:unitTarget}),sha=createHash('sha256').update(raw).digest('hex');
  await fs.writeFile(file,raw,{flag:'wx'});assert.deepEqual((await readCheckpointProfile(file,sha)).target,unitTarget);
  await assert.rejects(readCheckpointProfile(file,'0'.repeat(64)),{code:'CHECKPOINT_PROFILE_PIN_MISMATCH'});
  await assert.rejects(readCheckpointProfile(file),{code:'EXPLICIT_PROFILE_PATH_AND_SHA256_REQUIRED'});
  const malformed='UNIT_PRIVATE_VALUE_NOT_JSON';await fs.writeFile(file,malformed);
  await assert.rejects(readCheckpointProfile(file,createHash('sha256').update(malformed).digest('hex')),e=>e.code==='CHECKPOINT_PROFILE_INVALID_JSON'&&!e.message.includes(malformed));
});
test('a clean checkout without private evidence refuses historical loaders with a clear code',async()=>{
  const root=path.join(os.tmpdir(),'cleanhome-no-private-profile-unit'),privateRoot=path.join(root,'backend/.private/full-completion');
  for(const[load,approvedSha256]of[[loadContinuationEvidence,approvedContinuationSha256],[loadReviewedStaffResume,reviewedStaffResumeSha256],[loadReviewedServiceResume,reviewedServiceResumeSha256]])await assert.rejects(load({root,privateRoot,approvedSha256}),{code:'PRIVATE_CHECKPOINT_EVIDENCE_REQUIRED'});
});
