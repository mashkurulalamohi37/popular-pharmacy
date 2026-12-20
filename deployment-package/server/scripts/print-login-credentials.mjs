/**
 * Print workspace code + login credentials for the default tenant.
 * Usage: node scripts/print-login-credentials.mjs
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

const { rows: tenants } = await pool.query(`
  SELECT id, name, company_code, slug
  FROM public.tenants
  WHERE status = 'active'
  ORDER BY created_at ASC
  LIMIT 5
`);

const defaultTenant =
  tenants.find((t) => t.slug === 'default') ||
  tenants.find((t) => String(t.company_code).toUpperCase().startsWith('DEFAULT')) ||
  tenants[0];

const { rows: users } = await pool.query(
  `
  SELECT u.email, ur.role::text AS legacy_role, tm.member_role, tm.status
  FROM auth.users u
  LEFT JOIN public.user_roles ur ON ur.user_id = u.id
  LEFT JOIN public.tenant_members tm ON tm.user_id = u.id AND tm.tenant_id = $1
  ORDER BY u.email
  `,
  [defaultTenant?.id]
);

console.log('\n=== MediFlow login (default company) ===\n');
if (defaultTenant) {
  console.log('Organization:', defaultTenant.name);
  console.log('Workspace code:', defaultTenant.company_code);
  console.log('URL: http://127.0.0.1:8081/auth\n');
}

console.log('Suggested credentials (from server scripts):');
console.log('  Email:    admin@mediflow.com');
console.log('  Password: admin123\n');

console.log('Users in database for this tenant:');
for (const u of users) {
  const member = u.member_role ? `${u.member_role} (${u.status})` : 'NO tenant membership';
  console.log(`  - ${u.email}  legacy_role=${u.legacy_role ?? '—'}  tenant=${member}`);
}

const admin = users.find((u) => u.email === 'admin@mediflow.com');
if (admin && !admin.member_role) {
  console.log('\n⚠️  admin@mediflow.com exists but is NOT linked to the default tenant.');
  console.log('   Run: node scripts/link-admin-to-default-tenant.mjs');
}

await pool.end();
