# PowerShell script to create a deployment package
# Excludes unnecessary files like node_modules, .git, etc.

Write-Host "Creating deployment package..." -ForegroundColor Green

$packageName = "mediflow-deployment-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
$packageZip = "$packageName.zip"

# Remove old package if exists
if (Test-Path $packageZip) {
    Remove-Item $packageZip -Force
}

Write-Host "Creating ZIP archive (this may take a few minutes)..." -ForegroundColor Yellow

# Use 7-Zip if available, otherwise use Compress-Archive
$use7zip = $false
if (Get-Command 7z -ErrorAction SilentlyContinue) {
    $use7zip = $true
    Write-Host "Using 7-Zip for better compression..." -ForegroundColor Cyan
}

if ($use7zip) {
    # Using 7-Zip with exclusions
    $excludeArgs = @(
        "a", "-tzip", $packageZip,
        ".",
        "-xr!node_modules",
        "-xr!.git",
        "-xr!dist",
        "-xr!build",
        "-xr!__pycache__",
        "-xr!*.pyc",
        "-xr!.venv",
        "-xr!venv",
        "-xr!env",
        "-xr!.env*",
        "-xr!.vscode",
        "-xr!.idea",
        "-xr!*.log",
        "-xr!temp_extract",
        "-xr!deployment-package",
        "-xr!mediflow-deployment-*.zip"
    )
    & 7z $excludeArgs | Out-Null
} else {
    # Fallback: Create temp directory and copy files
    $tempDir = "temp-package-$([System.Guid]::NewGuid().ToString('N').Substring(0,8))"
    New-Item -ItemType Directory -Path $tempDir -Force | Out-Null
    
    Write-Host "Copying files..." -ForegroundColor Yellow
    
    # Use robocopy for efficient copying with exclusions
    $robocopyArgs = @(
        ".",
        $tempDir,
        "/E",
        "/XD", "node_modules", ".git", "dist", "build", "__pycache__", ".venv", "venv", "env", ".vscode", ".idea", "temp_extract", "deployment-package",
        "/XF", "*.log", ".env*", "*.pyc", "mediflow-deployment-*.zip"
    )
    
    $null = robocopy @robocopyArgs /NFL /NDL /NJH /NJS
    
    Write-Host "Compressing..." -ForegroundColor Yellow
    Compress-Archive -Path "$tempDir\*" -DestinationPath $packageZip -Force
    
    Remove-Item -Path $tempDir -Recurse -Force
}

if (Test-Path $packageZip) {
    $size = (Get-Item $packageZip).Length / 1MB
    Write-Host "`nDeployment package created: $packageZip ($([math]::Round($size, 2)) MB)" -ForegroundColor Green
    Write-Host "`nNext steps:" -ForegroundColor Cyan
    Write-Host "1. Transfer the file to your server:" -ForegroundColor White
    Write-Host "   scp $packageZip root@your-server-ip:/opt/" -ForegroundColor Yellow
    Write-Host "`n2. On the server, extract and deploy:" -ForegroundColor White
    Write-Host "   cd /opt" -ForegroundColor Yellow
    Write-Host "   unzip $packageZip -d mediflow-pro" -ForegroundColor Yellow
    Write-Host "   cd mediflow-pro" -ForegroundColor Yellow
    Write-Host "   # Create .env file with your settings" -ForegroundColor Yellow
    Write-Host "   docker-compose -f docker-compose.prod.yml up -d --build" -ForegroundColor Yellow
} else {
    Write-Host "Failed to create package!" -ForegroundColor Red
}
