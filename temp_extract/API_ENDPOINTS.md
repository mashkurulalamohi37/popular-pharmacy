# API Endpoints Reference

Complete list of API endpoints for Stock In/Out, Accounts, and Reports modules.

## Stock Transactions

### List Stock Transactions
```
GET /api/stock-transactions
```
**Response**: `List[StockTransactionResponse]`

### Create Stock Transaction
```
POST /api/stock-transactions
```
**Body**: `StockTransactionCreate`
**Response**: `StockTransactionResponse`

### Delete Stock Transaction
```
DELETE /api/stock-transactions/{transaction_id}
```

## Sales

### List Sales
```
GET /api/sales
```
**Response**: `List[SaleResponse]`

### Create Sale
```
POST /api/sales
```
**Body**: `SaleCreate`
**Response**: `SaleResponse`

### Get Sale Items
```
GET /api/sales/{sale_id}/items
```
**Response**: `List[SaleItemResponse]`

### Create Sale Item
```
POST /api/sales/items
```
**Body**: `SaleItemCreate`
**Response**: `SaleItemResponse`

### Get Next Sale Number
```
GET /api/sales/next-sale-number
```
**Response**: `{"sale_number": "SALE-000001"}`

## Purchase Orders

### List Purchase Orders
```
GET /api/purchase-orders
```
**Query Parameters**:
- `supplier_id` (optional)
- `status` (optional): pending, approved, completed

**Response**: `List[PurchaseOrderResponse]`

### Create Purchase Order
```
POST /api/purchase-orders
```
**Body**: `PurchaseOrderCreate`
**Response**: `PurchaseOrderResponse`

### Get Purchase Order
```
GET /api/purchase-orders/{order_id}
```
**Response**: `PurchaseOrderResponse`

### Update Purchase Order
```
PUT /api/purchase-orders/{order_id}
```
**Body**: `PurchaseOrderUpdate`
**Response**: `PurchaseOrderResponse`

### Approve Purchase Order
```
POST /api/purchase-orders/{order_id}/approve
```
**Response**: `PurchaseOrderResponse`

### Get Pending Purchase Orders
```
GET /api/purchase-orders/pending/{supplier_id}
```
**Response**: `List[PurchaseOrderResponse]`

## Opening Stock

### Create Opening Stock
```
POST /api/opening-stock
```
**Body**: `OpeningStockCreate`
**Response**: `OpeningStockResponse`

### List Opening Stock Orders
```
GET /api/opening-stock
```
**Response**: `List[OpeningStockResponse]`

### Get Opening Stock Order
```
GET /api/opening-stock/{order_id}
```
**Response**: `OpeningStockResponse`

### Update Opening Stock Order
```
PUT /api/opening-stock/{order_id}
```
**Body**: `OpeningStockUpdate`
**Response**: `OpeningStockResponse`

### Approve Opening Stock Order
```
POST /api/opening-stock/{order_id}/approve
```
**Response**: `OpeningStockResponse`

## Stock Adjustments

### Create Stock Adjustment
```
POST /api/stock-adjustments
```
**Body**: `StockAdjustmentCreate`
**Response**: `StockAdjustmentResponse`

### List Stock Adjustments
```
GET /api/stock-adjustments
```
**Response**: `List[StockAdjustmentResponse]`

### Get Stock Adjustment
```
GET /api/stock-adjustments/{order_id}
```
**Response**: `StockAdjustmentResponse`

### Update Stock Adjustment
```
PUT /api/stock-adjustments/{order_id}
```
**Body**: `StockAdjustmentUpdate`
**Response**: `StockAdjustmentResponse`

### Approve Stock Adjustment
```
POST /api/stock-adjustments/{order_id}/approve
```
**Response**: `StockAdjustmentResponse`

## Transfer In/Out

### Create Transfer In
```
POST /api/transfer-in
```
**Body**: `TransferInCreate`
**Response**: `TransferInResponse`

### List Transfer In Orders
```
GET /api/transfer-in
```
**Response**: `List[TransferInResponse]`

### Create Transfer Out
```
POST /api/transfer-out
```
**Body**: `TransferOutCreate`
**Response**: `TransferOutResponse`

### List Transfer Out Orders
```
GET /api/transfer-out
```
**Response**: `List[TransferOutResponse]`

## Miscellaneous Operations

### Create Misc Receive
```
POST /api/misc-receive
```
**Body**: `MiscReceiveCreate`
**Response**: `MiscReceiveResponse`

### Create Misc Issue
```
POST /api/misc-issue
```
**Body**: `MiscIssueCreate`
**Response**: `MiscIssueResponse`

## Sales Returns

### Create Sales Return
```
POST /api/sales-returns
```
**Body**: `SalesReturnCreate`
**Response**: `SalesReturnResponse`

### List Sales Returns
```
GET /api/sales-returns
```
**Response**: `List[SalesReturnResponse]`

### Get Sales Return
```
GET /api/sales-returns/{order_id}
```
**Response**: `SalesReturnResponse`

### Update Sales Return
```
PUT /api/sales-returns/{order_id}
```
**Body**: `SalesReturnUpdate`
**Response**: `SalesReturnResponse`

### Approve Sales Return
```
POST /api/sales-returns/{order_id}/approve
```
**Response**: `SalesReturnResponse`

## Purchase Returns

### Create Purchase Return
```
POST /api/purchase-returns
```
**Body**: `PurchaseReturnCreate`
**Response**: `PurchaseReturnResponse`

### List Purchase Returns
```
GET /api/purchase-returns
```
**Response**: `List[PurchaseReturnResponse]`

## Production Out

### Create Production Out
```
POST /api/production-out
```
**Body**: `ProductionOutCreate`
**Response**: `ProductionOutResponse`

### List Production Out Orders
```
GET /api/production-out
```
**Response**: `List[ProductionOutResponse]`

## Accounts - Customers

### List Customer Accounts
```
GET /api/accounts/customers
```
**Response**: `List[CustomerAccountSummaryResponse]`

### Get Customer Ledger
```
GET /api/accounts/customers/{customer_id}/ledger
```
**Response**: `CustomerLedgerResponse`

### Record Customer Payment
```
POST /api/accounts/customer-payments
```
**Body**: `CustomerPaymentRequest`
**Response**: `CustomerAccountTransactionResponse`

### Get Customer Dues
```
GET /api/accounts/customer-dues
```
**Response**: `List[CustomerDueResponse]`

## Accounts - Suppliers

### List Supplier Accounts
```
GET /api/accounts/suppliers
```
**Response**: `List[SupplierAccountSummaryResponse]`

### Get Supplier Ledger
```
GET /api/accounts/suppliers/{supplier_id}/ledger
```
**Response**: `List[AccountTransactionResponse]`

### Record Supplier Payment
```
POST /api/accounts/supplier-payments
```
**Body**: `SupplierPaymentRequest`
**Response**: `AccountTransactionResponse`

## Accounts - General

### List Account Transactions
```
GET /api/accounts/transactions
```
**Query Parameters**:
- `start_date` (optional)
- `end_date` (optional)
- `transaction_type` (optional)

**Response**: `List[AccountTransactionResponse]`

### Record Payment
```
POST /api/accounts/payments
```
**Body**: `PaymentCreate`
**Response**: `PaymentResponse`

### Record Expense
```
POST /api/accounts/expenses
```
**Body**: `ExpenseCreate`
**Response**: `ExpenseResponse`

### Record Cash Adjustment
```
POST /api/accounts/cash-adjustments
```
**Body**: `CashAdjustmentRequest`
**Response**: `AccountTransactionResponse`

### Get Accounts Summary
```
GET /api/accounts/summary
```
**Response**: `AccountsSummaryResponse`

### Get Profit/Loss Report
```
GET /api/accounts/profit-loss
```
**Query Parameters**:
- `start_date` (optional)
- `end_date` (optional)

**Response**: `ProfitLossResponse`

## Reports

### Sales Report
```
GET /api/reports/sales
```
**Query Parameters**:
- `start_date` (optional)
- `end_date` (optional)

**Response**: `SalesReportResponseModel`

### Dashboard Statistics
```
GET /api/dashboard/stats
```
**Response**: Dashboard statistics object

## Common Request/Response Types

### StockTransactionCreate
```typescript
{
  transaction_type: string;
  product_id: string;
  quantity: number;
  unit_price?: number;
  store_id?: string;
  notes?: string;
}
```

### SaleCreate
```typescript
{
  sale_number?: string;
  customer_id?: string;
  customer_name?: string;
  customer_phone?: string;
  total_amount: number;
  discount?: number;
  tax?: number;
  net_amount: number;
  amount_paid: number;
  amount_due: number;
  payment_method: string;
  store_id?: string;
  items: SaleItemCreate[];
}
```

### PaymentCreate
```typescript
{
  customer_id?: string;
  supplier_id?: string;
  amount: number;
  payment_method: string;
  notes?: string;
  invoice_ids?: string[];
  purchase_order_ids?: string[];
}
```

### ExpenseCreate
```typescript
{
  amount: number;
  category: string;
  description?: string;
  payment_method?: string;
}
```

## Authentication

All endpoints require authentication via Bearer token:
```
Authorization: Bearer <token>
```

## Error Responses

Standard error format:
```json
{
  "detail": "Error message"
}
```

Common status codes:
- `200`: Success
- `201`: Created
- `400`: Bad Request
- `401`: Unauthorized
- `404`: Not Found
- `422`: Validation Error
- `500`: Internal Server Error

