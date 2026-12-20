# How to Start the Backend Server

## Quick Start

**The backend server MUST be running for the app to work!**

### Step 1: Open a Terminal/PowerShell

You need **TWO terminals**:
1. One for the **frontend** (already running with `npm run dev`)
2. One for the **backend** (you need to start this)

### Step 2: Start the Backend Server

**Option A: From root directory**
```powershell
cd "w:\D_folder\shamim bhai\mediflow-pro"
npm run server:dev
```

**Option B: From server directory**
```powershell
cd "w:\D_folder\shamim bhai\mediflow-pro\server"
npm run dev
```

### Step 3: Verify Server is Running

You should see:
```
Server running on port 3001
Registered routes: /api/prescriptions (including /ocr endpoint)
```

### Step 4: Test the Server

Open your browser and visit:
- http://localhost:3001/api/health
- You should see: `{"status":"ok",...}`

### Step 5: Refresh Your Frontend

Once the server is running, refresh your browser. The errors should stop!

---

## Troubleshooting

### Error: "Cannot find module"
```powershell
cd server
npm install
```

### Error: "Port 3001 already in use"
```powershell
# Find what's using the port
netstat -ano | findstr :3001

# Kill the process (replace <PID> with the number from above)
taskkill /PID <PID> /F
```

### Error: Database connection failed
- Make sure PostgreSQL is running
- Check your `.env` file in the `server` directory has correct database credentials

### Still getting "Failed to fetch"?
1. Make sure the server terminal shows "Server running on port 3001"
2. Check http://localhost:3001/api/health in your browser
3. Make sure no firewall is blocking port 3001
4. Try restarting both frontend and backend

---

## Important Notes

- **Keep the server running** while using the app
- The server must be running **before** you try to login
- If you close the server terminal, the app will stop working
- You can run the server in the background, but make sure it stays running
