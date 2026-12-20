import { query } from '../config/database.js';
import { resolveTenantByCompanyCodeOrSlug } from './tenant-context.js';

export type JoinAccountType = 'staff' | 'customer';

/**
 * Staff self-signup: request access to a pharmacy workspace (owner must approve).
 */
export async function requestStaffJoin(
  userId: string,
  companyCode: string
): Promise<{ tenantId: string; membershipId: string; alreadyPending: boolean }> {
  const resolved = await resolveTenantByCompanyCodeOrSlug(companyCode.trim());
  if (!resolved) {
    throw new Error('COMPANY_NOT_FOUND');
  }

  const tenantId = resolved.tenant_id;
  const tenantStatus = resolved.tenant_status ?? 'active';
  if (tenantStatus !== 'active') {
    throw new Error('TENANT_NOT_ACCEPTING_MEMBERS');
  }

  const existing = await query(
    `SELECT id, status FROM public.tenant_members
     WHERE tenant_id = $1 AND user_id = $2`,
    [tenantId, userId]
  );

  if (existing.rows.length > 0) {
    const row = existing.rows[0] as { id: string; status: string };
    if (row.status === 'active') {
      throw new Error('ALREADY_MEMBER');
    }
    if (row.status === 'invited') {
      return { tenantId, membershipId: String(row.id), alreadyPending: true };
    }
    throw new Error('MEMBERSHIP_NOT_AVAILABLE');
  }

  const insert = await query(
    `INSERT INTO public.tenant_members (tenant_id, user_id, member_role, status, is_default, invited_at, joined_at)
     VALUES ($1, $2, 'cashier', 'invited', TRUE, NOW(), NULL)
     RETURNING id`,
    [tenantId, userId]
  );

  return {
    tenantId,
    membershipId: String(insert.rows[0].id),
    alreadyPending: false,
  };
}

/**
 * Customer self-signup: link portal account to pharmacy (owner must activate).
 */
export async function requestCustomerPharmacyLink(
  userId: string,
  companyCode: string,
  profile: { displayName?: string; email?: string; phone?: string }
): Promise<{ tenantId: string; customerId: string; alreadyPending: boolean }> {
  const resolved = await resolveTenantByCompanyCodeOrSlug(companyCode.trim());
  if (!resolved) {
    throw new Error('COMPANY_NOT_FOUND');
  }

  const tenantId = resolved.tenant_id;
  const tenantStatus = resolved.tenant_status ?? 'active';
  if (tenantStatus !== 'active') {
    throw new Error('TENANT_NOT_ACCEPTING_MEMBERS');
  }

  const existingCustomer = await query(
    `SELECT id, tenant_id, is_active FROM public.customers WHERE user_id = $1 LIMIT 1`,
    [userId]
  );

  if (existingCustomer.rows.length > 0) {
    const row = existingCustomer.rows[0] as {
      id: string;
      tenant_id: string | null;
      is_active: boolean;
    };
    if (row.tenant_id && String(row.tenant_id) !== tenantId) {
      throw new Error('CUSTOMER_LINKED_OTHER_PHARMACY');
    }
    if (row.is_active) {
      throw new Error('ALREADY_APPROVED');
    }
    await query(
      `UPDATE public.customers
       SET tenant_id = $1, is_active = FALSE, updated_at = NOW()
       WHERE id = $2`,
      [tenantId, row.id]
    );
    return { tenantId, customerId: String(row.id), alreadyPending: true };
  }

  const name = profile.displayName?.trim() || profile.email?.split('@')[0] || 'Customer';
  const insert = await query(
    `INSERT INTO public.customers (name, phone, email, user_id, tenant_id, is_active, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, FALSE, NOW(), NOW())
     RETURNING id`,
    [
      name,
      profile.phone?.trim() || null,
      profile.email?.trim() || null,
      userId,
      tenantId,
    ]
  );

  return {
    tenantId,
    customerId: String(insert.rows[0].id),
    alreadyPending: false,
  };
}
