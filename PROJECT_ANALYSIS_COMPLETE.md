# Mediflow Pro - Complete Project Analysis

## 📋 Technical Stack

### Frontend Technologies

#### Primary Frontend (React/TypeScript)
- **Framework**: React 18.3.1
- **Language**: TypeScript 5.8.3
- **Build Tool**: Vite 5.4.19
- **Routing**: React Router DOM 6.30.1
- **State Management**: 
  - TanStack React Query 5.83.0 (Server state)
  - React Context API (Auth state)
- **UI Component Library**: 
  - Radix UI (Headless components)
  - Shadcn UI (Component system)
  - Tailwind CSS 3.4.17 (Styling)
- **Form Management**: React Hook Form 7.61.1 + Zod 3.25.76
- **Icons**: Lucide React 0.462.0
- **Charts**: Recharts 2.15.4
- **PDF**: PDF.js 5.4.449
- **QR Code**: html5-qrcode 2.3.8
- **Excel**: xlsx 0.18.5
- **Notifications**: Sonner 1.7.4

#### Secondary Frontend (Vue.js)
- **Framework**: Vue.js 3.4.0
- **Language**: TypeScript 5.2.0
- **Build Tool**: Vite 5.0.0
- **UI Framework**: Quasar Framework 2.14.0
- **Routing**: Vue Router 4.2.5
- **State Management**: Pinia 2.1.7
- **HTTP Client**: Axios 1.6.2
- **Utilities**: 
  - VueUse 10.7.0
  - Lodash ES 4.17.21
  - date-fns 2.30.0

### Backend Technologies

#### Primary Backend (FastAPI/Python)
- **Framework**: FastAPI 0.104.1
- **Language**: Python 3.11+
- **ASGI Server**: Uvicorn 0.24.0 (with standard extras)
- **ORM**: SQLAlchemy 2.0.23
- **Database Driver**: psycopg2-binary 2.9.9
- **Migrations**: Alembic 1.12.1
- **Validation**: Pydantic 2.5.0
- **Authentication**: 
  - python-jose[cryptography] 3.3.0 (JWT)
  - passlib[bcrypt] 1.7.4 (Password hashing)
- **Environment**: python-dotenv 1.0.0
- **Testing**: 
  - pytest 7.4.3
  - pytest-cov 4.1.0
  - pytest-asyncio 0.21.1

#### Secondary Backend (Express.js/TypeScript)
- **Framework**: Express.js 4.18.2
- **Language**: TypeScript 5.9.3
- **Runtime**: Node.js (ES Modules)
- **Database Driver**: pg 8.11.3 (PostgreSQL)
- **Authentication**: jsonwebtoken 9.0.2
- **Password Hashing**: bcryptjs 2.4.3
- **CORS**: cors 2.8.5
- **Rate Limiting**: express-rate-limit 7.1.5
- **Environment**: dotenv 16.3.1
- **OCR**: tesseract.js 7.0.0
- **UUID**: uuid 13.0.0

### Database & Storage

- **Primary Database**: PostgreSQL 15 (Alpine)
- **Cache**: Redis 7 (Alpine)
- **Object Storage**: MinIO (Latest)
- **Database Client**: ioredis 5.3.2 (Node.js)

### Infrastructure & DevOps

- **Containerization**: Docker & Docker Compose
- **Web Server**: Nginx (for production frontend)
- **Monitoring**: 
  - Prometheus (Metrics)
  - Grafana (Visualization)
- **Development Tools**:
  - ESLint 9.32.0
  - TypeScript ESLint 8.38.0
  - PostCSS 8.5.6
  - Autoprefixer 10.4.21

### Additional Libraries & Tools

- **Date Handling**: date-fns 3.6.0 (React), date-fns 2.30.0 (Vue)
- **Image Processing**: Pillow 10.1.0 (Python), pytesseract 0.3.10 (OCR)
- **HTTP Client**: httpx 0.25.2 (Python)
- **Email Validation**: email-validator 2.1.0

---

## 📑 Complete Menu List

### Main Navigation Menu

#### 1. Dashboard
- **Route**: `/`
- **Icon**: LayoutDashboard
- **Access**: All authenticated users
- **Description**: Main dashboard with statistics and quick actions

#### 2. Point of Sale (POS)
- **Route**: `/pos`
- **Icon**: ShoppingCart
- **Access**: cashier, pharmacist, admin
- **Description**: Sales transaction interface

#### 3. Sales History
- **Route**: `/sales-history`
- **Icon**: History
- **Access**: cashier, pharmacist, admin
- **Description**: View past sales transactions

#### 4. Inventory
- **Route**: `/inventory`
- **Icon**: Package
- **Access**: pharmacist, admin
- **Description**: Inventory management overview

#### 5. Opening Stock Management
- **Opening Stock Entry**
  - **Route**: `/opening-stock/entry`
  - **Icon**: ClipboardCheck
  - **Access**: pharmacist, admin
- **Opening Stock List**
  - **Route**: `/opening-stock/list`
  - **Icon**: ClipboardList
  - **Access**: pharmacist, admin
- **Opening Stock Approve**
  - **Route**: `/opening-stock/approve`
  - **Icon**: ClipboardCheck
  - **Access**: admin
- **Opening Stock Print**
  - **Route**: `/opening-stock/print/:id`
  - **Access**: pharmacist, admin
- **Opening Stock List Print**
  - **Route**: `/opening-stock/list/print`
  - **Access**: pharmacist, admin

#### 6. Stock Adjustment
- **Adjust Stock Entry**
  - **Route**: `/adjustment/entry`
  - **Icon**: ClipboardCheck
  - **Access**: pharmacist, admin
- **Adjust Stock List**
  - **Route**: `/adjustment/list`
  - **Icon**: ClipboardList
  - **Access**: pharmacist, admin
- **Adjust Stock Approve**
  - **Route**: `/adjustment/approve`
  - **Icon**: ClipboardCheck
  - **Access**: admin
- **Adjustment Print**
  - **Route**: `/adjustment/print/:id`
  - **Access**: pharmacist, admin
- **Adjustment List Print**
  - **Route**: `/adjustment/list/print`
  - **Access**: pharmacist, admin

#### 7. Stock Reports
- **Item Stock Report**
  - **Route**: `/item-stock-report`
  - **Icon**: BarChart3
  - **Access**: pharmacist, admin
  - **Print**: `/item-stock-report/print`
- **Batch Stock Report**
  - **Route**: `/batch-stock-report`
  - **Icon**: BarChart3
  - **Access**: pharmacist, admin

#### 8. Requisition Management
- **Requisition Entry**
  - **Route**: `/requisition-entry`
  - **Icon**: FileCheck
  - **Access**: pharmacist, admin
  - **Edit**: `/requisitions/:id/edit`
- **Requisition List**
  - **Route**: `/requisition-list`
  - **Icon**: List
  - **Access**: pharmacist, admin
- **Requisition Print**
  - **Route**: `/requisitions/:id/print`
  - **Access**: pharmacist, admin

#### 9. Prescriptions
- **Route**: `/prescriptions`
- **Icon**: FileText
- **Access**: pharmacist, admin
- **Description**: Prescription management and fulfillment

#### 10. Patients
- **Route**: `/patients`
- **Icon**: Users
- **Access**: pharmacist, admin
- **Description**: Patient management

#### 11. Reports
- **Route**: `/reports`
- **Icon**: BarChart3
- **Access**: admin
- **Description**: System-wide reports and analytics

#### 12. Accounts Module (Collapsible)
- **Dashboard**
  - **Route**: `/accounts`
  - **Icon**: LayoutDashboard
  - **Access**: admin
- **Customer Dues**
  - **Route**: `/accounts/customer-dues`
  - **Icon**: Users
  - **Access**: admin
- **Record Payment**
  - **Route**: `/accounts/record-payment`
  - **Icon**: DollarSign
  - **Access**: admin
- **Transactions**
  - **Route**: `/accounts/transactions`
  - **Icon**: FileText
  - **Access**: admin
- **Expenses**
  - **Route**: `/accounts/expenses`
  - **Icon**: ShoppingCart
  - **Access**: admin
- **Profit & Loss**
  - **Route**: `/accounts/profit-loss`
  - **Icon**: BarChart3
  - **Access**: admin
- **Cash Adjustment**
  - **Route**: `/accounts/cash-adjustment`
  - **Icon**: Wallet
  - **Access**: admin

#### 13. Stock Operations (Collapsible)
- **Receive Entry (GRN)**
  - **Route**: `/receive-entry`
  - **Icon**: Truck
  - **Access**: pharmacist, admin
- **Receive List (GRN)**
  - **Route**: `/receive-list`
  - **Icon**: List
  - **Access**: pharmacist, admin
  - **Print**: `/receive-list/print`
- **Supplier Return Entry**
  - **Route**: `/supplier-return-entry`
  - **Icon**: Receipt
  - **Access**: pharmacist, admin
- **Transfer In**
  - **Route**: `/stock/transfer-ins`
  - **Icon**: ArrowRightLeft
  - **Access**: pharmacist, admin
- **Transfer In List**
  - **Route**: `/stock/transfer-ins/list`
  - **Icon**: List
  - **Access**: pharmacist, admin
  - **Print**: `/stock/transfer-ins/list/print`
- **Transfer Out**
  - **Route**: `/stock/transfer-outs`
  - **Icon**: ArrowRightLeft
  - **Access**: pharmacist, admin
- **Transfer Out List**
  - **Route**: `/stock/transfer-outs/list`
  - **Icon**: List
  - **Access**: pharmacist, admin
  - **Print**: `/stock/transfer-outs/list/print`
- **Misc Receive**
  - **Route**: `/stock/misc-receives`
  - **Icon**: Package
  - **Access**: pharmacist, admin
- **Misc Receive List**
  - **Route**: `/stock/misc-receives/list`
  - **Icon**: List
  - **Access**: pharmacist, admin
  - **Print**: `/stock/misc-receives/list/print`
- **Misc Issue**
  - **Route**: `/stock/misc-issues`
  - **Icon**: Package2
  - **Access**: pharmacist, admin
- **Misc Issue List**
  - **Route**: `/stock/misc-issues/list`
  - **Icon**: List
  - **Access**: pharmacist, admin
  - **Print**: `/stock/misc-issues/list/print`
- **Production Out**
  - **Route**: `/stock/production-outs`
  - **Icon**: Factory
  - **Access**: pharmacist, admin
- **Production Out List**
  - **Route**: `/stock/production-outs/list`
  - **Icon**: List
  - **Access**: pharmacist, admin
  - **Print**: `/stock/production-outs/list/print`
- **Sales Return**
  - **Route**: `/stock/sales-returns`
  - **Icon**: RotateCcw
  - **Access**: pharmacist, admin
- **Sales Return List**
  - **Route**: `/stock/sales-returns/list`
  - **Icon**: List
  - **Access**: pharmacist, admin
  - **Print**: `/stock/sales-returns/list/print`
- **Purchase Return**
  - **Route**: `/stock/purchase-returns`
  - **Icon**: Undo2
  - **Access**: admin
- **Purchase Return List**
  - **Route**: `/stock/purchase-returns/list`
  - **Icon**: List
  - **Access**: admin
  - **Print**: `/stock/purchase-returns/list/print`

### System Menu (Secondary Navigation)

#### 1. Customer Reminders
- **Route**: `/customer-reminders`
- **Icon**: Bell
- **Access**: admin
- **Description**: Customer reminder management

#### 2. Stock Alerts
- **Route**: `/alerts`
- **Icon**: Bell
- **Badge**: 5 (dynamic)
- **Access**: pharmacist, admin
- **Description**: Low stock and expiry alerts

#### 3. Audit Logs
- **Route**: `/audit`
- **Icon**: FileText
- **Access**: admin
- **Description**: System audit trail

#### 4. Master Data (Collapsible)
- **Store Setup**
  - **Route**: `/master-data/stores`
  - **Icon**: Store
  - **Access**: admin
- **Customer Setup**
  - **Route**: `/master-data/customers`
  - **Icon**: Users
  - **Access**: admin
- **Supplier Setup**
  - **Route**: `/master-data/suppliers`
  - **Icon**: Factory
  - **Access**: admin
- **Medicine Item Setup**
  - **Route**: `/master-data/medicine-items`
  - **Icon**: Pill
  - **Access**: admin
- **Dosage Form Setup**
  - **Route**: `/master-data/dosage-forms`
  - **Icon**: Pill
  - **Access**: admin
- **UOM Setup**
  - **Route**: `/master-data/uom`
  - **Icon**: Ruler
  - **Access**: admin

#### 5. User Management
- **Route**: `/users`
- **Icon**: UserCog
- **Access**: admin
- **Description**: User account management

#### 6. Settings
- **Route**: `/settings`
- **Icon**: Settings
- **Access**: admin
- **Description**: System configuration

---

## 🔐 Role-Based Access Control (RBAC)

### User Roles

1. **Admin**
   - Full system access
   - All menu items visible
   - Can manage users, settings, and master data

2. **Pharmacist**
   - Access to POS, sales, inventory, stock operations
   - Can manage prescriptions and patients
   - Cannot access admin-only features

3. **Cashier**
   - Limited access to POS and sales history
   - Cannot access inventory or stock management

---

## 🏗️ Project Architecture

### Frontend Structure
```
src/
├── components/        # Reusable React components
│   ├── layout/       # Layout components (Sidebar, MainLayout)
│   ├── ui/          # UI primitives (Shadcn components)
│   ├── dashboard/   # Dashboard widgets
│   └── auth/        # Authentication components
├── pages/           # Page components (routes)
├── contexts/        # React contexts (AuthContext)
├── hooks/           # Custom React hooks
├── lib/             # Utility functions
└── integrations/    # External integrations
```

### Backend Structure (FastAPI)
```
backend-api/
├── app/
│   ├── api/v1/      # API route handlers
│   ├── models/      # SQLAlchemy models
│   ├── schemas/     # Pydantic schemas
│   ├── core/        # Core configuration
│   └── services/    # Business logic
```

### Backend Structure (Express)
```
server/
├── routes/          # Express route handlers
├── lib/             # Utility libraries
├── config/          # Configuration files
├── middleware/      # Express middleware
└── migrations/      # Database migrations (SQL)
```

---

## 🌐 API Endpoints Structure

### FastAPI Backend (`/api/v1/`)
- `/api/v1/auth` - Authentication
- `/api/v1/sales` - Sales operations
- `/api/v1/inventory` - Inventory management
- `/api/v1/customers` - Customer management
- `/api/v1/purchasing` - Purchase operations
- `/api/v1/patients` - Patient management
- `/api/v1/prescriptions` - Prescription management
- `/api/v1/stock` - Stock operations
- `/api/v1/users` - User management
- `/api/v1/accounts` - Accounting operations

### Express Backend (`/api/`)
- `/api/auth` - Authentication
- `/api/inventory` - Inventory operations
- `/api/sales` - Sales operations
- `/api/customers` - Customer management
- `/api/purchasing` - Purchase operations
- `/api/stock` - Stock operations
- `/api/users` - User management
- `/api/profiles` - User profiles (alias)
- `/api/requisitions` - Requisition management
- `/api/accounts` - Accounting operations
- `/api/prescriptions` - Prescription management
- `/api/patients` - Patient management
- `/api/reminders` - Reminder management

---

## 🐳 Docker Services

1. **PostgreSQL** (port 5432)
   - Database: mediflow
   - Health checks enabled

2. **Redis** (port 6379)
   - Caching and session storage
   - Health checks enabled

3. **MinIO** (ports 9000, 9001)
   - Object storage for files
   - Console on port 9001

4. **FastAPI Backend** (port 3001)
   - Main API server
   - Auto-reload in development

5. **Vue Frontend** (port 80)
   - Production frontend
   - Served via Nginx

---

## 📊 Summary Statistics

- **Total Menu Items**: 50+ pages/routes
- **Frontend Technologies**: 2 (React + Vue)
- **Backend Technologies**: 2 (FastAPI + Express)
- **Database**: PostgreSQL 15
- **Cache**: Redis 7
- **Storage**: MinIO
- **User Roles**: 3 (Admin, Pharmacist, Cashier)
- **API Endpoints**: 10+ route groups

---

## 🔄 Development Ports

- **React Frontend**: 5173 (development)
- **Vue Frontend**: 80 (production via Docker)
- **FastAPI Backend**: 3001
- **Express Backend**: 3001
- **PostgreSQL**: 5432
- **Redis**: 6379
- **MinIO**: 9000 (API), 9001 (Console)

---

*Last Updated: Based on current codebase analysis*


