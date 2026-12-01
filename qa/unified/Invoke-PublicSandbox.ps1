[CmdletBinding()]
param(
 [ValidateSet('PlanOnly','Setup','BuildCustomer','StartCustomer','StartBackend','Preflight','Run')][string]$Action='PlanOnly',
 [string]$NgrokExe,
 [switch]$ApprovedReadOnlyQa,
 [switch]$SelfTest
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version 2
$script:PrivateRoot='D:\CleanHome_QA.private\VnpayPublicSandbox'
$script:CodeRoot='E:\DACN\du an chinh\CleanHome_Unified_Integration\qa\unified'
$script:Node='C:\Program Files\nodejs\node.exe'
function Assert-PublicOrigin([string]$Value){
 if($Value -notmatch '^https://[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:ngrok-free\.dev|ngrok-free\.app|ngrok\.app|ngrok\.dev)/?$'){throw 'PUBLIC_ORIGIN_INVALID'}
 return $Value.TrimEnd('/').ToLowerInvariant()
}
function Assert-PrivatePath([string]$Value){
 $full=[IO.Path]::GetFullPath($Value)
 if($full -cne $script:PrivateRoot -or $Value.Contains('..')){throw 'PUBLIC_PRIVATE_PATH_DENIED'}
 $cursor=$full
 while($cursor){if(Test-Path -LiteralPath $cursor){$item=Get-Item -LiteralPath $cursor -Force;if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or -not $item.PSIsContainer){throw 'PUBLIC_PRIVATE_REPARSE_DENIED'}};$parent=[IO.Path]::GetDirectoryName($cursor);if($parent -eq $cursor){break};$cursor=$parent}
 return $full
}
function Set-OwnerOnlyAcl([string]$Value){
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
 $acl=New-Object Security.AccessControl.DirectorySecurity
 $acl.SetAccessRuleProtection($true,$false);$acl.SetOwner($sid)
 $inherit=[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'
 foreach($principal in @($sid,[Security.Principal.SecurityIdentifier]::new('S-1-5-18'))){$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($principal,[Security.AccessControl.FileSystemRights]::FullControl,$inherit,[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow))}
 Set-Acl -LiteralPath $Value -AclObject $acl
 $actual=Get-Acl -LiteralPath $Value
 if(-not $actual.AreAccessRulesProtected -or $actual.GetOwner([Security.Principal.SecurityIdentifier]).Value -cne $sid.Value){throw 'PUBLIC_PRIVATE_ACL_NOT_PROVEN'}
 foreach($r in $actual.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){if($r.AccessControlType -eq 'Allow' -and @($sid.Value,'S-1-5-18') -notcontains $r.IdentityReference.Value){throw 'PUBLIC_PRIVATE_ACL_TOO_BROAD'}}
}
function Write-NewJson([string]$File,$Value){
 $data=[Text.UTF8Encoding]::new($false).GetBytes(($Value|ConvertTo-Json -Depth 6 -Compress));$stream=[IO.File]::Open($File,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
 try{$stream.Write($data,0,$data.Length)}finally{$stream.Dispose()}
}
function Assert-PublicBackendStopped{
 $listeners=@(Get-NetTCPConnection -State Listen -ErrorAction Stop|Where-Object {$_.LocalPort -ge 4300 -and $_.LocalPort -le 4307})
 $runtimes=@(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction Stop|Where-Object {$_.CommandLine -match '(?i)(?:^|[" ])E:[\\/]CleanHome_Unified_QA[\\/]runtime[\\/][a-f0-9]{16}[\\/]qa[\\/]unified[\\/]backend-runtime\.mjs(?:[" ]|$)'})
 if($listeners.Count -or $runtimes.Count){throw 'PUBLIC_BACKEND_ALREADY_RUNNING_NO_RESTART'}
}
function Archive-PublicBackendStopRequest([string]$QaRoot,[string]$ExpectedInstanceId,[DateTime]$AttemptStartedUTC){
 Assert-PublicBackendStopped
 $file=Join-Path $QaRoot 'config\backend-stop-request.json'
 if(-not(Test-Path -LiteralPath $file)){return}
 $reports=Join-Path $QaRoot 'reports'
 foreach($p in @($QaRoot,(Join-Path $QaRoot 'config'),$reports,$file)){$item=Get-Item -LiteralPath $p -Force;if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'PUBLIC_BACKEND_STOP_REPARSE_DENIED'}}
 $before=Get-Item -LiteralPath $file -Force
 if($before.PSIsContainer){throw 'PUBLIC_BACKEND_STOP_NOT_REGULAR'}
 if($before.LastWriteTimeUtc -ge $AttemptStartedUTC.ToUniversalTime()){throw 'PUBLIC_BACKEND_STOP_REQUEST_STILL_ACTIVE'}
 $hash=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
 $stop=Get-Content -LiteralPath $file -Raw -Encoding UTF8|ConvertFrom-Json
 if($stop.instanceId -cne $ExpectedInstanceId){throw 'PUBLIC_BACKEND_STOP_INSTANCE_MISMATCH'}
 Assert-PublicBackendStopped
 $current=Get-Item -LiteralPath $file -Force
 if($current.LastWriteTimeUtc -ne $before.LastWriteTimeUtc -or $current.Length -ne $before.Length -or (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -cne $hash){throw 'PUBLIC_BACKEND_STOP_REQUEST_CHANGED'}
 $archive=Join-Path $reports ('backend-stop-public-'+[guid]::NewGuid().ToString('N')+'.json')
 [IO.File]::Move($file,$archive)
 if((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -cne $hash){throw 'PUBLIC_BACKEND_STOP_ARCHIVE_HASH_MISMATCH'}
 Write-NewJson ($archive+'.manifest.json') ([pscustomobject]@{status='PUBLIC_STALE_BACKEND_STOP_ARCHIVED';source=$file;archive=$archive;sha256=$hash;instanceId=$ExpectedInstanceId;originalLastWriteUTC=$before.LastWriteTimeUtc.ToString('o');attemptStartedUTC=$AttemptStartedUTC.ToUniversalTime().ToString('o');originalBytesPreserved=$true;SQLWrites=0})
 [pscustomobject]@{status='PUBLIC_STALE_BACKEND_STOP_ARCHIVED';evidencePath=($archive+'.manifest.json')}|ConvertTo-Json -Compress
}
function Assert-PublicPackage{
 $manifest=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'PUBLIC_SANDBOX_PACKAGE.json') -Raw -Encoding UTF8|ConvertFrom-Json
 if($manifest.purpose -cne 'CLEANHOME_NGROK_READONLY_WEBSITE_IPN' -or $manifest.SQLWrites -ne 0 -or $manifest.mysqlStart -ne $false){throw 'PUBLIC_PACKAGE_INVALID'}
 foreach($pin in $manifest.pins){if($pin.path -match 'credential|database-secret|\.xml$'){throw 'PUBLIC_PACKAGE_SECRET_PIN_DENIED'};if((Get-FileHash -LiteralPath $pin.path -Algorithm SHA256).Hash.ToLowerInvariant() -cne $pin.sha256){throw 'PUBLIC_PACKAGE_SOURCE_CHANGED'}}
 if($manifest.launcherSHA256 -cne (Get-FileHash -LiteralPath $PSCommandPath -Algorithm SHA256).Hash.ToLowerInvariant()){throw 'PUBLIC_LAUNCHER_CHANGED'}
}
if($SelfTest){
 $count=0
 foreach($v in @('http://localhost:3401','https://x.invalid','https://x.ngrok-free.dev/path','https://x.ngrok-free.dev?token=mock','https://x.ngrok-free.dev@evil.invalid','https://-.ngrok-free.dev')){$rejected=$false;try{$null=Assert-PublicOrigin $v}catch{$rejected=$true};if(-not $rejected){throw 'PUBLIC_SELFTEST_FAILED'};$count++}
 foreach($v in @('C:\Windows','D:\CleanHome_QA.private\Other','D:\CleanHome_QA.private\..\VnpayPublicSandbox')){$rejected=$false;try{$null=Assert-PrivatePath $v}catch{$rejected=$true};if(-not $rejected){throw 'PUBLIC_SELFTEST_FAILED'};$count++}
 $secure=ConvertTo-SecureString 'BENIGN_MOCK_DPAPI_TEST_ONLY' -AsPlainText -Force
 try{$cipher=ConvertFrom-SecureString $secure;$roundtrip=ConvertTo-SecureString $cipher;try{if($roundtrip.Length -ne $secure.Length){throw 'PUBLIC_DPAPI_SELFTEST_FAILED'};$count++}finally{$roundtrip.Dispose()}}finally{$secure.Dispose();$cipher=$null}
 [pscustomobject]@{status='PUBLIC_OWNER_SELFTEST_PASS';tests=$count;realTokenUsed=$false;credentialFilesCreated=0;SQLWrites=0}|ConvertTo-Json
 return
}
Assert-PublicPackage
$ownerScript=Join-Path $script:CodeRoot 'public-sandbox-owner.mjs'
if($Action -eq 'PlanOnly'){& $script:Node $ownerScript --plan;if($LASTEXITCODE -ne 0){throw 'PUBLIC_PLAN_BLOCKED'};return}
if($Action -eq 'Setup'){
 if($Host.Name -ne 'ConsoleHost' -or [Console]::IsInputRedirected){throw 'PUBLIC_OWNER_INTERACTIVE_CONSOLE_REQUIRED'}
 $private=Assert-PrivatePath $script:PrivateRoot
 if(Test-Path -LiteralPath $private){throw 'PUBLIC_OWNER_CONFIG_EXISTS_NO_OVERWRITE'}
 if(-not $NgrokExe){$portable=Join-Path $PSScriptRoot 'tools\ngrok.exe';if(Test-Path -LiteralPath $portable){$NgrokExe=$portable}else{$cmd=Get-Command ngrok.exe -ErrorAction SilentlyContinue;if($cmd){$NgrokExe=$cmd.Source}else{$NgrokExe=Read-Host 'Full path of ngrok.exe downloaded from the official ngrok website'}}}
 $exe=Get-Item -LiteralPath $NgrokExe -Force
 if($exe.PSIsContainer -or ($exe.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $exe.Extension -ine '.exe'){throw 'PUBLIC_NGROK_EXECUTABLE_INVALID'}
 $sig=Get-AuthenticodeSignature -LiteralPath $exe.FullName
 if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch '(?i)ngrok'){throw 'PUBLIC_NGROK_SIGNATURE_UNVERIFIED'}
 & $exe.FullName config check --config (Join-Path $script:CodeRoot 'ngrok-public.yml') *> $null
 if($LASTEXITCODE -ne 0){throw 'PUBLIC_NGROK_CONFIG_REJECTED'}
 Write-Host 'Use the exact HTTPS dev domain from your ngrok dashboard. No demo hostname.'
 $origin=Assert-PublicOrigin (Read-Host 'Assigned ngrok HTTPS website origin')
 Write-Host 'Enter ngrok authtoken locally. Input is hidden; it is not a VNPay HashSecret.'
 $secure=Read-Host 'ngrok authtoken' -AsSecureString
 $created=$false
 try{
  if($secure.Length -lt 16 -or $secure.Length -gt 512){throw 'PUBLIC_NGROK_TOKEN_LENGTH_INVALID'}
  $null=Assert-PrivatePath $private;$null=New-Item -ItemType Directory -Path $private;$created=$true
  Set-OwnerOnlyAcl $private
  $credential=[Management.Automation.PSCredential]::new('ngrok-agent',$secure)
  $credential|Export-Clixml -LiteralPath (Join-Path $private 'authtoken.xml') -NoClobber -Encoding UTF8
  $check=Import-Clixml -LiteralPath (Join-Path $private 'authtoken.xml')
  try{if($check -isnot [Management.Automation.PSCredential] -or $check.UserName -cne 'ngrok-agent' -or $check.Password.Length -ne $secure.Length){throw 'PUBLIC_DPAPI_ROUNDTRIP_NOT_PROVEN'}}finally{if($check -is [Management.Automation.PSCredential]){$check.Password.Dispose()};$check=$null}
  $config=[pscustomobject]@{version=1;purpose='CLEANHOME_NGROK_READONLY_WEBSITE_IPN';readOnly=$true;origin=$origin;ngrokExe=$exe.FullName;ngrokSHA256=(Get-FileHash -LiteralPath $exe.FullName -Algorithm SHA256).Hash.ToLowerInvariant();credentialPath=(Join-Path $private 'authtoken.xml');ownerSid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value}
  Write-NewJson (Join-Path $private 'public-config.json') $config
  [pscustomobject]@{status='PUBLIC_OWNER_CONFIG_READY';privateFolder=$private;credentialProtection='WINDOWS_DPAPI_OWNER_SYSTEM_ACL';publicURLsVerified=$false;SQLWrites=0;MySQLStarted=$false}|ConvertTo-Json
 }catch{[pscustomobject]@{status=$(if($created){'PARTIAL'}else{'BLOCKED'});reason='PUBLIC_SETUP_FAILED';filesPreserved=$true;SQLWrites=0}|ConvertTo-Json;throw 'PUBLIC_SETUP_FAILED'}finally{$secure.Dispose();$credential=$null;$config=$null}
 return
}
if($Action -eq 'StartBackend'){
 $backendAttemptStartedUTC=[DateTime]::UtcNow
 if(-not $ApprovedReadOnlyQa){throw 'PUBLIC_UPSTREAM_QA_START_APPROVAL_REQUIRED'}
 $private=Assert-PrivatePath $script:PrivateRoot
 $config=Get-Content -LiteralPath (Join-Path $private 'public-config.json') -Raw -Encoding UTF8|ConvertFrom-Json
 $origin=Assert-PublicOrigin $config.origin
 & $script:Node $ownerScript --resources
 if($LASTEXITCODE -ne 0){throw 'PUBLIC_RESOURCE_GATE_BLOCKED'}
 $mysql=@([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()|Where-Object {$_.Port -eq 3309})
 if($mysql.Count -eq 0){throw 'PUBLIC_APPROVED_MYSQL_QA_SESSION_REQUIRED'}
 & $script:Node (Join-Path $script:CodeRoot 'prepare-runtime.mjs')
 if($LASTEXITCODE -ne 0){throw 'PUBLIC_RUNTIME_PREPARE_BLOCKED'}
 $prepared=Get-Content -LiteralPath 'E:\CleanHome_Unified_QA\reports\prepared-runtime.json' -Raw -Encoding UTF8|ConvertFrom-Json
 if($prepared.runtimeRoot -notmatch '^E:/CleanHome_Unified_QA/runtime/[a-f0-9]{16}$'){throw 'PUBLIC_BACKEND_RUNTIME_INVALID'}
 $qaSettings=Get-Content -LiteralPath 'E:\CleanHome_Unified_QA\config\settings.json' -Raw -Encoding UTF8|ConvertFrom-Json
 if($qaSettings.purpose -cne 'cleanhome-unified-disposable-qa' -or $qaSettings.mysqlPort -ne 3309 -or $qaSettings.database -cne 'cleanhome_unified_qa_20261123' -or $qaSettings.instanceId -cne '33db4c73-1864-459e-b2d9-3ade62359229'){throw 'PUBLIC_BACKEND_QA_SETTINGS_INVALID'}
 Archive-PublicBackendStopRequest -QaRoot 'E:\CleanHome_Unified_QA' -ExpectedInstanceId $qaSettings.instanceId -AttemptStartedUTC $backendAttemptStartedUTC
 $oldProfile=$env:CLEANHOME_QA_BACKEND_PROFILE;$oldOrigin=$env:CLEANHOME_QA_PUBLIC_ORIGIN
 try{
  $env:CLEANHOME_QA_BACKEND_PROFILE='portal';$env:CLEANHOME_QA_PUBLIC_ORIGIN=$origin
  Write-Host 'Owner-approved QA portal backend only; MySQL is not started here; public writes/providers remain OFF.'
  & $script:Node (Join-Path $prepared.runtimeRoot 'qa\unified\backend-runtime.mjs')
  if($LASTEXITCODE -ne 0){throw 'PUBLIC_BACKEND_START_BLOCKED'}
 }finally{$env:CLEANHOME_QA_BACKEND_PROFILE=$oldProfile;$env:CLEANHOME_QA_PUBLIC_ORIGIN=$oldOrigin}
 return
}
if($Action -in @('BuildCustomer','StartCustomer')){
 Write-Host 'Checking 3 resource samples, 10 seconds apart. No MySQL/backend startup.'
 & $script:Node $ownerScript $(if($Action -eq 'BuildCustomer'){'--build-resources'}else{'--resources'})
 if($LASTEXITCODE -ne 0){throw 'PUBLIC_RESOURCE_GATE_BLOCKED'}
 if($Action -eq 'BuildCustomer'){& $script:Node (Join-Path $script:CodeRoot 'prepare-runtime.mjs');if($LASTEXITCODE -ne 0){throw 'PUBLIC_RUNTIME_PREPARE_BLOCKED'}}
 & $script:Node (Join-Path $script:CodeRoot 'frontend.mjs') customer $(if($Action -eq 'BuildCustomer'){'build'}else{'start'}) --public-sandbox
 if($LASTEXITCODE -ne 0){throw 'PUBLIC_CUSTOMER_START_BLOCKED'}
 return
}
Write-Host 'Read-only preflight: upstream/process/build/resource checks before loading any ngrok token.'
& $script:Node $ownerScript --preflight
if($LASTEXITCODE -ne 0){throw 'PUBLIC_PREFLIGHT_BLOCKED_NO_TOKEN_LOADED'}
if($Action -eq 'Preflight'){return}
# Only the local owner decrypts DPAPI. Token travels over anonymous stdin to a private child,
# then only through NGROK_AUTHTOKEN in the newly spawned ngrok environment, never argv or a file.
$private=Assert-PrivatePath $script:PrivateRoot
$privateConfig=Get-Content -LiteralPath (Join-Path $private 'public-config.json') -Raw -Encoding UTF8|ConvertFrom-Json
if($privateConfig.ownerSid -cne [Security.Principal.WindowsIdentity]::GetCurrent().User.Value){throw 'PUBLIC_DPAPI_OWNER_MISMATCH'}
$credentialFile=Get-Item -LiteralPath (Join-Path $private 'authtoken.xml') -Force
if($credentialFile.PSIsContainer -or ($credentialFile.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $credentialFile.Length -gt 65536){throw 'PUBLIC_DPAPI_FILE_UNSAFE'}
$credential=Import-Clixml -LiteralPath $credentialFile.FullName
if($credential -isnot [Management.Automation.PSCredential] -or $credential.UserName -cne 'ngrok-agent'){throw 'PUBLIC_DPAPI_CREDENTIAL_INVALID'}
$process=New-Object Diagnostics.Process
$info=New-Object Diagnostics.ProcessStartInfo
$info.FileName=$script:Node;$info.Arguments='"'+$ownerScript+'" --run';$info.UseShellExecute=$false;$info.CreateNoWindow=$true;$info.WorkingDirectory=$PSScriptRoot
$info.RedirectStandardInput=$true;$info.RedirectStandardOutput=$true;$info.RedirectStandardError=$true
$keep=@('PATH','SystemRoot','WINDIR','ComSpec','PATHEXT','USERPROFILE','LOCALAPPDATA','APPDATA');$clean=@{}
foreach($key in $keep){$value=[Environment]::GetEnvironmentVariable($key);if($value){$clean[$key]=$value}}
$info.EnvironmentVariables.Clear();foreach($key in $clean.Keys){$info.EnvironmentVariables[$key]=$clean[$key]}
$info.EnvironmentVariables['TEMP']='D:\CleanHome_QA\temp';$info.EnvironmentVariables['TMP']='D:\CleanHome_QA\temp'
$process.StartInfo=$info;$ptr=[IntPtr]::Zero;$plain=$null;$body=$null;$started=$false
try{
 if(-not $process.Start()){throw 'PUBLIC_OWNER_CHILD_START_FAILED'};$started=$true
 $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($credential.Password)
 $plain=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
 $body=@{authtoken=$plain}|ConvertTo-Json -Compress
 $process.StandardInput.WriteLine($body);$process.StandardInput.Flush()
 $plain=$null;$body=$null;[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$ptr=[IntPtr]::Zero
 $stderr=$process.StandardError.ReadToEndAsync();$lineTask=$process.StandardOutput.ReadLineAsync()
 while(-not $process.HasExited){
  if($null -ne $lineTask -and $lineTask.IsCompleted){$line=$lineTask.GetAwaiter().GetResult();if($null -ne $line){Write-Host $line;$lineTask=$process.StandardOutput.ReadLineAsync()}else{$lineTask=$null}}
  $null=$process.WaitForExit(200)
 }
 if($null -ne $lineTask){$line=$lineTask.GetAwaiter().GetResult();if($null -ne $line){Write-Host $line}}
 while(-not $process.StandardOutput.EndOfStream){Write-Host ($process.StandardOutput.ReadLine())}
 $null=$stderr.GetAwaiter().GetResult()
 if($process.ExitCode -ne 0){throw 'PUBLIC_OWNER_SESSION_BLOCKED_OR_PARTIAL'}
}finally{
 $plain=$null;$body=$null;if($ptr -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}
 $credential.Password.Dispose();$credential=$null
 if($started -and -not $process.HasExited){try{$process.StandardInput.WriteLine('STOP');$process.StandardInput.Close();$null=$process.WaitForExit(10000)}catch{};if(-not $process.HasExited){Write-Host '{"status":"PARTIAL","reason":"PUBLIC_OWNER_CHILD_STILL_RUNNING_NO_FORCE_KILL"}'}}
 $process.Dispose()
}
