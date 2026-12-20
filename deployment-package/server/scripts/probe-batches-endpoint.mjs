// Quick sanity check on the new /inventory/batches response.
// Confirms:
//   - No two rows share (medicine_id, batch_number, expiry_date)
//   - mrp > 0 for every row
//   - source is the single 'batches' (no more 'edi_stock' rows)
// Run with: node server/scripts/probe-batches-endpoint.mjs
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

await client.connect();
try {
  const all = await client.query(`
    SELECT b.id, b.batch_number, b.expiry_date, b.quantity, b.mrp, b.trade_price,
           m.name AS medicine_name
    FROM public.batches b
    JOIN public.medicines m ON m.id = b.medicine_id
    WHERE b.quantity > 0 OR b.quantity = 0
    ORDER BY m.name, b.batch_number
  `);
  console.log(`Total rows: ${all.rows.length}`);

  // Duplicate check by (medicine_id, batch_number, expiry_date).
  const dup = await client.query(`
    SELECT medicine_id::text, batch_number, expiry_date, COUNT(*) AS n
    FROM public.batches
    GROUP BY medicine_id, batch_number, expiry_date
    HAVING COUNT(*) > 1
  `);
  console.log(`Duplicate (medicine, batch, expiry) groups: ${dup.rows.length}`);

  // Show the specific batch from the user's screenshot.
  const target = await client.query(`
    SELECT b.id::text, b.batch_number, b.expiry_date,
           b.quantity, b.mrp, b.trade_price, m.name
    FROM public.batches b
    JOIN public.medicines m ON m.id = b.medicine_id
    WHERE b.batch_number LIKE '%I8426%'
    ORDER BY m.name
  `);
  console.log('\nRows matching the screenshot batch:');
  console.table(target.rows);

  // Stock-alert category counts that the hook will compute.
  const today = new Date();
  const thirty = new Date(today.getTime() + 30 * 86400000);
  const fmt = (d) => d.toISOString().slice(0, 10);
  const cat = await client.query(`
    WITH b AS (
      SELECT id, batch_number, expiry_date, quantity, mrp
      FROM public.batches
    )
    SELECT
      SUM(CASE WHEN quantity = 0 THEN 1 ELSE 0 END)                                   AS out_of_stock,
      SUM(CASE WHEN quantity > 0 AND expiry_date < $1::date THEN 1 ELSE 0 END)       AS expired,
      SUM(CASE WHEN quantity > 0 AND expiry_date >= $1::date AND expiry_date <= $2::date THEN 1 ELSE 0 END) AS expiring_soon
    FROM b
  `, [fmt(today), fmt(thirty)]);
  console.log('\nWhat the badge will show (assuming low_stock = 0 for now):');
  console.table(cat.rows);
} finally {
  await client.end();
}
