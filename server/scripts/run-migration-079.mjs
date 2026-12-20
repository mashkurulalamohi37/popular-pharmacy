// Apply migration 079_consolidate_stock_to_batches.sql with full visibility:
//   1. Prints batches + edi_itemstock_dtl counts BEFORE.
//   2. Runs the migration inside its own transaction.
//   3. Prints batches + edi_itemstock_dtl counts AFTER.
//   4. Sanity-checks that no duplicate (medicine, batch_no, expiry, location)
//      survives in public.batches.
//
// Safe to re-run -- backup tables are created with IF NOT EXISTS and the
// migration itself is structured to be idempotent.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load server/.env regardless of cwd.
loadEnv({ path: path.resolve(__dirname, '..', '.env') });

const client = new pg.Client({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
});

const sqlPath = path.resolve(
  __dirname,
  '..',
  'migrations',
  '079_consolidate_stock_to_batches.sql',
);
const sql = fs.readFileSync(sqlPath, 'utf8');

async function snapshot(label) {
  const a = await client.query('SELECT COUNT(*)::int AS n FROM public.batches');
  const b = await client.query(
    'SELECT COUNT(*)::int AS n FROM public.edi_itemstock_dtl WHERE status = 1',
  );
  const c = await client.query(`
    SELECT COUNT(*)::int AS n
    FROM (
      SELECT 1 FROM public.batches
      GROUP BY medicine_id, batch_number, expiry_date, location_id
      HAVING COUNT(*) > 1
    ) d
  `);
  console.log(
    `[${label}] batches=${a.rows[0].n} edi_dtl_active=${b.rows[0].n} duplicate_groups_in_batches=${c.rows[0].n}`,
  );
}

await client.connect();
try {
  console.log('--- BEFORE migration 079 ---');
  await snapshot('before');

  console.log('\n--- Applying migration ---');
  await client.query(sql);
  console.log('Migration committed OK.');

  console.log('\n--- AFTER migration 079 ---');
  await snapshot('after');

  const remainingDups = await client.query(`
    SELECT medicine_id::text, batch_number, expiry_date, location_id::text, COUNT(*) AS n
    FROM public.batches
    GROUP BY medicine_id, batch_number, expiry_date, location_id
    HAVING COUNT(*) > 1
    LIMIT 5
  `);
  if (remainingDups.rows.length > 0) {
    console.log('\n!! WARNING: duplicates still present:');
    console.table(remainingDups.rows);
  } else {
    console.log(
      '\n[OK] No duplicate (medicine, batch, expiry, location) groups remain.',
    );
  }

  console.log('\nMigration complete.');
} catch (e) {
  console.error('Migration FAILED:', e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
