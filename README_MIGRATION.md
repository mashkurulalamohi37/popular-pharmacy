# Migration from Supabase to PostgreSQL

This project has been migrated from Supabase to use a direct PostgreSQL database connection through a Node.js/Express backend API.

## Setup Instructions

### 1. Database Setup

First, ensure you have PostgreSQL installed and running. Then run the migration files:

```bash
# Create the database
createdb mediflow

# Run migrations (in order)
psql mediflow -f supabase/migrations/20251214055220_2cf636f4-e8fa-4787-9150-492c2f4573fc.sql
psql mediflow -f supabase/migrations/20251214055232_25fcfbe6-f19a-42ad-bc7a-f22c48bd619a.sql
psql mediflow -f supabase/migrations/20251214061823_ec56c333-4409-421a-9bd5-4b03bc895cc1.sql
psql mediflow -f supabase/migrations/20251214065110_4bb1a135-7d27-4d44-acb1-11c6e5b6658f.sql
psql mediflow -f supabase/migrations/20251214074302_f895de74-a54e-4274-a819-70c60f7cfa72.sql
psql mediflow -f supabase/migrations/20251214083501_5ebe5a19-a809-4ad7-96c6-216f2aecd4a2.sql

# Create auth schema
psql mediflow -f server/migrations/001_create_auth_schema.sql
```

### 2. Backend Setup

```bash
cd server
npm install
cp .env.example .env
# Edit .env with your database credentials
npm run dev
```

The backend server will run on `http://localhost:3001`

### 3. Frontend Setup

```bash
# Install dependencies (if not already done)
npm install

# Set environment variable for API URL
echo "VITE_API_URL=http://localhost:3001/api" > .env.local

# Start the development server
npm run dev
```

## Architecture Changes

### Backend API

The backend API (`server/`) provides REST endpoints that replace Supabase's real-time API:

- `/api/auth/*` - Authentication endpoints
- `/api/inventory/*` - Inventory and batch management
- `/api/sales/*` - Sales and transactions
- `/api/prescriptions/*` - Prescription management
- `/api/patients/*` - Patient management
- `/api/purchasing/*` - Purchase orders
- `/api/stock/*` - Stock movements and transfers
- `/api/users/*` - User management

### Frontend Changes

- `src/integrations/supabase/client.ts` - Now exports an API client wrapper
- `src/lib/api-client.ts` - Core API client with HTTP requests
- `src/integrations/api/client.ts` - Supabase-like interface for compatibility
- `src/hooks/useAuth.ts` - Updated to use JWT authentication
- `src/hooks/useSales.ts` - Updated to use API endpoints

## Authentication

Authentication now uses JWT tokens stored in localStorage instead of Supabase sessions. The auth flow:

1. User signs in/up → Backend creates JWT token
2. Token stored in localStorage
3. Token sent in Authorization header for all API requests
4. Backend validates token on protected routes

## Environment Variables

### Backend (.env)
- `DB_HOST` - PostgreSQL host
- `DB_PORT` - PostgreSQL port
- `DB_NAME` - Database name
- `DB_USER` - Database user
- `DB_PASSWORD` - Database password
- `JWT_SECRET` - Secret key for JWT tokens
- `PORT` - Backend server port
- `FRONTEND_URL` - Frontend URL for CORS

### Frontend (.env.local)
- `VITE_API_URL` - Backend API URL (default: http://localhost:3001/api)

## Notes

- Real-time subscriptions are not implemented yet (can be added with WebSockets)
- Row Level Security (RLS) policies from Supabase are replaced with backend authentication middleware
- All database operations go through the backend API for security

