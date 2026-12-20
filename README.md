# Popular Diagnostic Centre Ltd — Hospital Pharmacy ERP & POS

<p align="center">
  <img src="public/popular-logo.jpg" alt="Popular Diagnostic Centre Logo" width="180" style="border-radius: 10px;" />
</p>

<p align="center">
  <strong>Enterprise Hospital Pharmacy Management, Clinical Inventory & Point of Sale (POS) Platform</strong><br>
  <em>Built for Popular Diagnostic Centre Ltd &bull; Multi-Tenant Ready &bull; React + TypeScript + FastAPI + PostgreSQL</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Frontend-React%2018%20%7C%20TypeScript%20%7C%20Vite%205-61DAFB?style=flat-square&logo=react&logoColor=black" alt="Frontend" />
  <img src="https://img.shields.io/badge/UI-Tailwind%20CSS%20%7C%20Radix%20%2F%20shadcn%2Fui-38BDF8?style=flat-square&logo=tailwindcss&logoColor=white" alt="UI" />
  <img src="https://img.shields.io/badge/Backend-Python%20FastAPI%20%7C%20SQLAlchemy%202-009688?style=flat-square&logo=fastapi&logoColor=white" alt="Backend" />
  <img src="https://img.shields.io/badge/Database-PostgreSQL%2015%2B-336791?style=flat-square&logo=postgresql&logoColor=white" alt="Database" />
  <img src="https://img.shields.io/badge/Auth-JWT%20%7C%20Bcrypt%20%7C%20RBAC-4B5563?style=flat-square&logo=jsonwebtokens&logoColor=white" alt="Auth" />
</p>

---

## Table of Contents

- [Overview](#overview)
- [System Architecture](#system-architecture)
- [Core Modules & Capabilities](#core-modules--capabilities)
- [Technology Stack](#technology-stack)
- [API Overview](#api-overview)
- [Getting Started](#getting-started)
- [Environment Configuration](#environment-configuration)
- [Default Development Credentials](#default-development-credentials)
- [Testing & Quality Assurance](#testing--quality-assurance)
- [Project Structure](#project-structure)
- [Security & Compliance](#security--compliance)
- [License](#license)

---

## Overview

**Popular Pharmacy** is a full-stack enterprise Hospital Pharmacy ERP and Point of Sale (POS) platform designed for high-throughput clinical and retail pharmacy operations at **Popular Diagnostic Centre Ltd**.

It unifies outpatient dispensing, inpatient ward requisitions, multi-branch inventory and batch/expiry control, supplier procurement (PO & GRN), double-entry accounting, multi-tenant administration, and executive reporting into a single web application powered by a modern **React 18 + Vite** frontend and a **Python FastAPI** backend.

---

## System Architecture

```mermaid
graph TD
    Client["Web Client<br/>React 18 + TypeScript + Vite 5 + Tailwind CSS"] -->|/api Proxy| Gateway["FastAPI REST API<br/>Port 3001 (Uvicorn)"]

    subgraph "FastAPI Backend (backend-api)"
        Gateway --> Auth["Auth, Tenants & RBAC<br/>(JWT + Bcrypt)"]
        Gateway --> POS["POS Billing, Returns & Prescriptions"]
        Gateway --> Inv["Inventory, Batches, Audits & Requisitions"]
        Gateway --> Proc["Procurement (PO, GRN, Supplier Discounts)"]
        Gateway --> Acct["Accounts & Double-Entry Ledger"]
        Gateway --> Rep["Hallmark Dashboard & 29 Clinical Reports"]
    end

    subgraph "Persistence Layer"
        Auth --> PG[("PostgreSQL Database<br/>(mediflow)")]
        POS --> PG
        Inv --> PG
        Proc --> PG
        Acct --> PG
        Rep --> PG
    end
```

---

## Core Modules & Capabilities

### 1. High-Speed Sales POS (`F10`)
- **Rapid Item Lookup**: Instant search by trade name, generic composition, batch number, or barcode scan.
- **Automated FEFO/FIFO Batch Selection**: Prioritizes nearest-expiry batches automatically with manual override support.
- **Flexible Payment & Split Tender**: Supports cash, card, mobile banking (bKash/Nagad), patient advances, and split payments.
- **Receipt & Invoice Printing**: Thermal slip and A4 hospital ERP receipts with itemized tax, discount breakdowns, and barcodes.

### 2. Patient Returns & Refund Management
- **Sequential Return Tracking**: Canonical return numbering (`SR{yymmdd}{seq}`) with line-item audit trails.
- **Automated Inventory & Ledger Reversal**: Restores batch stock quantities and posts cash refund entries atomically.

### 3. Clinical Inventory, Batch Control & Physical Audits
- **Batch & Expiry Management**: Live updates for manufacturer batch numbers, manufacturing dates, and expiry alerts.
- **Opening Stock & Stock Reconciliation**: Multi-stage workflows (Entry -> Review -> Approval) and store-wise chalan adjustments.
- **Physical Inventory Audits**: Store stock freeze snapshots, physical vs. system variance calculation, and audit locking.
- **Multi-Counter Cash Points**: Centralized setup and status management for Cash Counters 1–6.

### 4. Procurement, Suppliers & Requisitions
- **Purchase Orders & GRN Receiving**: End-to-end supplier ordering, goods receipt notes, and supplier returns.
- **Store-Wise Supplier Discount Matrix**: Custom percentage and fixed discount rules per supplier and outlet.
- **Inter-Store & Ward Requisitions**: Internal stock requests, approvals, and transfers across branches.

### 5. Accounts & Double-Entry Ledger
- **Real-Time Financial Posting**: Automated ledger synchronization from sales, returns, supplier payments, and expenses.
- **Customer Dues & Supplier Payables**: Aging views, payment collection, and balance tracking.

### 6. Hallmark Executive Dashboard & 29 Clinical Reports
- **Executive Analytics**: Supplier purchase trends, top supplier sales distribution, 12-month revenue vs. target, and branch-wise sales.
- **29 Audit & Management Reports**: Expiring/near-expiry buckets (30/60/90 days), fast-moving vs. non-moving stock, shift/user collections, supplier statements, and store stock summaries.

### 7. Multi-Tenant Workspace & RBAC
- **Tenant Isolation**: Public tenant lookup, organization onboarding, tenant-scoped roles, and platform notifications.
- **Role-Based Access Control**: Granular permissions separating administrators, pharmacists, and cashiers.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, TypeScript, Vite 5, Tailwind CSS |
| **UI & Components** | Radix UI, shadcn/ui, Lucide Icons, Recharts, TanStack React Query v5 |
| **Forms & Utilities** | React Hook Form, Zod, `date-fns`, `html5-qrcode`, `xlsx`, `pdfjs-dist` |
| **Backend API** | Python 3.10+, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.0 |
| **Database** | PostgreSQL 15+ (`psycopg2-binary`) |
| **Security** | JWT (`python-jose`), Bcrypt (`passlib`), Role-Based Access Control |
| **Testing & Tooling** | Pytest, ESLint, Docker Compose |

---

## API Overview

All FastAPI routes are mounted under `/api` (see [`backend-api/app/api/v1/router.py`](backend-api/app/api/v1/router.py)):

| Route Prefix | Domain |
| :--- | :--- |
| `/api/auth` | Authentication, JWT issuance, session & profile lookup |
| `/api/public`, `/api/tenants`, `/api/tenant-roles`, `/api/tenant-notifications` | Multi-tenant workspace resolution, roles & notifications |
| `/api/sales` | POS checkout, invoices, sales history & returns |
| `/api/inventory`, `/api/inventory/audits` | Medicines, batches, locations, expiry updates & stock audits |
| `/api/stock`, `/api/requisitions` | Stock adjustments, opening stock, reconciliations & requisitions |
| `/api/purchasing`, `/api/settings/supplier-discounts` | Purchase orders, GRN receiving & supplier discount matrix |
| `/api/patients`, `/api/prescriptions`, `/api/customers`, `/api/reminders` | Clinical patient registry, prescriptions & refill reminders |
| `/api/accounts` | Double-entry ledger, expenses, dues & financial summaries |
| `/api/settings/cash-points` | Multi-counter cash point configuration |
| `/api/dashboard`, `/api/pharmacy-reports` | Executive KPIs, Hallmark curves & 29 clinical reports |
| `/api/ecommerce`, `/api/admin/ecommerce` | Online storefront & admin order management |
| `/api/users` | User directory & role assignments |

Interactive API documentation is available when the backend is running:
- **Swagger UI**: `http://localhost:3001/api/docs`
- **ReDoc**: `http://localhost:3001/api/redoc`

---

## Getting Started

### Prerequisites
- **Node.js** `v18+` (with `npm`)
- **Python** `3.10+` (with `pip`)
- **PostgreSQL** `15+` (or Docker / embedded DB runner)

### 1. Clone the Repository

```bash
git clone https://github.com/mashkurulalamohi37/popular-pharmacy.git
cd popular-pharmacy
```

### 2. Install Dependencies

```bash
# Frontend dependencies
npm install

# FastAPI backend dependencies
pip install -r backend-api/requirements.txt
```

### 3. Start PostgreSQL

Choose one of the available options:

```bash
# Option A: Start local PostgreSQL via Docker Compose
npm run docker:db

# Option B: Use the embedded local PostgreSQL runner
npm run db:embedded
```

### 4. Run the Application (Development)

```bash
# Starts both the FastAPI backend (port 3001) and Vite frontend concurrently
npm run dev
```

Or run them in separate terminals:

```bash
# Terminal 1 — FastAPI Backend (http://localhost:3001)
npm run dev:api

# Terminal 2 — Vite React Frontend
npm run dev:web
```

### 5. Production Build

```bash
# Build optimized frontend bundle to dist/
npm run build

# Preview production build locally
npm run preview
```

---

## Environment Configuration

### Root `.env` (Frontend)

```env
VITE_API_URL=http://localhost:3001/api
```

### `backend-api/.env` (FastAPI Backend)

```env
HOST=0.0.0.0
PORT=3001
DB_HOST=localhost
DB_PORT=5432
DB_NAME=mediflow
DB_USER=postgres
DB_PASSWORD=postgres
JWT_SECRET=change-this-to-a-strong-random-secret
```

> **Note**: Never commit real `.env` files or production secrets to version control.

---

## Default Development Credentials

For local development environments seeded with default accounts:

| Role | Email | Password | Access Scope |
| :--- | :--- | :--- | :--- |
| **System Administrator** | `admin@mediflow.com` | `admin123` | Full ERP, tenant & user administration |
| **Chief Pharmacist** | `pharmacist@popular.com` | `admin123` | Inventory, dispensing, audits & procurement |
| **Cashier** | `cashier@popular.com` | `admin123` | Sales POS (`F10`) & customer lookup |

---

## Testing & Quality Assurance

```bash
# Backend unit & API tests (pytest)
cd backend-api
pytest

# Frontend lint & production build check
npm run lint
npm run build
```

---

## Project Structure

```text
popular-pharmacy/
├── backend-api/                 # Python FastAPI Backend
│   ├── app/
│   │   ├── api/v1/              # Modular REST API routers (auth, sales, inventory, reports, tenants, ...)
│   │   ├── core/                # Configuration, database engine & JWT security
│   │   ├── models/              # SQLAlchemy ORM models
│   │   └── schemas/             # Pydantic v2 request/response schemas
│   ├── tests/                   # Pytest test suite
│   ├── requirements.txt         # Python dependencies
│   └── run.py                   # Uvicorn server entrypoint
├── src/                         # React 18 + TypeScript Frontend
│   ├── components/              # Layout, POS, auth guards & shadcn/ui components
│   ├── contexts/                # Auth, Tenant & UI state contexts
│   ├── hooks/                   # Custom React Query data hooks
│   ├── lib/                     # API client, navigation & utilities
│   ├── pages/                   # ERP screens (POS, Dashboard, Audits, Returns, Reports, ...)
│   ├── App.tsx                  # Application router
│   └── main.tsx                 # React entrypoint
├── public/                      # Static assets & Popular Diagnostic branding
├── scripts/                     # Dev lifecycle, backup & deployment helper scripts
├── docker-compose.local-db.yml  # Local PostgreSQL development stack
├── docker-compose.prod.yml      # Production Docker Compose stack
├── vite.config.ts               # Vite configuration & /api proxy
├── package.json                 # Node scripts & frontend dependencies
└── README.md                    # Project documentation
```

---

## Security & Compliance

- **Password Security**: Bcrypt hashing for all stored user credentials.
- **Stateless Authentication**: Signed JWT tokens with role-based endpoint guards.
- **Transactional Integrity**: Atomic database updates across stock batches, POS invoices, returns, and accounting ledgers.
- **Auditability**: User attribution and timestamps (`created_at`, `updated_at`, `approved_by`) on critical inventory and financial operations.

---

## License

Confidential and proprietary. Developed for **Popular Diagnostic Centre Ltd**. All rights reserved.
