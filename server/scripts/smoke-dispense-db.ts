/**
 * DB-level smoke test for prescription dispense flow (no HTTP server required).
 *
 *   npx tsx scripts/smoke-dispense-db.ts
 */
import dotenv from 'dotenv';
import { query, getClient } from '../config/database.js';
import { dispensePrescriptionInTransaction } from '../lib/prescription-dispense-flow.js';

dotenv.config();

async function main() {
  const tenantRow = await query(
    `SELECT id FROM public.tenants WHERE slug = 'default' OR company_code ILIKE 'default' LIMIT 1`
  );
  const tenantId = tenantRow.rows[0]?.id as string | undefined;
  if (!tenantId) {
    console.error('No default tenant');
    process.exit(1);
  }

  const loc = await query(
    `SELECT id FROM public.locations WHERE tenant_id = $1 LIMIT 1`,
    [tenantId]
  );
  const locationId = loc.rows[0]?.id as string | undefined;
  if (!locationId) {
    console.error('No location for tenant');
    process.exit(1);
  }

  const med = await query(
    `SELECT id, name FROM public.medicines WHERE tenant_id = $1 LIMIT 1`,
    [tenantId]
  );
  if (!med.rows[0]) {
    console.error('No medicine');
    process.exit(1);
  }

  let stock = await query(
    `SELECT eisd.id::text AS id, eisd.balance_qty, eisd.medicine_id
     FROM public.edi_itemstock_dtl eisd
     WHERE eisd.medicine_id = $1 AND eisd.location_id = $2 AND eisd.status = 1 AND eisd.balance_qty > 0
     LIMIT 1`,
    [med.rows[0].id, locationId]
  );
  if (!stock.rows[0]) {
    stock = await query(
      `SELECT eisd.id::text AS id, eisd.balance_qty, m.id AS medicine_id
       FROM public.edi_itemstock_dtl eisd
       INNER JOIN public.medicines m ON m.item_pk_no = eisd.item_pk_no AND m.tenant_id = $1
       WHERE eisd.status = 1 AND eisd.balance_qty > 0
       LIMIT 1`,
      [tenantId]
    );
    if (stock.rows[0]?.medicine_id) {
      const medId = stock.rows[0].medicine_id as string;
      const medRow = await query(`SELECT id, name FROM public.medicines WHERE id = $1`, [medId]);
      if (medRow.rows[0]) {
        med.rows[0] = medRow.rows[0];
      }
    }
  }
  if (!stock.rows[0]) {
    console.error('No stock batch — add stock via GRN or opening stock first');
    process.exit(1);
  }

  const patientIns = await query(
    `INSERT INTO public.patients (name, phone, tenant_id, allergies)
     VALUES ('Dispense DB Smoke', '01700000001', $1, ARRAY['Penicillin'])
     RETURNING id`,
    [tenantId]
  );
  const patientId = patientIns.rows[0].id as string;

  const rxIns = await query(
    `INSERT INTO public.prescriptions (prescription_number, patient_id, location_id, status, tenant_id)
     VALUES ($1, $2, $3, 'pending', $4)
     RETURNING id`,
    [`RX-DB-${Date.now()}`, patientId, locationId, tenantId]
  );
  const prescriptionId = rxIns.rows[0].id as string;

  const itemIns = await query(
    `INSERT INTO public.prescription_items (
       prescription_id, medicine_id, medicine_name, prescribed_quantity, delivered_quantity
     ) VALUES ($1, $2, $3, 2, 0)
     RETURNING id`,
    [prescriptionId, med.rows[0].id, med.rows[0].name]
  );
  const itemId = itemIns.rows[0].id as string;
  const batchId = stock.rows[0].id as string;
  const qtyBefore = Number(stock.rows[0].balance_qty);

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const result = await dispensePrescriptionInTransaction(client, {
      prescriptionId,
      tenantId,
      userId: null,
      lines: [{ prescription_item_id: itemId, batch_id: batchId, quantity: 1 }],
    });
    await client.query('COMMIT');
    console.log('Dispense result:', result);

    const stockAfter = await query(
      `SELECT balance_qty FROM public.edi_itemstock_dtl WHERE id::text = $1 OR stockdtl_pk_no::text = $1`,
      [batchId]
    );
    const qtyAfter = Number(stockAfter.rows[0]?.balance_qty);
    if (qtyAfter !== qtyBefore - 1) {
      throw new Error(`Expected stock ${qtyBefore - 1}, got ${qtyAfter}`);
    }

    const rec = await query(
      `SELECT COUNT(*)::int AS c FROM public.dispensing_records WHERE prescription_item_id = $1`,
      [itemId]
    );
    console.log('dispensing_records:', rec.rows[0].c);
    console.log('DB smoke test OK');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
    await query(`DELETE FROM public.prescriptions WHERE id = $1`, [prescriptionId]);
    await query(`DELETE FROM public.patients WHERE id = $1`, [patientId]);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
