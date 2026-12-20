# Windows Setup Guide for Mediflow Pro

## Option 1: Install PostgreSQL (Recommended)

1. **Download PostgreSQL for Windows:**
   - Visit: https://www.postgresql.org/download/windows/
   - Download the installer (recommended: PostgreSQL 14+)
   - Run the installer and follow the setup wizard
   - **Important:** During installation, make sure to:
     - Remember your postgres user password
     - Add PostgreSQL bin directory to PATH (usually checked by default)
     - Install at default location: `C:\Program Files\PostgreSQL\<version>\`

2. **After installation, verify PostgreSQL is accessible:**
   ```powershell
   psql --version
   ```

3. **Create the database:**
   ```powershell
   createdb -U postgres mediflow
   ```
   (Enter your postgres password when prompted)

4. **Or use the automated setup script:**
   ```powershell
   .\setup-database.ps1
   ```

## Option 2: Use Docker (Easiest)

If you have Docker Desktop installed:

```powershell
# Run PostgreSQL in Docker
docker run --name mediflow-postgres `
  -e POSTGRES_PASSWORD=postgres `
  -e POSTGRES_DB=mediflow `
  -p 5432:5432 `
  -d postgres:15

# The database will be created automatically!
```

Then update `server/.env`:
```
DB_HOST=localhost
DB_PORT=5432
DB_NAME=mediflow
DB_USER=postgres
DB_PASSWORD=postgres
```

## Option 3: Use Cloud Database

You can use any PostgreSQL-compatible cloud service:
- **Supabase** (free tier available)
- **AWS RDS**
- **Azure Database for PostgreSQL**
- **ElephantSQL** (free tier available)

Just update the connection details in `server/.env`.

## Running Migrations

### Using PowerShell Script (Easiest)
```powershell
.\setup-database.ps1
```

### Manual Method

1. **Find your PostgreSQL bin directory** (usually `C:\Program Files\PostgreSQL\16\bin\`)

2. **Run migrations using psql:**
   ```powershell
   cd "C:\Program Files\PostgreSQL\16\bin"
   
   # Set password (replace 'yourpassword' with your actual password)
   $env:PGPASSWORD = "yourpassword"
   
   # Run each migration
   .\psql.exe -U postgres -d mediflow -f "W:\D_folder\shamim bhai\mediflow-pro\supabase\migrations\20251214055220_2cf636f4-e8fa-4787-9150-492c2f4573fc.sql"
   .\psql.exe -U postgres -d mediflow -f "W:\D_folder\shamim bhai\mediflow-pro\supabase\migrations\20251214055232_25fcfbe6-f19a-42ad-bc7a-f22c48bd619a.sql"
   .\psql.exe -U postgres -d mediflow -f "W:\D_folder\shamim bhai\mediflow-pro\supabase\migrations\20251214061823_ec56c333-4409-421a-9bd5-4b03bc895cc1.sql"
   .\psql.exe -U postgres -d mediflow -f "W:\D_folder\shamim bhai\mediflow-pro\supabase\migrations\20251214065110_4bb1a135-7d27-4d44-acb1-11c6e5b6658f.sql"
   .\psql.exe -U postgres -d mediflow -f "W:\D_folder\shamim bhai\mediflow-pro\supabase\migrations\20251214074302_f895de74-a54e-4274-a819-70c60f7cfa72.sql"
   .\psql.exe -U postgres -d mediflow -f "W:\D_folder\shamim bhai\mediflow-pro\supabase\migrations\20251214083501_5ebe5a19-a809-4ad7-96c6-216f2aecd4a2.sql"
   .\psql.exe -U postgres -d mediflow -f "W:\D_folder\shamim bhai\mediflow-pro\server\migrations\001_create_auth_schema.sql"
   ```

### Using pgAdmin (GUI Method)

1. **Open pgAdmin** (installed with PostgreSQL)
2. **Connect to your PostgreSQL server**
3. **Right-click on "Databases" → Create → Database**
4. **Name it "mediflow" and click Save**
5. **Right-click on "mediflow" database → Query Tool**
6. **Open each migration file and run it** (File → Open → select SQL file → Execute)

## Quick Start (After Database Setup)

1. **Set up backend environment:**
   ```powershell
   cd server
   copy .env.example .env
   # Edit .env with your database credentials
   ```

2. **Install backend dependencies:**
   ```powershell
   npm install
   ```

3. **Start the backend server:**
   ```powershell
   npm run dev
   ```

4. **In a new terminal, set up frontend:**
   ```powershell
   # Create .env.local file
   echo "VITE_API_URL=http://localhost:3001/api" | Out-File -FilePath .env.local -Encoding utf8
   
   # Start frontend (if not already running)
   npm run dev
   ```

## Troubleshooting

### "createdb is not recognized"
- PostgreSQL is not installed OR
- PostgreSQL bin directory is not in PATH

**Solution:** 
- Install PostgreSQL (Option 1) OR
- Use Docker (Option 2) OR  
- Add PostgreSQL bin to PATH:
  1. Find PostgreSQL installation (usually `C:\Program Files\PostgreSQL\16\bin`)
  2. Add to System PATH:
     - Windows Settings → System → About → Advanced system settings
     - Environment Variables → System Variables → Path → Edit → New
     - Add: `C:\Program Files\PostgreSQL\16\bin`
     - Restart PowerShell/terminal

### "psql: FATAL: password authentication failed"
- Check your password in `server/.env`
- Default postgres user password is set during PostgreSQL installation

### "Connection refused" or "Can't connect to database"
- Make sure PostgreSQL service is running:
  ```powershell
  # Check if PostgreSQL is running
  Get-Service postgresql*
  
  # Start PostgreSQL service if stopped
  Start-Service postgresql-x64-16  # Adjust version number
  ```

