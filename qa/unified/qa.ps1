param(
  [ValidateSet('initialize','status','database','start-mysql','verify-database','start-backend','stop-backend','stop-mysql')][string]$Action = 'status',
  [string]$RuntimeRoot
)
$ErrorActionPreference = 'Stop'
$qaRoot = 'E:\CleanHome_Unified_QA'
$mysqld = 'C:\Program Files\MySQL\MySQL Server 9.6\bin\mysqld.exe'
$sourceRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$node = (Get-Command node -ErrorAction Stop).Source
function Read-Settings { Get-Content -LiteralPath (Join-Path $qaRoot 'config\settings.json') -Raw | ConvertFrom-Json }
function Assert-Resources {
  $baseline = Get-Content -LiteralPath (Join-Path $qaRoot 'config\disk-baseline.json') -Raw | ConvertFrom-Json
  $diskC = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
  $memory = Get-CimInstance Win32_OperatingSystem
  if ([long]$diskC.FreeSpace -lt ([long]$baseline.cFree - [long]$baseline.maximumCDrop) -or [long]$memory.FreePhysicalMemory -lt 786432) { throw 'QA_RESOURCE_LIMIT_REACHED' }
}
function Assert-OurMysql {
  $state = Get-Content -LiteralPath (Join-Path $qaRoot 'config\mysql-process.json') -Raw | ConvertFrom-Json
  $process = Get-CimInstance Win32_Process -Filter ("ProcessId=" + [int]$state.pid)
  if (-not $process -or $process.ExecutablePath -ne $mysqld -or $process.CommandLine -notlike ('*--defaults-file=' + $qaRoot + '\config\my.ini*') -or $process.CreationDate.ToUniversalTime().ToString('o') -ne $state.creationTime) { throw 'QA_MYSQL_PROCESS_OWNERSHIP_NOT_VERIFIED' }
}
if ($Action -eq 'initialize') {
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
  $env:TEMP = Join-Path $qaRoot 'temp'; $env:TMP = $env:TEMP; $env:NPM_CONFIG_CACHE = Join-Path $qaRoot 'cache\npm'; $env:NPM_CONFIG_LOGS_DIR = Join-Path $qaRoot 'logs'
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
  $env:TEMP=Join-Path $qaRoot 'temp';$env:TMP=$env:TEMP
  $process = Start-Process -FilePath $mysqld -ArgumentList @('--defaults-file=E:\CleanHome_Unified_QA\config\my.ini','--no-monitor') -WorkingDirectory $qaRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $qaRoot 'mysql\logs\restart-stdout.log') -RedirectStandardError (Join-Path $qaRoot 'mysql\logs\restart-stderr.log')
  Start-Sleep -Milliseconds 300
  $details = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $process.Id)
  if (-not $details) { throw 'QA_MYSQL_START_FAILED' }
  @{pid=$process.Id;creationTime=$details.CreationDate.ToUniversalTime().ToString('o');instanceId=$settings.instanceId} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $qaRoot 'config\mysql-process.json') -Encoding UTF8
  Assert-OurMysql
  Write-Output 'Existing QA MySQL3309 started; no schema or fixture initialization was performed.'
}
elseif ($Action -eq 'status') {
  $disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:' OR DeviceID='E:'" | Select-Object DeviceID,FreeSpace
  $listeners = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object LocalPort -in 3309,4300,4301,4302,4303,4304,4305,4306,4307,4311,4313,4315,3401,3402,3403 | Select-Object LocalPort,OwningProcess
  @{disk=$disk;listeners=$listeners;storageExists=(Test-Path -LiteralPath $qaRoot)} | ConvertTo-Json -Depth 5
}
else {
  if (-not $RuntimeRoot -and (Test-Path -LiteralPath (Join-Path $qaRoot 'reports\prepared-runtime.json'))) { $RuntimeRoot = (Get-Content -LiteralPath (Join-Path $qaRoot 'reports\prepared-runtime.json') -Raw | ConvertFrom-Json).runtimeRoot }
  if (-not $RuntimeRoot -or -not [IO.Path]::IsPathRooted($RuntimeRoot) -or [IO.Path]::GetPathRoot($RuntimeRoot) -ne 'E:\') { throw 'QA_RUNTIME_MUST_BE_ON_E' }
  Assert-OurMysql
  $env:TEMP=Join-Path $qaRoot 'temp';$env:TMP=$env:TEMP;$env:NPM_CONFIG_CACHE=Join-Path $qaRoot 'cache\npm';$env:NPM_CONFIG_LOGS_DIR=Join-Path $qaRoot 'logs';$env:NODE_OPTIONS='--max-old-space-size=512';$env:CLEANHOME_QA_RUNTIME_ROOT=$RuntimeRoot
  if($Action -notin @('stop-mysql','stop-backend')){Assert-Resources}
  if($Action -eq 'verify-database') {
    & $node (Join-Path $RuntimeRoot 'qa\unified\verify-database.mjs')
    if($LASTEXITCODE -ne 0){throw 'QA_DATABASE_VERIFICATION_FAILED'}
  } elseif($Action -eq 'database' -or $Action -eq 'stop-mysql') {
    & $node (Join-Path $RuntimeRoot 'qa\unified\database.mjs') $Action
    if($LASTEXITCODE -ne 0){throw ('QA_DATABASE_ACTION_FAILED; exit='+$LASTEXITCODE)}
  } elseif($Action -eq 'start-backend') {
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
    $process=Start-Process -FilePath $node -ArgumentList @((Join-Path $RuntimeRoot 'qa\unified\backend-runtime.mjs')) -WorkingDirectory $RuntimeRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $qaRoot 'logs\backend-stdout.log') -RedirectStandardError (Join-Path $qaRoot 'logs\backend-stderr.log')
    @{pid=$process.Id;instanceId=(Read-Settings).instanceId;runtimeRoot=$RuntimeRoot} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $qaRoot 'config\backend-process.json') -Encoding UTF8
    Write-Output ('QA backend process started: '+$process.Id)
  } elseif($Action -eq 'stop-backend') {
    $stopFile=Join-Path $qaRoot 'config\backend-stop-request.json'
    if(-not(Test-Path -LiteralPath $stopFile)){ @{instanceId=(Read-Settings).instanceId;requestedAt=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath $stopFile -Encoding UTF8 }
    Write-Output 'Graceful stop requested for this QA backend only; inspect status after completion.'
  }
}
