import { query } from '../config/database.js';

const ROLE_ALIASES: Record<string, string> = {
  admin: 'tenant_admin',
  member: 'viewer',
  owner: 'owner',
};

export function normalizeMembershipRole(role: string): string {
  const r = role.toLowerCase();
  return ROLE_ALIASES[r] ?? r;
}

export async function membershipHasPermission(
  memberRole: string,
  permissionCode: string
): Promise<boolean> {
  const role = normalizeMembershipRole(memberRole);
  if (role === 'owner') return permissionCode !== 'platform.tenants';

  const result = await query(
    `SELECT 1 FROM public.saas_role_permissions
     WHERE role IN ($1, $2) AND permission_code = $3
     LIMIT 1`,
    [role, memberRole, permissionCode]
  );
  return result.rows.length > 0;
}

export async function requirePermission(
  memberRole: string | undefined,
  permissionCode: string
): Promise<{ allowed: true } | { allowed: false; message: string }> {
  if (!memberRole) {
    return { allowed: false, message: 'No role assigned for this organization' };
  }
  const ok = await membershipHasPermission(memberRole, permissionCode);
  if (!ok) {
    return { allowed: false, message: 'Permission denied' };
  }
  return { allowed: true };
}

/** Permission codes for the current membership role (for JWT/session UI). */
export async function listPermissionsForRole(memberRole: string): Promise<string[]> {
  const role = normalizeMembershipRole(memberRole);
  if (role === 'owner') {
    const result = await query(
      `SELECT code FROM public.saas_permissions WHERE code <> 'platform.tenants' ORDER BY code`
    );
    return result.rows.map((r) => String(r.code));
  }
  const result = await query(
    `SELECT DISTINCT permission_code
     FROM public.saas_role_permissions
     WHERE role IN ($1, $2)
     ORDER BY permission_code`,
    [role, memberRole]
  );
  return result.rows.map((r) => String(r.permission_code));
}
