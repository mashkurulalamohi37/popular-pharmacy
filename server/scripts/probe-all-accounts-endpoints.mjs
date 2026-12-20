/**
 * Smoke-test all pharmacy accounts API routes (tenant-scoped).
 * Usage: node scripts/probe-all-accounts-endpoints.mjs
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:13002/api';
const code = process.env.WORKSPACE_CODE || 'DEFAULT-6a92';
const email = process.env.LOGIN_EMAIL || 'admin@mediflow.com';
const password = process.env.LOGIN_PASSWORD || 'admin123';

async function login() {
  const res = await fetch(`${BASE}/auth/signin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, company_code: code }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Login ${res.status}: ${JSON.stringify(json)}`);
  const token = json.token || json.access_token || json.session?.access_token;
  return { token, headers: { Authorization: `Bearer ${token}` } };
}

async function probe(name, path, headers, expectArray = false) {
  try {
    const res = await fetch(`${BASE}${path}`, { headers });
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = text.slice(0, 120);
    }
    const ok = res.ok;
    const shape =
      expectArray && ok
        ? Array.isArray(body)
          ? `array[${body.length}]`
          : `NOT_ARRAY:${typeof body}`
        : ok
          ? typeof body === 'object'
            ? 'object'
            : typeof body
          : body?.error || res.status;
    console.log(ok ? '✓' : '✗', name, '→', shape);
    if (!ok) console.log('   ', body?.error || body);
    return ok;
  } catch (e) {
    console.log('✗', name, '→', e.message);
    return false;
  }
}

const { headers } = await login();
const from = '2026-05-01';
const to = '2026-05-21';

const tests = [
  ['Summary', `/accounts/summary?from_date=${from}&to_date=${to}`],
  ['Transactions', `/accounts/transactions?from_date=${from}&to_date=${to}&limit=5`],
  ['Customer dues', '/accounts/customer-dues', true],
  ['Customers (accounts)', '/accounts/customers', true],
  ['Customer advance summary', '/accounts/customer-advance-summary', true],
  ['Suppliers (accounts)', '/accounts/suppliers', true],
  ['Profit & loss', `/accounts/profit-loss?from_date=${from}&to_date=${to}`],
];

let passed = 0;
for (const [name, path, arr] of tests) {
  if (await probe(name, path, headers, arr)) passed++;
}

const duesRes = await fetch(`${BASE}/accounts/customer-dues`, { headers });
const dues = duesRes.ok ? await duesRes.json() : [];
const customerId = Array.isArray(dues) && dues[0]?.customer_id;
if (customerId) {
  if (await probe('Customer ledger', `/accounts/customers/${customerId}/ledger`, headers))
    passed++;
  if (
    await probe(
      'Outstanding sales due',
      `/accounts/customers/${customerId}/outstanding-sales-due`,
      headers
    )
  )
    passed++;
  if (
    await probe(
      'Advance balance',
      `/accounts/customers/${customerId}/advance-balance`,
      headers
    )
  )
    passed++;
  if (
    await probe(
      'Advance history',
      `/accounts/customers/${customerId}/advance-history`,
      headers
    )
  )
    passed++;
}

const supRes = await fetch(`${BASE}/accounts/suppliers`, { headers });
const suppliers = supRes.ok ? await supRes.json() : [];
const supplierId = Array.isArray(suppliers) && suppliers[0]?.supplier_id;
if (supplierId) {
  if (await probe('Supplier ledger', `/accounts/suppliers/${supplierId}/ledger`, headers, true))
    passed++;
  if (
    await probe(
      'Supplier outstanding',
      `/accounts/suppliers/${supplierId}/outstanding-due`,
      headers
    )
  )
    passed++;
}

console.log(`\n${passed} checks passed (see ✓/✗ above).`);
