# Quick Start Guide

## 🚀 Get Started in 5 Minutes

### Option 1: Docker (Recommended)

```bash
# 1. Clone and navigate
cd mediflow-pro

# 2. Copy environment files
cp backend-api/.env.example backend-api/.env
cp frontend-vue/.env.example frontend-vue/.env

# 3. Start everything
docker-compose up -d

# 4. Access the app
# Frontend: http://localhost
# Backend: http://localhost:3001/api/docs
```

### Option 2: Manual Setup

#### Backend (Terminal 1)

```bash
cd backend-api
python -m venv venv
.\venv\Scripts\Activate.ps1  # Windows
# or source venv/bin/activate  # Linux/Mac
pip install -r requirements.txt
cp .env.example .env
# Edit .env with your database settings
python run.py
```

#### Frontend (Terminal 2)

```bash
cd frontend-vue
npm install
cp .env.example .env
npm run dev
```

### First Login

1. Open http://localhost:5173 (or http://localhost if using Docker)
2. Click "Sign Up"
3. Create your account
4. Start using the system!

## 📝 Default Credentials

After first setup, create an admin account through the signup page.

## 🔧 Troubleshooting

**Backend won't start?**
- Check PostgreSQL is running
- Verify `.env` file exists
- Check database credentials

**Frontend won't start?**
- Run `npm install`
- Check Node.js version (18+)
- Verify `.env` file exists

**CORS errors?**
- Check `FRONTEND_URL` in backend `.env`
- Verify frontend URL matches backend CORS settings

## 📚 Next Steps

- Read [README.md](README.md) for full documentation
- Check [START_SERVERS.md](START_SERVERS.md) for detailed startup instructions
- See [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) for production deployment
