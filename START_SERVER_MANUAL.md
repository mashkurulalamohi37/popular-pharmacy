# How to Start the Server Manually

## Quick Start
Open a terminal/PowerShell window and run:

```powershell
cd "E:\D_folder\shamim bhai\mediflow-pro\server"
npm run dev
```

## What to Look For

The server should show:
- `Server running on port 3001`
- `Reminder scheduler started`

## Common Issues

### 1. Database Connection Error
If you see database connection errors:
- Make sure PostgreSQL is running: `Get-Service postgresql-x64-14`
- Check your `.env` file has correct database credentials

### 2. Missing Environment Variables
If you see "Missing required environment variables":
- Check that `server/.env` file exists
- Verify all required variables are set (JWT_SECRET, DB_HOST, etc.)

### 3. Port Already in Use
If you see "EADDRINUSE" error:
```powershell
# Find what's using port 3001
netstat -ano | findstr :3001

# Kill the process (replace PID with actual process ID)
taskkill /F /PID <PID>
```

## Verify Server is Running

Once started, test in another terminal:
```powershell
curl http://localhost:3001/api/health
```

Or open in browser: http://localhost:3001/api/health

Expected response:
```json
{
  "status": "ok",
  "timestamp": "...",
  "services": {
    "redis": "connected",
    "database": "connected"
  }
}
```
