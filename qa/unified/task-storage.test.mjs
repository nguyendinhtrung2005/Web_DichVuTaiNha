import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {qaTaskPaths,qaTaskEnvironment,frontendEnvironment} from './frontend-config.mjs';
import {prepareQaTaskStorage,qaArtifactName,qaTaskChildEnvironment,readQaArtifact} from './task-storage.mjs';
import {qaChromeConfiguration} from './browser-cdp.mjs';
const settings={purpose:'cleanhome-unified-disposable-qa',taskStorageRoot:'D:/CleanHome_Unified_QA_Tasks/storage-unit',ports:{gateway:4300,staffFrontend:3402,nativeAuth:4311,nativeStaff:4315}};
const normalize=value=>path.win32.normalize(value).toLowerCase();
const directory={isSymbolicLink:()=>false,isDirectory:()=>true,isFile:()=>false};
const regular={isSymbolicLink:()=>false,isDirectory:()=>false,isFile:()=>true};
const missing=()=>Object.assign(Error('missing'),{code:'ENOENT'});
function memoryFilesystem(overrides={}) {
 const files=new Map([['d:\\',directory]]),created=[];
 return {files,created,async lstat(name){const key=normalize(name);if(overrides[key])return overrides[key];if(!files.has(key))throw missing();return files.get(key);},async mkdir(name){const key=normalize(name);assert.ok(files.has(path.win32.dirname(key)));assert.ok(!files.has(key),'must not replace an existing object');files.set(key,directory);created.push(key);}};
}
test('all transient paths share the existing D task root while the parent environment remains unchanged',()=>{
 const before={...process.env},paths=qaTaskPaths(settings),env=qaTaskEnvironment(settings);
 assert.ok(Object.values(paths).every(p=>p.startsWith(settings.taskStorageRoot+'/')||p===settings.taskStorageRoot));
 assert.equal(env.TEMP,paths.temp);assert.equal(env.TMP,paths.temp);assert.equal(env.NPM_CONFIG_CACHE,paths.npmCache);assert.equal(env.NPM_CONFIG_LOGS_DIR,paths.logs);assert.equal(env.CLEANHOME_QA_ARTIFACTS_DIR,paths.artifacts);
 assert.deepEqual({...process.env},before);
});
test('safe directory preparation is idempotent and creates only the selected QA subtree',async()=>{
 const filesystem=memoryFilesystem();await prepareQaTaskStorage(settings,{filesystem});const first=[...filesystem.created];assert.ok(first.length>5);
 await prepareQaTaskStorage(settings,{filesystem});assert.deepEqual(filesystem.created,first);assert.ok(first.every(p=>p.startsWith('d:\\cleanhome_unified_qa_tasks')));
});
test('a junction/symlink in any existing ancestor blocks preparation before creating descendants',async()=>{
 const link={...directory,isSymbolicLink:()=>true},filesystem=memoryFilesystem({'d:\\cleanhome_unified_qa_tasks':link});
 await assert.rejects(prepareQaTaskStorage(settings,{filesystem}),/QA_TASK_STORAGE_UNSAFE_OBJECT/);assert.deepEqual(filesystem.created,[]);
});
test('a file cannot be treated as the QA storage directory',async()=>{
 const filesystem=memoryFilesystem({'d:\\cleanhome_unified_qa_tasks':regular});await assert.rejects(prepareQaTaskStorage(settings,{filesystem}),/QA_TASK_STORAGE_UNSAFE_OBJECT/);assert.deepEqual(filesystem.created,[]);
});
test('a racing directory creation is rechecked and refuses a link instead of following it',async()=>{
 const filesystem=memoryFilesystem();filesystem.mkdir=async name=>{filesystem.files.set(normalize(name),{...directory,isSymbolicLink:()=>true});throw Object.assign(Error('exists'),{code:'EEXIST'});};
 await assert.rejects(prepareQaTaskStorage(settings,{filesystem}),/QA_TASK_STORAGE_UNSAFE_OBJECT/);
});
test('invalid roots and unrelated settings are refused before any filesystem access',async()=>{
 for(const setting of [{...settings,purpose:'production'},{...settings,taskStorageRoot:'D:/Other'},{...settings,taskStorageRoot:'D:/CleanHome_Unified_QA_Tasks/../other'}]) {
  let accessed=false;const filesystem={async lstat(){accessed=true;throw Error('unexpected');}};
  await assert.rejects(prepareQaTaskStorage(setting,{filesystem}),/QA_TASK_(?:SETTINGS|STORAGE)_INVALID/);assert.equal(accessed,false);
 }
});
test('permission errors propagate without ACL changes, fallback to C or retries elsewhere',async()=>{
 const filesystem={async lstat(){throw Object.assign(Error('denied'),{code:'EACCES'});}};
 await assert.rejects(prepareQaTaskStorage(settings,{filesystem}),{code:'EACCES'});
});
test('artifact names reject traversal, drive paths, Windows device names and private file types',()=>{
 for(const name of ['../outside.json','sub/file.json','sub\\file.json','C:/file.json','.env','private.key','NUL.json','con.log','LPT1.json',null])assert.throws(()=>qaArtifactName(name),/QA_ARTIFACT_NAME_INVALID/);
 assert.equal(qaArtifactName('staffing-reschedule-browser.json'),'staffing-reschedule-browser.json');assert.equal(qaArtifactName('admin-390.png'),'admin-390.png');
});
test('a real child process sees D temp/npm/log/artifact paths and no inherited credentials',()=>{
 const inherited={PATH:process.env.PATH||process.env.Path,SystemRoot:process.env.SystemRoot,USERPROFILE:process.env.USERPROFILE,TEMP:'C:/old-temp',DB_PASSWORD:'private-canary',STAFF_SUPPORT_AI_API_KEY:'private-canary',JWT_PRIVATE_KEY_FILE:'private-canary',NODE_OPTIONS:'--require=C:/unsafe.cjs'};
 const env=qaTaskChildEnvironment(settings,inherited);assert.ok(!JSON.stringify(env).includes('private-canary'));assert.equal(env.NODE_OPTIONS,undefined);
 const script='process.stdout.write(JSON.stringify({temp:require("node:os").tmpdir(),tmp:process.env.TMP,npm:process.env.NPM_CONFIG_CACHE,logs:process.env.NPM_CONFIG_LOGS_DIR,artifacts:process.env.CLEANHOME_QA_ARTIFACTS_DIR,secret:process.env.DB_PASSWORD??null}))';
 const child=spawnSync(process.execPath,['--max-old-space-size=96','-e',script],{env,encoding:'utf8',windowsHide:true,timeout:10000});assert.equal(child.status,0,child.stderr);const value=JSON.parse(child.stdout);
 assert.equal(normalize(value.temp),normalize(settings.taskStorageRoot+'/temp'));assert.equal(value.tmp,settings.taskStorageRoot+'/temp');assert.equal(value.npm,settings.taskStorageRoot+'/cache/npm');assert.equal(value.logs,settings.taskStorageRoot+'/logs');assert.equal(value.artifacts,settings.taskStorageRoot+'/artifacts');assert.equal(value.secret,null);
});
test('Chrome configuration uses a unique QA profile/cache/crash/log on D without launching a browser',()=>{
 const runId='12345678-1234-1234-1234-123456789012',config=qaChromeConfiguration(settings,runId,{...process.env,STAFF_SUPPORT_AI_API_KEY:'private-canary'}),profile=settings.taskStorageRoot+'/browser/'+runId;
 assert.equal(config.profile,profile);assert.ok(config.args.includes('--user-data-dir='+profile));assert.ok(config.args.includes('--disk-cache-dir='+profile+'/cache'));assert.ok(config.args.includes('--crash-dumps-dir='+profile+'/crash'));assert.equal(config.env.CHROME_LOG_FILE,profile+'/chrome.log');assert.equal(config.env.TEMP,settings.taskStorageRoot+'/temp');assert.equal(config.env.NPM_CONFIG_CACHE,settings.taskStorageRoot+'/cache/npm');assert.equal(config.args.filter(arg=>arg.startsWith('--user-data-dir=')).length,1);assert.ok(!JSON.stringify(config).includes('private-canary'));assert.ok(config.args.includes('--remote-debugging-port=0'));
 for(const id of ['../Default','Default','',null])assert.throws(()=>qaChromeConfiguration(settings,id),/QA_BROWSER_RUN_ID_INVALID/);
});
test('frontend temporary paths move to D while Staff session/key and build source stay on E',()=>{
 const env=frontendEnvironment(settings,'staff','start',{TEMP:'C:/old'});
 assert.equal(env.TEMP,settings.taskStorageRoot+'/temp');assert.equal(env.CLEANHOME_QA_ARTIFACTS_DIR,settings.taskStorageRoot+'/artifacts');assert.equal(env.STAFF_SESSION_DIR,'E:/CleanHome_Unified_QA/sessions/staff');assert.equal(env.STAFF_SESSION_KEY_FILE,'E:/CleanHome_Unified_QA/config/staff-session.key');
});
test('evidence reads prefer new D artifacts, retain old E evidence and do not fall back after corruption',async()=>{
 const calls=[],filesystem={async lstat(){return regular;},async readFile(p){calls.push(p);return '{"status":"new"}';}};
 assert.equal((await readQaArtifact('result.json',{settings,filesystem})).status,'new');assert.deepEqual(calls,[settings.taskStorageRoot+'/artifacts/result.json']);
 filesystem.lstat=async()=>{throw missing();};calls.length=0;filesystem.readFile=async p=>{calls.push(p);return '{"status":"historical"}';};assert.equal((await readQaArtifact('result.json',{settings,filesystem})).status,'historical');assert.deepEqual(calls,['E:/CleanHome_Unified_QA/reports/result.json']);
 filesystem.lstat=async()=>regular;filesystem.readFile=async()=>'{broken';await assert.rejects(readQaArtifact('result.json',{settings,filesystem}),SyntaxError);
 filesystem.lstat=async()=>({...regular,isSymbolicLink:()=>true});await assert.rejects(readQaArtifact('result.json',{settings,filesystem}),/QA_ARTIFACT_UNSAFE_OBJECT/);
});
test('migration attestation, replay state and fixture inputs are not redirected as disposable artifacts',async()=>{
 const seed=await readFile(new URL('./seed.mjs',import.meta.url),'utf8');assert.match(seed,/fs\.writeFile\(qaRoot\+'\/reports\/fixtures\.json'/);assert.ok(!seed.includes('writeQaArtifact'));
 for(const file of ['staffing-replacement.mjs','staffing-reschedule.mjs','staffing-scenario.mjs','scenario.mjs']) {
  const text=await readFile(new URL('./'+file,import.meta.url),'utf8');assert.match(text,/fs\.writeFile\(qaRoot\s*\+\s*'\/reports\/[a-z-]+-state\.json'/,file);
 }
});
test('PowerShell wrapper restores the caller environment on success and failure without starting QA',()=>{
 const file=fileURLToPath(new URL('./qa.ps1',import.meta.url)).replaceAll("'","''");
 const script=`
$ErrorActionPreference='Stop';$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile('${file}',[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'QA_PS_PARSE_ERROR'}
$qaPreviousEnvironment=@{}
foreach($name in @('Set-QaScopedVariable','Set-QaTaskEnvironment')){
 $function=@($ast.FindAll({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name},$true))
 if($function.Count -ne 1){throw 'QA_SCOPE_FUNCTION_MISSING'}
 . ([scriptblock]::Create('function '+$name+' '+$function[0].Body.Extent.Text))
}
$tries=@($ast.FindAll({param($node) $node -is [System.Management.Automation.Language.TryStatementAst] -and $node.Finally -and $node.Finally.Extent.Text.Contains('qaPreviousEnvironment.Keys')},$true))
if($tries.Count -ne 1){throw 'QA_SCOPE_RESTORE_MISSING'}
$restore=[scriptblock]::Create($tries[0].Finally.Statements.Extent.Text -join [Environment]::NewLine)
$qaBefore=@{};foreach($name in @('TEMP','TMP','NPM_CONFIG_CACHE','NPM_CONFIG_LOGS_DIR','CLEANHOME_QA_ARTIFACTS_DIR','NODE_OPTIONS','CLEANHOME_QA_RUNTIME_ROOT','CLEANHOME_QA_BACKEND_PROFILE')){$qaBefore[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
function Read-QaStorageProbe {param($File,$Mode) $global:LASTEXITCODE=0;return (@{status='PREPARED';paths=@{root='D:/CleanHome_Unified_QA_Tasks/storage-unit'};env=@{TEMP='D:/CleanHome_Unified_QA_Tasks/storage-unit/temp';TMP='D:/CleanHome_Unified_QA_Tasks/storage-unit/temp';NPM_CONFIG_CACHE='D:/CleanHome_Unified_QA_Tasks/storage-unit/cache/npm'}}|ConvertTo-Json -Depth 5 -Compress)}
function Join-Path {param($Path,$ChildPath) return ('E:/Mock/'+$ChildPath)}
$node='Read-QaStorageProbe'
foreach($failure in @($false,$true)){
 try{$qaPaths=Set-QaTaskEnvironment;Set-QaScopedVariable -Name NODE_OPTIONS -Value '--max-old-space-size=512';if($env:TEMP -notlike 'D:*'){throw 'QA_ENV_NOT_APPLIED'};if($failure){throw 'EXPECTED_FAILURE'}}catch{if($_.Exception.Message -ne 'EXPECTED_FAILURE'){throw}}finally{. $restore}
 foreach($name in $qaBefore.Keys){if([Environment]::GetEnvironmentVariable($name,'Process') -ne $qaBefore[$name]){throw ('QA_ENV_NOT_RESTORED:'+ $name)}}
}
'PASS'
`;
 const child=spawnSync('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,encoding:'utf8',timeout:15000});assert.equal(child.status,0,child.stderr);assert.equal(child.stdout.trim(),'PASS');
});

test('stopping owned QA does not require the D task volume or create replacement storage',()=>{
 const file=fileURLToPath(new URL('./qa.ps1',import.meta.url)).replaceAll("'","''");
 const script=`
$ErrorActionPreference='Stop';$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile('${file}',[ref]$tokens,[ref]$errors)
$function=@($ast.FindAll({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Set-QaActionEnvironment'},$true))
if($errors.Count -or $function.Count -ne 1){throw 'QA_ACTION_ENV_MISSING'}
. ([scriptblock]::Create('function Set-QaActionEnvironment '+$function[0].Body.Extent.Text))
$qaRoot='E:/CleanHome_Unified_QA';$values=@{};$calls=0
function Set-QaScopedVariable {param($Name,$Value) $values[$Name]=$Value}
function Set-QaTaskEnvironment {$script:calls++;throw 'D_UNAVAILABLE'}
foreach($action in @('stop-backend','stop-mysql')){$null=Set-QaActionEnvironment -Action $action;if($calls -ne 0 -or $values.TEMP -notlike 'E:*' -or $values.TMP -ne $values.TEMP){throw 'QA_STOP_DEPENDS_ON_D'}}
try{$null=Set-QaActionEnvironment -Action 'start-backend';throw 'START_ALLOWED_WITHOUT_D'}catch{if($_.Exception.Message -ne 'D_UNAVAILABLE'){throw}}
if($calls -ne 1){throw 'QA_START_STORAGE_NOT_CHECKED'}
'PASS'
`;
 const child=spawnSync('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,encoding:'utf8',timeout:15000});assert.equal(child.status,0,child.stderr);assert.equal(child.stdout.trim(),'PASS');
});

test('existing MySQL start plan preserves E datadir/config and routes only its new temporary/log files to D',()=>{
 const file=fileURLToPath(new URL('./qa.ps1',import.meta.url)).replaceAll("'","''");
 const script=`
$ErrorActionPreference='Stop';$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile('${file}',[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'QA_SCRIPT_PARSE_FAILED'}
$blocks=@();foreach($condition in @($ast.FindAll({param($node) $node -is [System.Management.Automation.Language.IfStatementAst]},$true))){foreach($clause in $condition.Clauses){if($clause.Item1.Extent.Text -eq "$"+"Action -eq 'start-mysql'"){$blocks+=,$clause.Item2}}}
if($blocks.Count -ne 1){throw 'QA_MYSQL_START_BLOCK_MISSING'}
$node='Invoke-MockMysqlReadiness';$readinessChecks=0
function Invoke-MockMysqlReadiness {param($ScriptPath)
 if($ScriptPath.Replace([char]92,[char]47) -ne 'D:/MOCK_ONLY/mysql-readiness.mjs'){throw 'UNEXPECTED_READINESS_SCRIPT'}
 $script:readinessChecks++;$global:LASTEXITCODE=0
}
$qaRoot='E:\\CleanHome_Unified_QA';$mysqld='C:/Program Files/MySQL/MySQL Server 9.6/bin/mysqld.exe';$qaCaptured=$null;$guardCalls=0;$ownershipChecks=0
function Get-NetTCPConnection {param($LocalPort,$State,$ErrorAction) return $null}
function Get-CimInstance {param($ClassName,$Filter) if($Filter -like 'Name=*'){return @()};return [pscustomobject]@{CreationDate=[DateTime]::UtcNow}}
function Read-Settings {return [pscustomobject]@{purpose='cleanhome-unified-disposable-qa';mysqlPort=3309;instanceId='qa-storage-instance'}}
function Get-Item {param($LiteralPath,[switch]$Force) return [pscustomobject]@{Attributes=0}}
function Get-Content {param($LiteralPath,[switch]$Raw)
 if($LiteralPath -like '*instance-attestation.json'){return (@{port=3309;instanceId='qa-storage-instance';serverUuid='qa-storage-server';dataDirectory='E:/CleanHome_Unified_QA/mysql/data'}|ConvertTo-Json -Compress)}
 if($LiteralPath -like '*auto.cnf'){return 'server-uuid=qa-storage-server'}
 if($LiteralPath -like '*my.ini'){return "port=3309\ndatadir=E:/CleanHome_Unified_QA/mysql/data\ntmpdir=E:/CleanHome_Unified_QA/temp\n"}
 throw 'UNEXPECTED_FILE_READ'
}
function Assert-Resources {$script:guardCalls++}
function Set-QaTaskEnvironment {return [pscustomobject]@{mysqlTemp='D:/CleanHome_Unified_QA_Tasks/storage-unit/temp/mysql';mysqlLogs='D:/CleanHome_Unified_QA_Tasks/storage-unit/logs/mysql'}}
function Start-Process {param($FilePath,[object[]]$ArgumentList,$WorkingDirectory,$WindowStyle,[switch]$PassThru,$RedirectStandardOutput,$RedirectStandardError)
 if($guardCalls -ne 1){throw 'MYSQL_STARTED_WITHOUT_RESOURCE_GUARD'}
 $script:qaCaptured=@{file=$FilePath;arguments=$ArgumentList;working=$WorkingDirectory;window=$WindowStyle;stdout=$RedirectStandardOutput;stderr=$RedirectStandardError};return [pscustomobject]@{Id=12345}
}
function Start-Sleep {param($Milliseconds)}
function Set-Content {param($LiteralPath,$Encoding,[Parameter(ValueFromPipeline=$true)]$Value) process {}}
function Assert-OurMysql {$script:ownershipChecks++}
$startBlock=($blocks[0].Statements.Extent.Text -join [Environment]::NewLine).Replace('$PSScriptRoot',"'D:/MOCK_ONLY'")
. ([scriptblock]::Create($startBlock))
if($ownershipChecks -ne 1){throw 'MYSQL_OWNERSHIP_NOT_CHECKED'}
if($readinessChecks -ne 1 -or $guardCalls -ne 2){throw 'MYSQL_READINESS_OR_RESOURCES_NOT_CHECKED'}
$qaCaptured|ConvertTo-Json -Depth 4 -Compress
`;
 const child=spawnSync('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,encoding:'utf8',timeout:15000});assert.equal(child.status,0,child.stderr);
 const value=JSON.parse(child.stdout.trim().split(/\r?\n/).at(-1));
 assert.equal(value.arguments[0],'--defaults-file=E:\\CleanHome_Unified_QA\\config\\my.ini');assert.ok(value.arguments.includes('--no-monitor'));assert.ok(value.arguments.includes('--tmpdir=D:/CleanHome_Unified_QA_Tasks/storage-unit/temp/mysql'));assert.ok(value.arguments.some(arg=>arg.startsWith('--log-error=D:/CleanHome_Unified_QA_Tasks/storage-unit/logs/mysql/')));assert.ok(!value.arguments.some(arg=>/initialize|init-file|datadir|port=3306|port=3307|port=3308/.test(arg)));assert.equal(value.working,'E:\\CleanHome_Unified_QA');assert.equal(value.window,'Hidden');assert.ok(value.stdout.startsWith('D:'));assert.ok(value.stderr.startsWith('D:'));
});
