# Step-by-Step Deployment Commands

## Step 1: Check Server Status ✅ COMPLETED

## Step 2: Check Deployment Location ✅ COMPLETED

## Step 3: Check Git and Available Ports ✅ COMPLETED

## Step 4: Prepare Directory ✅ COMPLETED

## Step 5: Upload Code ✅ COMPLETED

## Step 6: Move Files to Root Directory and Configure Ports

Run this command to move files to root directory and update docker-compose with safe ports:

```bash
cd /home/ideaapi/mediflow-pro && cp -r * /root/mediflow-pro/ 2>/dev/null; cd /root/mediflow-pro && echo "✅ Files moved to /root/mediflow-pro" && echo "" && echo "=== Updating docker-compose with safe ports ===" && sed -i 's/3001:3001/3002:3001/g; s/5433:5432/5435:5432/g; s/6379:6379/6382:6379/g; s/9000:9000/9004:9000/g; s/9001:9001/9005:9001/g; s/:80/:3005/g' docker-compose.prod.yml && echo "✅ Ports updated:" && echo "   Frontend: 3005" && echo "   Backend: 3002" && echo "   PostgreSQL: 5435" && echo "   Redis: 6382" && echo "   MinIO API: 9004, Console: 9005" && echo "" && echo "=== Verifying files ===" && ls -la docker-compose.prod.yml Dockerfile server/package.json 2>/dev/null && echo "" && echo "✅ Ready for next step!"
```

## Step 7: Create Environment File

Create the `.env` file for the backend with production values:

```bash
cd /root/mediflow-pro && cat > server/.env << 'EOF'
# Database Configuration
DB_HOST=postgres
DB_PORT=5432
DB_NAME=mediflow
DB_USER=postgres
DB_PASSWORD=CHANGE_THIS_STRONG_PASSWORD

# JWT Configuration - IMPORTANT: Change this!
JWT_SECRET=CHANGE_THIS_TO_A_RANDOM_32_CHAR_STRING_MINIMUM

# Server Configuration
PORT=3001
NODE_ENV=production

# CORS Configuration - Update with your domain
FRONTEND_URL=http://118.179.223.42:3005,http://localhost:3005

# Redis Configuration
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=CHANGE_THIS_REDIS_PASSWORD

# MinIO Object Storage
MINIO_ENDPOINT=minio
MINIO_PORT=9000
MINIO_ACCESS_KEY=CHANGE_THIS_MINIO_ACCESS_KEY
MINIO_SECRET_KEY=CHANGE_THIS_MINIO_SECRET_KEY
MINIO_BUCKET=mediflow

# Optional: Lovable API Key (if using)
LOVABLE_API_KEY=
EOF
echo "✅ Environment file created at server/.env"
echo "⚠️  IMPORTANT: Edit server/.env and change all passwords and secrets!"
```

## Step 8: Update docker-compose.prod.yml with Port Variables

Update the docker-compose file to use environment variables for ports:

```bash
cd /root/mediflow-pro && cat >> docker-compose.prod.yml << 'EOF'

# Port environment variables (can be overridden in .env)
# These are set in the file to use non-conflicting ports
EOF
sed -i 's/${DB_PORT:-5433}:5432/5435:5432/g' docker-compose.prod.yml
sed -i 's/${REDIS_PORT:-6379}:6379/6382:6379/g' docker-compose.prod.yml
sed -i 's/${MINIO_PORT:-9000}:9000/9004:9000/g' docker-compose.prod.yml
sed -i 's/${MINIO_CONSOLE_PORT:-9001}:9001/9005:9001/g' docker-compose.prod.yml
sed -i 's/${BACKEND_PORT:-3001}:3001/3002:3001/g' docker-compose.prod.yml
sed -i 's/${FRONTEND_PORT:-80}:80/3005:80/g' docker-compose.prod.yml
echo "✅ Ports updated in docker-compose.prod.yml"
```

## Step 9: Update Frontend API URL

Update the frontend build argument to point to the backend:

```bash
cd /root/mediflow-pro && sed -i 's|VITE_API_URL: \${VITE_API_URL:-http://localhost:3001/api}|VITE_API_URL: http://118.179.223.42:3002/api|g' docker-compose.prod.yml && echo "✅ Frontend API URL updated to http://118.179.223.42:3002/api"
```

## Step 10: Build Docker Images

Build all Docker images:

```bash
cd /root/mediflow-pro && echo "=== Building Docker images ===" && docker-compose -f docker-compose.prod.yml build --no-cache 2>&1 | tail -50 && echo "" && echo "✅ Build complete!"
```

## Step 11: Start All Services

Start all services in detached mode:

```bash
cd /root/mediflow-pro && echo "=== Starting services ===" && docker-compose -f docker-compose.prod.yml up -d && echo "" && echo "✅ Services started!" && echo "" && echo "=== Service Status ===" && docker-compose -f docker-compose.prod.yml ps
```

## Step 12: Check Service Health

Wait a moment for services to start, then check health:

```bash
sleep 10 && echo "=== Checking service health ===" && docker-compose -f docker-compose.prod.yml ps && echo "" && echo "=== Backend Health Check ===" && curl -s http://localhost:3002/api/health | head -20 && echo "" && echo "=== Frontend Check ===" && curl -s -I http://localhost:3005 | head -5
```

## Step 13: View Logs (if needed)

If any service is not running, check logs:

```bash
cd /root/mediflow-pro && echo "=== Recent logs ===" && docker-compose -f docker-compose.prod.yml logs --tail=50
```

## Step 14: Run Database Migrations (if needed)

If you need to run database migrations:

```bash
cd /root/mediflow-pro && docker exec -it mediflow-postgres-prod psql -U postgres -d mediflow -c "\dt" && echo "" && echo "✅ Database tables listed"
```

## Step 15: Create Admin User

Create an admin user for login:

```bash
cd /root/mediflow-pro && docker exec -it mediflow-backend-prod node scripts/create_test_user.js && echo "✅ Admin user created (or already exists)"
```

## Step 16: Final Verification

Final verification of all services:

```bash
cd /root/mediflow-pro && echo "=== Final Status Check ===" && echo "" && echo "1. Docker Containers:" && docker ps --filter "name=mediflow" --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" && echo "" && echo "2. Backend Health:" && curl -s http://localhost:3002/api/health | python3 -m json.tool 2>/dev/null || curl -s http://localhost:3002/api/health && echo "" && echo "3. Frontend:" && curl -s -I http://localhost:3005 | grep -E "HTTP|Location" && echo "" && echo "✅ Deployment complete!" && echo "" && echo "🌐 Access your application:" && echo "   Frontend: http://118.179.223.42:3005" && echo "   Backend API: http://118.179.223.42:3002/api" && echo "   MinIO Console: http://118.179.223.42:9005"
```
