/**
 * Promote a user to admin (app_role enum: admin | pharmacist | cashier).
 * Usage: PROMOTE_EMAIL=you@example.com npm run promote-admin
 * Default email: admin@mediflow.com
 */

import { query } from '../config/database.js';
import { resolveUserRoleEnumLabel } from '../lib/user-role-enum.js';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '../.env') });

async function setAdminRole() {
  const email =
    process.env.PROMOTE_EMAIL ||
    process.argv[2] ||
    'admin@mediflow.com';
  const normalizedEmail = email.toLowerCase().trim();

  console.log(`Promoting user ${normalizedEmail} to admin...`);

  const userResult = await query(
    'SELECT id FROM auth.users WHERE email = $1',
    [normalizedEmail]
  );

  if (userResult.rows.length === 0) {
    console.error(`No user found with email: ${normalizedEmail}\n`);
    const any = await query(
      'SELECT email FROM auth.users ORDER BY created_at ASC NULLS LAST LIMIT 15'
    );
    if (any.rows.length > 0) {
      console.error('Users currently in auth.users:');
      any.rows.forEach((r) => console.error(`  - ${r.email}`));
      console.error(
        '\nRun promote for one of them, e.g.:\n  npm run promote-admin -- you@email.com\n\nOr create admin@mediflow.com / admin123:\n  npm run create-admin\n'
      );
    } else {
      console.error(
        'No users in the database. Create one with:\n  npm run create-admin\n  or\n  npm run create-test-user\n'
      );
    }
    process.exit(1);
  }

  const userId = userResult.rows[0].id;
  console.log('User ID:', userId);

  await query('DELETE FROM public.user_roles WHERE user_id = $1', [userId]);
  console.log('Cleared existing roles');

  const adminLabel = await resolveUserRoleEnumLabel('admin');
  await query(
    `INSERT INTO public.user_roles (id, user_id, role, created_at)
     VALUES (gen_random_uuid(), $1, $2, NOW())`,
    [userId, adminLabel]
  );
  console.log('✅ Role set to admin');

  console.log('\nSign out and sign in again (or refresh) so your session picks up the new role.');
  process.exit(0);
}

setAdminRole().catch((err) => {
  console.error(err);
  process.exit(1);
});
