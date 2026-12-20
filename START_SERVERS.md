# How to Start the Application

## Prerequisites

1. **Backend:**
   - Python 3.11+
   - PostgreSQL running (Docker or local)
   - Virtual environment created and dependencies installed

2. **Frontend:**
   - Node.js 18+
   - npm or yarn

## Starting the Backend

### Windows:
```bash
cd backend-api
start.bat
```

### Linux/Mac:
```bash
cd backend-api
chmod +x start.sh
./start.sh
```

### Manual:
```bash
cd backend-api
.\venv\Scripts\Activate.ps1  # Windows PowerShell
# or
source venv/bin/activate      # Linux/Mac
python run.py
```

The backend will start on **http://localhost:3001**

## Starting the Frontend

### Windows:
```bash
cd frontend-vue
start.bat
```

### Manual:
```bash
cd frontend-vue
npm install  # First time only
npm run dev
```

The frontend will start on **http://localhost:5173**

## Access Points

- **Frontend**: http://localhost:5173
- **Backend API**: http://localhost:3001
- **API Documentation**: http://localhost:3001/api/docs
- **Health Check**: http://localhost:3001/health

## Environment Variables

Make sure you have `.env` file in `backend-api/` directory with:

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=mediflow
DB_USER=postgres
DB_PASSWORD=postgres
JWT_SECRET=your-secret-key
FRONTEND_URL=http://localhost:5173
```

## Troubleshooting

1. **Backend won't start:**
   - Check PostgreSQL is running
   - Verify `.env` file exists and has correct values
   - Check virtual environment is activated

2. **Frontend won't start:**
   - Run `npm install` to install dependencies
   - Check Node.js version (should be 18+)
   - Clear `node_modules` and reinstall if needed

3. **CORS errors:**
   - Verify `FRONTEND_URL` in backend `.env` matches frontend URL
   - Check `CORS_ORIGINS` in `backend-api/app/core/config.py`

