# Mediflow Backend Server - Auto-restart script
# This script will automatically restart the server if it crashes

$ErrorActionPreference = "Continue"
$scriptPath = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptPath

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Mediflow Backend Server" -ForegroundColor Cyan
Write-Host "  Persistent Mode - Auto-restart enabled" -ForegroundColor Yellow
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Check if server is already running
try {
    $health = Invoke-RestMethod -Uri "http://localhost:3001/api/health" -TimeoutSec 2 -ErrorAction Stop
    Write-Host "✅ Server is already running!" -ForegroundColor Green
    Write-Host "   Status: $($health.status)" -ForegroundColor Green
    Write-Host "   Press Ctrl+C to stop and restart." -ForegroundColor Yellow
    Write-Host ""
    Read-Host "Press Enter to continue anyway (will kill existing server)"
    
    # Kill existing server on port 3001
    $portCheck = netstat -ano | findstr ":3001" | findstr "LISTENING"
    $portCheck | ForEach-Object {
        $pid = ($_ -split '\s+')[-1]
        if ($pid -match '^\d+$') {
            Stop-Process -Id $pid -Force -ErrorAction SilentlyContinue
            Write-Host "   Killed existing process $pid" -ForegroundColor Yellow
        }
    }
    Start-Sleep -Seconds 2
} catch {
    # Server not running, continue
}

$restartCount = 0
$maxRestarts = 1000  # Prevent infinite loops

while ($restartCount -lt $maxRestarts) {
    $restartCount++
    $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    
    Write-Host "[$timestamp] Starting server (attempt $restartCount)..." -ForegroundColor Green
    Write-Host ""
    
    $process = $null
    try {
        # Try bun first (faster), then npm
        if (Get-Command bun -ErrorAction SilentlyContinue) {
            Write-Host "🚀 Using bun..." -ForegroundColor Yellow
            $process = Start-Process -FilePath "bun" -ArgumentList "--watch", "index.ts" -WorkingDirectory $scriptPath -PassThru -NoNewWindow
        } elseif (Test-Path ".\node_modules\.bin\tsx.cmd") {
            Write-Host "🚀 Using tsx..." -ForegroundColor Yellow
            $process = Start-Process -FilePath ".\node_modules\.bin\tsx.cmd" -ArgumentList "watch", "index.ts" -WorkingDirectory $scriptPath -PassThru -NoNewWindow
        } else {
            Write-Host "🚀 Using npm..." -ForegroundColor Yellow
            $process = Start-Process -FilePath "npm" -ArgumentList "run", "dev" -WorkingDirectory $scriptPath -PassThru -NoNewWindow
        }
        
        # Wait a bit and check if server started
        Start-Sleep -Seconds 5
        
        try {
            $health = Invoke-RestMethod -Uri "http://localhost:3001/api/health" -TimeoutSec 3 -ErrorAction Stop
            Write-Host "✅ Server started successfully!" -ForegroundColor Green
            Write-Host "   Status: $($health.status)" -ForegroundColor Green
            Write-Host "   Database: $($health.services.database)" -ForegroundColor Green
            Write-Host ""
            Write-Host "Server is running. Waiting for process to exit..." -ForegroundColor Cyan
            Write-Host ""
            
            # Wait for process to exit
            if ($process) {
                $process.WaitForExit()
            }
        } catch {
            Write-Host "⚠️  Server process started but health check failed." -ForegroundColor Yellow
            Write-Host "   Waiting for server to fully start..." -ForegroundColor Yellow
            if ($process) {
                $process.WaitForExit()
            }
        }
    } catch {
        Write-Host "❌ Error starting server: $_" -ForegroundColor Red
        Start-Sleep -Seconds 2
    }
    
    # If we get here, the server stopped
    $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    Write-Host ""
    Write-Host "[$timestamp] Server stopped. Restarting in 3 seconds..." -ForegroundColor Yellow
    Start-Sleep -Seconds 3
}

Write-Host ""
Write-Host "❌ Maximum restart attempts reached. Exiting." -ForegroundColor Red
