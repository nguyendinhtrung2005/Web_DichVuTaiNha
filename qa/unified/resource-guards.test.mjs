import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('PowerShell startup guard requires C above8.63GiB and RAM3GiB and rejects low E/RAM and the exact 0.5GiB boundary without executing the QA script', () => {
  const file = fileURLToPath(new URL('./qa.ps1', import.meta.url)).replaceAll("'", "''");
  const script = `
$ErrorActionPreference='Stop'
$qaRoot='E:/Mock/QAResourceTests'
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile('${file}',[ref]$tokens,[ref]$errors)
if($errors.Count -ne 0){throw 'QA_SCRIPT_PARSE_FAILED'}
$functions=@($ast.FindAll({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Assert-Resources'},$true))
if($functions.Count -ne 1){throw 'RESOURCE_GUARD_NOT_FOUND'}
. ([scriptblock]::Create('function Assert-Resources '+$functions[0].Body.Extent.Text))
function Get-Content {param($LiteralPath,[switch]$Raw) return (@{cFree=$script:sample.Base;maximumCDrop=536870912}|ConvertTo-Json -Compress)}
function Get-CimInstance {param($ClassName,$Filter) if($ClassName -eq 'Win32_OperatingSystem'){return [pscustomobject]@{FreePhysicalMemory=$script:sample.RamKB}};return [pscustomobject]@{FreeSpace=$(if($Filter -match 'C:'){$script:sample.C}else{$script:sample.E})}}
$cases=@(
 @{Name='healthy';Base=12GB;C=12GB;E=3GB;RamKB=4194304;Expected=$true},
 @{Name='low-C-even-with-low-baseline';Base=7GB;C=7GB;E=3GB;RamKB=4194304;Expected=$false},
 @{Name='low-E';Base=12GB;C=12GB;E=100MB;RamKB=4194304;Expected=$false},
 @{Name='low-RAM';Base=12GB;C=12GB;E=3GB;RamKB=3145727;Expected=$false},
 @{Name='exact-half-GiB-drop';Base=12GB;C=(12GB-512MB);E=3GB;RamKB=4194304;Expected=$false},
 @{Name='one-byte-under-drop';Base=12GB;C=(12GB-512MB+1);E=3GB;RamKB=4194304;Expected=$true},
 @{Name='below-start-headroom';Base=8.25GB;C=8.25GB;E=3GB;RamKB=4194304;Expected=$false},
 @{Name='exact-C-threshold';Base=9GB;C=[math]::Floor(8.63GB);E=1GB;RamKB=3145728;Expected=$false},
 @{Name='one-byte-above-minimums';Base=9GB;C=([math]::Floor(8.63GB)+1);E=1GB;RamKB=3145728;Expected=$true}
)
$result=@();foreach($item in $cases){$script:sample=$item;$accepted=$true;try{Assert-Resources}catch{if($_.Exception.Message -ne 'QA_RESOURCE_LIMIT_REACHED'){throw};$accepted=$false};$result+=@{name=$item.Name;accepted=$accepted;expected=$item.Expected}}
ConvertTo-Json -InputObject $result -Compress
`;
  const result = spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  assert.equal(result.status, 0, 'Extracted guard must run only with in-memory resource mocks: ' + result.stderr);
  const rows = JSON.parse(result.stdout.replace(/^\uFEFF/, '').trim());
  assert.equal(rows.length, 9); for (const row of rows) assert.equal(row.accepted, row.expected, row.name);
});

test('MySQL shutdown waits for the owned process, accepts absence or PID reuse, and fails closed on timeout',()=>{
 const file=fileURLToPath(new URL('./qa.ps1',import.meta.url)).replaceAll("'","''");
 const script=`
$ErrorActionPreference='Stop'
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile('${file}',[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'QA_SCRIPT_PARSE_FAILED'}
$func=@($ast.FindAll({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Wait-QaMysqlExit'},$true))
if($func.Count -ne 1){throw 'MYSQL_WAIT_NOT_FOUND'}
. ([scriptblock]::Create('function Wait-QaMysqlExit '+$func[0].Body.Extent.Text))
$qaCreated=[datetime]::SpecifyKind([datetime]'2026-11-24T00:00:00',[DateTimeKind]::Utc)
function Get-CimInstance {param($ClassName,$Filter) $script:reads++;if($script:mode -eq 'absent' -or ($script:mode -eq 'exiting' -and $script:reads -ge 3)){return $null};return [pscustomobject]@{CreationDate=$(if($script:mode -eq 'reused'){$qaCreated.AddDays(1)}else{$qaCreated})}}
function Start-Sleep {param($Milliseconds) $script:sleeps++}
$results=@()
foreach($item in @('absent','exiting','reused','timeout')){
 $script:mode=$item;$script:reads=0;$script:sleeps=0;$code=$null
 try{Wait-QaMysqlExit -ExpectedProcessId 1234 -ExpectedCreationTime $qaCreated.ToString('o') -TimeoutMilliseconds $(if($item -eq 'timeout'){0}else{20000})}catch{$code=$_.Exception.Message}
 $results+=@{mode=$item;reads=$script:reads;sleeps=$script:sleeps;code=$code}
}
ConvertTo-Json -InputObject $results -Compress
`;
 const run=spawnSync('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,encoding:'utf8',timeout:15000});assert.equal(run.status,0,run.stderr);
 const rows=JSON.parse(run.stdout.trim().replace(/^\uFEFF/,''));assert.equal(rows.length,4);for(const name of ['absent','exiting','reused'])assert.equal(rows.find(r=>r.mode===name).code,null,name);assert.equal(rows.find(r=>r.mode==='exiting').reads,3);assert.equal(rows.find(r=>r.mode==='exiting').sleeps,2);assert.equal(rows.find(r=>r.mode==='reused').sleeps,0);assert.equal(rows.find(r=>r.mode==='timeout').code,'QA_MYSQL_SHUTDOWN_INCOMPLETE');
});