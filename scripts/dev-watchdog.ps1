# =============================================================================
#  Mediflow Dev Watchdog
# -----------------------------------------------------------------------------
#  Runs `bun run dev` (which itself runs the backend + Vite in parallel via
#  `concurrently`) in an auto-restart loop. Lives independently of the IDE so
#  closing your terminal does NOT take the dev server down.
#
#  Do NOT run this script directly -- use `bun run dev:start` instead.
# =============================================================================

param(
  [int]$MaxRestarts = 10000,
  [int]$RestartDelaySeconds = 3,
  [int]$CrashLoopThresholdSeconds = 5,
  [int]$CrashLoopBackoffSeconds = 10
)

$ErrorActionPreference = 'Continue'

# Force UTF-8 for both stdin and stdout so emoji and other Unicode characters
# from bun/Vite (e.g. the Redis check mark) appear correctly in the log file.
try {
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
  $OutputEncoding = [System.Text.Encoding]::UTF8
} catch { }

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $projectRoot

$logDir  = Join-Path $projectRoot 'logs'
$logFile = Join-Path $logDir 'dev-server.log'
$pidFile = Join-Path $logDir 'dev-server.pid'

if (-not (Test-Path $logDir)) {
  New-Item -ItemType Directory -Force -Path $logDir | Out-Null
}

# Record our own PID so dev-stop.ps1 can find us later.
$PID | Out-File -FilePath $pidFile -Encoding ASCII -Force

function Write-Log {
  param([string]$Message, [string]$Level = 'INFO')
  $stamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  $line  = "[$stamp][$Level] $Message"
  Add-Content -Path $logFile -Value $line
  Write-Host $line
}

function Free-DevPorts {
  param([int[]]$Ports = @(13002, 8081))
  $conns = Get-NetTCPConnection -LocalPort $Ports -State Listen -ErrorAction SilentlyContinue
  if (-not $conns) { return }
  foreach ($c in $conns) {
    try {
      Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
      Write-Log "Freed port $($c.LocalPort) (was PID $($c.OwningProcess))"
    } catch {
      Write-Log "Failed to free port $($c.LocalPort): $($_.Exception.Message)" 'WARN'
    }
  }
  Start-Sleep -Milliseconds 800
}

Write-Log "==== Mediflow dev watchdog starting (PID $PID) ===="
Write-Log "Project root: $projectRoot"
Write-Log "Log file:     $logFile"

$restartCount = 0
while ($restartCount -lt $MaxRestarts) {
  $restartCount++

  # Make sure ports are free before each attempt -- handles the
  # Windows-specific "tsx watch leaves port held" case after a crash.
  Free-DevPorts

  $startTime = Get-Date
  Write-Log "[Attempt $restartCount] Spawning: npm run dev"

  try {
    # Stream stdout AND stderr from npm into the log file.
    # Using cmd /c gives us a single child we can wait on; redirection captures
    # everything from both concurrently-spawned children (api + web).
    & cmd /c "npm run dev 2>&1" 2>&1 | ForEach-Object {
      $stamp = Get-Date -Format 'HH:mm:ss'
      Add-Content -Path $logFile -Value "[$stamp] $_"
    }
  } catch {
    Write-Log "Spawn threw: $($_.Exception.Message)" 'ERROR'
  }

  $endTime = Get-Date
  $runtime = [int]($endTime - $startTime).TotalSeconds
  Write-Log "[Attempt $restartCount] Exited after $runtime s (exit=$LASTEXITCODE)"

  if ($runtime -lt $CrashLoopThresholdSeconds) {
    Write-Log "Crashed quickly (<$CrashLoopThresholdSeconds s) -- backing off $CrashLoopBackoffSeconds s to avoid a hot loop." 'WARN'
    Start-Sleep -Seconds $CrashLoopBackoffSeconds
  } else {
    Start-Sleep -Seconds $RestartDelaySeconds
  }
}

Write-Log "Reached MaxRestarts=$MaxRestarts. Giving up. See log for details." 'ERROR'
Remove-Item $pidFile -ErrorAction SilentlyContinue
