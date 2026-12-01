param(
  [ValidateSet('initialize','status','database','start-mysql','verify-database','start-backend','stop-backend','stop-mysql','storage-status','storage-check')][string]$Action = 'status',
  [string]$RuntimeRoot,
  [ValidateSet('full','portal','staff')][string]$BackendProfile = 'full'
)
$ErrorActionPreference = 'Stop'
$qaRoot = 'E:\CleanHome_Unified_QA'
$mysqld = 'C:\Program Files\MySQL\MySQL Server 9.6\bin\mysqld.exe'
$sourceRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$node = (Get-Command node -ErrorAction Stop).Source
function Read-Settings { Get-Content -LiteralPath (Join-Path $qaRoot 'config\settings.json') -Raw | ConvertFrom-Json }
# Scope changes to this wrapper and children, then restore the calling terminal's environment.
$qaPreviousEnvironment = @{}
function Set-QaScopedVariable {
  param([string]$Name,[string]$Value)
  if(-not $qaPreviousEnvironment.ContainsKey($Name)){$qaPreviousEnvironment[$Name]=[Environment]::GetEnvironmentVariable($Name,'Process')}
  [Environment]::SetEnvironmentVariable($Name,$Value,'Process')
}
function Set-QaTaskEnvironment {
  $storageJson = & $node (Join-Path $PSScriptRoot 'task-storage.mjs') --prepare
  if($LASTEXITCODE -ne 0){throw 'QA_TASK_STORAGE_CONFIGURATION_FAILED'}
  $storage = $storageJson | ConvertFrom-Json
  if($storage.status -ne 'PREPARED'){throw 'QA_TASK_STORAGE_CONFIGURATION_FAILED'}
  foreach($property in $storage.env.PSObject.Properties){Set-QaScopedVariable -Name $property.Name -Value ([string]$property.Value)}
  return $storage.paths
}

function Set-QaActionEnvironment {
  param([string]$Action)
  # Recovery must remain possible if the transient D volume is unavailable.
  if($Action -in @('stop-backend','stop-mysql')) {
    Set-QaScopedVariable -Name 'TEMP' -Value (Join-Path $qaRoot 'temp')
    Set-QaScopedVariable -Name 'TMP' -Value (Join-Path $qaRoot 'temp')
    return
  }
  return (Set-QaTaskEnvironment)
}
function Assert-Resources {
  $baseline = Get-Content -LiteralPath (Join-Path $qaRoot 'config\disk-baseline.json') -Raw | ConvertFrom-Json
  $diskC = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
  $diskE = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='E:'"
  $memory = Get-CimInstance Win32_OperatingSystem
  if ([long]$diskC.FreeSpace -le [math]::Floor(8.63GB) -or [long]$diskC.FreeSpace -le ([long]$baseline.cFree - [long]$baseline.maximumCDrop) -or [long]$diskE.FreeSpace -lt 1GB -or [long]$memory.FreePhysicalMemory -lt 3145728) { throw 'QA_RESOURCE_LIMIT_REACHED' }
}
function Wait-QaMysqlExit {
  param([int]$ExpectedProcessId,[string]$ExpectedCreationTime,[int]$TimeoutMilliseconds=20000)
  $qaDeadline=[DateTime]::UtcNow.AddMilliseconds($TimeoutMilliseconds)
  do {
    $qaProcess=Get-CimInstance Win32_Process -Filter ("ProcessId="+$ExpectedProcessId)
    if(-not $qaProcess -or $qaProcess.CreationDate.ToUniversalTime().ToString('o') -ne $ExpectedCreationTime){return}
    if([DateTime]::UtcNow -ge $qaDeadline){throw 'QA_MYSQL_SHUTDOWN_INCOMPLETE'}
    Start-Sleep -Milliseconds 100
  } while($true)
}
function Assert-OurMysql {
  $state = Get-Content -LiteralPath (Join-Path $qaRoot 'config\mysql-process.json') -Raw | ConvertFrom-Json
  $process = Get-CimInstance Win32_Process -Filter ("ProcessId=" + [int]$state.pid)
  if (-not $process -or $process.ExecutablePath -ne $mysqld -or $process.CommandLine -notlike ('*--defaults-file=' + $qaRoot + '\config\my.ini*') -or $process.CreationDate.ToUniversalTime().ToString('o') -ne $state.creationTime) { throw 'QA_MYSQL_PROCESS_OWNERSHIP_NOT_VERIFIED' }
}
try {
if($Action -in @('storage-status','storage-check')) {
  if($Action -eq 'storage-check'){$qaPaths=Set-QaTaskEnvironment}
  & $node (Join-Path $PSScriptRoot 'task-storage.mjs') $(if($Action -eq 'storage-check'){'--verify'}else{'--info'})
  if($LASTEXITCODE -ne 0){throw 'QA_TASK_STORAGE_CHECK_FAILED'}
}
elseif ($Action -eq 'initialize') {
  if (Test-Path -LiteralPath $qaRoot) { throw 'QA_STORAGE_ALREADY_EXISTS; no files or data were overwritten.' }
  if (Get-NetTCPConnection -LocalPort 3309 -State Listen -ErrorAction SilentlyContinue) { throw 'QA_PORT_3309_BUSY' }
  if (-not (Test-Path -LiteralPath $mysqld)) { throw 'MYSQL_BINARY_NOT_FOUND' }
  $item = New-Item -ItemType Directory -Path $qaRoot
  if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'QA_STORAGE_REPARSE_POINT' }
  $acl = [Security.AccessControl.DirectorySecurity]::new()
  $acl.SetAccessRuleProtection($true,$false)
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent().User
  foreach ($sid in @($identity,[Security.Principal.SecurityIdentifier]::new('S-1-5-18'))) {
    $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow')
    $acl.AddAccessRule($rule)
  }
  Set-Acl -LiteralPath $qaRoot -AclObject $acl
  & $node (Join-Path $PSScriptRoot 'provision-local-config.mjs')
  if ($LASTEXITCODE -ne 0) { throw 'QA_CONFIG_FAILED' }
  $qaPaths=Set-QaTaskEnvironment
  Assert-Resources
  & $mysqld --no-defaults --initialize-insecure "--basedir=C:/Program Files/MySQL/MySQL Server 9.6" "--datadir=E:/CleanHome_Unified_QA/mysql/data" "--tmpdir=E:/CleanHome_Unified_QA/temp" "--log-error=E:/CleanHome_Unified_QA/mysql/logs/initialization.log" --innodb-buffer-pool-size=64M --innodb-redo-log-capacity=64M
  if ($LASTEXITCODE -ne 0) { throw ('QA_MYSQL_INITIALIZATION_FAILED; exit=' + $LASTEXITCODE) }
  Assert-Resources
  $process = Start-Process -FilePath $mysqld -ArgumentList @('--defaults-file=E:\CleanHome_Unified_QA\config\my.ini','--no-monitor','--init-file=E:\CleanHome_Unified_QA\config\bootstrap-root.sql') -WorkingDirectory $qaRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $qaRoot 'mysql\logs\stdout.log') -RedirectStandardError (Join-Path $qaRoot 'mysql\logs\stderr.log')
  Start-Sleep -Milliseconds 300
  $details = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $process.Id)
  if (-not $details) { throw 'QA_MYSQL_START_FAILED; inspect private E logs locally.' }
  @{pid=$process.Id;creationTime=$details.CreationDate.ToUniversalTime().ToString('o');instanceId=(Read-Settings).instanceId} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $qaRoot 'config\mysql-process.json') -Encoding UTF8
  for($attempt=0;$attempt -lt 30;$attempt++) { if(Get-NetTCPConnection -LocalPort 3309 -State Listen -ErrorAction SilentlyContinue){break}; Start-Sleep -Milliseconds 500 }
  Assert-OurMysql
  Assert-Resources
  Write-Output 'QA MySQL 3309 started with a NEW E datadir. No schema/fixtures imported yet.'
}
elseif ($Action -eq 'start-mysql') {
  # Existing data only: never --initialize or bootstrap/reset credentials here.
  if (Get-NetTCPConnection -LocalPort 3309 -State Listen -ErrorAction SilentlyContinue) { throw 'QA_PORT_3309_BUSY; no process was stopped.' }
  $qaPrevious=@(Get-CimInstance Win32_Process -Filter "Name='mysqld.exe'" | Where-Object { $_.CommandLine -like ('*--defaults-file=' + $qaRoot + '\config\my.ini*') })
  if($qaPrevious.Count -gt 0){throw 'QA_MYSQL_ALREADY_RUNNING_OR_STOPPING; no duplicate process was started.'}
  $settings = Read-Settings
  $attestation = Get-Content -LiteralPath (Join-Path $qaRoot 'config\instance-attestation.json') -Raw | ConvertFrom-Json
  if ($settings.purpose -ne 'cleanhome-unified-disposable-qa' -or $settings.mysqlPort -ne 3309 -or $settings.instanceId -ne $attestation.instanceId -or $attestation.port -ne 3309 -or $attestation.dataDirectory.Replace('\','/').TrimEnd('/') -ne 'E:/CleanHome_Unified_QA/mysql/data') { throw 'QA_EXISTING_INSTANCE_NOT_VERIFIED' }
  foreach ($path in @($qaRoot,(Join-Path $qaRoot 'mysql'),(Join-Path $qaRoot 'mysql\data'),(Join-Path $qaRoot 'config'),(Join-Path $qaRoot 'config\my.ini'))) {
    $item = Get-Item -LiteralPath $path -Force
    if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'QA_STORAGE_REPARSE_POINT' }
  }
  $auto = Get-Content -LiteralPath (Join-Path $qaRoot 'mysql\data\auto.cnf') -Raw
  if ($auto -notmatch ('(?m)^server-uuid=' + [regex]::Escape($attestation.serverUuid) + '\s*$')) { throw 'QA_EXISTING_SERVER_UUID_MISMATCH' }
  $ini = Get-Content -LiteralPath (Join-Path $qaRoot 'config\my.ini') -Raw
  if ($ini -notmatch '(?m)^port=3309\s*$' -or $ini -notmatch '(?m)^datadir=E:/CleanHome_Unified_QA/mysql/data\s*$' -or $ini -notmatch '(?m)^tmpdir=E:/CleanHome_Unified_QA/temp\s*$' -or $ini -match '(?im)^\s*(?:!include|init[_-]file)') { throw 'QA_EXISTING_MYSQL_CONFIGURATION_INVALID' }
  Assert-Resources
  $qaPaths=Set-QaTaskEnvironment
  $qaMysqlRunId=[guid]::NewGuid().ToString('N')
  $qaMysqlArguments=@('--defaults-file=E:\CleanHome_Unified_QA\config\my.ini','--no-monitor',('--tmpdir='+$qaPaths.mysqlTemp),('--log-error='+$qaPaths.mysqlLogs+'/error-'+$qaMysqlRunId+'.log'))
  $process = Start-Process -FilePath $mysqld -ArgumentList $qaMysqlArguments -WorkingDirectory $qaRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $qaPaths.mysqlLogs ('stdout-'+$qaMysqlRunId+'.log')) -RedirectStandardError (Join-Path $qaPaths.mysqlLogs ('stderr-'+$qaMysqlRunId+'.log'))
  Start-Sleep -Milliseconds 300
  $details = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $process.Id)
  if (-not $details) { throw 'QA_MYSQL_START_FAILED' }
  @{pid=$process.Id;creationTime=$details.CreationDate.ToUniversalTime().ToString('o');instanceId=$settings.instanceId} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $qaRoot 'config\mysql-process.json') -Encoding UTF8
  Assert-OurMysql
  & $node (Join-Path $PSScriptRoot 'mysql-readiness.mjs')
  if($LASTEXITCODE -ne 0){throw 'QA_MYSQL_NOT_READY; the owned process/state was preserved; no schema or fixture writes were performed.'}
  Assert-Resources
  Write-Output 'Existing QA MySQL3309 is read-ready; no schema or fixture initialization was performed.'
}
elseif ($Action -eq 'status') {
  $disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:' OR DeviceID='D:' OR DeviceID='E:'" | Select-Object DeviceID,FreeSpace
  $listeners = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object LocalPort -in 3309,4300,4301,4302,4303,4304,4305,4306,4307,4311,4313,4315,3401,3402,3403 | Select-Object LocalPort,OwningProcess
  @{disk=$disk;listeners=$listeners;storageExists=(Test-Path -LiteralPath $qaRoot)} | ConvertTo-Json -Depth 5
}
else {
  if (-not $RuntimeRoot -and (Test-Path -LiteralPath (Join-Path $qaRoot 'reports\prepared-runtime.json'))) { $RuntimeRoot = (Get-Content -LiteralPath (Join-Path $qaRoot 'reports\prepared-runtime.json') -Raw | ConvertFrom-Json).runtimeRoot }
  if (-not $RuntimeRoot -or -not [IO.Path]::IsPathRooted($RuntimeRoot) -or [IO.Path]::GetPathRoot($RuntimeRoot) -ne 'E:\') { throw 'QA_RUNTIME_MUST_BE_ON_E' }
  # Stopping only writes the owned backend stop marker and must work after MySQL has shut down.
  if($Action -ne 'stop-backend'){Assert-OurMysql}
  $qaPaths=Set-QaActionEnvironment -Action $Action
  Set-QaScopedVariable -Name 'NODE_OPTIONS' -Value '--max-old-space-size=512'
  Set-QaScopedVariable -Name 'CLEANHOME_QA_RUNTIME_ROOT' -Value $RuntimeRoot
  if($Action -notin @('stop-mysql','stop-backend')){Assert-Resources}
  if($Action -eq 'verify-database') {
    & $node (Join-Path $RuntimeRoot 'qa\unified\verify-database.mjs')
    if($LASTEXITCODE -ne 0){throw 'QA_DATABASE_VERIFICATION_FAILED'}
  } elseif($Action -eq 'database' -or $Action -eq 'stop-mysql') {
    if($Action -eq 'stop-mysql'){$qaStopping=Get-Content -LiteralPath (Join-Path $qaRoot 'config\mysql-process.json') -Raw | ConvertFrom-Json}
    & $node (Join-Path $RuntimeRoot 'qa\unified\database.mjs') $Action
    if($LASTEXITCODE -ne 0){throw ('QA_DATABASE_ACTION_FAILED; exit='+$LASTEXITCODE)}
    if($Action -eq 'stop-mysql'){Wait-QaMysqlExit -ExpectedProcessId ([int]$qaStopping.pid) -ExpectedCreationTime $qaStopping.creationTime}
  } elseif($Action -eq 'start-backend') {
    Set-QaScopedVariable -Name 'CLEANHOME_QA_BACKEND_PROFILE' -Value $BackendProfile
    $processStatePath=Join-Path $qaRoot 'config\backend-process.json'
    if(Test-Path -LiteralPath $processStatePath){
      $oldState=Get-Content -LiteralPath $processStatePath -Raw | ConvertFrom-Json
      if(Get-Process -Id ([int]$oldState.pid) -ErrorAction SilentlyContinue){throw 'QA_BACKEND_ALREADY_RUNNING; use graceful stop first.'}
      $archive=Join-Path $qaRoot ('reports\backend-process-'+[DateTime]::UtcNow.ToString('yyyyMMddHHmmssfff')+'.json')
      Move-Item -LiteralPath $processStatePath -Destination $archive
    }
    $oldStop=Join-Path $qaRoot 'config\backend-stop-request.json'
    if(Test-Path -LiteralPath $oldStop){
      $stopState=Get-Content -LiteralPath $oldStop -Raw | ConvertFrom-Json
      if($stopState.instanceId -ne (Read-Settings).instanceId){throw 'QA_STOP_REQUEST_INSTANCE_MISMATCH'}
      Move-Item -LiteralPath $oldStop -Destination (Join-Path $qaRoot ('reports\backend-stop-'+[DateTime]::UtcNow.ToString('yyyyMMddHHmmssfff')+'.json'))
    }
    $qaBackendRunId=[guid]::NewGuid().ToString('N')
    $qaBackendLogDirectory=Join-Path $qaPaths.logs ('backend-'+$qaBackendRunId)
    $null=New-Item -ItemType Directory -Path $qaBackendLogDirectory -ErrorAction Stop
    $process=Start-Process -FilePath $node -ArgumentList @((Join-Path $RuntimeRoot 'qa\unified\backend-runtime.mjs')) -WorkingDirectory $RuntimeRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $qaBackendLogDirectory 'stdout.log') -RedirectStandardError (Join-Path $qaBackendLogDirectory 'stderr.log')
    @{pid=$process.Id;instanceId=(Read-Settings).instanceId;runtimeRoot=$RuntimeRoot;profile=$BackendProfile} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $qaRoot 'config\backend-process.json') -Encoding UTF8
    Write-Output ('QA backend process started: '+$process.Id)
  } elseif($Action -eq 'stop-backend') {
    $stopFile=Join-Path $qaRoot 'config\backend-stop-request.json'
    if(-not(Test-Path -LiteralPath $stopFile)){ @{instanceId=(Read-Settings).instanceId;requestedAt=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath $stopFile -Encoding UTF8 }
    Write-Output 'Graceful stop requested for this QA backend only; inspect status after completion.'
  }
}

} finally {
  foreach($qaEnvironmentName in $qaPreviousEnvironment.Keys){[Environment]::SetEnvironmentVariable($qaEnvironmentName,$qaPreviousEnvironment[$qaEnvironmentName],'Process')}
}
