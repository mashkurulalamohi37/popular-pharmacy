# Sync canonical app (repo root src + server) into deployment-package/ for release builds.
# Usage (from repo root): npm run sync:deployment
#   or: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/sync-to-deployment-package.ps1
#
# Robocopy exit codes 0-7 mean success (including "nothing to copy"). Code >= 8 is failure.
# Excludes: node_modules, dist, .env (never overwrite local secrets in deployment-package/server).

$ErrorActionPreference = 'Stop'

$ScriptDir = $PSScriptRoot
$RepoRoot = (Resolve-Path (Join-Path $ScriptDir '..')).Path
$DestRoot = Join-Path $RepoRoot 'deployment-package'

if (-not (Test-Path $DestRoot)) {
  Write-Error "deployment-package folder not found: $DestRoot"
}

$srcFrom = Join-Path $RepoRoot 'src'
$srcTo = Join-Path $DestRoot 'src'
if (-not (Test-Path $srcFrom)) {
  Write-Error "Source src not found: $srcFrom"
}

$serverFrom = Join-Path $RepoRoot 'server'
$serverTo = Join-Path $DestRoot 'server'
if (-not (Test-Path $serverFrom)) {
  Write-Error "Source server not found: $serverFrom"
}

Write-Host "==> Mirroring src -> deployment-package/src"
& robocopy $srcFrom $srcTo /MIR /NFL /NDL /NJH /NJS /NC /NS /XD node_modules
if ($LASTEXITCODE -ge 8) {
  Write-Error "robocopy src failed with exit code $LASTEXITCODE"
}

Write-Host "==> Mirroring server -> deployment-package/server (excluding node_modules, dist, .env)"
& robocopy $serverFrom $serverTo /MIR /NFL /NDL /NJH /NJS /NC /NS /XD node_modules dist /XF .env .env.local
if ($LASTEXITCODE -ge 8) {
  Write-Error "robocopy server failed with exit code $LASTEXITCODE"
}

Write-Host "Done. Robocopy exit code $LASTEXITCODE (0-7 means success)."
exit 0
