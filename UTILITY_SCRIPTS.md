# Utility Scripts Guide

## Backend Scripts

### Initialize Database
```bash
cd backend-api
python scripts/init_db.py
```
Creates all database tables from SQLAlchemy models.

### Create Admin User
```bash
cd backend-api
python scripts/create_admin.py --email admin@mediflow.com --password admin123 --name "Admin User"
```
Creates an admin user with the specified credentials.

### Using Makefile (Linux/Mac)
```bash
cd backend-api

# Install dependencies
make install

# Run tests
make test

# Run tests with coverage
make test-cov

# Run server
make run

# Initialize database
make init-db

# Create admin user
make create-admin

# Clean cache files
make clean
```

## Frontend Scripts

### Development
```bash
cd frontend-vue
npm run dev
```

### Build
```bash
npm run build
```

### Linting
```bash
npm run lint
```

### Testing
```bash
# Run tests
npm run test

# Run tests with UI
npm run test:ui

# Run tests with coverage
npm run test:coverage
```

## Docker Commands

### Start All Services
```bash
docker-compose up -d
```

### Stop All Services
```bash
docker-compose down
```

### View Logs
```bash
# All services
docker-compose logs -f

# Specific service
docker-compose logs -f backend
docker-compose logs -f frontend
```

### Rebuild Services
```bash
docker-compose up -d --build
```

### Access Services
```bash
# Backend shell
docker-compose exec backend bash

# Frontend shell
docker-compose exec frontend sh

# Database shell
docker-compose exec postgres psql -U postgres -d mediflow
```

## Database Utilities

### Backup Database
```bash
docker-compose exec postgres pg_dump -U postgres mediflow > backup.sql
```

### Restore Database
```bash
docker-compose exec -T postgres psql -U postgres mediflow < backup.sql
```

### Reset Database
```bash
docker-compose down -v
docker-compose up -d postgres
# Then run migrations or init script
```

