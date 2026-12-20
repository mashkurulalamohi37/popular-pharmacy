# Persistent Server Startup Script with Auto-Restart
# This script ensures the server stays running even if it crashes

$ErrorActionPreference = "Continue"
$script:restartCount = 0
$script:maxRestarts = 1000  # Prevent infinite loops, but allow many restarts

# Change to server directory
$serverDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $serverDir

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Mediflow Backend Server" -ForegroundColor Cyan
Write-Host "  Persistent Mode with Auto-Restart" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

function Start-Server {
    param([int]$Attempt)
    
    Write-Host "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] Starting server (Attempt $Attempt)..." -ForegroundColor Yellow
    
    # Check if port is already in use
    $portCheck = netstat -ano | findstr ":3001" | findstr "LISTENING"
    if ($portCheck) {
        Write-Host "⚠️  Port 3001 is already in use. Checking if it's our server..." -ForegroundColor Yellow
        try {
            $health = Invoke-RestMethod -Uri "http://localhost:3001/api/health" -TimeoutSec 2 -ErrorAction Stop
            Write-Host "✅ Server is already running and healthy!" -ForegroundColor Green
            Write-Host "   Status: $($health.status)" -ForegroundColor Green
            return $true
        } catch {
            Write-Host "❌ Port is in use but server is not responding. Killing process..." -ForegroundColor Red
            $portCheck | ForEach-Object {
                $pid = ($_ -split '\s+')[-1]
                if ($pid -match '^\d+$') {
                    Stop-Process -Id $pid -Force -ErrorAction SilentlyContinue
                    Write-Host "   Killed process $pid" -ForegroundColor Yellow
                }
            }
            Start-Sleep -Seconds 2
        }
    }
    
    # Try to start with bun first (faster)
    if (Get-Command bun -ErrorAction SilentlyContinue) {
        Write-Host "🚀 Starting with bun..." -ForegroundColor Green
        try {
            $process = Start-Process -FilePath "bun" -ArgumentList "--watch", "index.ts" -WorkingDirectory $serverDir -PassThru -NoNewWindow -Wait
            $exitCode = $process.ExitCode
            Write-Host "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] Server stopped with exit code: $exitCode" -ForegroundColor Red
        } catch {
            Write-Host "❌ Failed to start with bun: $($_.Exception.Message)" -ForegroundColor Red
            Write-Host "   Trying with npm/tsx instead..." -ForegroundColor Yellow
            return $false
        }
    } else {
        # Fallback to npm/tsx
        Write-Host "🚀 Starting with npm/tsx..." -ForegroundColor Green
        try {
            $process = Start-Process -FilePath "npm" -ArgumentList "run", "dev" -WorkingDirectory $serverDir -PassThru -NoNewWindow -Wait
            $exitCode = $process.ExitCode
            Write-Host "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] Server stopped with exit code: $exitCode" -ForegroundColor Red
        } catch {
            Write-Host "❌ Failed to start with npm: $($_.Exception.Message)" -ForegroundColor Red
            return $false
        }
    }
    
    return $true
}

# Main loop - keep restarting if server stops
while ($script:restartCount -lt $script:maxRestarts) {
    $script:restartCount++
    
    $started = Start-Server -Attempt $script:restartCount
    
    if (-not $started) {
        Write-Host "❌ Failed to start server. Retrying in 5 seconds..." -ForegroundColor Red
        Start-Sleep -Seconds 5
        continue
    }
    
    # Wait a moment to see if server starts successfully
    Start-Sleep -Seconds 3
    
    # Verify server is running
    try {
        $health = Invoke-RestMethod -Uri "http://localhost:3001/api/health" -TimeoutSec 3 -ErrorAction Stop
        Write-Host "✅ Server started successfully!" -ForegroundColor Green
        Write-Host "   Status: $($health.status)" -ForegroundColor Green
        Write-Host "   Database: $($health.services.database)" -ForegroundColor Green
        Write-Host ""
        Write-Host "Server is running. Press Ctrl+C to stop." -ForegroundColor Cyan
        Write-Host ""
    } catch {
        Write-Host "⚠️  Server process started but health check failed." -ForegroundColor Yellow
        Write-Host "   This might be normal during startup. Waiting..." -ForegroundColor Yellow
    }
    
    # If we get here, server stopped - restart it
    if ($script:restartCount -lt $script:maxRestarts) {
        Write-Host ""
        Write-Host "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] Server stopped. Restarting in 3 seconds..." -ForegroundColor Yellow
        Write-Host "   (Restart count: $script:restartCount)" -ForegroundColor Yellow
        Start-Sleep -Seconds 3
    }
}

Write-Host ""
Write-Host "❌ Maximum restart attempts reached. Please check for errors above." -ForegroundColor Red
