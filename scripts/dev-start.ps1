# =============================================================================
#  Mediflow Dev Server -- Detached Launcher
# -----------------------------------------------------------------------------
#  Spawns the watchdog (which auto-restarts `bun run dev`) in a NEW
#  PowerShell window that lives independently of this terminal/IDE.
#
#  Usage:
#    bun run dev:start       # start the dev server in the background
#    bun run dev:status      # see whether it's running
#    bun run dev:logs        # live-tail the unified log
#    bun run dev:stop        # stop it cleanly
# =============================================================================

$ErrorActionPreference = 'Stop'

$projectRoot   = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$watchdogPath  = Join-Path $PSScriptRoot 'dev-watchdog.ps1'
$logDir        = Join-Path $projectRoot 'logs'
$pidFile       = Join-Path $logDir 'dev-server.pid'
$logFile       = Join-Path $logDir 'dev-server.log'

if (-not (Test-Path $logDir)) {
  New-Item -ItemType Directory -Force -Path $logDir | Out-Null
}

# 1) If a previous watchdog is already running, refuse to start a second one.
if (Test-Path $pidFile) {
  $existingPid = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1) -as [int]
  if ($existingPid -and (Get-Process -Id $existingPid -ErrorAction SilentlyContinue)) {
    Write-Host "Dev server is already running (watchdog PID $existingPid)." -ForegroundColor Yellow
    Write-Host "  See logs:  bun run dev:logs" -ForegroundColor Yellow
    Write-Host "  Stop it:   bun run dev:stop" -ForegroundColor Yellow
    exit 0
  } else {
    Remove-Item $pidFile -ErrorAction SilentlyContinue
  }
}

# 2) Pre-flight: free API/UI ports so the first start attempt succeeds.
$conns = Get-NetTCPConnection -LocalPort 13002,8081 -State Listen -ErrorAction SilentlyContinue
if ($conns) {
  Write-Host "Ports 13002/8081 are in use. Freeing them..." -ForegroundColor Yellow
  foreach ($c in $conns) {
    try {
      Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
      Write-Host "  Killed PID $($c.OwningProcess) on port $($c.LocalPort)" -ForegroundColor DarkGray
    } catch { }
  }
  Start-Sleep -Milliseconds 800
}

# 3) Roll the log file so each new start gets a fresh log (keep one previous).
if (Test-Path $logFile) {
  $backup = "$logFile.prev"
  Move-Item -Path $logFile -Destination $backup -Force -ErrorAction SilentlyContinue
}

# 4) Spawn the watchdog in a NEW PowerShell window, minimized.
# -WindowStyle Minimized creates an independent console that survives
# this terminal closing. The user can stop it via `bun run dev:stop`.
#
# IMPORTANT: do NOT name this variable `$args` -- that's a reserved
# PowerShell automatic variable and assigning to it silently breaks
# argument passing. Also: the project path may contain spaces, so the
# -File argument must be wrapped in *double* quotes inside the single-quoted
# ArgumentList string that Start-Process forwards to powershell.exe.
$quotedPath = '"' + $watchdogPath + '"'
$psArgs = @(
  '-NoProfile',
  '-ExecutionPolicy', 'Bypass',
  '-File', $quotedPath
)

$proc = Start-Process -FilePath 'powershell.exe' `
                      -ArgumentList $psArgs `
                      -WindowStyle Minimized `
                      -WorkingDirectory $projectRoot `
                      -PassThru

Write-Host ''
Write-Host '======================================================' -ForegroundColor Cyan
Write-Host '  Mediflow dev server started in the background' -ForegroundColor Cyan
Write-Host '======================================================' -ForegroundColor Cyan
Write-Host "  Watchdog PID : $($proc.Id)"
Write-Host "  Project root : $projectRoot"
Write-Host "  Log file     : $logFile"
Write-Host ''
Write-Host '  Commands:' -ForegroundColor Cyan
Write-Host '    bun run dev:status   -- show current state'
Write-Host '    bun run dev:logs     -- live-tail the log'
Write-Host '    bun run dev:stop     -- stop the dev server'
Write-Host ''
Write-Host "  Waiting up to ~20s for the API on http://127.0.0.1:13002 ..." -ForegroundColor DarkGray

# 5) Poll until the API is up (or timeout) -- gives the user fast feedback.
$deadline = (Get-Date).AddSeconds(20)
$apiReady = $false
while ((Get-Date) -lt $deadline) {
  try {
    $r = Invoke-WebRequest -Uri 'http://127.0.0.1:13002/api/auth/me' `
                           -Method GET -UseBasicParsing -TimeoutSec 2 `
                           -ErrorAction Stop
    $apiReady = $true; break
  } catch {
    # Any HTTP response (even 401/403) means the server is listening.
    if ($_.Exception.Response) { $apiReady = $true; break }
    Start-Sleep -Milliseconds 500
  }
}

if ($apiReady) {
  Write-Host '  [OK] API is up on http://127.0.0.1:13002' -ForegroundColor Green
  Write-Host '  [OK] Open the app at http://127.0.0.1:8081/login' -ForegroundColor Green
} else {
  Write-Host '  [WARN] API did not respond within 20s -- check logs:' -ForegroundColor Yellow
  Write-Host "    Get-Content -Path '$logFile' -Tail 40" -ForegroundColor Yellow
}

Write-Host ''
