# =============================================================================
#  Mediflow Dev Server -- Status
# -----------------------------------------------------------------------------
#  Shows whether the watchdog is running, what's listening on dev ports,
#  and whether the API + Vite proxy are responding.
# =============================================================================

$ErrorActionPreference = 'Continue'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$logDir      = Join-Path $projectRoot 'logs'
$pidFile     = Join-Path $logDir 'dev-server.pid'
$logFile     = Join-Path $logDir 'dev-server.log'

Write-Host ''
Write-Host '=== Mediflow Dev Server Status ===' -ForegroundColor Cyan
Write-Host ''

# 1) Watchdog state.
Write-Host 'Watchdog:' -ForegroundColor Cyan
if (Test-Path $pidFile) {
  $wpid = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1) -as [int]
  if ($wpid) {
    $proc = Get-Process -Id $wpid -ErrorAction SilentlyContinue
    if ($proc) {
      Write-Host "  RUNNING (PID $wpid, started $($proc.StartTime))" -ForegroundColor Green
    } else {
      Write-Host "  STALE PID FILE (process $wpid not found)" -ForegroundColor Yellow
    }
  } else {
    Write-Host '  PID file present but unreadable.' -ForegroundColor Yellow
  }
} else {
  Write-Host '  NOT RUNNING' -ForegroundColor DarkGray
}

Write-Host ''
Write-Host 'Ports:' -ForegroundColor Cyan
$conns = Get-NetTCPConnection -LocalPort 13002,8081 -State Listen -ErrorAction SilentlyContinue
if ($conns) {
  foreach ($c in $conns | Sort-Object LocalPort) {
    $svc = if ($c.LocalPort -eq 13002) { 'backend API' } else { 'Vite dev server' }
    Write-Host ("  :{0,-5} {1,-16}  PID {2}" -f $c.LocalPort, $svc, $c.OwningProcess) -ForegroundColor Green
  }
} else {
  Write-Host '  No process listening on 13002 or 8081.' -ForegroundColor Yellow
}

# 2) Live health probes.
function Test-Endpoint($name, $url) {
  try {
    $r = Invoke-WebRequest -Uri $url -Method GET -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
    return "$name HTTP $($r.StatusCode)"
  } catch {
    if ($_.Exception.Response) {
      return "$name HTTP $([int]$_.Exception.Response.StatusCode)"
    }
    return "$name FAILED ($($_.Exception.Message))"
  }
}

Write-Host ''
Write-Host 'Health probes:' -ForegroundColor Cyan
Write-Host "  $(Test-Endpoint 'Backend direct ' 'http://127.0.0.1:13002/api/auth/me')"
Write-Host "  $(Test-Endpoint 'Via Vite proxy ' 'http://127.0.0.1:8081/api/auth/me')"
Write-Host '  (401 here is normal -- it means the route is alive and asking for auth.)' -ForegroundColor DarkGray

Write-Host ''
Write-Host 'Recent log lines:' -ForegroundColor Cyan
if (Test-Path $logFile) {
  Get-Content -Path $logFile -Tail 8 -ErrorAction SilentlyContinue | ForEach-Object {
    Write-Host "  $_"
  }
} else {
  Write-Host '  (no log yet)' -ForegroundColor DarkGray
}
Write-Host ''
