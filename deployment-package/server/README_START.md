# Starting the Backend Server

## 🚀 Quick Start (Recommended)

### Option 1: Auto-restart Script (Best for Development)
```powershell
cd server
npm run dev:auto
```

This will automatically restart the server if it crashes.

### Option 2: Manual Start
```powershell
cd server
bun run dev
```

Or with npm:
```powershell
cd server
npm run dev
```

## 🔧 What Was Fixed

The server was crashing due to:
1. **Database pool errors** - Now handled gracefully without crashing
2. **Unhandled promise rejections** - Now logged but don't crash the server
3. **Uncaught exceptions** - Only critical errors cause exit

## 📝 Server Status

- **Port**: 3001
- **Health Check**: http://localhost:3001/api/health
- **Auto-restart**: Enabled in dev:auto script

## 🛠️ Troubleshooting

If the server still stops:
1. Check the server console for error messages
2. Verify PostgreSQL is running: `Get-Service postgresql-x64-14`
3. Check your `.env` file has all required variables
4. Use the auto-restart script: `npm run dev:auto`

## 📋 Available Scripts

- `npm run dev` - Start with tsx (standard)
- `npm run dev:bun` - Start with bun
- `npm run dev:auto` - Start with auto-restart (recommended)
- `npm start` - Start production build
