# Quick Deployment Guide

## 🚀 Fastest Way to Deploy

### 1. Configure Environment

```bash
# Copy and edit backend environment file
cp server/.env.example server/.env
# Edit server/.env with your production values
```

**Important**: Change these values in `server/.env`:
- `JWT_SECRET` - Use a strong random string
- `DB_PASSWORD` - Use a strong password
- `MINIO_ACCESS_KEY` and `MINIO_SECRET_KEY` - Change from defaults
- `FRONTEND_URL` - Add your production domain

### 2. Update Frontend API URL

Edit `docker-compose.prod.yml` and update:

```yaml
frontend:
  build:
    args:
      VITE_API_URL: https://api.yourdomain.com/api  # Your backend URL
```

### 3. Deploy

**Linux/Mac:**
```bash
chmod +x deploy.sh
./deploy.sh
```

**Windows:**
```powershell
.\deploy.ps1
```

**Manual:**
```bash
docker-compose -f docker-compose.prod.yml up -d --build
```

### 4. Run Migrations

```bash
# Connect to PostgreSQL and run migrations
docker exec -it mediflow-postgres-prod psql -U postgres -d mediflow

# Or run migration files
docker cp server/migrations mediflow-postgres-prod:/tmp/
docker exec mediflow-postgres-prod psql -U postgres -d mediflow -f /tmp/migrations/001_create_auth_schema.sql
```

### 5. Create Admin User

```bash
docker exec -it mediflow-backend-prod node scripts/create_test_user.js
```

## ✅ Verify Deployment

```bash
# Check all services are running
docker ps

# Check backend health
curl http://localhost:3001/api/health

# Check frontend
curl http://localhost:80/health
```

## 📋 Common Commands

```bash
# View logs
docker-compose -f docker-compose.prod.yml logs -f

# Stop services
docker-compose -f docker-compose.prod.yml down

# Restart services
docker-compose -f docker-compose.prod.yml restart

# Update application
git pull
docker-compose -f docker-compose.prod.yml build
docker-compose -f docker-compose.prod.yml up -d
```

## 🔒 Security Reminders

- ✅ Change all default passwords
- ✅ Set strong JWT_SECRET
- ✅ Configure CORS for your domain only
- ✅ Use HTTPS in production
- ✅ Set up firewall rules

For detailed instructions, see [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md)
