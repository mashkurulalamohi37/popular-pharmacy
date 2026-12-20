# 🚀 How to Start the Backend Server (PERSISTENT MODE)

## ✅ **RECOMMENDED: Use the Persistent Startup Script**

The server will now **automatically restart** if it crashes, so you won't have to manually start it again!

### **Option 1: Double-Click (Easiest)**
1. Navigate to the `server` folder
2. **Double-click `START_SERVER.bat`**
3. A window will open and the server will start
4. **Keep this window open** - it will auto-restart if the server crashes

### **Option 2: PowerShell Command**
```powershell
cd server
npm run dev:persistent
```

Or:
```powershell
cd server
.\start-server-persistent.ps1
```

### **Option 3: From Project Root**
```powershell
cd "E:\D_folder\shamim bhai\mediflow-pro\server"
.\START_SERVER.bat
```

## 🔧 **What Was Fixed**

1. **Auto-Restart**: Server automatically restarts if it crashes
2. **Error Handling**: Server no longer crashes on database connection errors
3. **Port Management**: Automatically handles port conflicts
4. **Health Checks**: Verifies server is running before declaring success

## 📋 **Server Status**

- **Port**: 3001
- **Health Check**: http://localhost:3001/api/health
- **Login Endpoint**: http://localhost:3001/api/auth/signin
- **Auto-Restart**: ✅ Enabled

## 🛠️ **Troubleshooting**

### Server Won't Start?
1. Check if PostgreSQL is running:
   ```powershell
   Get-Service postgresql-x64-14
   ```

2. Check if port 3001 is free:
   ```powershell
   netstat -ano | findstr :3001
   ```

3. Verify `.env` file exists and has all required variables

### Server Keeps Restarting?
- Check the server window for error messages
- Common issues:
  - Database connection errors
  - Missing environment variables
  - Port conflicts

## ⚠️ **Important Notes**

- **Keep the server window open** - closing it will stop the server
- The server will **auto-restart** if it crashes (up to 1000 times)
- If you see repeated restarts, check the error messages in the window
- To stop the server, press `Ctrl+C` in the server window

## 🎯 **Quick Commands**

```powershell
# Start server (persistent mode)
cd server
npm run dev:persistent

# Start server (one-time, no auto-restart)
cd server
bun run dev

# Check if server is running
Invoke-RestMethod http://localhost:3001/api/health
```

---

**The server will now stay running and automatically restart if needed!** 🎉
