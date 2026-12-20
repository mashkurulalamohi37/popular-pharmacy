// Run migration 081: add INSTEAD OF triggers on the public.batches view.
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

await client.connect();
try {
  const sqlPath = path.resolve(__dirname, '..', 'migrations', '081_batches_view_instead_of_triggers.sql');
  const sql = await fs.readFile(sqlPath, 'utf-8');
  await client.query(sql);
  console.log('Migration 081 applied OK.');

  // Smoke-test the triggers
  console.log('\nSmoke test 1: UPDATE through the view ...');
  const before = await client.query(
    `SELECT id, batch_number, quantity FROM public.batches ORDER BY quantity DESC LIMIT 1`,
  );
  const row = before.rows[0];
  console.log('Picked target:', row);

  await client.query(`UPDATE public.batches SET quantity = quantity - 1 WHERE id = $1`, [row.id]);
  const after = await client.query(
    `SELECT balance_qty, issue_qty FROM public.edi_itemstock_dtl WHERE id = $1`,
    [row.id],
  );
  console.log('After UPDATE -1 through view, edi row =>', after.rows[0]);

  await client.query(`UPDATE public.batches SET quantity = quantity + 1 WHERE id = $1`, [row.id]);
  const restored = await client.query(
    `SELECT balance_qty, issue_qty, recieve_qty FROM public.edi_itemstock_dtl WHERE id = $1`,
    [row.id],
  );
  console.log('After UPDATE +1 through view (restored), edi row =>', restored.rows[0]);
} catch (err) {
  console.error('Migration 081 FAILED:', err);
  process.exitCode = 1;
} finally {
  await client.end();
}
