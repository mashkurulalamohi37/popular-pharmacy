/**
 * End-to-end: sign in → load batch + location → POST /api/sales → verify DB + GET /api/sales
 * Usage: server must be running (npm run server:dev). From repo: node server/scripts/e2e-pos-sale-check.mjs
 */
import dotenv from 'dotenv';
import pg from 'pg';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __d = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__d, '..', '.env') });

const BASE = process.env.E2E_API_BASE || 'http://127.0.0.1:3001';
const EMAIL = process.env.TEST_USER_EMAIL || 'admin@mediflow.com';
const PASSWORD = process.env.TEST_USER_PASSWORD || 'admin123';

function assert(cond, msg) {
  if (!cond) {
    console.error('ASSERT FAIL:', msg);
    process.exit(1);
  }
}

async function main() {
  console.log('E2E POS sale check');
  console.log('  API:', BASE);
  console.log('  User:', EMAIL);

  const signin = await fetch(`${BASE}/api/auth/signin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const signBody = await signin.json();
  if (!signin.ok) {
    console.error('Sign-in failed:', signin.status, signBody);
    process.exit(1);
  }
  const token = signBody.token;
  assert(token, 'No token in signin response');
  const auth = { Authorization: `Bearer ${token}` };

  const health = await fetch(`${BASE}/api/health`);
  assert(health.ok, `Health check failed ${health.status}`);

  const batchesRes = await fetch(`${BASE}/api/inventory/batches`, { headers: auth });
  const batches = await batchesRes.json();
  if (!batchesRes.ok) {
    console.error('Batches failed:', batches);
    process.exit(1);
  }
  assert(Array.isArray(batches) && batches.length > 0, 'No stock batches — add inventory first');

  const batch = batches[0];
  const locRes = await fetch(`${BASE}/api/inventory/locations`, { headers: auth });
  const locJson = await locRes.json();
  const locations = Array.isArray(locJson) ? locJson : locJson?.locations || [];
  assert(locRes.ok && locations.length > 0, 'No locations — create a location first');

  const locationId = locations[0].id;
  const phone = `017${Date.now().toString().slice(-8)}`;
  const lineMrp = Number(batch.mrp ?? batch.trade_price ?? 0);
  const qty = 1;
  const payload = {
    customer_phone: phone,
    customer_name: 'E2E POS Check',
    location_id: locationId,
    items: [
      {
        medicine_id: batch.medicine_id,
        batch_id: batch.id,
        name: batch.medicines?.name || 'Test item',
        batch_no: batch.batch_number,
        expiry: batch.expiry_date,
        quantity: qty,
        mrp: lineMrp,
        discount: 0,
      },
    ],
    subtotal: lineMrp * qty,
    discount_amount: 0,
    tax_amount: 0,
    grand_total: lineMrp * qty,
    payment_method: 'cash',
    amount_received: lineMrp * qty,
    change_amount: 0,
  };

  const countBefore = await dbCount();
  console.log('  sales count before POST:', countBefore);

  const saleRes = await fetch(`${BASE}/api/sales`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const saleBody = await saleRes.json();
  if (!saleRes.ok) {
    console.error('POST /sales failed:', saleRes.status, saleBody);
    process.exit(1);
  }
  const inv = saleBody.invoice_number || saleBody.invoiceNumber;
  assert(saleBody.id && inv, `Bad sale response: ${JSON.stringify(saleBody)}`);
  console.log('  POST /sales OK:', inv, saleBody.id);

  const countAfter = await dbCount();
  console.log('  sales count after POST:', countAfter);
  assert(countAfter === countBefore + 1, `Expected sales count +1 (was ${countBefore}, now ${countAfter})`);

  const listRes = await fetch(`${BASE}/api/sales`, { headers: auth });
  const list = await listRes.json();
  assert(listRes.ok && Array.isArray(list), `GET /sales failed: ${listRes.status}`);
  const found = list.find((s) => s.id === saleBody.id || s.invoice_number === inv);
  assert(found, `New sale not in GET /sales list (got ${list.length} rows)`);
  console.log('  GET /sales includes new invoice:', found.invoice_number);

  console.log('\n✅ E2E PASSED: sale persisted and listed.');
}

async function dbCount() {
  const pool = new pg.Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(String(process.env.DB_PORT || '5432'), 10),
    database: process.env.DB_NAME || 'mediflow',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
  });
  try {
    const r = await pool.query('SELECT COUNT(*)::int AS n FROM public.sales');
    return r.rows[0].n;
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
