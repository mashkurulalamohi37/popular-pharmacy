# Stock In/Out, Accounts, and Reports Module Export

This package contains the complete Stock In/Out, Accounts, and Reports modules from the Sarkar Pharmacy project, ready to be integrated into another project.

## 📦 Package Contents

### Frontend (`frontend/`)
- **Pages**: All stock in/out, accounts, and reports pages
- **Components**: Reusable components for stock transactions and payments
- **API Client**: API client methods for all module endpoints

### Backend (`backend/`)
- **main.py**: Complete FastAPI backend with all endpoints for:
  - Stock transactions (purchases, sales, returns, adjustments)
  - Accounts (customer dues, supplier payments, expenses)
  - Reports (sales, inventory, profit/loss)

### Database (`database/`)
- **Migrations**: SQL migration files for creating required database tables

## 📋 Module Features

### Stock In/Out Module
- **Purchase Management**: Create, list, and manage purchase orders
- **Sales Management**: POS system, sales orders, sales returns
- **Opening Stock**: Initial stock entry and management
- **Transfer Management**: Stock transfers between locations
- **Miscellaneous**: Misc receive and issue operations
- **Stock Adjustments**: Stock write-on and write-off
- **Production Out**: Production consumption tracking
- **Supplier Returns**: Return items to suppliers

### Accounts Module
- **Customer Dues**: Track and manage customer outstanding payments
- **Supplier Payments**: Record and track supplier payments
- **Payment Tracking**: Complete payment history and tracking
- **Expenses**: Record and categorize business expenses
- **Cash Adjustments**: Cash balance adjustments
- **Profit & Loss**: Financial reports and analysis
- **Account Transactions**: Complete transaction ledger

### Reports Module
- **Sales Reports**: Sales by date, customer, product
- **Inventory Reports**: Stock levels, movements, low stock alerts
- **Financial Reports**: Profit/loss, revenue analysis
- **Export**: PDF export functionality

## 🔧 Integration Guide

### Prerequisites
- React/TypeScript frontend project
- FastAPI/Python backend project
- PostgreSQL or SQLite database
- Required npm packages (see `INTEGRATION.md`)

### Step 1: Database Setup

1. Run the database migrations from `database/migrations/`:
   ```sql
   -- Run create_accounts_tables.sql
   -- Run add_store_id_to_transactions.sql (if needed)
   ```

2. Ensure your database has these core tables:
   - `products`
   - `suppliers`
   - `customers`
   - `companies` (stores)
   - `stock_transactions`
   - `sales`
   - `sale_items`
   - `purchase_orders`
   - `accounts_transactions`
   - `payments`
   - `expenses`

### Step 2: Backend Integration

1. Copy relevant API endpoints from `backend/main.py` to your backend:
   - Stock transaction endpoints (`/api/stock-transactions`)
   - Sales endpoints (`/api/sales`)
   - Purchase endpoints (`/api/purchase-orders`)
   - Accounts endpoints (`/api/accounts/*`)
   - Reports endpoints (`/api/reports/*`)

2. Copy database models (SQLAlchemy classes) from `backend/main.py`:
   - `StockTransaction`
   - `Sale`, `SaleItem`
   - `PurchaseOrder`, `PurchaseOrderItem`
   - `AccountTransaction`
   - `Payment`
   - `Expense`

3. Ensure your backend has these dependencies:
   ```python
   fastapi
   sqlalchemy
   pydantic
   python-dateutil
   ```

### Step 3: Frontend Integration

1. Copy pages from `frontend/pages/` to your `src/pages/` directory

2. Copy components from `frontend/components/` to your `src/components/` directory

3. Integrate API client methods from `frontend/integrations/api-client.ts`:
   - Add required methods to your existing API client
   - Update import paths as needed

4. Add routes to your router:
   ```typescript
   // Stock In/Out routes
   <Route path="/purchases" element={<PurchasePage />} />
   <Route path="/sales" element={<SalesPage />} />
   // ... etc
   
   // Accounts routes
   <Route path="/accounts" element={<AccountsDashboard />} />
   // ... etc
   
   // Reports routes
   <Route path="/reports" element={<Reports />} />
   ```

### Step 4: Dependencies

Install required npm packages:
```bash
npm install date-fns jspdf jspdf-autotable sonner react-query react-hook-form zod
```

Install required Python packages:
```bash
pip install fastapi sqlalchemy pydantic python-dateutil
```

## 📁 File Structure

```
export-modules/
├── frontend/
│   ├── pages/
│   │   ├── Purchase*.tsx
│   │   ├── Sales*.tsx
│   │   ├── OpeningStock*.tsx
│   │   ├── Transfer*.tsx
│   │   ├── Misc*.tsx
│   │   ├── StockAdjustment*.tsx
│   │   ├── Accounts*.tsx
│   │   └── Reports.tsx
│   ├── components/
│   │   ├── inventory/
│   │   │   └── StockTransactionDialog.tsx
│   │   └── accounts/
│   │       └── PaymentForm.tsx
│   └── integrations/
│       └── api-client.ts
├── backend/
│   └── main.py (extract relevant endpoints)
├── database/
│   └── migrations/
│       ├── create_accounts_tables.sql
│       └── add_store_id_to_transactions.sql
└── README.md (this file)
```

## 🔌 API Endpoints Reference

### Stock Transactions
- `GET /api/stock-transactions` - List all stock transactions
- `POST /api/stock-transactions` - Create stock transaction
- `DELETE /api/stock-transactions/{id}` - Delete transaction

### Sales
- `GET /api/sales` - List all sales
- `POST /api/sales` - Create sale
- `GET /api/sales/{id}/items` - Get sale items
- `POST /api/sales/items` - Add sale item

### Purchase Orders
- `GET /api/purchase-orders` - List purchase orders
- `POST /api/purchase-orders` - Create purchase order
- `PUT /api/purchase-orders/{id}` - Update purchase order

### Accounts
- `GET /api/accounts/customers` - List customer accounts
- `GET /api/accounts/customers/{id}/ledger` - Customer ledger
- `POST /api/accounts/customer-payments` - Record customer payment
- `GET /api/accounts/suppliers` - List supplier accounts
- `POST /api/accounts/supplier-payments` - Record supplier payment
- `GET /api/accounts/transactions` - List all transactions
- `POST /api/accounts/expenses` - Record expense
- `GET /api/accounts/profit-loss` - Profit/loss report

### Reports
- `GET /api/reports/sales` - Sales report
- `GET /api/dashboard/stats` - Dashboard statistics

## 📝 Notes

1. **Authentication**: These modules assume you have an authentication system in place. Update API client to include auth tokens.

2. **Store/Location**: The modules support multi-store operations. Ensure your database has a `companies` or `stores` table.

3. **User Management**: Stock transactions track `created_by` and `approved_by` user IDs. Ensure your user system is compatible.

4. **Product Management**: Modules require a products table with fields: `id`, `name`, `sku`, `stock_quantity`, `purchase_price`, `selling_price`.

5. **Customization**: You may need to adjust:
   - Import paths
   - API base URLs
   - Database field names
   - UI styling to match your design system

## 🐛 Troubleshooting

- **Import Errors**: Update import paths to match your project structure
- **API Errors**: Ensure backend endpoints match frontend API client calls
- **Database Errors**: Run migrations and verify table structures match
- **Type Errors**: Install required TypeScript types for dependencies

## 📞 Support

For integration help, refer to the original project documentation or contact the development team.

---

**Export Date**: $(Get-Date -Format "yyyy-MM-dd")
**Source Project**: Sarkar Pharmacy
**Version**: 1.0.0

