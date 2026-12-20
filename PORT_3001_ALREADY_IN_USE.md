# Port 3001 Already In Use - Solution

## The Problem
You're getting `EADDRINUSE: address already in use :::3001` error when trying to start the server.

This means **something is already running on port 3001**.

## Solution Options

### Option 1: Use the Server That's Already Running (Recommended)
If the server is already running, you **don't need to start it again**!

**Check if it's working:**
- Open: `http://localhost:3001/api/health`
- If it shows `{"status":"ok"}` → Server is running, just use it!

**Then login at:** `http://localhost:5174/auth`
- Email: `admin@example.com`
- Password: `admin123`

### Option 2: Kill the Process and Restart

**Find what's using port 3001:**
```powershell
Get-NetTCPConnection -LocalPort 3001 | Select-Object OwningProcess
```

**Kill the process (replace PID with actual process ID):**
```powershell
taskkill /F /PID <PID>
```

**Then start server:**
```bash
cd server
npm run dev
```

### Option 3: Use a Different Port

If you want to run multiple servers:

1. **Change server port** in `server/index.ts`:
```typescript
const PORT = process.env.PORT || 3002; // Change to 3002
```

2. **Update frontend** in `src/lib/api-client.ts`:
```typescript
const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3002/api';
```

## Quick Check

Run this to see if server is already working:
```powershell
curl http://localhost:3001/api/health
```

If it returns JSON, the server is running - just use it!

---

**Most likely: The server is already running. Just try logging in at http://localhost:5174/auth**

