/**
 * Smoke test: patients list + prescriptions dispense API.
 *
 * From server folder:
 *   node scripts/smoke-dispense-api.mjs
 *
 * From repo root:
 *   npm run smoke:dispense-api
 *
 * Requires API running on port 3001 (npm run dev:api).
 *
 * Env (server/.env): GENERIC_MEDICAL_API_EMAIL, GENERIC_MEDICAL_API_PASSWORD
 *      TEST_TENANT_A_CODE (default: DEFAULT), API_URL (optional)
 */
import pkg from 'pg';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../.env') });

const API = process.env.API_URL || 'http://127.0.0.1:3001/api';
const email = process.env.GENERIC_MEDICAL_API_EMAIL || 'admin@example.com';
const password = process.env.GENERIC_MEDICAL_API_PASSWORD || 'admin123';
const companyCode = process.env.TEST_TENANT_A_CODE || 'DEFAULT';

async function signIn() {
  const res = await fetch(`${API}/auth/signin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, companyCode }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Sign-in failed: ${body.error || res.status}`);
  return body.token;
}

async function main() {
  const token = await signIn();
  console.log('Signed in');

  const patientsRes = await fetch(`${API}/patients`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const patients = await patientsRes.json();
  const patientCount = Array.isArray(patients) ? patients.length : 0;
  console.log('GET /patients', patientsRes.status, patientCount);
  if (patientCount === 0) {
    console.log('  (empty list is OK — script seeds a test patient next)');
  }

  const rxRes = await fetch(`${API}/prescriptions?status=pending`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const rxList = await rxRes.json();
  const rxCount = Array.isArray(rxList) ? rxList.length : 0;
  console.log('GET /prescriptions', rxRes.status, rxCount);
  if (rxCount === 0) {
    console.log('  (empty list is OK — script seeds a test prescription next)');
  }

  const pool = new pkg.Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'mediflow',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
  });

  const tenantRow = await pool.query(
    `SELECT id FROM public.tenants WHERE company_code = $1 OR slug ILIKE $1 LIMIT 1`,
    [companyCode]
  );
  const tenantId = tenantRow.rows[0]?.id;
  if (!tenantId) {
    console.log('No tenant for code', companyCode);
    await pool.end();
    return;
  }

  const loc = await pool.query(
    `SELECT id FROM public.locations WHERE tenant_id = $1 AND is_active = true LIMIT 1`,
    [tenantId]
  );
  const locationId = loc.rows[0]?.id;
  if (!locationId) {
    console.log('No active location — create one in UI first');
    await pool.end();
    return;
  }

  let med = await pool.query(
    `SELECT id, name FROM public.medicines WHERE tenant_id = $1 LIMIT 1`,
    [tenantId]
  );
  if (!med.rows[0]) {
    console.log('No medicines for tenant');
    await pool.end();
    return;
  }

  let stock = await pool.query(
    `SELECT eisd.id::text AS id, eisd.balance_qty, eisd.batch_no, eisd.medicine_id, eisd.location_id
     FROM public.edi_itemstock_dtl eisd
     WHERE eisd.medicine_id = $1 AND eisd.location_id = $2 AND eisd.status = 1 AND eisd.balance_qty > 0
     LIMIT 1`,
    [med.rows[0].id, locationId]
  );
  if (!stock.rows[0]) {
    stock = await pool.query(
      `SELECT eisd.id::text AS id, eisd.balance_qty, eisd.batch_no, eisd.medicine_id, eisd.location_id
       FROM public.edi_itemstock_dtl eisd
       INNER JOIN public.medicines m ON m.item_pk_no = eisd.item_pk_no AND m.tenant_id = $1
       WHERE eisd.status = 1 AND eisd.balance_qty > 0
       LIMIT 1`,
      [tenantId]
    );
    if (stock.rows[0]?.medicine_id) {
      const medRow = await pool.query(`SELECT id, name FROM public.medicines WHERE id = $1`, [
        stock.rows[0].medicine_id,
      ]);
      if (medRow.rows[0]) med.rows[0] = medRow.rows[0];
    }
  }
  if (!stock.rows[0]) {
    console.log('No stock batch — add stock via GRN or opening stock first');
    await pool.end();
    process.exit(1);
  }

  const rxLocationId = stock.rows[0].location_id || locationId;

  const patientIns = await pool.query(
    `INSERT INTO public.patients (name, phone, tenant_id, allergies)
     VALUES ('Smoke Test Patient', '01700000000', $1, ARRAY['Penicillin'])
     RETURNING id`,
    [tenantId]
  );
  const patientId = patientIns.rows[0].id;

  const rxIns = await pool.query(
    `INSERT INTO public.prescriptions (prescription_number, patient_id, location_id, status, tenant_id)
     VALUES ($1, $2, $3, 'pending', $4)
     RETURNING id`,
    [`RX-SMOKE-${Date.now()}`, patientId, rxLocationId, tenantId]
  );
  const prescriptionId = rxIns.rows[0].id;

  const itemIns = await pool.query(
    `INSERT INTO public.prescription_items (
       prescription_id, medicine_id, medicine_name, prescribed_quantity, delivered_quantity
     ) VALUES ($1, $2, $3, 2, 0)
     RETURNING id`,
    [prescriptionId, med.rows[0].id, med.rows[0].name]
  );
  const itemId = itemIns.rows[0].id;
  const batchId = stock.rows[0].id;

  console.log('Seeded prescription', prescriptionId, 'item', itemId, 'batch', batchId);

  const dispenseRes = await fetch(`${API}/prescriptions/${prescriptionId}/dispense`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      lines: [{ prescription_item_id: itemId, batch_id: batchId, quantity: 1 }],
    }),
  });
  const dispenseBody = await dispenseRes.json();
  console.log('POST /dispense', dispenseRes.status, dispenseBody);

  if (!dispenseRes.ok) {
    await pool.query(`DELETE FROM public.prescriptions WHERE id = $1`, [prescriptionId]);
    await pool.query(`DELETE FROM public.patients WHERE id = $1`, [patientId]);
    await pool.end();
    process.exit(1);
  }

  const rec = await pool.query(
    `SELECT COUNT(*)::int AS c FROM public.dispensing_records WHERE prescription_item_id = $1`,
    [itemId]
  );
  console.log('dispensing_records rows', rec.rows[0].c);

  await pool.query(`DELETE FROM public.prescriptions WHERE id = $1`, [prescriptionId]);
  await pool.query(`DELETE FROM public.patients WHERE id = $1`, [patientId]);
  await pool.end();
  console.log('Smoke test OK');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
