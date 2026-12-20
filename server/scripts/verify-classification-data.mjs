import dotenv from 'dotenv';
import pg from 'pg';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '..', '.env') });

const pool = new pg.Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

async function main() {
  const classes = (
    await pool.query('SELECT code, name FROM public.product_classes ORDER BY sort_order')
  ).rows;
  const fam = (await pool.query('SELECT COUNT(*)::int AS c FROM public.product_families')).rows[0];
  const seg = (await pool.query('SELECT COUNT(*)::int AS c FROM public.product_segments')).rows[0];
  const dos = (
    await pool.query(
      `SELECT name, unified_numeric_code FROM public.dosage_forms WHERE COALESCE(status,1)=1 ORDER BY unified_numeric_code`
    )
  ).rows;
  const medCols = (
    await pool.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema='public' AND table_name='medicines'
         AND column_name LIKE 'product_%'
       ORDER BY column_name`
    )
  ).rows.map((r) => r.column_name);

  console.log('OK product_classes:', classes.length, classes.map((x) => x.code).join(', '));
  console.log('OK product_families:', fam.c, 'product_segments:', seg.c);
  console.log('OK dosage_forms (active):', dos.length, 'rows');
  console.log(JSON.stringify(dos.slice(0, 12), null, 0));
  console.log('OK medicines FK columns:', medCols.join(', ') || '(none)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => pool.end());
