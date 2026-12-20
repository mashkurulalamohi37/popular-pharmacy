# PowerShell script to transfer backend-api directory to server
# Usage: .\transfer-backend-api.ps1

$serverUser = "root"
$serverHost = "118.179.223.42"
$serverPath = "/root/mediflow-pro"
$localBackendPath = "backend-api"

Write-Host "Transferring backend-api directory to server..." -ForegroundColor Green

# Create a temporary tar archive of backend-api
$tempTar = "backend-api-transfer.tar.gz"
Write-Host "Creating archive of backend-api..." -ForegroundColor Yellow

# Use tar to create archive (Windows 10+ has tar built-in)
tar -czf $tempTar -C . backend-api

if (Test-Path $tempTar) {
    Write-Host "Archive created: $tempTar" -ForegroundColor Green
    
    # Transfer to server
    Write-Host "Transferring to server..." -ForegroundColor Yellow
    scp $tempTar "${serverUser}@${serverHost}:${serverPath}/"
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host "Transfer successful!" -ForegroundColor Green
        Write-Host "Now run these commands on the server:" -ForegroundColor Cyan
        Write-Host "  cd ~/mediflow-pro" -ForegroundColor White
        Write-Host "  tar -xzf backend-api-transfer.tar.gz" -ForegroundColor White
        Write-Host "  rm backend-api-transfer.tar.gz" -ForegroundColor White
    } else {
        Write-Host "Transfer failed!" -ForegroundColor Red
    }
    
    # Clean up local archive
    Remove-Item $tempTar -ErrorAction SilentlyContinue
} else {
    Write-Host "Failed to create archive!" -ForegroundColor Red
}
