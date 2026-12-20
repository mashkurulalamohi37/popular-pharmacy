/**
 * Add a user directly to the database
 * Usage: node scripts/add_user.js
 * 
 * This script adds a user with:
 * Email: admin@mediflow.com
 * Password: admin123
 * Role: admin
 */

import { query } from '../config/database.ts';
import { resolveUserRoleEnumLabel } from '../lib/user-role-enum.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load environment variables
dotenv.config({ path: join(__dirname, '../.env') });

async function addUser() {
  try {
    const email = 'admin@mediflow.com';
    const password = 'admin123';
    const displayName = 'Admin User';
    const role = 'admin';

    console.log('Adding user to database...');
    console.log(`Email: ${email}`);
    console.log(`Password: ${password}`);
    console.log(`Name: ${displayName}`);
    console.log(`Role: ${role}`);
    console.log('');

    // Check if user already exists
    const userCheck = await query(
      'SELECT id FROM auth.users WHERE email = $1',
      [email.toLowerCase().trim()]
    );

    if (userCheck.rows.length > 0) {
      console.log(`⚠️  User with email ${email} already exists!`);
      console.log('You can login with these credentials:');
      console.log(`Email: ${email}`);
      console.log(`Password: ${password}`);
      return;
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);
    const normalizedEmail = email.toLowerCase().trim();

    // Temporarily disable the trigger to avoid raw_user_meta_data error
    await query('ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created');

    // Start transaction
    await query('BEGIN');

    try {
      // Create user
      const userResult = await query(
        `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, created_at, updated_at)
         VALUES ($1, $2, NOW(), NOW(), NOW())
         RETURNING id, email`,
        [normalizedEmail, hashedPassword]
      );

      const userId = userResult.rows[0].id;
      console.log(`✅ User created with ID: ${userId}`);

      // Create profile (check if it exists first - might be created by trigger)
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
        // Update existing profile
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

      // Commit transaction
      await query('COMMIT');

      // Re-enable the trigger
      await query('ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created');

      console.log('\n✅ User added successfully to database!');
      console.log('\n📋 Login Credentials:');
      console.log(`   Email: ${email}`);
      console.log(`   Password: ${password}`);
      console.log(`   Role: ${role}`);
      console.log('\n🚀 You can now login at http://localhost:5174/auth');
      console.log('   Use these credentials to sign in!');

    } catch (error) {
      await query('ROLLBACK');
      // Re-enable the trigger even on error
      try {
        await query('ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created');
      } catch (e) {
        // Ignore error if trigger is already enabled
      }
      throw error;
    }

  } catch (error) {
    console.error('\n❌ Error adding user:');
    console.error(error);
    
    if (error.message?.includes('ECONNREFUSED')) {
      console.error('\n💡 Database connection failed. Please check:');
      console.error('   1. PostgreSQL is running');
      console.error('   2. Database credentials in server/.env are correct');
      console.error('   3. Database "mediflow" exists');
    } else if (error.message?.includes('relation') && error.message?.includes('does not exist')) {
      console.error('\n💡 Database tables not found. Please run migrations:');
      console.error('   cd server');
      console.error('   npm run migrate');
    } else {
      console.error('\n💡 Check the error message above for details');
    }
    process.exit(1);
  }
}

addUser();

