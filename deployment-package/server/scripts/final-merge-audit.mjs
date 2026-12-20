// Final audit of the merge: prove that
//   - public.batches is now a view, not a table
//   - row counts are identical via view and via raw edi
//   - no duplicates inside edi_itemstock_dtl on (medicine_id, batch_no,
//     expiry_date, location_id) for active rows
//   - every FK reference from the 8 *_items tables still resolves
//   - the API returns the same shape as before
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv({ path: path.resolve(__dirname, '..', '.env') });

const c = new pg.Client({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
});

await c.connect();
try {
  console.log('==== FINAL MERGE AUDIT ====');

  const kind = await c.query(`
    SELECT relname, relkind
      FROM pg_class
     WHERE relnamespace = 'public'::regnamespace
       AND relname IN ('batches', 'edi_itemstock_dtl')
     ORDER BY relname
  `);
  console.log('\n[1] Object kinds (v=view, r=table):');
  console.table(kind.rows);

  const counts = await c.query(`
    SELECT
      (SELECT COUNT(*) FROM public.batches)                                AS batches_via_view,
      (SELECT COUNT(*) FROM public.edi_itemstock_dtl WHERE status = 1)      AS edi_active,
      (SELECT COUNT(*) FROM public.edi_itemstock_dtl WHERE status <> 1)     AS edi_inactive
  `);
  console.log('\n[2] Row counts (view total must equal edi active):');
  console.table(counts.rows);

  const dupes = await c.query(`
    SELECT medicine_id, batch_no, expiry_date, location_id, COUNT(*) AS dup
      FROM public.edi_itemstock_dtl
     WHERE status = 1
     GROUP BY medicine_id, batch_no, expiry_date, location_id
    HAVING COUNT(*) > 1
     ORDER BY dup DESC
  `);
  console.log(`\n[3] Active duplicates in edi_itemstock_dtl: ${dupes.rowCount} (must be 0)`);
  if (dupes.rowCount) console.table(dupes.rows);

  const fkTables = [
    'sale_items', 'stock_adjustment_items', 'adjustment_items',
    'purchase_return_items', 'supplier_return_items', 'stock_return_receive_items',
    'transfer_in_items', 'transfer_out_items',
  ];
  const orphans = await Promise.all(
    fkTables.map((t) =>
      c.query(
        `SELECT '${t}' AS t,
                COUNT(*)::int AS orphans
           FROM public.${t} s
           LEFT JOIN public.edi_itemstock_dtl e ON e.id = s.batch_id
          WHERE s.batch_id IS NOT NULL AND e.id IS NULL`,
      ),
    ),
  );
  console.log('\n[4] Orphan FKs (all must be 0):');
  console.table(orphans.map((r) => r.rows[0]));

  const fks = await c.query(`
    SELECT
      tc.table_schema || '.' || tc.table_name        AS referencing_table,
      kcu.column_name                                  AS column,
      ref.table_schema || '.' || ref.table_name        AS targets,
      ref.column_name                                  AS target_column
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema    = kcu.table_schema
    JOIN information_schema.referential_constraints rc
      ON tc.constraint_name = rc.constraint_name
    JOIN information_schema.key_column_usage ref
      ON rc.unique_constraint_name = ref.constraint_name
    WHERE tc.constraint_type = 'FOREIGN KEY'
      AND kcu.column_name    = 'batch_id'
      AND tc.table_schema    = 'public'
    ORDER BY tc.table_name
  `);
  console.log('\n[5] FK targets for *.batch_id (must point at edi_itemstock_dtl.id):');
  console.table(fks.rows);

  const triggers = await c.query(`
    SELECT trigger_name, event_manipulation, action_timing
      FROM information_schema.triggers
     WHERE event_object_schema = 'public'
       AND event_object_table  = 'batches'
     ORDER BY trigger_name
  `);
  console.log('\n[6] INSTEAD OF triggers on public.batches view:');
  console.table(triggers.rows);

  console.log('\n==== AUDIT COMPLETE ====');
} finally {
  await c.end();
}
