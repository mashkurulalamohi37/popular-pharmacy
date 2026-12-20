import { query } from '../config/database.js';
import { resolveAppRoleForUi, type UiAppRole } from './app-role-map.js';

export interface TenantRoleRow {
  id: string;
  tenant_id: string;
  name: string;
  slug: string;
  description: string | null;
  is_system: boolean;
  is_full_access: boolean;
  legacy_app_role: string | null;
  created_at: string;
  updated_at: string;
  menu_keys?: string[];
  member_count?: number;
}

const SYSTEM_ROLE_SEEDS: Array<{
  name: string;
  slug: string;
  legacy_app_role: UiAppRole | null;
  is_full_access: boolean;
  description: string;
}> = [
  {
    name: 'Administrator',
    slug: 'administrator',
    legacy_app_role: 'admin',
    is_full_access: true,
    description: 'Full access to all menus',
  },
  {
    name: 'Pharmacist',
    slug: 'pharmacist',
    legacy_app_role: 'pharmacist',
    is_full_access: false,
    description: 'Inventory, dispensing, stock operations',
  },
  {
    name: 'Cashier',
    slug: 'cashier',
    legacy_app_role: 'cashier',
    is_full_access: false,
    description: 'POS and sales history',
  },
];

/** Default menu keys by legacy app role (aligned with frontend navigation-registry). */
export function defaultMenuKeysForLegacyAppRole(role: string): string[] {
  const r = String(role || 'cashier').toLowerCase() as UiAppRole;
  if (r === 'admin' || r === 'platform_admin') {
    return ['*'];
  }
  const pharmacistPrefixes = [
    '/',
    '/pos',
    '/prescriptions',
    '/dispensing',
    '/patients',
    '/sales-history',
    '/inventory',
    '/opening-stock',
    '/adjustment',
    '/requisition',
    '/purchasing',
    '/receive',
    '/stock',
    '/item-stock-report',
    '/batch-stock-report',
    '/alerts',
  ];
  const cashierKeys = ['/', '/pos', '/sales-history'];
  if (r === 'pharmacist') {
    return pharmacistPrefixes;
  }
  return cashierKeys;
}

function menuKeyMatchesGrant(menuKey: string, grant: string): boolean {
  if (grant === '*') return true;
  if (grant === menuKey) return true;
  if (menuKey.startsWith(`${grant}/`)) return true;
  if (grant.startsWith('group:') && menuKey.startsWith(grant)) return true;
  return false;
}

export function menuKeysInclude(menuKey: string, allowed: string[]): boolean {
  if (allowed.includes('*')) return true;
  return allowed.some((g) => menuKeyMatchesGrant(menuKey, g));
}

export async function ensureDefaultTenantRoles(tenantId: string): Promise<void> {
  for (const seed of SYSTEM_ROLE_SEEDS) {
    const existing = await query(
      `SELECT id, is_full_access FROM public.tenant_roles
       WHERE tenant_id = $1 AND slug = $2`,
      [tenantId, seed.slug]
    );
    let roleId: string;
    if (existing.rows.length === 0) {
      const ins = await query(
        `INSERT INTO public.tenant_roles
           (tenant_id, name, slug, description, is_system, is_full_access, legacy_app_role)
         VALUES ($1, $2, $3, $4, TRUE, $5, $6)
         RETURNING id`,
        [
          tenantId,
          seed.name,
          seed.slug,
          seed.description,
          seed.is_full_access,
          seed.legacy_app_role,
        ]
      );
      roleId = String(ins.rows[0].id);
    } else {
      roleId = String(existing.rows[0].id);
      await query(
        `UPDATE public.tenant_roles
         SET is_full_access = $1, legacy_app_role = $2, description = $3, updated_at = NOW()
         WHERE id = $4`,
        [seed.is_full_access, seed.legacy_app_role, seed.description, roleId]
      );
    }

    if (!seed.is_full_access && seed.legacy_app_role) {
      const keys = defaultMenuKeysForLegacyAppRole(seed.legacy_app_role).filter((k) => k !== '*');
      await query(`DELETE FROM public.tenant_role_menu_grants WHERE tenant_role_id = $1`, [roleId]);
      for (const menuKey of keys) {
        await query(
          `INSERT INTO public.tenant_role_menu_grants (tenant_role_id, menu_key)
           VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [roleId, menuKey]
        );
      }
    }
  }
}

export async function listTenantRoles(tenantId: string): Promise<TenantRoleRow[]> {
  try {
    await ensureDefaultTenantRoles(tenantId);
  } catch (error) {
    console.warn('ensureDefaultTenantRoles failed:', error);
  }
  try {
    const roles = await query(
      `SELECT tr.*,
              (SELECT COUNT(*)::int FROM public.tenant_members tm
               WHERE tm.tenant_role_id = tr.id AND tm.tenant_id = tr.tenant_id) AS member_count
       FROM public.tenant_roles tr
       WHERE tr.tenant_id = $1
       ORDER BY tr.is_system DESC, tr.name ASC`,
      [tenantId]
    );
    const out: TenantRoleRow[] = [];
    for (const row of roles.rows) {
      const grants = await query(
        `SELECT menu_key FROM public.tenant_role_menu_grants WHERE tenant_role_id = $1 ORDER BY menu_key`,
        [row.id]
      );
      out.push({
        ...(row as TenantRoleRow),
        menu_keys: grants.rows.map((g) => String((g as { menu_key: string }).menu_key)),
      });
    }
    return out;
  } catch (error) {
    console.warn('listTenantRoles query failed:', error);
    return [];
  }
}

export async function getTenantRoleById(
  tenantId: string,
  roleId: string
): Promise<TenantRoleRow | null> {
  const result = await query(
    `SELECT * FROM public.tenant_roles WHERE id = $1 AND tenant_id = $2`,
    [roleId, tenantId]
  );
  if (!result.rows.length) return null;
  const row = result.rows[0] as TenantRoleRow;
  const grants = await query(
    `SELECT menu_key FROM public.tenant_role_menu_grants WHERE tenant_role_id = $1`,
    [roleId]
  );
  row.menu_keys = grants.rows.map((g) => String((g as { menu_key: string }).menu_key));
  return row;
}

export async function createTenantRole(
  tenantId: string,
  input: { name: string; description?: string; menu_keys?: string[] }
): Promise<TenantRoleRow> {
  const name = String(input.name || '').trim();
  if (!name) throw new Error('NAME_REQUIRED');
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  const ins = await query(
    `INSERT INTO public.tenant_roles (tenant_id, name, slug, description, is_system, is_full_access)
     VALUES ($1, $2, $3, $4, FALSE, FALSE)
     RETURNING *`,
    [tenantId, name, slug || 'role', input.description?.trim() || null]
  );
  const role = ins.rows[0] as TenantRoleRow;
  if (input.menu_keys?.length) {
    await setRoleMenuKeys(tenantId, role.id, input.menu_keys);
  }
  return (await getTenantRoleById(tenantId, role.id))!;
}

export async function updateTenantRole(
  tenantId: string,
  roleId: string,
  input: { name?: string; description?: string }
): Promise<TenantRoleRow> {
  const existing = await getTenantRoleById(tenantId, roleId);
  if (!existing) throw new Error('NOT_FOUND');
  const name = input.name !== undefined ? String(input.name).trim() : existing.name;
  if (!name) throw new Error('NAME_REQUIRED');
  await query(
    `UPDATE public.tenant_roles
     SET name = $1, description = $2, updated_at = NOW()
     WHERE id = $3 AND tenant_id = $4`,
    [name, input.description?.trim() ?? existing.description, roleId, tenantId]
  );
  return (await getTenantRoleById(tenantId, roleId))!;
}

export async function deleteTenantRole(tenantId: string, roleId: string): Promise<void> {
  const existing = await getTenantRoleById(tenantId, roleId);
  if (!existing) throw new Error('NOT_FOUND');
  if (existing.is_system) throw new Error('SYSTEM_ROLE');
  const members = await query(
    `SELECT COUNT(*)::int AS c FROM public.tenant_members WHERE tenant_role_id = $1`,
    [roleId]
  );
  if (Number(members.rows[0]?.c) > 0) throw new Error('ROLE_IN_USE');
  await query(`DELETE FROM public.tenant_roles WHERE id = $1 AND tenant_id = $2`, [
    roleId,
    tenantId,
  ]);
}

export async function setRoleMenuKeys(
  tenantId: string,
  roleId: string,
  menuKeys: string[]
): Promise<TenantRoleRow> {
  const existing = await getTenantRoleById(tenantId, roleId);
  if (!existing) throw new Error('NOT_FOUND');
  if (existing.is_full_access) {
    return existing;
  }
  const unique = [...new Set(menuKeys.map((k) => String(k).trim()).filter(Boolean))];
  await query(`DELETE FROM public.tenant_role_menu_grants WHERE tenant_role_id = $1`, [roleId]);
  for (const menuKey of unique) {
    await query(
      `INSERT INTO public.tenant_role_menu_grants (tenant_role_id, menu_key) VALUES ($1, $2)`,
      [roleId, menuKey]
    );
  }
  return (await getTenantRoleById(tenantId, roleId))!;
}

export async function assignMemberTenantRole(
  tenantId: string,
  membershipId: string,
  tenantRoleId: string | null
): Promise<void> {
  if (tenantRoleId) {
    const role = await getTenantRoleById(tenantId, tenantRoleId);
    if (!role) throw new Error('ROLE_NOT_FOUND');
  }
  const result = await query(
    `UPDATE public.tenant_members
     SET tenant_role_id = $1
     WHERE id = $2 AND tenant_id = $3 AND status = 'active'
     RETURNING user_id`,
    [tenantRoleId, membershipId, tenantId]
  );
  if (!result.rows.length) throw new Error('NOT_FOUND');
}

export async function assignMemberTenantRoleByUserId(
  tenantId: string,
  userId: string,
  tenantRoleId: string | null
): Promise<void> {
  const member = await query(
    `SELECT id FROM public.tenant_members
     WHERE tenant_id = $1 AND user_id = $2 AND status = 'active'`,
    [tenantId, userId]
  );
  if (!member.rows.length) throw new Error('NOT_FOUND');
  await assignMemberTenantRole(tenantId, String(member.rows[0].id), tenantRoleId);
}

export interface MenuAccessResolution {
  allowed_menu_keys: string[] | null;
  menu_access_unrestricted: boolean;
  tenant_role_id: string | null;
  tenant_role_name: string | null;
}

export async function resolveMenuAccessForMember(
  tenantId: string,
  userId: string,
  membershipId: string | null,
  legacyRole: string,
  memberRole: string | null,
  tenantStatus: string | null
): Promise<MenuAccessResolution> {
  const uiRole = resolveAppRoleForUi(legacyRole, memberRole, tenantStatus);
  const mr = String(memberRole || '').toLowerCase();

  if (['owner', 'tenant_admin'].includes(mr) || uiRole === 'platform_admin') {
    return {
      allowed_menu_keys: null,
      menu_access_unrestricted: true,
      tenant_role_id: null,
      tenant_role_name: null,
    };
  }

  let membershipRow: {
    tenant_role_id: string | null;
    status: string;
  } | null = null;

  if (membershipId) {
    const m = await query(
      `SELECT tenant_role_id, status FROM public.tenant_members
       WHERE id = $1 AND tenant_id = $2 AND user_id = $3`,
      [membershipId, tenantId, userId]
    );
    membershipRow = (m.rows[0] as { tenant_role_id: string | null; status: string } | undefined) ?? null;
  } else {
    const m = await query(
      `SELECT tenant_role_id, status FROM public.tenant_members
       WHERE tenant_id = $1 AND user_id = $2 AND status = 'active'
       ORDER BY is_default DESC LIMIT 1`,
      [tenantId, userId]
    );
    membershipRow = (m.rows[0] as { tenant_role_id: string | null; status: string } | undefined) ?? null;
  }

  if (!membershipRow || membershipRow.status === 'invited') {
    return {
      allowed_menu_keys: [],
      menu_access_unrestricted: false,
      tenant_role_id: null,
      tenant_role_name: null,
    };
  }

  const tenantRoleId = membershipRow.tenant_role_id
    ? String(membershipRow.tenant_role_id)
    : null;

  if (!tenantRoleId) {
    const keys = defaultMenuKeysForLegacyAppRole(uiRole);
    const unrestricted = keys.includes('*');
    return {
      allowed_menu_keys: unrestricted ? null : keys,
      menu_access_unrestricted: unrestricted,
      tenant_role_id: null,
      tenant_role_name: null,
    };
  }

  const role = await getTenantRoleById(tenantId, tenantRoleId);
  if (!role) {
    return {
      allowed_menu_keys: defaultMenuKeysForLegacyAppRole(uiRole).filter((k) => k !== '*'),
      menu_access_unrestricted: false,
      tenant_role_id: null,
      tenant_role_name: null,
    };
  }

  if (role.is_full_access) {
    return {
      allowed_menu_keys: null,
      menu_access_unrestricted: true,
      tenant_role_id: role.id,
      tenant_role_name: role.name,
    };
  }

  return {
    allowed_menu_keys: role.menu_keys ?? [],
    menu_access_unrestricted: false,
    tenant_role_id: role.id,
    tenant_role_name: role.name,
  };
}

export async function findTenantRoleIdByLegacySlug(
  tenantId: string,
  legacyRole: string
): Promise<string | null> {
  await ensureDefaultTenantRoles(tenantId);
  const slugMap: Record<string, string> = {
    admin: 'administrator',
    pharmacist: 'pharmacist',
    cashier: 'cashier',
  };
  const slug = slugMap[String(legacyRole || '').toLowerCase()];
  if (!slug) return null;
  const result = await query(
    `SELECT id FROM public.tenant_roles WHERE tenant_id = $1 AND slug = $2`,
    [tenantId, slug]
  );
  return result.rows[0] ? String(result.rows[0].id) : null;
}
