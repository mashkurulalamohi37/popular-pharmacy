#!/usr/bin/env pwsh
# ============================================================
# MediFlow Pro -- Build Deployment Package
# Creates mediflow-deploy.tar.gz for transfer to server
# ============================================================

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$OutputFile  = Join-Path $ProjectRoot "mediflow-deploy.tar.gz"

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  MediFlow Pro -- Packaging for deployment" -ForegroundColor Cyan
Write-Host "  Target server: 103.168.140.89" -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan

# Clean previous package
if (Test-Path $OutputFile) {
    Remove-Item $OutputFile -Force
    Write-Host "Removed old package." -ForegroundColor Yellow
}

# Exclude patterns
$excludes = @(
    "--exclude=node_modules",
    "--exclude=server/node_modules",
    "--exclude=dist",
    "--exclude=server/dist",
    "--exclude=.env",
    "--exclude=.env.local",
    "--exclude=*.log",
    "--exclude=data",
    "--exclude=server/scratch",
    "--exclude=server/eng.traineddata",
    "--exclude=*.tar.gz",
    "--exclude=*.zip",
    "--exclude=bun.lockb",
    "--exclude=.git",
    "--exclude=.cursor",
    "--exclude=.kilo",
    "--exclude=deployment-package",
    "--exclude=temp_extract",
    "--exclude=saas-portable",
    "--exclude=docs"
)

# Files/dirs to include
$includes = @(
    "src",
    "public",
    "server",
    "docker-compose.prod.yml",
    "Dockerfile",
    "nginx.conf",
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "tsconfig.app.json",
    "tsconfig.node.json",
    "vite.config.ts",
    "tailwind.config.ts",
    "postcss.config.js",
    "index.html",
    "components.json",
    "eslint.config.js",
    ".dockerignore"
)

Write-Host ""
Write-Host "Creating tar.gz package..." -ForegroundColor Green

Push-Location $ProjectRoot
try {
    $tarArgs = @("-czf", $OutputFile) + $excludes + $includes
    & tar @tarArgs

    if ($LASTEXITCODE -ne 0) {
        throw "tar exited with code $LASTEXITCODE"
    }

    $bytes  = (Get-Item $OutputFile).Length
    $sizeMB = [math]::Round($bytes / 1048576, 2)
    Write-Host ""
    Write-Host "OK - Package created: mediflow-deploy.tar.gz ($sizeMB MB)" -ForegroundColor Green
} finally {
    Pop-Location
}

Write-Host ""
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  Next steps" -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "  STEP 1 - Copy .env.prod to server:" -ForegroundColor White
Write-Host "  scp -o StrictHostKeyChecking=no .env.prod user@103.168.140.89:/home/user/mediflow/.env" -ForegroundColor Yellow
Write-Host ""
Write-Host "  STEP 2 - Copy the package to server:" -ForegroundColor White
Write-Host "  scp -o StrictHostKeyChecking=no mediflow-deploy.tar.gz user@103.168.140.89:/home/user/mediflow/mediflow-deploy.tar.gz" -ForegroundColor Yellow
Write-Host ""
Write-Host "  STEP 3 - SSH into server and run:" -ForegroundColor White
Write-Host "  cd /home/user/mediflow" -ForegroundColor Yellow
Write-Host "  tar -xzf mediflow-deploy.tar.gz --overwrite --exclude=.env" -ForegroundColor Yellow
Write-Host "  docker compose -f docker-compose.prod.yml up -d --build" -ForegroundColor Yellow
Write-Host ""
