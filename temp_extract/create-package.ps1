# Create Export Package Script
# This script creates a zip file of the export-modules directory

$ErrorActionPreference = "Stop"
$rootDir = Split-Path -Parent $PSScriptRoot
$exportDir = Join-Path $rootDir "export-modules"
$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$zipName = "sarkar-pharmacy-modules-export-$timestamp.zip"
$zipPath = Join-Path $rootDir $zipName

Write-Host "Creating export package..." -ForegroundColor Green

# Remove existing zip if it exists
if (Test-Path $zipPath) {
    Remove-Item $zipPath -Force
    Write-Host "Removed existing package" -ForegroundColor Yellow
}

# Create zip file
Write-Host "Compressing files..." -ForegroundColor Yellow
Compress-Archive -Path "$exportDir\*" -DestinationPath $zipPath -Force

Write-Host "`nPackage created successfully!" -ForegroundColor Green
Write-Host "Location: $zipPath" -ForegroundColor Cyan
Write-Host "Size: $((Get-Item $zipPath).Length / 1MB) MB" -ForegroundColor Cyan

