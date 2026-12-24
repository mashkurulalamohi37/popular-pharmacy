import { query } from '../config/database.js';

/** Default SaaS operator — keeps pharmacy admin role and all existing menus. */
export const DEFAULT_PLATFORM_OPERATOR_EMAIL = 'admin@mediflow.com';

export function normalizeOperatorEmail(email: string | null | undefined): string {
  return String(email || '').trim().toLowerCase();
}

export function isDefaultPlatformOperatorEmail(email: string | null | undefined): boolean {
  return normalizeOperatorEmail(email) === DEFAULT_PLATFORM_OPERATOR_EMAIL;
}

/** Platform console access: explicit platform_admin role OR default operator email.
 * Tenant owners are never operators, even if a leftover platform_admin role remains. */
export async function isPlatformOperator(userId: string): Promise<boolean> {
  const userResult = await query('SELECT email FROM auth.users WHERE id = $1', [userId]);
  if (isDefaultPlatformOperatorEmail(userResult.rows[0]?.email as string)) {
    return true;
  }

  const ownerResult = await query(
    `SELECT 1
     FROM public.tenant_members
     WHERE user_id = $1 AND member_role = 'owner' AND status = 'active'
     LIMIT 1`,
    [userId]
  );
  if (ownerResult.rows.length > 0) {
    return false;
  }

  const roleResult = await query(
    'SELECT role FROM public.user_roles WHERE user_id = $1 LIMIT 1',
    [userId]
  );
  return String(roleResult.rows[0]?.role || '').toLowerCase() === 'platform_admin';
}
