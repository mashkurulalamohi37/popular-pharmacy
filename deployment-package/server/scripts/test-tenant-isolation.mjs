/**
 * Cross-tenant isolation smoke test (PHI + core master data + stock + sales).
 *
 * Usage:
 *   node scripts/test-tenant-isolation.mjs
 *
 * Env (two tenants required for cross-tenant checks):
 *   API_URL=http://127.0.0.1:3001/api
 *   TEST_USER_A_EMAIL, TEST_USER_A_PASSWORD, TEST_TENANT_A_CODE
 *   TEST_USER_B_EMAIL, TEST_USER_B_PASSWORD, TEST_TENANT_B_CODE
 */
const API = process.env.API_URL || 'http://127.0.0.1:3001/api';

async function signIn(email, password, companyCode) {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, companyCode }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || res.statusText);
  return { token: body.token, tenantId: body.tenant?.id };
}

async function apiGet(path, token) {
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function apiPost(path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function assertNoSharedIds(label, idsA, idsB) {
  const setA = new Set(idsA.filter(Boolean));
  const leak = idsB.filter((id) => setA.has(id));
  if (leak.length > 0) {
    throw new Error(`FAIL [${label}]: shared IDs across tenants: ${leak.join(', ')}`);
  }
  console.log(`PASS [${label}]: no shared IDs`);
}

function idsFromList(data) {
  return Array.isArray(data) ? data.map((r) => r.id).filter(Boolean) : [];
}

async function main() {
  const emailA = process.env.TEST_USER_A_EMAIL;
  const passA = process.env.TEST_USER_A_PASSWORD;
  const codeA = process.env.TEST_TENANT_A_CODE;
  const emailB = process.env.TEST_USER_B_EMAIL;
  const passB = process.env.TEST_USER_B_PASSWORD;
  const codeB = process.env.TEST_TENANT_B_CODE;

  if (!emailA || !codeA) {
    console.log('Set TEST_USER_A_EMAIL, TEST_USER_A_PASSWORD, TEST_TENANT_A_CODE to run.');
    process.exit(0);
  }

  const sessionA = await signIn(emailA, passA, codeA);
  console.log('Signed in tenant A');

  const [locA, patientListA, rxListA, medA, salesA, transferA, poA] = await Promise.all([
    apiGet('/inventory/locations', sessionA.token),
    apiGet('/patients', sessionA.token),
    apiGet('/prescriptions', sessionA.token),
    apiGet('/inventory/medicines?active_only=true', sessionA.token),
    apiGet('/sales?limit=20', sessionA.token),
    apiGet('/stock/transfer-ins', sessionA.token),
    apiGet('/purchasing/purchase-orders', sessionA.token),
  ]);

  const locIdsA = idsFromList(locA.data);
  const patientIdsA = idsFromList(patientListA.data);
  const rxIdsA = idsFromList(rxListA.data);
  const medIdsA = idsFromList(medA.data);
  const salesIdsA = idsFromList(salesA.data);
  const transferIdsA = idsFromList(transferA.data);
  const poIdsA = idsFromList(poA.data);

  console.log('Tenant A counts:', {
    locations: locIdsA.length,
    patients: patientIdsA.length,
    prescriptions: rxIdsA.length,
    medicines: medIdsA.length,
    sales: salesIdsA.length,
    transfer_ins: transferIdsA.length,
    purchase_orders: poIdsA.length,
  });

  if (!emailB || !codeB) {
    console.log('Single-tenant smoke OK. Set B env vars for cross-tenant test.');
    process.exit(0);
  }

  const sessionB = await signIn(emailB, passB, codeB);
  const [locB, patientListB, rxListB, medB, salesB, transferB, poB] = await Promise.all([
    apiGet('/inventory/locations', sessionB.token),
    apiGet('/patients', sessionB.token),
    apiGet('/prescriptions', sessionB.token),
    apiGet('/inventory/medicines?active_only=true', sessionB.token),
    apiGet('/sales?limit=20', sessionB.token),
    apiGet('/stock/transfer-ins', sessionB.token),
    apiGet('/purchasing/purchase-orders', sessionB.token),
  ]);

  assertNoSharedIds('locations', locIdsA, idsFromList(locB.data));
  assertNoSharedIds('patients', patientIdsA, idsFromList(patientListB.data));
  assertNoSharedIds('prescriptions', rxIdsA, idsFromList(rxListB.data));
  assertNoSharedIds('medicines', medIdsA, idsFromList(medB.data));
  assertNoSharedIds('sales', salesIdsA, idsFromList(salesB.data));
  assertNoSharedIds('transfer_ins', transferIdsA, idsFromList(transferB.data));
  assertNoSharedIds('purchase_orders', poIdsA, idsFromList(poB.data));

  if (patientIdsA.length > 0) {
    const victimId = patientIdsA[0];
    const idor = await apiGet(`/patients/${victimId}`, sessionB.token);
    if (idor.status === 200) {
      throw new Error(`FAIL [patient IDOR]: tenant B read tenant A patient ${victimId}`);
    }
    console.log(`PASS [patient IDOR]: GET /patients/${victimId} => ${idor.status}`);
  }

  if (rxIdsA.length > 0) {
    const rxId = rxIdsA[0];
    const idorRx = await apiGet(`/prescriptions/${rxId}`, sessionB.token);
    if (idorRx.status === 200) {
      throw new Error(`FAIL [prescription IDOR]: tenant B read tenant A rx ${rxId}`);
    }
    console.log(`PASS [prescription IDOR]: GET /prescriptions/${rxId} => ${idorRx.status}`);
  }

  if (transferIdsA.length > 0) {
    const tid = transferIdsA[0];
    const idorT = await apiGet(`/stock/transfer-ins/${tid}`, sessionB.token);
    if (idorT.status === 200) {
      throw new Error(`FAIL [transfer IDOR]: tenant B read tenant A transfer ${tid}`);
    }
    console.log(`PASS [transfer IDOR]: GET /stock/transfer-ins/${tid} => ${idorT.status}`);
  }

  const created = await apiPost(
    '/patients',
    sessionA.token,
    { name: `Isolation Test ${Date.now()}`, phone: `09${Date.now().toString().slice(-8)}` }
  );
  if (created.status === 201 && created.data?.id) {
    const id = created.data.id;
    const cross = await apiGet(`/patients/${id}`, sessionB.token);
    if (cross.status === 200) {
      throw new Error(`FAIL [new patient IDOR]: B read A patient ${id}`);
    }
    console.log(`PASS [new patient IDOR]: status ${cross.status}`);
  } else {
    console.log('SKIP create patient test:', created.status, created.data?.error || created.data);
  }

  console.log('\nAll isolation checks passed.');
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
