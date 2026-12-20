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

const checks = [
  ['adjustment_items',           'batch_id'],
  ['purchase_return_items',      'batch_id'],
  ['sale_items',                 'batch_id'],
  ['stock_adjustment_items',     'batch_id'],
  ['stock_return_receive_items', 'batch_id'],
  ['supplier_return_items',      'batch_id'],
  ['transfer_in_items',          'batch_id'],
  ['transfer_out_items',         'batch_id'],
];

await client.connect();
try {
  for (const [tbl, col] of checks) {
    const r = await client.query(
      `SELECT COUNT(*)::int AS n
       FROM public.${tbl} t
       WHERE t.${col} IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM public.batches b WHERE b.id = t.${col})`,
    );
    const status = r.rows[0].n === 0 ? 'OK' : 'ORPHANS!';
    console.log(`${status.padEnd(10)} ${tbl}.${col}: ${r.rows[0].n} orphans`);
  }

  // Spot-check the user's screenshot batch
  console.log('\nVerifying sale/adjustment references for the medicine "ace":');
  const r = await client.query(`
    SELECT 'sale_items' AS tbl, COUNT(*) AS n
    FROM public.sale_items si
    JOIN public.batches b ON b.id = si.batch_id
    JOIN public.medicines m ON m.id = b.medicine_id
    WHERE m.name ILIKE 'ace'
    UNION ALL
    SELECT 'stock_adjustment_items', COUNT(*)
    FROM public.stock_adjustment_items sai
    JOIN public.batches b ON b.id = sai.batch_id
    JOIN public.medicines m ON m.id = b.medicine_id
    WHERE m.name ILIKE 'ace'
  `);
  console.table(r.rows);
} finally {
  await client.end();
}
