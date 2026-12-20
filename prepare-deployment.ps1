# PowerShell script to prepare files for deployment
# Run this on your Windows machine before uploading

Write-Host "Preparing Mediflow Pro for deployment..." -ForegroundColor Cyan

# Create a temporary directory for deployment files
$deployDir = ".\deployment-package"
if (Test-Path $deployDir) {
    Remove-Item -Recurse -Force $deployDir
}
New-Item -ItemType Directory -Path $deployDir | Out-Null

Write-Host "Created deployment package directory" -ForegroundColor Green

# Copy necessary files
$filesToCopy = @(
    "package.json",
    "vite.config.ts",
    "tsconfig.json",
    "tsconfig.app.json",
    "tsconfig.node.json",
    "tailwind.config.js",
    "postcss.config.js",
    "index.html",
    "Dockerfile",
    "nginx.prod.conf",
    "docker-compose.prod.yml",
    ".dockerignore",
    "deploy.sh",
    "deploy.ps1",
    "DEPLOYMENT_GUIDE.md",
    "QUICK_DEPLOY.md",
    "PRODUCTION_CHECKLIST.md"
)

$dirsToCopy = @(
    "src",
    "public",
    "server",
    "scripts"
)

Write-Host "Copying files..." -ForegroundColor Yellow

foreach ($file in $filesToCopy) {
    if (Test-Path $file) {
        Copy-Item -Path $file -Destination $deployDir -Recurse -Force
        Write-Host "  Copied: $file" -ForegroundColor Gray
    } else {
        Write-Host "  Skipped (not found): $file" -ForegroundColor Yellow
    }
}

foreach ($dir in $dirsToCopy) {
    if (Test-Path $dir) {
        Copy-Item -Path $dir -Destination $deployDir -Recurse -Force
        Write-Host "  Copied: $dir/" -ForegroundColor Gray
    } else {
        Write-Host "  Skipped (not found): $dir/" -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "Deployment package prepared!" -ForegroundColor Green
Write-Host ""
Write-Host "To upload to server, run this command from PowerShell:" -ForegroundColor Cyan
Write-Host "scp -r .\deployment-package\* ideaapi@118.179.223.42:~/mediflow-pro/" -ForegroundColor White
Write-Host ""
$uploadPath = Resolve-Path $deployDir
Write-Host "Or use WinSCP/FileZilla to upload the contents of:" -ForegroundColor Yellow
Write-Host $uploadPath -ForegroundColor White
