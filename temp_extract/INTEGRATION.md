# Detailed Integration Guide

## Backend API Endpoints Extraction

The `backend/main.py` file contains all endpoints. You need to extract the following sections:

### 1. Database Models (SQLAlchemy Classes)

Extract these classes from `backend/main.py`:
- `StockTransaction`
- `Sale`, `SaleItem`
- `PurchaseOrder`, `PurchaseOrderItem`
- `AccountTransaction`
- `Payment`
- `Expense`
- `OpeningStockOrder`, `OpeningStockItem`
- `StockAdjustmentOrder`, `StockAdjustmentItem`
- `TransferInOrder`, `TransferInItem`
- `TransferOutOrder`, `TransferOutItem`
- `MiscReceiveOrder`, `MiscReceiveItem`
- `MiscIssueOrder`, `MiscIssueItem`
- `ProductionOutOrder`, `ProductionOutItem`
- `SalesReturnOrder`, `SalesReturnItem`
- `PurchaseReturnOrder`, `PurchaseReturnItem`
- `SupplierReturnOrder`, `SupplierReturnItem`

### 2. Pydantic Schemas (Request/Response Models)

Extract these schemas:
- `StockTransactionCreate`, `StockTransactionResponse`
- `SaleCreate`, `SaleResponse`, `SaleItemCreate`, `SaleItemResponse`
- `PurchaseOrderCreate`, `PurchaseOrderResponse`
- `PaymentCreate`, `PaymentResponse`
- `AccountTransactionResponse`
- `ExpenseCreate`, `ExpenseResponse`
- `CustomerAccountSummaryResponse`
- `SupplierAccountSummaryResponse`
- `ProfitLossResponse`
- `AccountsSummaryResponse`

### 3. API Endpoints

Extract these endpoint functions:

#### Stock Transactions
```python
@app.get("/api/stock-transactions")
@app.post("/api/stock-transactions")
@app.delete("/api/stock-transactions/{transaction_id}")
```

#### Sales
```python
@app.get("/api/sales")
@app.post("/api/sales")
@app.get("/api/sales/{sale_id}/items")
@app.post("/api/sales/items")
@app.get("/api/sales/next-sale-number")
```

#### Purchase Orders
```python
@app.get("/api/purchase-orders")
@app.post("/api/purchase-orders")
@app.put("/api/purchase-orders/{order_id}")
@app.get("/api/purchase-orders/{order_id}")
@app.post("/api/purchase-orders/{order_id}/approve")
```

#### Accounts
```python
@app.get("/api/accounts/customers")
@app.get("/api/accounts/customers/{customer_id}/ledger")
@app.post("/api/accounts/customer-payments")
@app.get("/api/accounts/suppliers")
@app.get("/api/accounts/suppliers/{supplier_id}/ledger")
@app.post("/api/accounts/supplier-payments")
@app.get("/api/accounts/transactions")
@app.post("/api/accounts/payments")
@app.post("/api/accounts/expenses")
@app.post("/api/accounts/cash-adjustments")
@app.get("/api/accounts/profit-loss")
@app.get("/api/accounts/summary")
@app.get("/api/accounts/customer-dues")
```

#### Reports
```python
@app.get("/api/reports/sales")
@app.get("/api/dashboard/stats")
```

### 4. Helper Functions

Extract these utility functions:
- `allocate_payment_to_invoices()`
- `allocate_payment_to_purchase_orders()`
- `update_stock_quantity()`
- `generate_numeric_id()`
- `calculate_profit_loss()`

## Frontend API Client Methods

Extract these methods from `frontend/integrations/api-client.ts`:

### Stock Transactions
- `getStockTransactions()`
- `createStockTransaction()`
- `deleteStockTransaction()`

### Sales
- `getSales()`
- `createSale()`
- `getSaleItems()`
- `createSaleItem()`
- `getNextSaleNumber()`

### Purchase Orders
- `getPurchaseOrders()`
- `createPurchaseOrder()`
- `updatePurchaseOrder()`
- `getPurchaseOrder()`
- `approvePurchaseOrder()`
- `getPendingPurchaseOrders()`

### Accounts
- `getCustomerAccounts()`
- `getCustomerLedger()`
- `recordCustomerPayment()`
- `getSupplierAccounts()`
- `getSupplierLedger()`
- `recordSupplierPayment()`
- `getAccountTransactions()`
- `recordPayment()`
- `recordExpense()`
- `recordCashAdjustment()`
- `getProfitLoss()`
- `getAccountsSummary()`
- `getCustomerDues()`

### Reports
- `getSalesReport()`
- `getDashboardStats()`

## Database Schema Requirements

### Core Tables

#### products
```sql
CREATE TABLE products (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    sku VARCHAR(100),
    stock_quantity FLOAT DEFAULT 0,
    purchase_price FLOAT,
    selling_price FLOAT,
    -- other fields
);
```

#### suppliers
```sql
CREATE TABLE suppliers (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    -- other fields
);
```

#### customers
```sql
CREATE TABLE customers (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    balance FLOAT DEFAULT 0,
    -- other fields
);
```

#### companies (stores)
```sql
CREATE TABLE companies (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    -- other fields
);
```

#### stock_transactions
```sql
CREATE TABLE stock_transactions (
    id VARCHAR(64) PRIMARY KEY,
    transaction_type VARCHAR(50) NOT NULL,
    product_id VARCHAR(64),
    quantity FLOAT NOT NULL,
    store_id VARCHAR(64),
    created_by VARCHAR(64),
    created_at TIMESTAMP,
    -- other fields
);
```

#### sales
```sql
CREATE TABLE sales (
    id VARCHAR(64) PRIMARY KEY,
    sale_number VARCHAR(64),
    customer_id VARCHAR(64),
    total_amount FLOAT,
    amount_paid FLOAT DEFAULT 0,
    amount_due FLOAT DEFAULT 0,
    store_id VARCHAR(64),
    created_at TIMESTAMP,
    -- other fields
);
```

#### sale_items
```sql
CREATE TABLE sale_items (
    id VARCHAR(64) PRIMARY KEY,
    sale_id VARCHAR(64),
    product_id VARCHAR(64),
    quantity FLOAT,
    unit_price FLOAT,
    total_price FLOAT,
    -- other fields
);
```

#### purchase_orders
```sql
CREATE TABLE purchase_orders (
    id VARCHAR(64) PRIMARY KEY,
    po_number VARCHAR(64),
    supplier_id VARCHAR(64),
    total_amount FLOAT,
    amount_paid FLOAT DEFAULT 0,
    amount_due FLOAT DEFAULT 0,
    status VARCHAR(50),
    created_at TIMESTAMP,
    -- other fields
);
```

#### accounts_transactions
```sql
CREATE TABLE accounts_transactions (
    id VARCHAR(64) PRIMARY KEY,
    transaction_type VARCHAR(50),
    amount FLOAT NOT NULL,
    description TEXT,
    customer_id VARCHAR(64),
    supplier_id VARCHAR(64),
    created_at TIMESTAMP,
    -- other fields
);
```

#### payments
```sql
CREATE TABLE payments (
    id VARCHAR(64) PRIMARY KEY,
    customer_id VARCHAR(64),
    supplier_id VARCHAR(64),
    amount FLOAT NOT NULL,
    payment_method VARCHAR(50),
    invoice_ids TEXT, -- JSON array
    purchase_order_ids TEXT, -- JSON array
    created_at TIMESTAMP,
    -- other fields
);
```

#### expenses
```sql
CREATE TABLE expenses (
    id VARCHAR(64) PRIMARY KEY,
    amount FLOAT NOT NULL,
    category VARCHAR(100),
    description TEXT,
    created_at TIMESTAMP,
    -- other fields
);
```

## Environment Variables

Add these to your backend `.env`:
```env
DATABASE_URL=postgresql://user:password@localhost/dbname
SECRET_KEY=your-secret-key-here
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:8080
```

## Frontend Environment Variables

Add to your frontend `.env`:
```env
VITE_API_BASE_URL=http://localhost:9000/api
```

## Testing Checklist

After integration, test:

- [ ] Stock transactions create/delete
- [ ] Sales creation and listing
- [ ] Purchase order creation and approval
- [ ] Customer payment recording
- [ ] Supplier payment recording
- [ ] Expense recording
- [ ] Reports generation
- [ ] Stock quantity updates correctly
- [ ] Payment allocation works
- [ ] Ledger calculations are correct

## Common Issues

1. **CORS Errors**: Add your frontend URL to `ALLOWED_ORIGINS`
2. **Database Connection**: Verify `DATABASE_URL` is correct
3. **Import Paths**: Update all import paths to match your project structure
4. **Type Errors**: Ensure all TypeScript types are properly imported
5. **Missing Dependencies**: Install all required npm and pip packages

