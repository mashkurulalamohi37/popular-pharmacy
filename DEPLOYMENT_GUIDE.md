# Mediflow Pro - Deployment Guide

This guide will help you deploy Mediflow Pro to a production server.

## 📋 Prerequisites

Before deploying, ensure you have:

- **Docker** (version 20.10+) and **Docker Compose** (version 2.0+)
- **Git** for cloning the repository
- **Server** with at least:
  - 4GB RAM (8GB recommended)
  - 20GB free disk space
  - Ubuntu 20.04+ / Debian 11+ / CentOS 8+ / Windows Server 2019+

## 🚀 Quick Start Deployment

### Step 1: Clone the Repository

```bash
git clone <your-repository-url>
cd mediflow-pro
```

### Step 2: Configure Environment Variables

#### Backend Configuration

Copy the example environment file and configure it:

```bash
cp server/.env.example server/.env
```

Edit `server/.env` with your production values:

```env
# Database Configuration
DB_HOST=postgres  # Use 'postgres' when using Docker Compose
DB_PORT=5432      # Use 5432 when connecting to container
DB_NAME=mediflow
DB_USER=postgres
DB_PASSWORD=your-strong-password-here

# JWT Configuration - IMPORTANT: Change this!
JWT_SECRET=your-super-secret-jwt-key-min-32-characters-long

# Server Configuration
PORT=3001
NODE_ENV=production

# CORS Configuration - Add your domain
FRONTEND_URL=https://yourdomain.com,https://www.yourdomain.com

# Redis Configuration
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=your-redis-password

# MinIO Object Storage
MINIO_ENDPOINT=minio
MINIO_PORT=9000
MINIO_ACCESS_KEY=your-minio-access-key
MINIO_SECRET_KEY=your-minio-secret-key
MINIO_BUCKET=mediflow
```

#### Frontend Configuration

The frontend API URL is set during Docker build. Update `docker-compose.prod.yml`:

```yaml
frontend:
  build:
    args:
      VITE_API_URL: https://api.yourdomain.com/api  # Your backend API URL
```

### Step 3: Deploy Using Docker Compose

#### Linux/Mac:

```bash
chmod +x deploy.sh
./deploy.sh
```

#### Windows PowerShell:

```powershell
.\deploy.ps1
```

#### Manual Deployment:

```bash
# Build images
docker-compose -f docker-compose.prod.yml build

# Start services
docker-compose -f docker-compose.prod.yml up -d

# View logs
docker-compose -f docker-compose.prod.yml logs -f
```

### Step 4: Run Database Migrations

After the services are running, run database migrations:

```bash
# Get into the backend container
docker exec -it mediflow-backend-prod sh

# Run migrations (if you have a migration script)
# Or connect to PostgreSQL and run SQL files manually
```

To run migrations manually:

```bash
# Connect to PostgreSQL
docker exec -it mediflow-postgres-prod psql -U postgres -d mediflow

# Or copy migration files and run them
docker cp server/migrations mediflow-postgres-prod:/tmp/migrations
docker exec -it mediflow-postgres-prod psql -U postgres -d mediflow -f /tmp/migrations/001_create_auth_schema.sql
```

### Step 5: Create Admin User

```bash
docker exec -it mediflow-backend-prod node scripts/create_test_user.js
```

Or use the add_user script:

```bash
docker exec -it mediflow-backend-prod node scripts/add_user.js
```

## 🔧 Production Configuration

### Port Configuration

Default ports (can be changed in `docker-compose.prod.yml`):

- **Frontend**: 80 (HTTP) or 443 (HTTPS with reverse proxy)
- **Backend API**: 3001
- **PostgreSQL**: 15432 (host) → 5432 (container); **API**: 13001 (host) → 3001 (container). Defaults avoid Windows Hyper-V excluded ranges (e.g. 5001, 5433).
- **Redis**: 6379
- **MinIO**: 9000 (API), 9001 (Console)

### Using a Reverse Proxy (Nginx/Apache)

For production, it's recommended to use a reverse proxy with SSL/TLS:

#### Nginx Configuration Example:

```nginx
server {
    listen 80;
    server_name yourdomain.com www.yourdomain.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name yourdomain.com www.yourdomain.com;

    ssl_certificate /path/to/certificate.crt;
    ssl_certificate_key /path/to/private.key;

    # Frontend
    location / {
        proxy_pass http://localhost:80;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Backend API
    location /api {
        proxy_pass http://localhost:3001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### Environment-Specific Configuration

#### Development:
- `NODE_ENV=development`
- CORS allows all localhost origins
- More verbose logging

#### Production:
- `NODE_ENV=production`
- CORS restricted to specific domains
- Minimal logging
- Rate limiting enabled

## 📊 Monitoring and Maintenance

### View Logs

```bash
# All services
docker-compose -f docker-compose.prod.yml logs -f

# Specific service
docker-compose -f docker-compose.prod.yml logs -f backend
docker-compose -f docker-compose.prod.yml logs -f frontend
docker-compose -f docker-compose.prod.yml logs -f postgres
```

### Check Service Health

```bash
# Backend health check
curl http://localhost:3001/api/health

# Frontend health check
curl http://localhost:80/health
```

### Database Backup

```bash
# Create backup
docker exec mediflow-postgres-prod pg_dump -U postgres mediflow > backup_$(date +%Y%m%d_%H%M%S).sql

# Restore backup
docker exec -i mediflow-postgres-prod psql -U postgres mediflow < backup_file.sql
```

### Update Application

```bash
# Pull latest code
git pull

# Rebuild and restart
docker-compose -f docker-compose.prod.yml build
docker-compose -f docker-compose.prod.yml up -d

# Run migrations if needed
# (see Step 4 above)
```

## 🔒 Security Checklist

Before going live, ensure:

- [ ] Changed default `JWT_SECRET` to a strong random string
- [ ] Changed default database passwords
- [ ] Changed default MinIO credentials
- [ ] Configured CORS to only allow your domain(s)
- [ ] Set up SSL/TLS certificates (HTTPS)
- [ ] Configured firewall rules
- [ ] Set up regular database backups
- [ ] Enabled rate limiting (already configured)
- [ ] Set `NODE_ENV=production`
- [ ] Restricted database access (not exposed to public)
- [ ] Set up monitoring and alerting
- [ ] Configured log rotation

## 🐛 Troubleshooting

### Services Won't Start

1. Check Docker is running: `docker info`
2. Check ports are available: `netstat -tulpn | grep :3001`
3. Check logs: `docker-compose -f docker-compose.prod.yml logs`

### Database Connection Errors

1. Verify PostgreSQL is running: `docker ps | grep postgres`
2. Check database credentials in `server/.env`
3. Test connection: `docker exec -it mediflow-postgres-prod psql -U postgres -d mediflow`

### Frontend Can't Connect to Backend

1. Verify backend is running: `curl http://localhost:3001/api/health`
2. Check `VITE_API_URL` in docker-compose.prod.yml
3. Check CORS configuration in `server/index.ts`
4. Check browser console for errors

### Out of Memory Errors

1. Increase Docker memory limit in Docker Desktop settings
2. Reduce PostgreSQL `shared_buffers` in docker-compose.prod.yml
3. Add swap space to server

## 📞 Support

For issues or questions:
- Check logs: `docker-compose -f docker-compose.prod.yml logs`
- Review this guide
- Check GitHub issues (if applicable)

## 🔄 Rollback Procedure

If you need to rollback:

```bash
# Stop current services
docker-compose -f docker-compose.prod.yml down

# Restore previous version
git checkout <previous-commit-hash>

# Rebuild and start
docker-compose -f docker-compose.prod.yml build
docker-compose -f docker-compose.prod.yml up -d

# Restore database backup if needed
docker exec -i mediflow-postgres-prod psql -U postgres mediflow < backup_file.sql
```

---

**Last Updated**: $(date)
**Version**: 1.0.0
