# Migration Implementation Guide

## Overview

This document provides a step-by-step guide for completing the migration from React/Express to Vue.js/FastAPI.

## Current Status

✅ **Completed:**
- FastAPI backend structure created
- SQLAlchemy models created for all database tables
- Authentication routes migrated (signup, signin, me)
- Core configuration (database, security, dependencies)
- Project structure with requirements.txt and pyproject.toml

## Next Steps

### 1. Backend Migration

#### 1.1 Complete Model Relationships
- [ ] Fix model imports and relationships
- [ ] Add missing models (Customer, GoodsReceiptNote, etc.)
- [ ] Test model creation with Alembic

#### 1.2 Migrate Remaining Routes

**Priority Order:**

1. **Core Routes** (High Priority):
   - [ ] `/api/inventory` - Inventory management
   - [ ] `/api/sales` - Sales/POS functionality
   - [ ] `/api/stock` - Stock operations
   - [ ] `/api/purchasing` - Purchase orders and suppliers

2. **Secondary Routes**:
   - [ ] `/api/customers` - Customer management
   - [ ] `/api/patients` - Patient management
   - [ ] `/api/prescriptions` - Prescription handling
   - [ ] `/api/accounts` - Accounting
   - [ ] `/api/requisitions` - Requisitions
   - [ ] `/api/reminders` - Reminders
   - [ ] `/api/users` - User management

#### 1.3 Create Pydantic Schemas
For each route, create corresponding schemas:
- [ ] `app/schemas/sale.py`
- [ ] `app/schemas/inventory.py`
- [ ] `app/schemas/stock.py`
- [ ] `app/schemas/purchase.py`
- [ ] etc.

#### 1.4 Database Migrations
- [ ] Set up Alembic
- [ ] Create initial migration
- [ ] Or continue using raw SQL migrations

#### 1.5 Services Layer
Create service classes for business logic:
- [ ] `app/services/auth_service.py`
- [ ] `app/services/sale_service.py`
- [ ] `app/services/inventory_service.py`
- [ ] etc.

### 2. Frontend Migration

#### 2.1 Set Up Vue.js 3 Project

```bash
# Create Vue 3 project with Quasar
npm install -g @quasar/cli
quasar create frontend-vue
cd frontend-vue
quasar ext add @quasar/typescript
```

Or use Vite directly:
```bash
npm create vue@latest frontend-vue
cd frontend-vue
npm install
npm install quasar @quasar/extras
npm install pinia vue-router@4 axios
npm install @vueuse/core lodash-es date-fns
```

#### 2.2 Set Up Pinia Stores
Create stores for state management:
- [ ] `src/stores/auth.ts` - Authentication store
- [ ] `src/stores/sales.ts` - Sales store
- [ ] `src/stores/inventory.ts` - Inventory store
- [ ] `src/stores/customers.ts` - Customers store
- [ ] etc.

#### 2.3 Set Up Vue Router
- [ ] Create router configuration
- [ ] Set up protected routes (guards)
- [ ] Define all routes matching current React Router setup

#### 2.4 Migrate Components
Convert React components to Vue 3:
- [ ] Start with layout components (Header, Sidebar, MainLayout)
- [ ] Migrate UI components (Button, Input, Select, etc. using Quasar)
- [ ] Migrate page components (76+ pages)
- [ ] Migrate feature components (POS, Prescriptions, etc.)

#### 2.5 Set Up API Client
- [ ] Create Axios instance with interceptors
- [ ] Implement token management
- [ ] Handle errors consistently

### 3. Docker Configuration

Update docker-compose.yml for new stack:
- [ ] Update backend service to use Python
- [ ] Update frontend service to use Vue build
- [ ] Test full stack in Docker

### 4. Testing

- [ ] Unit tests for backend (pytest)
- [ ] Integration tests for API endpoints
- [ ] Frontend component tests (Vitest)
- [ ] E2E tests (Playwright or Cypress)

## File Structure Reference

### Backend Structure
```
backend-api/
├── app/
│   ├── __init__.py
│   ├── main.py
│   ├── core/
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── security.py
│   │   ├── dependencies.py
│   │   └── redis.py
│   ├── models/
│   │   ├── __init__.py
│   │   ├── base.py
│   │   ├── user.py
│   │   ├── location.py
│   │   ├── supplier.py
│   │   ├── medicine.py
│   │   ├── batch.py
│   │   ├── stock_movement.py
│   │   ├── patient.py
│   │   ├── prescription.py
│   │   ├── sale.py
│   │   ├── purchase.py
│   │   └── customer.py
│   ├── schemas/
│   │   ├── __init__.py
│   │   ├── auth.py
│   │   └── [other schemas]
│   ├── api/
│   │   └── v1/
│   │       ├── __init__.py
│   │       ├── router.py
│   │       ├── auth.py
│   │       └── [other routes]
│   └── services/
│       └── [service classes]
├── requirements.txt
├── pyproject.toml
├── .env
└── alembic.ini (if using Alembic)
```

### Frontend Structure
```
frontend-vue/
├── src/
│   ├── main.ts
│   ├── App.vue
│   ├── router/
│   │   └── index.ts
│   ├── stores/
│   │   ├── auth.ts
│   │   └── [other stores]
│   ├── api/
│   │   └── client.ts
│   ├── components/
│   │   ├── layout/
│   │   ├── ui/
│   │   └── [feature components]
│   ├── views/
│   │   └── [page components]
│   └── composables/
│       └── [composables]
├── package.json
├── vite.config.ts
└── quasar.conf.js
```

## Migration Checklist

### Phase 1: Backend Foundation ✅
- [x] Project structure
- [x] Database models
- [x] Auth routes
- [ ] All API routes
- [ ] Services layer
- [ ] Tests

### Phase 2: Frontend Foundation
- [ ] Vue.js project setup
- [ ] Router setup
- [ ] Pinia stores
- [ ] API client
- [ ] Layout components

### Phase 3: Feature Migration
- [ ] Authentication flow
- [ ] Dashboard
- [ ] POS system
- [ ] Inventory management
- [ ] Sales history
- [ ] All other features

### Phase 4: Integration & Testing
- [ ] End-to-end testing
- [ ] Performance testing
- [ ] Security audit
- [ ] Documentation

### Phase 5: Deployment
- [ ] Docker configuration
- [ ] CI/CD pipeline
- [ ] Production deployment
- [ ] Monitoring setup

## Estimated Timeline

- **Phase 1**: 2-3 weeks (Backend foundation)
- **Phase 2**: 1-2 weeks (Frontend foundation)
- **Phase 3**: 6-8 weeks (Feature migration)
- **Phase 4**: 2 weeks (Testing)
- **Phase 5**: 1 week (Deployment)

**Total**: 12-16 weeks (3-4 months) with 2-3 developers

## Important Notes

1. **Run both stacks in parallel** during migration for safety
2. **Migrate feature by feature** rather than all at once
3. **Keep database schema unchanged** initially (use existing migrations)
4. **Test thoroughly** at each step
5. **Document changes** for the team

## Quick Start Commands

### Backend
```bash
cd backend-api
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

### Frontend
```bash
cd frontend-vue
npm install
npm run dev
```

