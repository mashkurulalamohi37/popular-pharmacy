/**
 * Smoke: create + lookup prescription via HTTP.
 *   node scripts/smoke-prescription-create-api.mjs
 */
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
  if (!res.ok) throw new Error(body.error || 'signin failed');
  return body.token;
}

async function main() {
  const token = await signIn();
  const locRes = await fetch(`${API}/inventory/locations?active_only=true`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const locations = await locRes.json();
  const locationId = locations[0]?.id;
  if (!locationId) throw new Error('No location');

  const extId = `HOSP-${Date.now()}`;
  const createRes = await fetch(`${API}/prescriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      location_id: locationId,
      external_prescription_id: extId,
      source: 'manual',
      patient: { name: 'API Smoke Patient', phone: '01711111111' },
      doctor_name: 'Dr. Test',
      items: [{ medicine_name: 'Paracetamol', prescribed_quantity: 5, dosage: '500mg' }],
    }),
  });
  const created = await createRes.json();
  if (!createRes.ok) throw new Error(JSON.stringify(created));

  const lookupRes = await fetch(`${API}/prescriptions/lookup?q=${encodeURIComponent(extId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const looked = await lookupRes.json();
  if (!lookupRes.ok) throw new Error(JSON.stringify(looked));

  console.log('Created', created.prescription_number, 'lookup OK', looked.id === created.id);
  console.log('Smoke prescription create API OK');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
