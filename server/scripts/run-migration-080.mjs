// Run migration 080 (merge batches -> edi_itemstock_dtl) with before/after
// snapshots so we can prove the data survived intact.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv({ path: path.resolve(__dirname, '..', '.env') });

const client = new pg.Client({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
});

async function snapshot(label) {
  const q = (sql) => client.query(sql).then((r) => r.rows);
  // batches may be a table OR (after the migration) a view; both should answer.
  const totals = await q(`
    SELECT
      (SELECT COUNT(*) FROM public.batches)                                       AS batches_visible,
      (SELECT COUNT(*) FROM public.edi_itemstock_dtl WHERE status = 1)             AS edi_active,
      (SELECT COUNT(*) FROM public.edi_itemstock_dtl WHERE status <> 1)            AS edi_inactive,
      (SELECT COUNT(*) FROM public.sale_items WHERE batch_id IS NOT NULL)          AS sale_items_w_batch,
      (SELECT COUNT(*) FROM public.stock_adjustment_items WHERE batch_id IS NOT NULL) AS adj_items_w_batch
  `);
  console.log(`\n--- ${label} ---`);
  console.table(totals);
}

await client.connect();
try {
  await snapshot('BEFORE migration 080');

  const sqlPath = path.resolve(__dirname, '..', 'migrations', '080_merge_batches_into_edi_itemstock_dtl.sql');
  const sql = await fs.readFile(sqlPath, 'utf-8');
  console.log(`\nRunning migration: ${sqlPath}`);
  await client.query(sql);
  console.log('Migration 080 applied OK.');

  await snapshot('AFTER migration 080');

  // Orphan check: no batch_id in the 8 referencing tables points at a missing edi row.
  const orphan = await client.query(`
    SELECT 'sale_items' AS t,
           COUNT(*)     AS orphans
      FROM public.sale_items s
      LEFT JOIN public.edi_itemstock_dtl e ON e.id = s.batch_id
     WHERE s.batch_id IS NOT NULL AND e.id IS NULL
    UNION ALL
    SELECT 'stock_adjustment_items',
           COUNT(*)
      FROM public.stock_adjustment_items s
      LEFT JOIN public.edi_itemstock_dtl e ON e.id = s.batch_id
     WHERE s.batch_id IS NOT NULL AND e.id IS NULL
    UNION ALL
    SELECT 'adjustment_items',
           COUNT(*)
      FROM public.adjustment_items s
      LEFT JOIN public.edi_itemstock_dtl e ON e.id = s.batch_id
     WHERE s.batch_id IS NOT NULL AND e.id IS NULL
    UNION ALL
    SELECT 'purchase_return_items',
           COUNT(*)
      FROM public.purchase_return_items s
      LEFT JOIN public.edi_itemstock_dtl e ON e.id = s.batch_id
     WHERE s.batch_id IS NOT NULL AND e.id IS NULL
    UNION ALL
    SELECT 'supplier_return_items',
           COUNT(*)
      FROM public.supplier_return_items s
      LEFT JOIN public.edi_itemstock_dtl e ON e.id = s.batch_id
     WHERE s.batch_id IS NOT NULL AND e.id IS NULL
    UNION ALL
    SELECT 'stock_return_receive_items',
           COUNT(*)
      FROM public.stock_return_receive_items s
      LEFT JOIN public.edi_itemstock_dtl e ON e.id = s.batch_id
     WHERE s.batch_id IS NOT NULL AND e.id IS NULL
    UNION ALL
    SELECT 'transfer_in_items',
           COUNT(*)
      FROM public.transfer_in_items s
      LEFT JOIN public.edi_itemstock_dtl e ON e.id = s.batch_id
     WHERE s.batch_id IS NOT NULL AND e.id IS NULL
    UNION ALL
    SELECT 'transfer_out_items',
           COUNT(*)
      FROM public.transfer_out_items s
      LEFT JOIN public.edi_itemstock_dtl e ON e.id = s.batch_id
     WHERE s.batch_id IS NOT NULL AND e.id IS NULL
  `);
  console.log('\n--- Orphan FK check (must be zeros) ---');
  console.table(orphan.rows);

  // Show the new shape of /inventory/batches (via the compat view).
  const sample = await client.query(`
    SELECT batch_number, quantity, mrp, trade_price
      FROM public.batches
     ORDER BY quantity DESC
     LIMIT 5
  `);
  console.log('\n--- Sample of post-migration public.batches view ---');
  console.table(sample.rows);
} catch (err) {
  console.error('\nMigration 080 FAILED:', err.message);
  console.error(err);
  process.exitCode = 1;
} finally {
  await client.end();
}
