import{spawnSync}from'node:child_process';import{fileURLToPath}from'node:url';
import{tmpdir}from'node:os';import{join,dirname,resolve}from'node:path';
import test from'node:test';import assert from'node:assert/strict';import{EventEmitter}from'node:events';import fs from'node:fs/promises';
import{assertPublicBackendAttestation,readPublicBackendMetadata,ngrokProcessOptions,stopPublicComponents,safePublicCode}from'./public-sandbox-owner.mjs';
const config={origin:'https://qa-mock-only.ngrok-free.dev',ngrokExe:'D:/MOCK_ONLY/ngrok.exe'},settings={purpose:'cleanhome-unified-disposable-qa',taskStorageRoot:'D:/CleanHome_Unified_QA_Tasks/mock-sandbox-unit'};
test('ngrok argv/config contain no credential and expose only fixed allowlist proxy',()=>{const key='MOCK_TOKEN_NOT_REAL_12345',old=process.env.DB_PASSWORD;process.env.DB_PASSWORD='MOCK_DB_MUST_NOT_INHERIT';try{const s=ngrokProcessOptions(config,key,settings);assert.equal(s.file,config.ngrokExe);assert.equal(s.args.some(v=>v.includes(key)),false);assert.ok(s.args.includes('127.0.0.1:8088'));assert.ok(!s.args.some(v=>/3306|3309|4306|4300|3401/.test(v)));assert.equal(s.options.env.NGROK_AUTHTOKEN,key);assert.equal(s.options.env.DB_PASSWORD,undefined);assert.equal(s.options.env.NGROK_API_KEY,undefined);assert.deepEqual(s.options.stdio,['ignore','ignore','ignore']);assert.equal(s.options.windowsHide,true)}finally{if(old===undefined)delete process.env.DB_PASSWORD;else process.env.DB_PASSWORD=old}});
test('bad owner token is rejected without embedding it in errors',()=>{for(const value of['','short','MOCK_TOKEN WITH_SPACE','x'.repeat(513)])assert.throws(()=>ngrokProcessOptions(config,value,settings),e=>e.message==='PUBLIC_NGROK_TOKEN_INVALID')});
function child({exited=false,neverExit=false}={}){const c=new EventEmitter();c.pid=987654;c.exitCode=exited?0:null;c.signalCode=null;c.kills=[];c.kill=signal=>{c.kills.push(signal);if(!neverExit){c.signalCode=signal;queueMicrotask(()=>c.emit('exit',null,signal))}return true};return c}
test('shutdown closes proxy before stopping only owned ngrok handle; never MySQL',async()=>{const calls=[],c=child();const kill=c.kill;c.kill=s=>{calls.push('ngrok');return kill(s)};const r=await stopPublicComponents({close:async()=>calls.push('proxy')},c,{waitMs:1});assert.deepEqual(calls,['proxy','ngrok']);assert.equal(r.status,'PUBLIC_SESSION_OFF_VERIFIED');assert.equal(r.mysqlShutdownPerformed,false);assert.deepEqual(c.kills,['SIGTERM'])});
test('already exited ngrok is not killed and cleanup remains idempotent',async()=>{const c=child({exited:true}),proxy={close:async()=>{}};assert.equal((await stopPublicComponents(proxy,c)).status,'PUBLIC_SESSION_OFF_VERIFIED');assert.equal((await stopPublicComponents(proxy,c)).status,'PUBLIC_SESSION_OFF_VERIFIED');assert.deepEqual(c.kills,[])});
test('proxy close error still attempts ngrok shutdown and reports PARTIAL',async()=>{const c=child();const r=await stopPublicComponents({close:async()=>{throw Error('MOCK_FAIL')}},c,{waitMs:1});assert.equal(r.status,'PARTIAL');assert.deepEqual(r.errors,['PROXY_CLOSE_FAILED']);assert.equal(c.kills.length,1)});
test('ngrok shutdown not acknowledged reports PARTIAL without force-kill or retry',async()=>{const c=child({neverExit:true}),r=await stopPublicComponents({close:async()=>{}},c,{waitMs:1});assert.equal(r.status,'PARTIAL');assert.deepEqual(r.errors,['NGROK_STILL_RUNNING']);assert.deepEqual(c.kills,['SIGTERM'])});
test('failed spawn with no PID cannot terminate any process',async()=>{let killed=false;const c={pid:undefined,exitCode:null,signalCode:null,kill(){killed=true}};assert.equal((await stopPublicComponents(null,c)).status,'PUBLIC_SESSION_OFF_VERIFIED');assert.equal(killed,false)});
test('arbitrary errors are redacted rather than dumping tokens, response bodies or queries',()=>{for(const e of[Error('password=MOCK_SECRET_VALUE'),Error('https://test.invalid/?vnp_SecureHash=MOCK_ONLY'),null])assert.equal(safePublicCode(e),'PUBLIC_OPERATION_FAILED');assert.equal(safePublicCode(Error('PUBLIC_NGROK_START_FAILED')),'PUBLIC_NGROK_START_FAILED')});
test('controller has no database start/DCL/paid simulation or ngrok config authtoken write',async()=>{const s=await fs.readFile(new URL('./public-sandbox-owner.mjs',import.meta.url),'utf8');assert.equal(/(?:mysql2|database-secret\.json|CREATE USER|GRANT SELECT|SetEvent|mysqld\.exe)/i.test(s),false);const ps=await fs.readFile(new URL('./Invoke-PublicSandbox.ps1',import.meta.url),'utf8');assert.ok(ps.includes("Read-Host 'ngrok authtoken' -AsSecureString"));assert.ok(ps.includes('Export-Clixml'));assert.ok(ps.includes('$process.StandardInput.WriteLine($body)'));assert.equal(/add-authtoken|--authtoken=|Stop-Process|taskkill|SetEnvironmentVariable/.test(ps),false)});

const backendAt=Date.now(),backendPID=987650,backendSettings={instanceId:'MOCK_QA_INSTANCE',database:'cleanhome_unified_qa_20261123'},backendReady={status:'READY',pid:backendPID,at:new Date(backendAt).toISOString(),instanceId:backendSettings.instanceId,database:backendSettings.database,publicSandboxOrigin:config.origin,registrationReadOnly:true,profile:'portal',workersEnabled:false,automationEnabled:false,syntheticOnly:true,services:['gateway','payment','catalog','auth','user','order','review'],ports:{gateway:4300,payment:4306}},backendInfo={ProcessId:backendPID,ExecutablePath:process.execPath,CommandLine:'"'+process.execPath+'" E:/CleanHome_Unified_QA/runtime/0123456789abcdef/qa/unified/backend-runtime.mjs',CreationDate:'/Date('+(backendAt-1000)+')/'},backendListeners=[{LocalPort:4300,OwningProcess:backendPID,LocalAddress:'127.0.0.1'},{LocalPort:4306,OwningProcess:backendPID,LocalAddress:'127.0.0.1'}],backendProof=()=>({ready:{...backendReady},process:{...backendInfo},settings:{...backendSettings},listeners:backendListeners.map(x=>({...x})),runtimeSourceMatched:true,expectedOrigin:config.origin});
test('public edge binds Gateway/Payment to the approved QA source process and creation-time',()=>assert.equal(assertPublicBackendAttestation(backendProof()).status,'PUBLIC_BACKEND_QA_PROCESS_VERIFIED'));
for(const [name,change]of[
 ['wrong HTTPS Customer origin',p=>p.ready.publicSandboxOrigin='https://other-mock-only.ngrok-free.dev'],
 ['backend not in registration read-only mode',p=>p.ready.registrationReadOnly=false],
 ['production source',p=>p.ready.database='dich_vu_ve_sinh'],
 ['other instance',p=>p.ready.instanceId='OTHER'],
 ['PID changed',p=>p.process.ProcessId++],
 ['PID reused',p=>p.process.CreationDate='/Date('+(backendAt+1000)+')/'],
 ['unknown creation time',p=>p.process.CreationDate='UNKNOWN'],
 ['outside QA process',p=>p.process.CommandLine='node.exe C:/Production/server.js'],
 ['unknown runtime source',p=>p.runtimeSourceMatched=false],
 ['port belongs to another PID',p=>p.listeners[1].OwningProcess++],
 ['wildcard listen',p=>p.listeners[0].LocalAddress='0.0.0.0'],
 ['missing Payment listener',p=>p.listeners.pop()],
 ['wrong schema settings',p=>p.settings.database='production'],
 ['workers enabled',p=>p.ready.workersEnabled=true],
 ['gateway port override',p=>p.ready.ports={gateway:3306,payment:4306}],
])test('public edge refuses '+name,()=>{const p=backendProof();change(p);assert.throws(()=>assertPublicBackendAttestation(p))});

test('Windows PowerShell launcher parses without expanding dollar-patterns during patch generation',()=>{
 const ps=fileURLToPath(new URL('./Invoke-PublicSandbox.ps1',import.meta.url)),command="$t=$null;$e=$null;$null=[System.Management.Automation.Language.Parser]::ParseFile('"+ps.replaceAll("'","''")+"',[ref]$t,[ref]$e);if($e.Count -ne 0){exit 1}";
 const check=spawnSync('powershell.exe',['-NoProfile','-Command',command],{encoding:'utf8',windowsHide:true,timeout:10000,stdio:'pipe'});
 assert.equal(check.status,0,'PowerShell parser must PASS before package/owner input');
});


test('missing Windows backend process returns a precise stopped error and never bypasses attestation',()=>{
 let calls=0;assert.throws(()=>readPublicBackendMetadata(backendPID,{execute:(file,args,options)=>{calls++;assert.equal(file,'powershell.exe');assert.ok(args.at(-1).includes('$ErrorActionPreference="Stop"'));assert.ok(args.at(-1).includes('if($null -eq $p){"null"}'));assert.equal(options.timeout,10000);return 'null\r\n'}}),/PUBLIC_BACKEND_NOT_RUNNING/);assert.equal(calls,1);
});
test('empty Windows listener array stays JSON [] and fails the existing port ownership check',()=>{
 let calls=0;const p=backendProof(),m=readPublicBackendMetadata(backendPID,{execute:(file,args)=>{calls++;if(calls===1)return JSON.stringify(backendInfo);assert.ok(args.at(-1).includes('ConvertTo-Json -InputObject $items -Compress'));return '[]\r\n'}});assert.deepEqual(m.listeners,[]);assert.throws(()=>assertPublicBackendAttestation({...p,process:m.info,listeners:m.listeners}),/PUBLIC_BACKEND_PORT_OWNER_INVALID/);
});
test('live backend metadata keeps the same PID, creation time and port checks with UTF8 BOM output',()=>{
 let calls=0;const p=backendProof(),m=readPublicBackendMetadata(backendPID,{execute:()=> '\uFEFF'+JSON.stringify(++calls===1?backendInfo:backendListeners)+'\r\n'});assert.equal(assertPublicBackendAttestation({...p,process:m.info,listeners:m.listeners}).status,'PUBLIC_BACKEND_QA_PROCESS_VERIFIED');
});
test('metadata query failures, empty output and invalid JSON remain fail-closed and redact command errors',()=>{
 for(const value of ['', 'NOT_JSON', 'password=BENIGN_MOCK_ONLY'])assert.throws(()=>readPublicBackendMetadata(backendPID,{execute:()=>value}),e=>e.message==='PUBLIC_BACKEND_PROCESS_METADATA_UNKNOWN');assert.throws(()=>readPublicBackendMetadata(backendPID,{execute:()=>{throw Error('BENIGN_MOCK_PRIVATE_STDERR')}}),e=>e.message==='PUBLIC_BACKEND_PROCESS_METADATA_UNKNOWN');
});
test('invalid ready PID cannot create a Windows query',()=>{
 for(const pid of [null,0,-1,'1;MOCK',1.5,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>readPublicBackendMetadata(pid,{execute:()=>{throw Error('MUST_NOT_RUN')}}),/PUBLIC_BACKEND_READY_NOT_PROVEN/);
});

test('stale QA stop archival preserves bytes and rejects active backend, new stop, other instance, reparse and changed control file',async t=>{
 const ps=fileURLToPath(new URL('./Invoke-PublicSandbox.ps1',import.meta.url)),fixture=await fs.mkdtemp(join(tmpdir(),'cleanhome-public-control-'));
 assert.equal(dirname(fixture),resolve(tmpdir()));
 t.after(()=>fs.rm(fixture,{recursive:true,force:true}));
 const quote=v=>"'"+v.replaceAll("'","''")+"'";
 const command=String.raw`
$ErrorActionPreference='Stop';Set-StrictMode -Version 2
$t=$null;$e=$null;$ast=[Management.Automation.Language.Parser]::ParseFile(PS_SCRIPT,[ref]$t,[ref]$e);if($e.Count){throw 'MOCK_PS_PARSE_FAILED'}
foreach($name in @('Write-NewJson','Archive-PublicBackendStopRequest')){$f=@($ast.FindAll({param($x)$x -is [Management.Automation.Language.FunctionDefinitionAst]},$true)|Where-Object {$_.Name -ceq $name});if($f.Count -ne 1){throw 'MOCK_HELPER_AST_MISSING'};. ([scriptblock]::Create($f[0].Extent.Text))}
$script:Busy=$false;$script:Mutate=$null;$script:Reparse=$null;$script:Checks=0
function Assert-PublicBackendStopped{$script:Checks++;if($script:Busy){throw 'PUBLIC_BACKEND_ALREADY_RUNNING_NO_RESTART'};if($script:Mutate -and $script:Checks -eq 2){[IO.File]::AppendAllText($script:Mutate,' ')}}
function Get-Item{param([string]$LiteralPath,[switch]$Force);$i=Microsoft.PowerShell.Management\Get-Item -LiteralPath $LiteralPath -Force;if($LiteralPath -ceq $script:Reparse){return [pscustomobject]@{Attributes=[IO.FileAttributes]::ReparsePoint}};return $i}
function Assert-Mock([bool]$Value){if(-not $Value){throw 'MOCK_ARCHIVE_ASSERT_FAILED'}}
$cases=@();$attempt=[DateTime]::Parse('2026-11-29T12:14:00Z').ToUniversalTime()
foreach($case in @('stale','no_marker','busy','fresh','wrong_instance','changed','reparse')){
 $qa=Join-Path TEST_ROOT $case;$null=New-Item -ItemType Directory -Path (Join-Path $qa 'config');$null=New-Item -ItemType Directory -Path (Join-Path $qa 'reports');$file=Join-Path $qa 'config\backend-stop-request.json'
 $script:Busy=($case -eq 'busy');$script:Mutate=$null;$script:Reparse=$null;$script:Checks=0
 if($case -ne 'no_marker'){$id=if($case -eq 'wrong_instance'){'OTHER_MOCK'}else{'MOCK_QA'};[IO.File]::WriteAllText($file,(@{instanceId=$id;requestedAt='2026-11-28T02:04:31Z'}|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false));[IO.File]::SetLastWriteTimeUtc($file,$attempt.AddDays(-1));$before=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash}
 if($case -eq 'fresh'){[IO.File]::SetLastWriteTimeUtc($file,$attempt.AddSeconds(1))}
 if($case -eq 'changed'){$script:Mutate=$file};if($case -eq 'reparse'){$script:Reparse=$file}
 $err=$null;try{$null=Archive-PublicBackendStopRequest -QaRoot $qa -ExpectedInstanceId 'MOCK_QA' -AttemptStartedUTC $attempt}catch{$err=$_.Exception.Message}
 if($case -eq 'stale'){$archives=@(Get-ChildItem -LiteralPath (Join-Path $qa 'reports') -File|Where-Object {$_.Name -notlike '*.manifest.json'});Assert-Mock (-not(Test-Path -LiteralPath $file));Assert-Mock ($archives.Count -eq 1);Assert-Mock ((Get-FileHash -LiteralPath $archives[0].FullName -Algorithm SHA256).Hash -ceq $before);Assert-Mock (Test-Path -LiteralPath ($archives[0].FullName+'.manifest.json'));Assert-Mock ($null -eq $err)}
 elseif($case -eq 'no_marker'){Assert-Mock ($null -eq $err);Assert-Mock (@(Get-ChildItem -LiteralPath (Join-Path $qa 'reports') -File).Count -eq 0)}
 else{$expected=@{busy='PUBLIC_BACKEND_ALREADY_RUNNING_NO_RESTART';fresh='PUBLIC_BACKEND_STOP_REQUEST_STILL_ACTIVE';wrong_instance='PUBLIC_BACKEND_STOP_INSTANCE_MISMATCH';changed='PUBLIC_BACKEND_STOP_REQUEST_CHANGED';reparse='PUBLIC_BACKEND_STOP_REPARSE_DENIED'};Assert-Mock ($err -ceq $expected[$case]);Assert-Mock (Test-Path -LiteralPath $file);Assert-Mock (@(Get-ChildItem -LiteralPath (Join-Path $qa 'reports') -File).Count -eq 0)}
 $cases+=$case
}
[pscustomobject]@{status='MOCK_PASS';cases=$cases;MySQLStarts=0;SQLConnections=0;nativeProcessOperations=0;actualStopRequestTouched=$false}|ConvertTo-Json -Compress
`;
 const check=spawnSync('powershell.exe',['-NoProfile','-Command',command.replace('PS_SCRIPT',quote(ps)).replace('TEST_ROOT',quote(fixture))],{encoding:'utf8',windowsHide:true,timeout:15000,stdio:'pipe'});
 assert.equal(check.status,0,'harmless control-file regression must PASS: '+check.stderr);const proof=JSON.parse(check.stdout.trim());assert.equal(proof.status,'MOCK_PASS');assert.equal(proof.cases.length,7);assert.equal(proof.actualStopRequestTouched,false);
});
