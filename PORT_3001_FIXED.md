# Port 3001 Issue Fixed

## Problem
Port 3001 was already in use, preventing the server from starting.

## Solution Applied
Killed the process that was using port 3001.

## Next Steps

### 1. Start the Server
Now you can start the server:
```bash
cd server
npm run dev
```

The server should start successfully on port 3001.

### 2. Try Login/Signup
Once the server is running:

1. Go to `http://localhost:5174/auth`
2. **Sign Up** (create a new account):
   - Name: `Admin User`
   - Email: `admin@example.com`
   - Password: `admin123`
3. Then **Sign In** with those credentials

### If Port Still In Use

If you still get the "port already in use" error:

**Option 1: Find and kill the process manually**
```powershell
# Find what's using port 3001
netstat -ano | findstr :3001

# Kill the process (replace PID with the actual process ID)
taskkill /F /PID <PID>
```

**Option 2: Use a different port**
Edit `server/index.ts` and change:
```typescript
const PORT = process.env.PORT || 3002; // Change to 3002 or another port
```

And update the frontend API URL in `src/lib/api-client.ts`:
```typescript
const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3002/api';
```

---

**The port should be free now. Try starting the server again!**

