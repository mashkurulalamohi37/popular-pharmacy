# Sarkar Pharmacy — Accounts module (portable bundle)

This ZIP contains everything needed to port the **Accounts** area into another **React + FastAPI** app.

## Contents

| Path | Purpose |
|------|---------|
| `frontend/src/pages/Accounts*.tsx` | All accounts screens |
| `frontend/src/pages/SupplierAccountManagementPage.tsx` | Supplier dues |
| `frontend/src/components/accounts/PaymentForm.tsx` | Shared payment form |
| `frontend/src/utils/dateTimeDisplay.ts` | Date formatting used by several pages |
| `frontend/src/integrations/api-client_FULL_REFERENCE.ts` | Full API client from this repo — search for `// Accounts Module` and `/accounts/` to copy the types and `apiClient.*` assignments into **your** client |
| `backend/sarkar_pharmacy_backend_main_REFERENCE.py` | Full FastAPI `main.py` — search for `/api/accounts` and merge routes, SQLAlchemy models, Pydantic schemas, and helper functions into **your** backend (do not drop this file in wholesale unless you intend to replace the whole server) |
| `database/migrations/*.sql` | Accounts-related SQL (adjust FKs/table names for your DB) |
| `snippets/` | Copy-paste for React Router + nav |

## React integration (short)

1. Copy `frontend/src/pages`, `frontend/src/components/accounts`, and `frontend/src/utils` into your project (keep the same paths or update imports).
2. Your app must provide the same UI primitives (`@/components/ui/*`), **TanStack Query**, **React Router**, **lucide-react**, **date-fns**, and `@/integrations/api/client` with `apiClient` exposing at least:
   - All **accounts** methods from the reference file (`getAccountsSummary`, `getAccountTransactions`, `recordPayment`, etc.)
   - **Non-accounts** methods used by these pages: `getCustomers`, `getSuppliers`, `getSales`, `getPurchaseOrders` (required for **Payment Tracking**).
3. Add routes and nav from `snippets/`.
4. Wrap accounts routes with your **admin** (or equivalent) guard, matching this project’s `AdminRoute`.
5. **Profit & loss from dashboard:** `AccountsDashboard` navigates to `/accounts/profit-loss`. Either add a route for `AccountsProfitLossPage` at that path or change the link to match your app (e.g. `/reports/profit-loss`).

## FastAPI integration (short)

1. Run or adapt `database/migrations/create_accounts_tables.sql` on your database.
2. In your backend, merge from `sarkar_pharmacy_backend_main_REFERENCE.py`:
   - SQLAlchemy models: `CustomerAccount`, `CustomerAccountTransaction`, `SupplierAccount`, `SupplierAccountTransaction`, `InitialCapital`, `AccountTransaction`, `Payment`, `InvoicePaymentAllocation`
   - Pydantic models under “Accounts Module” / account summaries (search `CustomerAccountSummaryResponse`, `PaymentCreate`, etc.)
   - All `@app.*("/api/accounts/` route handlers and any **functions they call** (e.g. payment allocation helpers — search names from the route bodies).

## Zip location

After packaging, the archive is at the repo root: `sarkar-pharmacy-accounts-portable.zip`.
