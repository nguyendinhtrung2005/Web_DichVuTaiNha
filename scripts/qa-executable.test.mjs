import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {resolveQaExecutable} from './qa-executable.mjs';

// Deliberately synthetic Windows paths; no executable is started by these tests.
const root='Z:\\synthetic-unit-tools',chrome=path.win32.join(root,'chrome.exe'),dump=path.win32.join(root,'mysqldump.exe');
function files(regular=[],links=[]){const reads=[];return{reads,lstatSync(file){reads.push(file);if(links.includes(file))return{isSymbolicLink:()=>true,isFile:()=>false};if(!regular.includes(file)&&/\.(exe|cmd)$/.test(file))throw Object.assign(Error('UNIT_MISSING'),{code:'ENOENT'});return{isSymbolicLink:()=>false,isFile:()=>regular.includes(file)};}};}
test('explicit Windows executable paths with spaces are passed intact and never executed',()=>{
  const file=path.win32.join(root,'space directory','chrome.exe'),fs=files([file]);
  assert.equal(resolveQaExecutable('chrome',{configured:file,platform:'win32',env:{},fileSystem:fs}),file);
  assert.equal(resolveQaExecutable('mysqldump',{configured:dump,platform:'win32',env:{},fileSystem:files([dump])}),dump);
});
test('missing explicit executable never falls back to PATH or another installation',()=>{
  const fs=files();assert.throws(()=>resolveQaExecutable('chrome',{configured:chrome,platform:'win32',env:{PATH:root,ProgramFiles:root},fileSystem:fs}),{code:'QA_EXECUTABLE_MISSING'});
  assert.ok(fs.reads.every(file=>!file.includes('Google')));
  assert.throws(()=>resolveQaExecutable('mysqldump',{platform:'win32',env:{PATH:root,ProgramFiles:root},fileSystem:fs}),{code:'QA_EXECUTABLE_REQUIRED'});
});
test('Chrome discovery checks only known installation directories; missing executable is explicit',()=>{
  const found=path.win32.join(root,'Google','Chrome','Application','chrome.exe');
  assert.equal(resolveQaExecutable('chrome',{platform:'win32',env:{ProgramFiles:root},fileSystem:files([found])}),found);
  assert.throws(()=>resolveQaExecutable('chrome',{platform:'win32',env:{ProgramFiles:root},fileSystem:files()}),{code:'QA_EXECUTABLE_MISSING'});
});
test('relative/network/script/symlink executable paths fail closed',()=>{
  for(const configured of['chrome.exe','..\\chrome.exe','\\rooted-on-implicit-drive\\chrome.exe','Z:chrome.exe','\\\\unit-server\\tools\\chrome.exe',path.win32.join(root,'chrome.cmd')])assert.throws(()=>resolveQaExecutable('chrome',{configured,platform:'win32',env:{},fileSystem:files([configured])}),{code:'QA_EXECUTABLE_INVALID'});
  assert.throws(()=>resolveQaExecutable('chrome',{configured:chrome,platform:'win32',env:{},fileSystem:files([chrome],[root])}),{code:'QA_EXECUTABLE_NOT_REGULAR'});
});
