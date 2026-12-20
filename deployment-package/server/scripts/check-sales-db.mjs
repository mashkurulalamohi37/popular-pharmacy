import dotenv from 'dotenv';
import pg from 'pg';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __d = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__d, '..', '.env') });

const pool = new pg.Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(String(process.env.DB_PORT || '5432'), 10),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
});

const client = await pool.connect();
try {
  const count = await client.query('SELECT COUNT(*)::int AS n FROM public.sales');
  console.log('public.sales rows:', count.rows[0].n);

  const fn = await client.query(
    "SELECT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'generate_invoice_number') AS ok"
  );
  console.log('generate_invoice_number (public):', fn.rows[0].ok);

  const sr = await client.query(
    "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='sales_return_orders') AS ok"
  );
  console.log('sales_return_orders table:', sr.rows[0].ok);

  const authUsers = await client.query('SELECT COUNT(*)::int AS n FROM auth.users');
  console.log('auth.users rows:', authUsers.rows[0].n);
} finally {
  client.release();
  await pool.end();
}
