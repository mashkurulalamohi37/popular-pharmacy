import { query } from '../config/database.js';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '../.env') });

async function checkAndFixAdminRoles() {
  try {
    console.log('🔍 Checking users and their roles...\n');
    
    // Get all users with their roles
    const users = await query(`
      SELECT 
        u.id, 
        u.email, 
        ur.role,
        u.created_at
      FROM auth.users u
      LEFT JOIN public.user_roles ur ON u.id = ur.user_id
      ORDER BY u.created_at ASC
    `);
    
    console.log(`Found ${users.rows.length} user(s) in database:\n`);
    
    let needsFix = false;
    
    for (const user of users.rows) {
      console.log(`User: ${user.email}`);
      console.log(`  ID: ${user.id}`);
      console.log(`  Role: ${user.role || 'NO ROLE ASSIGNED'}`);
      
      // Check if user needs admin role
      if (!user.role || (user.role.toLowerCase() !== 'admin' && user.role.toLowerCase() !== 'administrator')) {
        console.log(`  ⚠️  User does not have admin role - fixing...`);
        needsFix = true;
        
        // Delete existing role if any
        await query('DELETE FROM public.user_roles WHERE user_id = $1', [user.id]);
        
        // Assign admin role
        await query(
          `INSERT INTO public.user_roles (user_id, role, created_at)
           VALUES ($1, $2, NOW())
           ON CONFLICT (user_id, role) DO NOTHING`,
          [user.id, 'admin']
        );
        
        console.log(`  ✅ Admin role assigned`);
      } else {
        console.log(`  ✅ User has admin role`);
      }
      console.log('');
    }
    
    // Verify all users now have admin role
    const verifyResult = await query(`
      SELECT 
        u.id, 
        u.email, 
        ur.role
      FROM auth.users u
      LEFT JOIN public.user_roles ur ON u.id = ur.user_id
      ORDER BY u.created_at ASC
    `);
    
    const allHaveAdmin = verifyResult.rows.every(u => 
      u.role && (u.role.toLowerCase() === 'admin' || u.role.toLowerCase() === 'administrator')
    );
    
    if (allHaveAdmin) {
      console.log('✅ All users now have admin role!');
    } else {
      console.log('❌ Some users still do not have admin role');
      verifyResult.rows.forEach(u => {
        if (!u.role || (u.role.toLowerCase() !== 'admin' && u.role.toLowerCase() !== 'administrator')) {
          console.log(`  - ${u.email}: ${u.role || 'NO ROLE'}`);
        }
      });
    }
    
    console.log('\n✅ Role check complete!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

checkAndFixAdminRoles();
