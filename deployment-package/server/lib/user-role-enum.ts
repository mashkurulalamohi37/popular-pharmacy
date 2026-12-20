import { query } from '../config/database.js';

/**
 * Returns the actual PostgreSQL enum label for user_roles.role (e.g. ADMIN vs admin).
 */
export async function resolveUserRoleEnumLabel(logical: string): Promise<string> {
  const r = await query(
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
    throw new Error(
      `No PostgreSQL enum label on user_roles.role matches "${logical}". Run migrations that define app_role / approle.`
    );
  }
  return r.rows[0].enumlabel as string;
}
