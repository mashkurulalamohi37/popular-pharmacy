# Mediflow Pro Backend API (FastAPI)

FastAPI-based backend for Mediflow Pro pharmaceutical POS system.

## Setup

### Prerequisites
- Python 3.11+
- PostgreSQL 15
- Redis 7
- MinIO (optional, for file storage)

### Installation

1. Create virtual environment:
```bash
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
```

2. Install dependencies:
```bash
pip install -r requirements.txt
```

3. Create `.env` file:
```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=mediflow
DB_USER=postgres
DB_PASSWORD=postgres
DB_SSL=false
REDIS_HOST=localhost
REDIS_PORT=6379
JWT_SECRET=your-secret-key-change-in-production
MINIO_ENDPOINT=localhost
MINIO_PORT=9000
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY=minioadmin123
MINIO_USE_SSL=false
```

4. Run database migrations (if using Alembic):
```bash
alembic upgrade head
```

Or use existing SQL migrations from `supabase/migrations/`

5. Run the server:
```bash
uvicorn app.main:app --reload
```

The API will be available at `http://localhost:3001`

## API Documentation

- Swagger UI: `http://localhost:3001/api/docs`
- ReDoc: `http://localhost:3001/api/redoc`

## Project Structure

```
backend-api/
├── app/
│   ├── main.py              # FastAPI application entry point
│   ├── core/                # Core configuration and utilities
│   │   ├── config.py        # Settings and configuration
│   │   ├── database.py      # Database connection and session
│   │   ├── security.py      # JWT and password hashing
│   │   ├── dependencies.py  # FastAPI dependencies
│   │   └── redis.py         # Redis client
│   ├── models/              # SQLAlchemy models
│   ├── schemas/             # Pydantic schemas
│   ├── api/                 # API routes
│   │   └── v1/
│   └── services/            # Business logic services
├── requirements.txt         # Python dependencies
└── pyproject.toml          # Project configuration
```

## Migration Status

This is a migration from Express.js to FastAPI. See `MIGRATION_IMPLEMENTATION_GUIDE.md` for detailed migration steps.

**Current Status:**
- ✅ Project structure
- ✅ Database models
- ✅ Authentication routes (signup, signin, me)
- ⏳ Remaining routes (in progress)

## Development

Run with auto-reload:
```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 3001
```

## Testing

```bash
pytest
```

