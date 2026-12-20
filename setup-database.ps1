# PowerShell script to set up the database on Windows
# This script helps you create the database and run migrations

Write-Host "=== Mediflow Database Setup ===" -ForegroundColor Cyan
Write-Host ""

# Check if PostgreSQL is installed
Write-Host "Checking for PostgreSQL installation..." -ForegroundColor Yellow

$pgPath = $null
$possiblePaths = @(
    "C:\Program Files\PostgreSQL\16\bin\psql.exe",
    "C:\Program Files\PostgreSQL\15\bin\psql.exe",
    "C:\Program Files\PostgreSQL\14\bin\psql.exe",
    "C:\Program Files\PostgreSQL\13\bin\psql.exe",
    "${env:ProgramFiles}\PostgreSQL\*\bin\psql.exe"
)

foreach ($path in $possiblePaths) {
    $resolved = Resolve-Path $path -ErrorAction SilentlyContinue
    if ($resolved) {
        $pgPath = $resolved[0].Path
        break
    }
}

if (-not $pgPath) {
    Write-Host "PostgreSQL not found in standard locations." -ForegroundColor Red
    Write-Host ""
    Write-Host "Please choose one of the following options:" -ForegroundColor Yellow
    Write-Host "1. Install PostgreSQL from https://www.postgresql.org/download/windows/" -ForegroundColor White
    Write-Host "2. Use a cloud PostgreSQL service (Supabase, AWS RDS, etc.)" -ForegroundColor White
    Write-Host "3. Use Docker to run PostgreSQL:" -ForegroundColor White
    Write-Host "   docker run --name mediflow-postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=mediflow -p 5432:5432 -d postgres" -ForegroundColor Gray
    Write-Host ""
    Write-Host "If PostgreSQL is installed but not in PATH, please:" -ForegroundColor Yellow
    Write-Host "1. Find your PostgreSQL installation directory" -ForegroundColor White
    Write-Host "2. Add the 'bin' folder to your system PATH" -ForegroundColor White
    Write-Host "   (e.g., C:\Program Files\PostgreSQL\16\bin)" -ForegroundColor Gray
    Write-Host ""
    
    $customPath = Read-Host "Or enter the full path to psql.exe (or press Enter to skip)"
    if ($customPath -and (Test-Path $customPath)) {
        $pgPath = $customPath
    } else {
        Write-Host "Cannot proceed without PostgreSQL. Exiting." -ForegroundColor Red
        exit 1
    }
}

Write-Host "Found PostgreSQL at: $pgPath" -ForegroundColor Green
$psqlDir = Split-Path $pgPath -Parent

# Get database connection info
Write-Host ""
Write-Host "=== Database Connection Information ===" -ForegroundColor Cyan
$dbHost = Read-Host "Database host [localhost]"
if ([string]::IsNullOrWhiteSpace($dbHost)) { $dbHost = "localhost" }

$dbPort = Read-Host "Database port [5432]"
if ([string]::IsNullOrWhiteSpace($dbPort)) { $dbPort = "5432" }

$dbUser = Read-Host "Database user [postgres]"
if ([string]::IsNullOrWhiteSpace($dbUser)) { $dbUser = "postgres" }

$dbPassword = Read-Host "Database password" -AsSecureString
$dbPasswordPlain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($dbPassword))

$dbName = Read-Host "Database name [mediflow]"
if ([string]::IsNullOrWhiteSpace($dbName)) { $dbName = "mediflow" }

# Set PGPASSWORD environment variable
$env:PGPASSWORD = $dbPasswordPlain

Write-Host ""
Write-Host "Creating database '$dbName'..." -ForegroundColor Yellow

# Create database
$createDbPath = Join-Path $psqlDir "createdb.exe"
if (Test-Path $createDbPath) {
    & $createDbPath -h $dbHost -p $dbPort -U $dbUser $dbName 2>&1
    if ($LASTEXITCODE -eq 0) {
        Write-Host "Database created successfully!" -ForegroundColor Green
    } elseif ($LASTEXITCODE -eq 1) {
        Write-Host "Database might already exist. Continuing..." -ForegroundColor Yellow
    } else {
        Write-Host "Error creating database. You may need to create it manually." -ForegroundColor Red
    }
} else {
    Write-Host "createdb.exe not found. Attempting to create database using psql..." -ForegroundColor Yellow
    $createDbQuery = "SELECT 1 FROM pg_database WHERE datname = '$dbName'"
    $exists = & $pgPath -h $dbHost -p $dbPort -U $dbUser -tAc $createDbQuery 2>&1
    if ($exists -match "1") {
        Write-Host "Database already exists. Continuing..." -ForegroundColor Yellow
    } else {
        & $pgPath -h $dbHost -p $dbPort -U $dbUser -c "CREATE DATABASE $dbName" 2>&1
        if ($LASTEXITCODE -eq 0) {
            Write-Host "Database created successfully!" -ForegroundColor Green
        } else {
            Write-Host "Error creating database. Please create it manually." -ForegroundColor Red
            exit 1
        }
    }
}

Write-Host ""
Write-Host "=== Running Migrations ===" -ForegroundColor Cyan

# List of migration files
$migrations = @(
    "supabase\migrations\20251214055220_2cf636f4-e8fa-4787-9150-492c2f4573fc.sql",
    "supabase\migrations\20251214055232_25fcfbe6-f19a-42ad-bc7a-f22c48bd619a.sql",
    "supabase\migrations\20251214061823_ec56c333-4409-421a-9bd5-4b03bc895cc1.sql",
    "supabase\migrations\20251214065110_4bb1a135-7d27-4d44-acb1-11c6e5b6658f.sql",
    "supabase\migrations\20251214074302_f895de74-a54e-4274-a819-70c60f7cfa72.sql",
    "supabase\migrations\20251214083501_5ebe5a19-a809-4ad7-96c6-216f2aecd4a2.sql",
    "server\migrations\001_create_auth_schema.sql"
)

foreach ($migration in $migrations) {
    if (Test-Path $migration) {
        Write-Host "Running migration: $migration" -ForegroundColor Yellow
        & $pgPath -h $dbHost -p $dbPort -U $dbUser -d $dbName -f $migration 2>&1
        if ($LASTEXITCODE -eq 0) {
            Write-Host "✓ Migration completed: $migration" -ForegroundColor Green
        } else {
            Write-Host "✗ Error in migration: $migration" -ForegroundColor Red
        }
    } else {
        Write-Host "✗ Migration file not found: $migration" -ForegroundColor Red
    }
}

# Clear password from environment
Remove-Item Env:PGPASSWORD

Write-Host ""
Write-Host "=== Setup Complete ===" -ForegroundColor Green
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "1. Update server/.env with your database credentials:" -ForegroundColor White
Write-Host "   DB_HOST=$dbHost" -ForegroundColor Gray
Write-Host "   DB_PORT=$dbPort" -ForegroundColor Gray
Write-Host "   DB_NAME=$dbName" -ForegroundColor Gray
Write-Host "   DB_USER=$dbUser" -ForegroundColor Gray
Write-Host "   DB_PASSWORD=<your-password>" -ForegroundColor Gray
Write-Host ""
Write-Host "2. Start the backend server:" -ForegroundColor White
Write-Host "   cd server" -ForegroundColor Gray
Write-Host "   npm install" -ForegroundColor Gray
Write-Host "   npm run dev" -ForegroundColor Gray

