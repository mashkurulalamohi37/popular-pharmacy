# Starting the FastAPI Server

## Quick Start

The FastAPI server is now running! 🎉

### Server Status
- **Port**: 3001
- **Status**: Running

### Available Endpoints

1. **Root**: http://localhost:3001/
2. **Health Check**: http://localhost:3001/health
3. **API Documentation (Swagger)**: http://localhost:3001/api/docs
4. **API Documentation (ReDoc)**: http://localhost:3001/api/redoc

### API Endpoints

#### Authentication
- `POST /api/auth/signup` - Create new user account
- `POST /api/auth/signin` - Sign in user
- `GET /api/auth/me` - Get current user (requires authentication)

## Starting the Server Manually

If you need to restart the server:

```bash
cd backend-api
.\venv\Scripts\Activate.ps1  # On Windows
# or
source venv/bin/activate     # On Linux/Mac

python run.py
```

Or using uvicorn directly:

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 3001
```

## Testing the API

### Using PowerShell

```powershell
# Health check
Invoke-WebRequest -Uri "http://localhost:3001/health" -UseBasicParsing

# Root endpoint
Invoke-WebRequest -Uri "http://localhost:3001/" -UseBasicParsing
```

### Using curl (if available)

```bash
curl http://localhost:3001/health
curl http://localhost:3001/
```

### Using Python requests

```python
import requests

# Health check
response = requests.get("http://localhost:3001/health")
print(response.json())

# Test signup
response = requests.post("http://localhost:3001/api/auth/signup", json={
    "email": "test@example.com",
    "password": "password123",
    "display_name": "Test User"
})
print(response.json())
```

## Next Steps

1. **Test Authentication**: Try signing up a new user
2. **Check API Docs**: Visit http://localhost:3001/api/docs to see all available endpoints
3. **Continue Migration**: Follow the `MIGRATION_IMPLEMENTATION_GUIDE.md` to continue migrating routes

## Troubleshooting

### Server not starting?
- Check if port 3001 is already in use
- Verify database connection in `.env` file
- Check Python version (requires 3.11+)

### Database connection errors?
- Ensure PostgreSQL is running
- Verify database credentials in `.env` file
- Check if database `mediflow` exists

### Import errors?
- Make sure all dependencies are installed: `pip install -r requirements.txt`
- Verify virtual environment is activated

