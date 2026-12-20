# Tech Stack Migration Analysis: React/Express to Vue/FastAPI

## Executive Summary

This document analyzes the current Mediflow Pro tech stack and provides a comprehensive breakdown of what needs to be changed or added to migrate from the current React/Express.js stack to a Vue.js 3/FastAPI stack.

---

## Current Stack Analysis

### Frontend (Current)
- **Framework**: React 18.3.1 (with React Router DOM 6.30.1)
- **Language**: TypeScript 5.8.3
- **Build Tool**: Vite 5.4.19
- **State Management**: React Query (TanStack Query) 5.83.0
- **UI Components**: Radix UI (Shadcn UI)
- **HTTP Client**: Custom `apiClient` wrapper (likely using `fetch`)
- **Styling**: Tailwind CSS 3.4.17
- **Forms**: React Hook Form 7.61.1 with Zod validation
- **Other Libraries**: date-fns, sonner (toasts), lucide-react (icons), recharts

### Backend (Current)
- **Framework**: Express.js 4.18.2
- **Language**: TypeScript 5.9.3
- **Runtime**: Node.js with tsx
- **Database**: PostgreSQL 15 (via pg 8.11.3)
- **Authentication**: JWT (jsonwebtoken 9.0.2) + bcryptjs
- **File Storage**: MinIO 7.1.3
- **Caching**: ioredis 5.3.2 (Redis client)
- **Other**: cors, express-rate-limit, dotenv, tesseract.js (OCR), uuid

---

## Target Stack Requirements

### Frontend (Target: Vue.js 3)
- **Framework**: Vue.js 3.4.0 (Composition API)
- **Language**: TypeScript 5.2.0
- **Build Tool**: Vite 5.0.0
- **State Management**: Pinia 2.1.7
- **Routing**: Vue Router 4.2.5
- **UI Framework**: Quasar Framework 2.14.0
- **HTTP Client**: Axios 1.6.2
- **Utilities**: @vueuse/core, lodash-es, date-fns, jsPDF, qrcode

### Backend (Target: FastAPI)
- **Framework**: FastAPI 0.104.1
- **Language**: Python 3.x
- **ASGI Server**: Uvicorn 0.24.0
- **Database**: PostgreSQL 15 (via SQLAlchemy 2.0.23, psycopg2-binary)
- **Validation**: Pydantic 2.5.0
- **Authentication**: python-jose (JWT) + passlib[bcrypt]
- **File Uploads**: python-multipart
- **Caching**: Redis 7 (via redis 5.0.1)
- **File Storage**: MinIO (via minio 7.2.0)
- **Architecture**: Microservices (API Gateway, User Service, Product Service, Inventory Service, POS Service)

---

## Migration Breakdown

### ✅ Already Compatible (No Changes Needed)

1. **Database**: PostgreSQL 15 - ✅ Same
2. **File Storage**: MinIO - ✅ Same (different client library)
3. **Caching**: Redis 7 - ✅ Same (different client library)
4. **Containerization**: Docker & Docker Compose - ✅ Same
5. **Web Server**: Nginx - ✅ Same
6. **Monitoring**: Prometheus & Grafana - ✅ Same
7. **Build Tool**: Vite - ✅ Same (different framework plugins)

---

## Frontend Migration Requirements

### 1. Framework Replacement
**Current**: React 18.3.1 → **Target**: Vue.js 3.4.0

**Changes Required**:
- ❌ **REWRITE ALL COMPONENTS** (76+ page components + 50+ UI components)
  - Convert React components to Vue 3 Composition API
  - Replace JSX with Vue template syntax
  - Migrate React hooks (`useState`, `useEffect`, `useCallback`, etc.) to Vue Composition API (`ref`, `computed`, `watch`, etc.)
  
**Files to Rewrite**: ~150+ files in `src/pages/`, `src/components/`, `src/hooks/`

**Effort**: **Very High** - Complete rewrite of all UI components

### 2. State Management
**Current**: React Query (TanStack Query) → **Target**: Pinia 2.1.7

**Changes Required**:
- ❌ Replace React Query with Pinia stores
  - Create Pinia stores for each data domain (auth, sales, inventory, etc.)
  - Replace `useQuery`/`useMutation` hooks with Pinia actions/getters
  - Migrate cache invalidation logic

**Files to Rewrite**: 
- All hooks in `src/hooks/` (useAuth.ts, useSales.ts, useCustomers.ts, etc.)
- Context files: `src/contexts/AuthContext.tsx`

**Effort**: **High** - Significant restructuring of state management

### 3. Routing
**Current**: React Router DOM 6.30.1 → **Target**: Vue Router 4.2.5

**Changes Required**:
- ❌ Rewrite routing configuration
  - Convert React Router routes to Vue Router routes
  - Replace `<Route>` components with Vue Router `<router-view>`
  - Update navigation (React Router `useNavigate` → Vue Router `useRouter`)
  - Protected routes: Convert `ProtectedRoute` component to Vue Router guards

**Files to Rewrite**:
- `src/App.tsx` → `src/App.vue` or `src/router/index.ts`
- `src/components/auth/ProtectedRoute.tsx` → Router guard function

**Effort**: **Medium** - Routing structure is simpler to migrate

### 4. HTTP Client
**Current**: Custom `apiClient` wrapper (likely fetch) → **Target**: Axios 1.6.2

**Changes Required**:
- ✅ Rewrite `src/lib/api-client.ts` to use Axios
  - Keep the same API structure and methods
  - Replace fetch with Axios
  - Update error handling (Axios uses different error format)
  - Maintain token management logic

**Files to Modify**:
- `src/lib/api-client.ts`

**Effort**: **Low-Medium** - Mostly syntax changes

### 5. UI Component Library
**Current**: Radix UI (Shadcn UI) → **Target**: Quasar Framework 2.14.0

**Changes Required**:
- ❌ **REPLACE ALL UI COMPONENTS** (50+ components)
  - Quasar uses different component API than Radix UI
  - Components: Button, Input, Select, Dialog, Table, etc. all need replacement
  - Styling approach: Quasar has built-in theming vs Tailwind CSS utilities

**Files to Rewrite**: 
- All files in `src/components/ui/` (~50 files)
- Update all imports across the codebase

**Effort**: **Very High** - Complete UI component rewrite

### 6. Forms & Validation
**Current**: React Hook Form + Zod → **Target**: Vue 3 + Pydantic (backend validation)

**Changes Required**:
- ❌ Replace React Hook Form with Vue form handling
  - Use Vue's reactive refs for form state
  - Replace Zod schemas with backend Pydantic validation (or keep Zod for frontend)
  - Update form submission logic

**Files to Rewrite**:
- All form components (many pages contain forms)

**Effort**: **Medium-High** - Forms are throughout the application

### 7. Utilities & Libraries

| Library | Current | Target | Migration Needed |
|---------|---------|--------|------------------|
| date-fns | ✅ 3.6.0 | ✅ 2.30.0 | ⚠️ Version downgrade (API mostly compatible) |
| Icons | lucide-react | Material Icons + Font Awesome 6 | ❌ Replace all icon imports |
| PDF | pdfjs-dist | jsPDF 3.0.2 | ❌ Different API (if PDF generation is used) |
| QR Code | html5-qrcode | qrcode 1.5.4 | ❌ Different library |
| Charts | recharts | (Not specified) | ❌ May need replacement |
| Toast | sonner | (Quasar notifications) | ⚠️ Replace with Quasar notifications |
| Excel | xlsx | (Not specified) | ✅ Can keep if needed |

**Effort**: **Medium** - Multiple library replacements needed

### 8. Styling
**Current**: Tailwind CSS 3.4.17 → **Target**: Quasar Framework (built-in theming)

**Changes Required**:
- ❌ Replace Tailwind utility classes with Quasar classes/components
  - Quasar has different styling approach
  - May need custom CSS for specific designs

**Files to Modify**: All component files

**Effort**: **High** - Widespread changes

---

## Backend Migration Requirements

### 1. Framework Replacement
**Current**: Express.js 4.18.2 → **Target**: FastAPI 0.104.1

**Changes Required**:
- ❌ **REWRITE ALL ROUTES** (11 route files)
  - Convert Express.js routes to FastAPI routers
  - Replace Express middleware with FastAPI dependencies
  - Update request/response handling (Express uses `req/res`, FastAPI uses dependency injection)

**Files to Rewrite**:
- All files in `server/routes/` (~11 files):
  - `auth.ts` → `auth.py`
  - `sales.ts` → `sales.py`
  - `inventory.ts` → `inventory.py`
  - `stock.ts` → `stock.py`
  - `purchasing.ts` → `purchasing.py`
  - `customers.ts` → `customers.py`
  - `prescriptions.ts` → `prescriptions.py`
  - `patients.ts` → `patients.py`
  - `users.ts` → `users.py`
  - `accounts.ts` → `accounts.py`
  - `requisitions.ts` → `requisitions.py`
  - `reminders.ts` → `reminders.py`

**Effort**: **Very High** - Complete backend rewrite

### 2. Database ORM
**Current**: Raw SQL queries (pg library) → **Target**: SQLAlchemy 2.0.23

**Changes Required**:
- ❌ Convert all raw SQL to SQLAlchemy ORM or Core queries
  - Create SQLAlchemy models for all tables
  - Rewrite all database queries (~100+ queries across routes)
  - Update migration scripts (currently raw SQL)

**Files to Rewrite**:
- Create models: `models/` directory with ~20+ model files
- All route files (rewrite queries)
- `server/config/database.ts` → `database.py` with SQLAlchemy setup
- Migration files (currently SQL, may need Alembic)

**Effort**: **Very High** - Significant database layer rewrite

### 3. Validation & Serialization
**Current**: Manual validation → **Target**: Pydantic 2.5.0

**Changes Required**:
- ✅ Add Pydantic schemas for all request/response models
  - Define request schemas for all endpoints
  - Define response schemas
  - FastAPI automatically validates using Pydantic

**Files to Create**:
- `schemas/` directory with ~30+ schema files

**Effort**: **Medium** - New code, but well-defined patterns

### 4. Authentication
**Current**: JWT (jsonwebtoken) + bcryptjs → **Target**: python-jose + passlib[bcrypt]

**Changes Required**:
- ⚠️ Rewrite auth logic with Python equivalents
  - Replace `jsonwebtoken` with `python-jose`
  - Replace `bcryptjs` with `passlib[bcrypt]`
  - Update middleware: Express `authenticateToken` → FastAPI dependency

**Files to Rewrite**:
- `server/middleware/auth.ts` → `middleware/auth.py`
- `server/routes/auth.ts` → `routes/auth.py`

**Effort**: **Medium** - Similar logic, different syntax

### 5. File Uploads
**Current**: Express multipart (via middleware) → **Target**: python-multipart

**Changes Required**:
- ⚠️ Update file upload handling
  - FastAPI uses `UploadFile` from `fastapi`
  - Update MinIO client usage (from Node.js `minio` to Python `minio`)

**Files to Modify**:
- Routes with file uploads
- `server/lib/minio.ts` → `lib/minio.py`

**Effort**: **Low-Medium** - Syntax changes

### 6. Caching
**Current**: ioredis (Node.js) → **Target**: redis (Python) 5.0.1

**Changes Required**:
- ⚠️ Update Redis client usage
  - Different API between ioredis and redis-py
  - Update connection and operation methods

**Files to Modify**:
- `server/lib/redis.ts` → `lib/redis.py`
- Any routes using Redis

**Effort**: **Low** - Similar concepts, different syntax

### 7. Background Jobs
**Current**: Node.js cron/timers → **Target**: Python (celery/APScheduler if needed)

**Changes Required**:
- ⚠️ Rewrite background job logic
  - If using Node.js timers, convert to Python equivalent
  - Consider Celery for complex background tasks

**Files to Review**:
- `server/lib/reminder-scheduler.ts` → may need Python scheduler

**Effort**: **Low-Medium** - Depends on complexity

### 8. Architecture Pattern
**Current**: Monolithic Express.js app → **Target**: Microservices

**Changes Required**:
- ❌ **MAJOR ARCHITECTURE CHANGE**
  - Split into microservices: API Gateway, User Service, Product Service, Inventory Service, POS Service
  - Implement service-to-service communication
  - Add API Gateway (Kong, Traefik, or custom)
  - Update Docker Compose for multiple services
  - Shared database vs. service databases (decision needed)

**Files to Create/Restructure**:
- Multiple service directories
- API Gateway configuration
- Updated `docker-compose.yml`

**Effort**: **Very High** - Major architectural overhaul

### 9. OCR (Tesseract)
**Current**: tesseract.js (Node.js) → **Target**: pytesseract (Python)

**Changes Required**:
- ⚠️ Replace tesseract.js with pytesseract
  - Update OCR route logic
  - Different API between JS and Python wrappers

**Files to Modify**:
- Routes using OCR functionality

**Effort**: **Low-Medium** - API differences

---

## Infrastructure & DevOps

### 1. Docker Configuration
**Current**: Docker Compose with Express/React → **Target**: Docker Compose with FastAPI/Vue

**Changes Required**:
- ⚠️ Update Dockerfiles
  - `Dockerfile` (frontend): Update from Node.js React build to Vue build
  - `server/Dockerfile`: Update from Node.js to Python
  - Add Python base image, pip dependencies
  - Update `docker-compose.yml` for microservices architecture

**Files to Modify**:
- `Dockerfile`, `Dockerfile.dev`
- `server/Dockerfile`, `server/Dockerfile.dev`
- `docker-compose.yml`, `docker-compose.dev.yml`

**Effort**: **Medium** - Docker configuration updates

### 2. Environment Variables
**Current**: `.env` files for Express → **Target**: `.env` for FastAPI

**Changes Required**:
- ⚠️ Update environment variable names/format
  - Some may be the same (database, Redis, MinIO)
  - Update Python-specific settings
  - Use `pydantic-settings` for configuration

**Files to Modify**:
- `server/.env`
- `docker-compose.yml` environment sections

**Effort**: **Low** - Mostly configuration updates

### 3. Build Scripts
**Current**: `package.json` scripts → **Target**: Python scripts + `package.json` for frontend

**Changes Required**:
- ⚠️ Update build/deployment scripts
  - Backend: Python virtual environment setup
  - Frontend: Keep npm scripts (Vite)
  - Update CI/CD if applicable

**Files to Modify**:
- `package.json` (frontend - mostly same)
- `server/package.json` → `server/requirements.txt` + `pyproject.toml` or `setup.py`

**Effort**: **Low-Medium** - Script updates

---

## Database Schema & Migrations

### Current State
- PostgreSQL 15 with raw SQL migrations
- Supabase migrations in `supabase/migrations/`
- Server migrations in `server/migrations/`

### Target State
- Keep PostgreSQL 15 ✅
- Use Alembic for migrations (SQLAlchemy)
- Or continue with raw SQL migrations

**Changes Required**:
- ⚠️ Decide on migration strategy:
  - Option A: Keep raw SQL migrations (easier, no ORM dependency)
  - Option B: Convert to Alembic (better for ORM-driven development)

**Effort**: **Low** (Option A) or **Medium** (Option B)

---

## Summary of Migration Effort

### Frontend Migration

| Component | Current | Target | Effort | Files Affected |
|-----------|---------|--------|--------|----------------|
| Framework | React 18 | Vue 3 | ❌ Very High | ~150+ files |
| State Management | React Query | Pinia | ❌ High | ~20+ files |
| Routing | React Router | Vue Router | ⚠️ Medium | ~5 files |
| HTTP Client | Custom fetch | Axios | ⚠️ Low-Medium | 1 file |
| UI Components | Radix UI | Quasar | ❌ Very High | ~50+ files |
| Forms | React Hook Form | Vue forms | ⚠️ Medium-High | Many files |
| Styling | Tailwind CSS | Quasar | ❌ High | All files |
| Utilities | Various | Various | ⚠️ Medium | Multiple files |

**Total Frontend Effort**: **Very High** - Essentially a complete rewrite

### Backend Migration

| Component | Current | Target | Effort | Files Affected |
|-----------|---------|--------|--------|----------------|
| Framework | Express.js | FastAPI | ❌ Very High | ~11 route files |
| Database | Raw SQL | SQLAlchemy | ❌ Very High | ~100+ queries |
| Validation | Manual | Pydantic | ⚠️ Medium | ~30+ schemas |
| Auth | JWT (Node) | JWT (Python) | ⚠️ Medium | ~2 files |
| File Storage | MinIO (Node) | MinIO (Python) | ⚠️ Low | 1-2 files |
| Caching | ioredis | redis-py | ⚠️ Low | 1-2 files |
| Architecture | Monolithic | Microservices | ❌ Very High | All backend |
| OCR | tesseract.js | pytesseract | ⚠️ Low-Medium | 1-2 files |

**Total Backend Effort**: **Very High** - Complete rewrite + architectural change

---

## Migration Strategy Recommendations

### Option 1: Full Migration (Target Stack)
**Timeline**: 4-6 months (with 2-3 developers)
**Approach**: 
1. Start with backend microservices architecture
2. Migrate backend routes to FastAPI one by one
3. Migrate frontend to Vue.js
4. Test thoroughly at each step

**Pros**:
- Achieves target modern stack
- Microservices architecture for scalability
- Better type safety with Pydantic
- Quasar provides comprehensive UI components

**Cons**:
- Very high effort and risk
- Long development timeline
- Requires extensive testing
- Potential downtime during migration

### Option 2: Gradual Migration (Hybrid)
**Timeline**: 6-12 months
**Approach**:
1. Keep React frontend, migrate backend to FastAPI
2. Or: Keep Express backend, migrate frontend to Vue
3. Complete the second migration later

**Pros**:
- Lower risk
- Can continue feature development
- Test one migration at a time

**Cons**:
- Longer overall timeline
- Maintain two stacks temporarily
- May have integration challenges

### Option 3: Stay with Current Stack
**Approach**: Keep React + Express.js, optimize current stack

**Pros**:
- No migration effort
- Continue feature development immediately
- Lower risk

**Cons**:
- Doesn't meet target stack requirements
- Current stack is already modern and capable

---

## Key Considerations

1. **Business Justification**: Why migrate? The current stack (React + Express) is modern and capable. The target stack (Vue + FastAPI) offers different benefits but requires massive effort.

2. **Team Expertise**: 
   - Does the team know Vue.js and FastAPI/Python?
   - Training time needed?

3. **Microservices**: The target architecture includes microservices, which adds significant complexity beyond just framework migration.

4. **Timeline & Resources**: Full migration would require 4-6 months with dedicated developers.

5. **Risk**: Rewriting the entire application is high-risk and may introduce new bugs.

---

## Conclusion

Migrating from React/Express to Vue/FastAPI is essentially a **complete rewrite** of both frontend and backend, plus a significant architectural change to microservices. 

**Recommendation**: 
- If migration is required for business reasons, plan for a **6-month+ timeline** with dedicated resources.
- Consider if the benefits justify the effort.
- Consider a **gradual migration approach** to reduce risk.
- If possible, **stay with current stack** and optimize it instead.

The current stack (React + Express + TypeScript + PostgreSQL) is modern, performant, and maintainable. Migration should only proceed if there are strong business or technical reasons (e.g., team expertise in Vue/Python, specific Quasar requirements, microservices architecture needs).

