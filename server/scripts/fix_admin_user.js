import { query } from '../config/database.js';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load environment variables
dotenv.config({ path: join(__dirname, '../.env') });

async function fixAdminUser() {
  try {
    const email = 'admin@mediflow.com';
    const password = 'admin123';
    const hashedPassword = await bcrypt.hash(password, 10);
    const normalizedEmail = email.toLowerCase().trim();

    console.log('Checking/creating admin user...');
    console.log(`Email: ${email}`);
    console.log(`Password: ${password}`);

    // Check if user exists
    const userCheck = await query(
      'SELECT id FROM auth.users WHERE email = $1',
      [normalizedEmail]
    );

    if (userCheck.rows.length > 0) {
      console.log('User exists, updating password...');
      await query(
        'UPDATE auth.users SET encrypted_password = $1, updated_at = NOW() WHERE email = $2',
        [hashedPassword, normalizedEmail]
      );
      console.log('✅ Password updated!');
    } else {
      console.log('Creating new user...');
      const userResult = await query(
        `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, created_at, updated_at)
         VALUES ($1, $2, NOW(), NOW(), NOW())
         RETURNING id, email`,
        [normalizedEmail, hashedPassword]
      );
      const userId = userResult.rows[0].id;
      console.log(`✅ User created with ID: ${userId}`);
    }

    const userId = userCheck.rows.length > 0 ? userCheck.rows[0].id : (await query('SELECT id FROM auth.users WHERE email = $1', [normalizedEmail])).rows[0].id;

    // Create/update profile
    try {
      await query(
        `INSERT INTO public.profiles (id, user_id, display_name, created_at, updated_at)
         VALUES (gen_random_uuid(), $1, $2, NOW(), NOW())
         ON CONFLICT (user_id) DO UPDATE SET display_name = $2, updated_at = NOW()`,
        [userId, 'Admin User']
      );
      console.log('✅ Profile created/updated');
    } catch (e) {
      console.log('⚠️ Profile table might not exist or has different schema, skipping...');
      console.log('   Error:', e.message);
    }

    // Create/update role
    try {
      await query(
        `INSERT INTO public.user_roles (user_id, role, created_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (user_id, role) DO NOTHING`,
        [userId, 'admin']
      );
      console.log('✅ Role assigned: admin');
    } catch (e) {
      console.log('⚠️ User_roles table might not exist or role enum issue, skipping...');
      console.log('   Error:', e.message);
    }

    console.log('');
    console.log('✅✅✅ Admin user ready! ✅✅✅');
    console.log('Email: admin@mediflow.com');
    console.log('Password: admin123');
    console.log('');
    console.log('You can now sign in with these credentials!');

  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

fixAdminUser();
