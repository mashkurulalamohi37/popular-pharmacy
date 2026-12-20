/**
 * Script to create a default admin user
 * Run with: npm run create-admin  (from server folder)
 */

import bcrypt from 'bcryptjs';
import pkg from 'pg';
const { Pool } = pkg;
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function resolveUserRoleEnumLabel(logical) {
  try {
    const r = await pool.query(
      `
      SELECT e.enumlabel
      FROM pg_attribute a
      JOIN pg_type t ON a.atttypid = t.oid
      JOIN pg_enum e ON e.enumtypid = t.oid
      WHERE a.attrelid = 'public.user_roles'::regclass
        AND a.attname = 'role'
        AND lower(e.enumlabel) = lower($1)
      LIMIT 1
      `,
      [logical]
    );
    if (r.rows.length === 0) {
      return logical;
    }
    return r.rows[0].enumlabel;
  } catch {
    return logical;
  }
}

dotenv.config({ path: join(__dirname, '..', '.env') });

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

async function createAdminUser() {
  const email = 'admin@mediflow.com';
  const password = 'admin123';
  
  try {
    // Check if user exists
    const checkResult = await pool.query(
      'SELECT id FROM auth.users WHERE email = $1',
      [email.toLowerCase()]
    );
    
    if (checkResult.rows.length > 0) {
      const userId = checkResult.rows[0].id;
      const adminLabel = await resolveUserRoleEnumLabel('admin');
      const prof = await pool.query(
        'SELECT 1 FROM public.profiles WHERE user_id = $1',
        [userId]
      );
      const role = await pool.query(
        'SELECT 1 FROM public.user_roles WHERE user_id = $1 AND lower(role::text) = $2',
        [userId, 'admin']
      );
      if (prof.rows.length > 0 && role.rows.length > 0) {
        const defaultTenant = await pool.query("SELECT id FROM public.tenants WHERE slug = 'default' LIMIT 1");
        if (defaultTenant.rows.length > 0) {
          const tenantId = defaultTenant.rows[0].id;
          await pool.query(
            `INSERT INTO public.tenant_members (id, tenant_id, user_id, member_role, status, is_default, created_at)
             VALUES (gen_random_uuid(), $1, $2, 'owner', 'active', TRUE, NOW())
             ON CONFLICT (tenant_id, user_id) DO UPDATE SET status = 'active', member_role = 'owner'`,
            [tenantId, userId]
          );
        }
        console.log('✅ Admin user already exists:', email);
        console.log('   Password:', password);
        return;
      }
      console.log('ℹ️  User exists but profile or admin role is missing — fixing...');
      try {
        await pool.query('ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created');
      } catch {
        /* no trigger */
      }
      try {
        await pool.query(
          `INSERT INTO public.profiles (id, user_id, display_name, created_at, updated_at)
           VALUES (gen_random_uuid(), $1, $2, NOW(), NOW())
           ON CONFLICT (user_id) DO NOTHING`,
          [userId, 'Admin User']
        );
        await pool.query('DELETE FROM public.user_roles WHERE user_id = $1', [userId]);
        await pool.query(
          `INSERT INTO public.user_roles (id, user_id, role, created_at)
           VALUES (gen_random_uuid(), $1, $2, NOW())`,
          [userId, adminLabel]
        );
        console.log('✅ Profile and admin role ensured.');
        console.log('   Email:', email);
        console.log('   Password unchanged (use your existing password or reset in DB).');
      } finally {
        try {
          await pool.query('ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created');
        } catch {
          /* ignore */
        }
      }
      return;
    }
    
    const adminLabel = await resolveUserRoleEnumLabel('admin');

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);
    
    try {
      await pool.query('ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created');
    } catch {
      /* trigger may not exist */
    }

    try {
      // Create user
      const userResult = await pool.query(
        `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, created_at, updated_at)
         VALUES ($1, $2, NOW(), NOW(), NOW())
         RETURNING id, email`,
        [email.toLowerCase(), hashedPassword]
      );
      
      const userId = userResult.rows[0].id;
      
      // Create profile
      await pool.query(
        `INSERT INTO public.profiles (id, user_id, display_name, created_at, updated_at)
         VALUES (gen_random_uuid(), $1, $2, NOW(), NOW())
         ON CONFLICT (user_id) DO NOTHING`,
        [userId, 'Admin User']
      );
      
      // Assign admin role
      await pool.query(
        `INSERT INTO public.user_roles (id, user_id, role, created_at)
         VALUES (gen_random_uuid(), $1, $2, NOW())
         ON CONFLICT (user_id, role) DO NOTHING`,
        [userId, adminLabel]
      );

      // Link to default tenant as owner
      const defaultTenant = await pool.query("SELECT id FROM public.tenants WHERE slug = 'default' LIMIT 1");
      if (defaultTenant.rows.length > 0) {
        const tenantId = defaultTenant.rows[0].id;
        await pool.query(
          `INSERT INTO public.tenant_members (id, tenant_id, user_id, member_role, status, is_default, created_at)
           VALUES (gen_random_uuid(), $1, $2, 'owner', 'active', TRUE, NOW())
           ON CONFLICT (tenant_id, user_id) DO UPDATE SET status = 'active', member_role = 'owner'`,
          [tenantId, userId]
        );
      }
    } finally {
      try {
        await pool.query('ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created');
      } catch {
        /* ignore */
      }
    }
    
    console.log('✅ Admin user created successfully!');
    console.log('   Email:', email);
    console.log('   Password:', password);
    console.log('   Role: admin');
    
  } catch (error) {
    console.error('❌ Error creating admin user:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

createAdminUser();

