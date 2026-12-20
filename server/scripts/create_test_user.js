/**
 * Create a test user for login testing
 * Usage: npm run create-test-user  (uses tsx; see server/package.json)
 */

import { query } from '../config/database.js';
import { resolveUserRoleEnumLabel } from '../lib/user-role-enum.js';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '../.env') });

async function createTestUser() {
  const email = process.env.TEST_USER_EMAIL || 'admin@mediflow.com';
  const password = process.env.TEST_USER_PASSWORD || 'admin123';
  const displayName = process.env.TEST_USER_NAME || 'Admin User';
  const role = process.env.TEST_USER_ROLE || 'admin';

  console.log('Creating test user...');
  console.log(`Email: ${email}`);
  console.log(`Password: ${password}`);
  console.log(`Name: ${displayName}`);
  console.log(`Role: ${role}`);

  const userCheck = await query(
    'SELECT id FROM auth.users WHERE email = $1',
    [email.toLowerCase().trim()]
  );

  if (userCheck.rows.length > 0) {
    console.log(`\n⚠️  User with email ${email} already exists!`);
    console.log('You can use these credentials to login:');
    console.log(`Email: ${email}`);
    console.log(`Password: ${password}`);
    return;
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const normalizedEmail = email.toLowerCase().trim();

  try {
    await query('ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created');
  } catch {
    /* trigger may not exist on minimal DBs */
  }

  await query('BEGIN');

  try {
    const userResult = await query(
      `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, created_at, updated_at)
       VALUES ($1, $2, NOW(), NOW(), NOW())
       RETURNING id, email`,
      [normalizedEmail, hashedPassword]
    );

    const userId = userResult.rows[0].id;
    console.log(`✅ User created with ID: ${userId}`);

    const profileCheck = await query(
      'SELECT user_id FROM public.profiles WHERE user_id = $1',
      [userId]
    );

    if (profileCheck.rows.length === 0) {
      await query(
        `INSERT INTO public.profiles (id, user_id, display_name, created_at, updated_at)
         VALUES (gen_random_uuid(), $1, $2, NOW(), NOW())`,
        [userId, displayName]
      );
      console.log(`✅ Profile created`);
    } else {
      await query(
        `UPDATE public.profiles SET display_name = $1, updated_at = NOW() WHERE user_id = $2`,
        [displayName, userId]
      );
      console.log(`✅ Profile updated`);
    }

    const roleLabel = await resolveUserRoleEnumLabel(role);
    await query(
      `INSERT INTO public.user_roles (id, user_id, role, created_at)
       VALUES (gen_random_uuid(), $1, $2, NOW())
       ON CONFLICT (user_id, role) DO NOTHING`,
      [userId, roleLabel]
    );
    console.log(`✅ Role assigned: ${role}`);

    await query('COMMIT');

    try {
      await query('ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created');
    } catch {
      /* ignore */
    }

    console.log('\n✅ Test user created successfully!');
    console.log('\n📋 Login Credentials:');
    console.log(`   Email: ${email}`);
    console.log(`   Password: ${password}`);
    console.log(`   Role: ${role}`);
    console.log('\n🚀 You can now login with these credentials!');
  } catch (error) {
    await query('ROLLBACK');
    try {
      await query('ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created');
    } catch {
      /* ignore */
    }
    throw error;
  }
}

createTestUser().catch((error) => {
  console.error('\n❌ Error creating test user:');
  console.error(error);

  const msg = error?.message || '';
  if (msg.includes('ECONNREFUSED')) {
    console.error('\n💡 Database connection failed. Check PostgreSQL and server/.env.');
  } else if (msg.includes('relation') && msg.includes('does not exist')) {
    console.error('\n💡 Run migrations first, e.g.: npm run migrate -- 001_create_auth_schema.sql');
  } else if (msg.includes('profiles_user_id_fkey') || msg.includes('user_roles_user_id_fkey') || (msg.includes('violates foreign key') && msg.includes('users'))) {
    console.error('\n💡 Foreign key mismatch: profiles/user_roles must reference auth.users.');
    console.error('   Run: node run-migration.js 046_fix_profile_role_fkeys_to_auth_users.sql');
    console.error('   If you have a half-created user from a failed run, delete that row from auth.users and retry.');
  } else {
    console.error('\n💡 Check the error message above for details.');
  }
  process.exit(1);
});
