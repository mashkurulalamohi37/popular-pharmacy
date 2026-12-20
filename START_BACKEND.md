# Starting the Backend Server

## Quick Start

### Option 1: Using npm (Development)
```bash
cd server
npm run dev
```

### Option 2: Using npm (Production)
```bash
cd server
npm run build
npm start
```

### Option 3: Using the start script
```bash
# Windows
cd server
.\start.bat

# Linux/Mac
cd server
./start.sh
```

## Backend Server Details

- **Port**: `3001`
- **URL**: `http://localhost:3001`
- **API Base URL**: `http://localhost:3001/api`
- **Health Check**: `http://localhost:3001/api/health`

## Verify Server is Running

### Check Health Endpoint
```bash
curl http://localhost:3001/api/health
```

Or open in browser:
```
http://localhost:3001/api/health
```

Expected response:
```json
{
  "status": "ok",
  "timestamp": "2024-12-19T...",
  "services": {
    "redis": "connected",
    "database": "connected"
  }
}
```

## Environment Variables Required

Make sure `server/.env` file exists with:
- `JWT_SECRET`
- `DB_HOST`
- `DB_NAME`
- `DB_USER`
- `DB_PASSWORD`
- `MINIO_ENDPOINT`
- `MINIO_PORT`
- `MINIO_ACCESS_KEY`
- `MINIO_SECRET_KEY`
- `MINIO_BUCKET`

## Troubleshooting

### Port Already in Use
```bash
# Windows - Find process using port 3001
netstat -ano | findstr :3001

# Kill the process (replace PID)
taskkill /PID <PID> /F
```

### Database Connection Error
- Check PostgreSQL is running
- Verify database credentials in `.env`
- Ensure database exists

### Missing Dependencies
```bash
cd server
npm install
```

## Server Status

Once started, you should see:
```
Server running on port 3001
Reminder scheduler started
```

The server is now ready to accept API requests from the frontend!

