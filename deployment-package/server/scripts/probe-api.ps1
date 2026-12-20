$ErrorActionPreference = 'Continue'
Write-Host '=== Probe backend on http://127.0.0.1:3001 ==='
try {
  $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3001/api/accounts/summary' -Method GET -UseBasicParsing -TimeoutSec 5
  Write-Host ('Backend direct: ' + $r.StatusCode)
} catch {
  if ($_.Exception.Response) {
    Write-Host ('Backend direct: HTTP ' + [int]$_.Exception.Response.StatusCode)
  } else {
    Write-Host ('Backend direct FAILED: ' + $_.Exception.Message)
  }
}
Write-Host ''
Write-Host '=== Probe via Vite proxy on http://localhost:5173 ==='
try {
  $r = Invoke-WebRequest -Uri 'http://localhost:5173/api/accounts/summary' -Method GET -UseBasicParsing -TimeoutSec 5
  Write-Host ('Via proxy: ' + $r.StatusCode)
} catch {
  if ($_.Exception.Response) {
    Write-Host ('Via proxy: HTTP ' + [int]$_.Exception.Response.StatusCode)
  } else {
    Write-Host ('Via proxy FAILED: ' + $_.Exception.Message)
  }
}
