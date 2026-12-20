/**
 * Quick probe: login + GET /accounts/summary for default tenant.
 * Usage: node scripts/probe-accounts-summary.mjs
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:13002/api';
const code = process.env.WORKSPACE_CODE || 'DEFAULT-6a92';
const email = process.env.LOGIN_EMAIL || 'admin@mediflow.com';
const password = process.env.LOGIN_PASSWORD || 'admin123';

const from = process.env.FROM || '2026-05-01';
const to = process.env.TO || '2026-05-21';

const loginRes = await fetch(`${BASE}/auth/signin`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password, company_code: code }),
});
const loginJson = await loginRes.json();
if (!loginRes.ok) {
  console.error('Login failed', loginRes.status, loginJson);
  process.exit(1);
}

const token = loginJson.token || loginJson.access_token || loginJson.session?.access_token;
const summaryRes = await fetch(
  `${BASE}/accounts/summary?from_date=${from}&to_date=${to}`,
  { headers: { Authorization: `Bearer ${token}` } }
);
const summary = await summaryRes.json();
console.log('HTTP', summaryRes.status);
console.log(
  JSON.stringify(
    {
      current_balance: summary.current_balance,
      total_income: summary.total_income,
      total_sales_receipts: summary.total_sales_receipts,
      total_customer_payments: summary.total_customer_payments,
      total_customer_cash_received: summary.total_customer_cash_received,
      ledger_income: summary.ledger_income,
      period_cash_from_sales: summary.period_cash_from_sales,
      total_sales: summary.total_sales,
      transaction_count: summary.transaction_count,
      ledger_sync: summary.ledger_sync,
      error: summary.error,
    },
    null,
    2
  )
);
