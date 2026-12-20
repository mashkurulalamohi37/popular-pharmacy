/**
 * Set logo + theme on the default/first tenant for login branding tests.
 * Usage: node scripts/set-demo-branding.mjs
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

/** Site-relative path — served from frontend `public/pulse-pharma-logo.svg` */
const DEMO_LOGO = '/pulse-pharma-logo.svg';

await pool.query(
  `UPDATE public.tenants
   SET logo_url = $1, theme_primary = '#7c3aed'
   WHERE slug = 'default'
      OR company_code ILIKE 'DEFAULT-%'
      OR id = (SELECT id FROM public.tenants ORDER BY created_at LIMIT 1)`,
  [DEMO_LOGO]
);

const { rows } = await pool.query(`
  SELECT company_code, name, logo_url IS NOT NULL AS has_logo, theme_primary
  FROM public.tenants WHERE status <> 'deleted' ORDER BY created_at
`);

console.log('\nDemo branding applied. Use this workspace code on /login:\n');
for (const t of rows) {
  console.log(`  ${t.company_code}  (${t.name}, logo=${t.has_logo ? 'yes' : 'no'}, theme=${t.theme_primary})`);
}
console.log('');

await pool.end();
