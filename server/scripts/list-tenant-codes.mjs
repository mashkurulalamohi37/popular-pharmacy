/**
 * Print workspace codes for login branding tests.
 * Usage: node scripts/list-tenant-codes.mjs
 */
import dotenv from 'dotenv';
import pg from 'pg';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '..', '.env') });

const pool = new pg.Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 15432),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

const { rows } = await pool.query(`
  SELECT name, company_code, slug, logo_url, theme_primary, status
  FROM public.tenants
  WHERE status <> 'deleted'
  ORDER BY created_at
`);

if (rows.length === 0) {
  console.log('No tenants found. Run migrations and/or register an organization first.');
} else {
  console.log('\nWorkspace codes (use on http://127.0.0.1:8081/login):\n');
  for (const t of rows) {
    const logo = t.logo_url ? 'yes' : 'no';
    console.log(`  ${t.company_code}`);
    console.log(`    name: ${t.name}  |  slug: ${t.slug}  |  logo: ${logo}  |  theme: ${t.theme_primary || '(default)'}`);
    console.log('');
  }
}

await pool.end();
