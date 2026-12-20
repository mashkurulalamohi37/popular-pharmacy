import pkg from 'pg';
const { Pool } = pkg;
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '../.env') });

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
});

async function verifyAndFixUser() {
  try {
    console.log('🔍 Checking users in database...\n');
    
    // Get all users
    const users = await pool.query('SELECT id, email, created_at FROM auth.users ORDER BY created_at ASC');
    
    if (users.rows.length === 0) {
      console.log('❌ No users found in database!');
      console.log('📋 Creating default admin user...\n');
      
      const bcrypt = await import('bcryptjs');
      const hashedPassword = await bcrypt.default.hash('admin123', 10);
      
      const newUser = await pool.query(
        `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, created_at, updated_at)
         VALUES ($1, $2, NOW(), NOW(), NOW())
         RETURNING id, email`,
        ['admin@mediflow.com', hashedPassword]
      );
      
      const userId = newUser.rows[0].id;
      
      // Create profile
      await pool.query(
        `INSERT INTO public.profiles (id, user_id, display_name, created_at, updated_at)
         VALUES (gen_random_uuid(), $1, $2, NOW(), NOW())
         ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = NOW()`,
        [userId, 'Admin User']
      );
      
      // Assign admin role
      await pool.query(
        `INSERT INTO public.user_roles (user_id, role, created_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (user_id, role) DO NOTHING`,
        [userId, 'admin']
      );
      
      console.log('✅ Admin user created!');
      console.log('   Email: admin@mediflow.com');
      console.log('   Password: admin123');
      console.log('   User ID:', userId);
    } else {
      console.log(`✅ Found ${users.rows.length} user(s) in database:\n`);
      users.rows.forEach((user, index) => {
        console.log(`   ${index + 1}. ID: ${user.id}`);
        console.log(`      Email: ${user.email}`);
        console.log(`      Created: ${user.created_at}\n`);
      });
      
      // Check for admin user
      const adminUser = users.rows.find(u => u.email === 'admin@mediflow.com');
      if (!adminUser) {
        console.log('⚠️  No admin@mediflow.com user found. Creating one...\n');
        
        const bcrypt = await import('bcryptjs');
        const hashedPassword = await bcrypt.default.hash('admin123', 10);
        
        const newUser = await pool.query(
          `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, created_at, updated_at)
           VALUES ($1, $2, NOW(), NOW(), NOW())
           RETURNING id, email`,
          ['admin@mediflow.com', hashedPassword]
        );
        
        const userId = newUser.rows[0].id;
        
        await pool.query(
          `INSERT INTO public.profiles (id, user_id, display_name, created_at, updated_at)
           VALUES (gen_random_uuid(), $1, $2, NOW(), NOW())
           ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = NOW()`,
          [userId, 'Admin User']
        );
        
        await pool.query(
          `INSERT INTO public.user_roles (user_id, role, created_at)
           VALUES ($1, $2, NOW())
           ON CONFLICT (user_id, role) DO NOTHING`,
          [userId, 'admin']
        );
        
        console.log('✅ Admin user created!');
        console.log('   Email: admin@mediflow.com');
        console.log('   Password: admin123');
        console.log('   User ID:', userId);
      }
    }
    
    console.log('\n✅ Verification complete!');
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

verifyAndFixUser();
