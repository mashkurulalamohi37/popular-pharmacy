# Mediflow Pro Deployment Script for Windows PowerShell
# This script builds and deploys the application using Docker Compose

$ErrorActionPreference = "Stop"

Write-Host "🚀 Starting Mediflow Pro Deployment..." -ForegroundColor Cyan

# Check if .env file exists
if (-Not (Test-Path "server\.env")) {
    Write-Host "❌ Error: server\.env file not found!" -ForegroundColor Red
    Write-Host "Please copy server\.env.example to server\.env and configure it." -ForegroundColor Yellow
    exit 1
}

# Check if docker is running
try {
    docker info | Out-Null
} catch {
    Write-Host "❌ Error: Docker is not running!" -ForegroundColor Red
    Write-Host "Please start Docker Desktop and try again." -ForegroundColor Yellow
    exit 1
}

# Check if docker-compose is available
if (-Not (Get-Command docker-compose -ErrorAction SilentlyContinue)) {
    Write-Host "❌ Error: docker-compose not found!" -ForegroundColor Red
    exit 1
}

# Build and start services
Write-Host "📦 Building Docker images..." -ForegroundColor Yellow
docker-compose -f docker-compose.prod.yml build

Write-Host "🔄 Starting services..." -ForegroundColor Yellow
docker-compose -f docker-compose.prod.yml up -d

Write-Host "⏳ Waiting for services to be healthy..." -ForegroundColor Yellow
Start-Sleep -Seconds 10

# Check service health
Write-Host "🏥 Checking service health..." -ForegroundColor Yellow

# Check PostgreSQL
try {
    docker exec mediflow-postgres-prod pg_isready -U postgres | Out-Null
    Write-Host "✅ PostgreSQL is healthy" -ForegroundColor Green
} catch {
    Write-Host "❌ PostgreSQL is not healthy" -ForegroundColor Red
}

# Check Redis
try {
    docker exec mediflow-redis-prod redis-cli ping | Out-Null
    Write-Host "✅ Redis is healthy" -ForegroundColor Green
} catch {
    Write-Host "⚠️  Redis health check failed (may not be critical)" -ForegroundColor Yellow
}

# Check Backend
$backendPort = if ($env:BACKEND_PORT) { $env:BACKEND_PORT } else { "3001" }
try {
    $response = Invoke-WebRequest -Uri "http://localhost:$backendPort/api/health" -UseBasicParsing -TimeoutSec 5
    Write-Host "✅ Backend API is healthy" -ForegroundColor Green
} catch {
    Write-Host "⚠️  Backend API health check failed (may still be starting)" -ForegroundColor Yellow
}

# Check Frontend
$frontendPort = if ($env:FRONTEND_PORT) { $env:FRONTEND_PORT } else { "80" }
try {
    $response = Invoke-WebRequest -Uri "http://localhost:$frontendPort/health" -UseBasicParsing -TimeoutSec 5
    Write-Host "✅ Frontend is healthy" -ForegroundColor Green
} catch {
    Write-Host "⚠️  Frontend health check failed (may still be starting)" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "✅ Deployment completed!" -ForegroundColor Green
Write-Host ""
Write-Host "📋 Service URLs:" -ForegroundColor Cyan
Write-Host "   Frontend: http://localhost:$frontendPort"
Write-Host "   Backend API: http://localhost:$backendPort"
Write-Host "   MinIO Console: http://localhost:9001"
Write-Host ""
Write-Host "📊 To view logs:" -ForegroundColor Cyan
Write-Host "   docker-compose -f docker-compose.prod.yml logs -f"
Write-Host ""
Write-Host "🛑 To stop services:" -ForegroundColor Cyan
Write-Host "   docker-compose -f docker-compose.prod.yml down"
Write-Host ""
