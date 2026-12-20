# Docker Setup Guide - Mediflow Pro

This guide explains how to run the entire Mediflow Pro stack using Docker Compose with PostgreSQL, Redis, MinIO, Prometheus, Grafana, and Nginx.

## Prerequisites

- Docker Desktop installed (Windows/Mac) or Docker + Docker Compose (Linux)
- At least 4GB of free RAM
- Ports 80, 443, 3000, 3001, 5432, 6379, 9000, 9001, 9090 available

## Quick Start

### 1. Start All Services

```powershell
# Production mode
docker-compose up -d

# Development mode (with hot reload)
docker-compose -f docker-compose.yml -f docker-compose.dev.yml up -d
```

### 2. Wait for Services to Initialize

```powershell
# Check service status
docker-compose ps

# View logs
docker-compose logs -f
```

### 3. Run Database Migrations

The migrations will run automatically on first startup. If you need to run them manually:

```powershell
# Access PostgreSQL container
docker exec -it mediflow-postgres psql -U postgres -d mediflow

# Or run migrations manually
docker exec -i mediflow-postgres psql -U postgres -d mediflow < supabase/migrations/20251214055220_2cf636f4-e8fa-4787-9150-492c2f4573fc.sql
```

### 4. Initialize MinIO Bucket

```powershell
# Access MinIO container
docker exec -it mediflow-minio mc alias set myminio http://localhost:9000 minioadmin minioadmin123

# Create bucket (if not auto-created)
docker exec -it mediflow-minio mc mb myminio/mediflow
```

## Service URLs

| Service | URL | Credentials |
|---------|-----|-------------|
| **Frontend** | http://localhost | - |
| **API** | http://localhost/api | - |
| **Grafana** | http://localhost:3000 | admin/admin |
| **MinIO Console** | http://localhost:9001 | minioadmin/minioadmin123 |
| **Prometheus** | http://localhost:9090 | - |
| **PostgreSQL** | localhost:5432 | postgres/postgres |
| **Redis** | localhost:6379 | - |

## Service Details

### PostgreSQL Database
- **Container**: `mediflow-postgres`
- **Port**: 5432
- **Database**: mediflow
- **User**: postgres
- **Password**: postgres
- **Data Persistence**: Docker volume `postgres_data`

### Redis Cache
- **Container**: `mediflow-redis`
- **Port**: 6379
- **Data Persistence**: Docker volume `redis_data`
- Used for: Session storage, caching, rate limiting

### MinIO Object Storage
- **Container**: `mediflow-minio`
- **API Port**: 9000
- **Console Port**: 9001
- **Access Key**: minioadmin
- **Secret Key**: minioadmin123
- **Data Persistence**: Docker volume `minio_data`
- Used for: File uploads, images, documents

### Prometheus Monitoring
- **Container**: `mediflow-prometheus`
- **Port**: 9090
- **Data Persistence**: Docker volume `prometheus_data`
- Used for: Metrics collection, monitoring

### Grafana Visualization
- **Container**: `mediflow-grafana`
- **Port**: 3000
- **Username**: admin
- **Password**: admin (change on first login)
- **Data Persistence**: Docker volume `grafana_data`
- Used for: Dashboards, metrics visualization

### Nginx Reverse Proxy
- **Container**: `mediflow-nginx`
- **Port**: 80 (HTTP)
- **Port**: 443 (HTTPS - requires SSL certificates)
- Used for: Load balancing, SSL termination, routing

### Backend API
- **Container**: `mediflow-api`
- **Port**: 3001
- **Health Check**: http://localhost/api/health
- **Metrics**: http://localhost/api/metrics

## Environment Variables

### Backend API (.env file in server/)

```env
NODE_ENV=production
PORT=3001

# Database
DB_HOST=postgres
DB_PORT=5432
DB_NAME=mediflow
DB_USER=postgres
DB_PASSWORD=postgres
DB_SSL=false

# Redis
REDIS_HOST=redis
REDIS_PORT=6379

# JWT
JWT_SECRET=your-secret-key-change-in-production

# MinIO
MINIO_ENDPOINT=minio
MINIO_PORT=9000
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY=minioadmin123
MINIO_USE_SSL=false
MINIO_BUCKET=mediflow
```

## Useful Docker Commands

### View Logs
```powershell
# All services
docker-compose logs -f

# Specific service
docker-compose logs -f api
docker-compose logs -f postgres
```

### Restart Services
```powershell
# Restart all
docker-compose restart

# Restart specific service
docker-compose restart api
```

### Stop Services
```powershell
# Stop all services (keeps data)
docker-compose stop

# Stop and remove containers (keeps volumes)
docker-compose down

# Stop and remove everything including volumes (⚠️ deletes data)
docker-compose down -v
```

### Access Container Shell
```powershell
# PostgreSQL
docker exec -it mediflow-postgres psql -U postgres -d mediflow

# Redis CLI
docker exec -it mediflow-redis redis-cli

# API container
docker exec -it mediflow-api sh
```

### Rebuild Services
```powershell
# Rebuild API container
docker-compose build api

# Rebuild all
docker-compose build --no-cache
```

## Setup Grafana Dashboard

1. **Access Grafana**: http://localhost:3000
2. **Login**: admin/admin (change password on first login)
3. **Add Prometheus Data Source** (already configured):
   - Go to Configuration → Data Sources
   - Prometheus should be configured at http://prometheus:9090
4. **Create Dashboard**:
   - Go to Dashboards → New Dashboard
   - Add panels for API metrics, database connections, etc.

## Setup MinIO Buckets

1. **Access MinIO Console**: http://localhost:9001
2. **Login**: minioadmin/minioadmin123
3. **Create Buckets**:
   - `mediflow` - Main bucket (auto-created)
   - `mediflow-uploads` - User uploads
   - `mediflow-prescriptions` - Prescription images
4. **Set Bucket Policies** as needed

## Production Considerations

### 1. Change Default Passwords
- Update PostgreSQL password in `docker-compose.yml`
- Update MinIO credentials
- Update Grafana admin password
- Set strong JWT_SECRET

### 2. SSL/HTTPS
- Add SSL certificates to `docker/nginx/ssl/`
- Update `docker/nginx/conf.d/default.conf` for HTTPS
- Use Let's Encrypt for free SSL certificates

### 3. Resource Limits
Add to each service in `docker-compose.yml`:
```yaml
deploy:
  resources:
    limits:
      cpus: '1.0'
      memory: 1G
    reservations:
      cpus: '0.5'
      memory: 512M
```

### 4. Backups
- PostgreSQL: Regular database dumps
- MinIO: Replicate to external storage
- Prometheus: Configure retention policies

### 5. Monitoring
- Set up Grafana alerts
- Configure Prometheus alerting rules
- Monitor disk usage for volumes

## Troubleshooting

### Services Won't Start
```powershell
# Check logs
docker-compose logs

# Check if ports are in use
netstat -ano | findstr :3001
netstat -ano | findstr :5432
```

### Database Connection Issues
```powershell
# Test PostgreSQL connection
docker exec -it mediflow-postgres psql -U postgres -c "SELECT version();"

# Check if database exists
docker exec -it mediflow-postgres psql -U postgres -l
```

### Redis Connection Issues
```powershell
# Test Redis connection
docker exec -it mediflow-redis redis-cli ping
```

### MinIO Access Issues
```powershell
# Check MinIO health
curl http://localhost:9000/minio/health/live
```

### API Health Check
```powershell
# Check API health
curl http://localhost/api/health

# Check API metrics
curl http://localhost/api/metrics
```

## Development Workflow

1. **Start infrastructure services** (database, redis, etc.):
   ```powershell
   docker-compose up -d postgres redis minio prometheus grafana
   ```

2. **Run API locally** (for hot reload):
   ```powershell
   cd server
   npm install
   npm run dev
   ```

3. **Run frontend locally**:
   ```powershell
   npm install
   npm run dev
   ```

This allows you to develop with hot reload while using Docker for infrastructure.

## Stopping Everything

```powershell
# Stop all services
docker-compose down

# Remove volumes (⚠️ deletes all data)
docker-compose down -v
```

