// End-to-end stock pipeline verification.
//
// Runs each "stock-shaped" endpoint's query directly against the DB and prints:
//   - row count,
//   - duplicate detection,
//   - sample row,
//   - column list (so we can compare against the frontend type defs).
//
// This is the source-of-truth audit for the post-migration-079 state.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import pg from 'pg';

// Load server/.env regardless of which directory this script is invoked from
// (e.g. `node server/scripts/verify-stock-pipeline.mjs` from repo root, or
// `node scripts/verify-stock-pipeline.mjs` after `cd server`).
const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv({ path: path.resolve(__dirname, '..', '.env') });

const client = new pg.Client({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
});

async function inspectQuery(label, sql, params = []) {
  console.log(`\n=== ${label} ===`);
  const r = await client.query(sql, params);
  console.log(`Rows: ${r.rows.length}`);
  if (r.rows.length > 0) {
    console.log(`Columns: ${Object.keys(r.rows[0]).join(', ')}`);
    console.log('Sample row:');
    console.dir(r.rows[0], { depth: null });
  }
  return r.rows;
}

await client.connect();
try {
  // ---- 1. /inventory/batches  (Inventory page + useStockAlerts) ----
  const invBatches = await inspectQuery(
    'GET /inventory/batches  --  reads public.batches ONLY',
    `
    SELECT
      b.id::text          AS id,
      b.batch_number,
      b.expiry_date,
      b.trade_price::double precision,
      b.mrp::double precision,
      b.quantity::double precision,
      m.id                AS medicine_id,
      b.location_id,
      json_build_object(
        'id', m.id,
        'name', m.name,
        'generic_name', m.generic_name,
        'barcode', m.barcode,
        'unit', m.unit,
        'category', m.category,
        'reorder_level', m.reorder_level,
        'manufacturer', m.manufacturer
      )                   AS medicines,
      'batches'           AS source
    FROM public.batches b
    INNER JOIN public.medicines m ON m.id = b.medicine_id
    WHERE (m.is_active = true OR m.is_active IS NULL)
      AND b.quantity > 0
    ORDER BY b.expiry_date ASC NULLS LAST, b.batch_number ASC
    `,
  );

  // Duplicate check on (medicine_id, batch_number, expiry_date).
  const dup = new Map();
  for (const row of invBatches) {
    const key = `${row.medicine_id}|${row.batch_number}|${row.expiry_date}`;
    dup.set(key, (dup.get(key) ?? 0) + 1);
  }
  const dupes = [...dup.entries()].filter(([, n]) => n > 1);
  console.log(
    `\nDuplicate (medicine, batch, expiry) keys in /inventory/batches: ${dupes.length}`,
  );

  // ---- 2. /inventory/stock-report  (Item Stock Report + Requisition Entry) ----
  const stockReport = await inspectQuery(
    'GET /inventory/stock-report  --  reads public.batches ONLY',
    `
    SELECT
      ROW_NUMBER() OVER (ORDER BY m.name) AS sl,
      COALESCE(m.barcode, '')          AS "itemCode",
      COALESCE(m.unit, 'Tab')          AS "dosageForm",
      m.name                           AS "itemName",
      COALESCE(m.unit, 'Nos')          AS au,
      COALESCE(m.category, 'MEDICINE') AS "itemCategory",
      COALESCE(SUM(b.quantity)::double precision, 0) AS "stockQty"
    FROM public.medicines m
    LEFT JOIN public.batches b
      ON b.medicine_id = m.id
     AND b.quantity > 0
    WHERE m.is_active = true
    GROUP BY m.id, m.barcode, m.name, m.unit, m.category
    ORDER BY m.name
    LIMIT 5
    `,
  );

  // ---- 3. /inventory/batch-stock-report  (Batch Stock Report) ----
  const batchReport = await inspectQuery(
    'GET /inventory/batch-stock-report  --  reads public.batches ONLY',
    `
    WITH combined_batches AS (
      SELECT
        b.batch_number AS batch_no,
        b.expiry_date,
        b.quantity::double precision,
        b.id::text AS batch_id,
        m.id AS medicine_id
      FROM public.batches b
      INNER JOIN public.medicines m ON m.id = b.medicine_id
      WHERE m.is_active = true
        AND b.quantity > 0
        AND b.batch_number IS NOT NULL
        AND b.batch_number != ''
    ),
    base AS (
      SELECT cb.*, m.name AS item_name_val
      FROM combined_batches cb
      INNER JOIN public.medicines m ON m.id = cb.medicine_id
    )
    SELECT
      ROW_NUMBER() OVER (ORDER BY item_name_val, batch_no, batch_id) AS sl,
      batch_no, expiry_date, quantity AS "balanceQty", batch_id AS "batchId",
      item_name_val AS "itemName", medicine_id AS "medicineId"
    FROM base
    ORDER BY item_name_val
    LIMIT 5
    `,
  );

  // ---- 4. Side-by-side: /stock/batch-stock (EDI legacy) row count vs batches ----
  console.log('\n=== Side-by-side counts ===');
  const ediCount = await client.query(
    `SELECT COUNT(*)::int AS n FROM public.edi_itemstock_dtl WHERE status = 1`,
  );
  const batCount = await client.query(`SELECT COUNT(*)::int AS n FROM public.batches`);
  console.table([
    { source: 'public.batches (CANONICAL)', count: batCount.rows[0].n },
    { source: 'public.edi_itemstock_dtl (legacy mirror)', count: ediCount.rows[0].n },
  ]);

  // ---- 5. Confirm the screenshot-batch state ----
  console.log('\n=== Screenshot batch (medicine "ace") ===');
  const target = await client.query(
    `SELECT b.id::text, b.batch_number, b.expiry_date,
            b.quantity, b.mrp, b.trade_price, m.name
     FROM public.batches b
     JOIN public.medicines m ON m.id = b.medicine_id
     WHERE m.name ILIKE 'ace'
     ORDER BY b.batch_number`,
  );
  console.table(target.rows);
} finally {
  await client.end();
}
