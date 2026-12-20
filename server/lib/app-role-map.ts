/**
 * Map SaaS tenant_members.role + legacy user_roles to UI AppRole checks.
 */
export type UiAppRole = 'admin' | 'pharmacist' | 'cashier' | 'customer' | 'platform_admin';

export function resolveAppRoleForUi(
  legacyRole: string | null | undefined,
  tenantRole?: string | null,
  tenantStatus?: string | null
): UiAppRole {
  const lr = String(legacyRole || '').toLowerCase().trim();
  if (lr === 'platform_admin') return 'platform_admin';

  const tr = String(tenantRole || '').toLowerCase().trim();
  const ts = String(tenantStatus || '').toLowerCase().trim();
  // Approved organization owner — full menus including platform admin
  if (ts === 'active' && tr === 'owner') return 'platform_admin';

  if (tr === 'platform_admin') return 'platform_admin';
  if (tr === 'customer') return 'customer';
  if (['owner', 'tenant_admin', 'branch_manager'].includes(tr)) return 'admin';
  if (['pharmacist', 'viewer', 'auditor'].includes(tr)) return 'pharmacist';
  if (tr === 'cashier') return 'cashier';

  const legacy = String(legacyRole || 'cashier').toLowerCase().trim();
  if (legacy === 'platform_admin') return 'platform_admin';
  if (legacy === 'admin') return 'admin';
  if (lr === 'pharmacist') return 'pharmacist';
  if (lr === 'cashier') return 'cashier';
  if (lr === 'customer') return 'customer';
  return 'cashier';
}
