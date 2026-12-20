# =============================================================================
#  Mediflow Dev Server -- Stop
# -----------------------------------------------------------------------------
#  Stops the watchdog (so it won't auto-restart) AND any process holding the
#  dev ports (13002 = backend, 8081 = Vite). Safe to run multiple times.
# =============================================================================

$ErrorActionPreference = 'Continue'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$logDir      = Join-Path $projectRoot 'logs'
$pidFile     = Join-Path $logDir 'dev-server.pid'

$killed = @()

# 1) Stop the watchdog itself (and the cmd/bun/node children it owns).
if (Test-Path $pidFile) {
  $watchdogPid = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1) -as [int]
  if ($watchdogPid) {
    # Kill the whole process tree under the watchdog so `bun run dev`
    # (which spawns concurrently -> tsx watch + vite) goes down with it.
    try {
      $tree = Get-CimInstance Win32_Process -Filter "ParentProcessId=$watchdogPid" -ErrorAction SilentlyContinue
      foreach ($child in $tree) {
        $grand = Get-CimInstance Win32_Process -Filter "ParentProcessId=$($child.ProcessId)" -ErrorAction SilentlyContinue
        foreach ($g in $grand) {
          Stop-Process -Id $g.ProcessId -Force -ErrorAction SilentlyContinue
          $killed += "grandchild PID $($g.ProcessId) ($($g.Name))"
        }
        Stop-Process -Id $child.ProcessId -Force -ErrorAction SilentlyContinue
        $killed += "child PID $($child.ProcessId) ($($child.Name))"
      }
      Stop-Process -Id $watchdogPid -Force -ErrorAction SilentlyContinue
      $killed += "watchdog PID $watchdogPid"
    } catch {
      Write-Host "Warning: failed to fully stop watchdog tree -- $($_.Exception.Message)" -ForegroundColor Yellow
    }
  }
  Remove-Item $pidFile -ErrorAction SilentlyContinue
}

# 2) Belt-and-braces: kill anything still holding the dev ports.
$conns = Get-NetTCPConnection -LocalPort 13002,8081 -State Listen -ErrorAction SilentlyContinue
foreach ($c in $conns) {
  Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
  $killed += "port $($c.LocalPort) PID $($c.OwningProcess)"
}

Start-Sleep -Milliseconds 600

# 3) Report.
if ($killed.Count -eq 0) {
  Write-Host 'Dev server was not running. Nothing to stop.' -ForegroundColor DarkGray
} else {
  Write-Host 'Stopped:' -ForegroundColor Green
  foreach ($k in $killed) { Write-Host "  - $k" }
}

$still = Get-NetTCPConnection -LocalPort 3001,5173 -State Listen -ErrorAction SilentlyContinue
if ($still) {
  Write-Host ''
  Write-Host 'WARNING: some ports are still in use:' -ForegroundColor Yellow
  $still | Select-Object LocalPort,OwningProcess | Format-Table -AutoSize
}
