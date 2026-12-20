import { readFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import pg from 'pg';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';

const { Pool } = pg;
const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '.env') });

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(String(process.env.DB_PORT || '5432'), 10),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

async function run() {
  console.log('🚀 Finalizing Default Tenant & Admin setup...');
  const client = await pool.connect();

  try {
    // 1. Update/Ensure default tenant
    await client.query(`
      UPDATE public.tenants 
      SET company_code = 'DEFAULT', status = 'active' 
      WHERE slug = 'default';
    `);

    const tenantRes = await client.query(`
      SELECT id, name, company_code, slug FROM public.tenants WHERE slug = 'default' LIMIT 1;
    `);

    if (tenantRes.rows.length === 0) {
      throw new Error('Default tenant not found');
    }

    const tenantId = tenantRes.rows[0].id;
    console.log(`✓ Default Organization found (id: ${tenantId}, company_code: DEFAULT).`);

    // 2. Ensure admin user
    const email = 'admin@mediflow.com';
    const password = 'admin123';
    const hashedPassword = await bcrypt.hash(password, 10);

    const userRes = await client.query(
      `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, created_at, updated_at)
       VALUES ($1, $2, NOW(), NOW(), NOW())
       ON CONFLICT (email) DO UPDATE SET encrypted_password = $2
       RETURNING id`,
      [email, hashedPassword]
    );

    const userId = userRes.rows[0].id;

    // 3. Profile
    await client.query(
      `INSERT INTO public.profiles (id, user_id, display_name, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, 'Admin User', NOW(), NOW())
       ON CONFLICT (user_id) DO NOTHING`,
      [userId]
    );

    // 4. User Role (admin)
    try {
      await client.query(
        `INSERT INTO public.user_roles (id, user_id, role, created_at)
         VALUES (gen_random_uuid(), $1, 'admin', NOW())
         ON CONFLICT DO NOTHING`,
        [userId]
      );
    } catch (e) {
      console.log('user_roles note:', e.message);
    }

    // 5. Tenant Membership (owner / admin)
    await client.query(
      `INSERT INTO public.tenant_members (id, tenant_id, user_id, member_role, status, is_default, created_at)
       VALUES (
         gen_random_uuid(),
         $1,
         $2,
         'owner',
         'active',
         TRUE,
         NOW()
       )
       ON CONFLICT (tenant_id, user_id) DO UPDATE SET status = 'active', member_role = 'owner'`,
      [tenantId, userId]
    );

    console.log(`✓ Admin user successfully linked to Default Organization:`);
    console.log(`   Email: ${email}`);
    console.log(`   Password: ${password}`);
    console.log(`   Company ID: DEFAULT`);
    console.log('\n🎉 ALL DATABASE SETUP COMPLETED SUCCESSFULLY!');
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
