import express from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../config/database.js';
import { authenticateToken } from '../middleware/auth.js';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import { getSafeErrorMessage } from '../lib/errors.js';
import { resolveUserRoleEnumLabel } from '../lib/user-role-enum.js';
import { assertPlanAllowsUsers } from '../lib/tenant-context.js';
import { getPlan } from '../lib/subscription-plans.js';

const router = express.Router();

async function requireAdmin(req: express.Request, res: express.Response): Promise<boolean> {
  const userId = req.user?.userId;
  const tenantId = req.tenantId;
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
  if (tenantId) {
    const { userCanManageMemberApprovals } = await import('../lib/tenant-member-approval.js');
    if (await userCanManageMemberApprovals(userId, tenantId)) {
      return true;
    }
  }
  const roleResult = await query(
    'SELECT role FROM public.user_roles WHERE user_id = $1 LIMIT 1',
    [userId]
  );
  const role = String(roleResult.rows[0]?.role || '').toLowerCase();
  if (role !== 'admin' && role !== 'platform_admin') {
    res.status(403).json({ error: 'Admin access required' });
    return false;
  }
  return true;
}

async function getProfiles(req: express.Request, res: express.Response) {
  try {
    const tenantId = req.tenantId;
    const { order, orderDir } = req.query;
    let orderBy = 'p.created_at DESC';
    if (order && typeof order === 'string') {
      const col = order === 'email' ? 'u.email' : `p.${order}`;
      orderBy = `${col} ${orderDir === 'desc' ? 'DESC' : 'ASC'}`;
    }

    try {
      const result = await query(
        `SELECT 
          p.id,
          p.user_id,
          p.display_name,
          p.phone,
          p.created_at,
          u.email,
          ur.role,
          ur.id AS role_id,
          c.id AS customer_id,
          tm.member_role AS tenant_member_role,
          tm.id AS membership_id,
          tm.tenant_role_id,
          tr.name AS tenant_role_name
        FROM public.profiles p
        INNER JOIN auth.users u ON p.user_id = u.id
        INNER JOIN public.tenant_members tm ON tm.user_id = p.user_id AND tm.tenant_id = $1 AND COALESCE(tm.status, 'active') = 'active'
        LEFT JOIN public.user_roles ur ON p.user_id = ur.user_id
        LEFT JOIN public.customers c ON c.user_id = p.user_id
        LEFT JOIN public.tenant_roles tr ON tr.id = tm.tenant_role_id
        ORDER BY ${orderBy}`,
        [tenantId]
      );
      return res.json(result.rows);
    } catch (primaryError) {
      console.warn('Get users full query failed, using fallback:', primaryError);
      const result = await query(
        `SELECT 
          p.id,
          p.user_id,
          p.display_name,
          p.phone,
          p.created_at,
          u.email,
          ur.role,
          ur.id AS role_id,
          tm.member_role AS tenant_member_role,
          tm.id AS membership_id
        FROM public.profiles p
        INNER JOIN auth.users u ON p.user_id = u.id
        INNER JOIN public.tenant_members tm ON tm.user_id = p.user_id AND tm.tenant_id = $1
        LEFT JOIN public.user_roles ur ON p.user_id = ur.user_id
        ORDER BY ${orderBy}`,
        [tenantId]
      );
      return res.json(result.rows);
    }
  } catch (error) {
    console.error('Get profiles/users error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
}

router.get('/', ...authenticateWithTenant, (req, res, next) => {
  getProfiles(req, res).catch(next);
});

/** Pending staff + customer portal access requests for owner approval. */
router.get('/pending-approvals', ...authenticateWithTenant, async (req, res) => {
  try {
    if (!(await requireAdmin(req, res))) return;
    const tenantId = req.tenantId!;
    const {
      listPendingStaffMembers,
      listPendingCustomerPortalUsers,
    } = await import('../lib/tenant-member-approval.js');
    const [staff, customers] = await Promise.all([
      listPendingStaffMembers(tenantId),
      listPendingCustomerPortalUsers(tenantId),
    ]);
    res.json({ staff, customers });
  } catch (error) {
    console.error('List pending approvals error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post(
  '/pending-approvals/staff/:membershipId/approve',
  ...authenticateWithTenant,
  async (req, res) => {
    try {
      if (!(await requireAdmin(req, res))) return;
      const tenantId = req.tenantId!;
      const { membershipId } = req.params;
      const { role, tenant_role_id } = req.body as { role?: string; tenant_role_id?: string };
      const { approveStaffMember } = await import('../lib/tenant-member-approval.js');
      await approveStaffMember(
        tenantId,
        membershipId,
        String(role || 'cashier'),
        tenant_role_id ?? null
      );
      res.json({ success: true, message: 'Staff member approved' });
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg === 'NOT_FOUND' || msg === 'NOT_PENDING') {
        return res.status(400).json({ error: 'Request not found or already processed' });
      }
      if (msg === 'INVALID_ROLE') {
        return res.status(400).json({ error: 'Invalid role. Use admin, pharmacist, or cashier.' });
      }
      if (msg === 'INVALID_TENANT_ROLE') {
        return res.status(400).json({ error: 'Invalid menu role selected.' });
      }
      res.status(500).json({ error: getSafeErrorMessage(error, 'Approval failed') });
    }
  }
);

router.post(
  '/pending-approvals/staff/:membershipId/reject',
  ...authenticateWithTenant,
  async (req, res) => {
    try {
      if (!(await requireAdmin(req, res))) return;
      const tenantId = req.tenantId!;
      const { rejectStaffMember } = await import('../lib/tenant-member-approval.js');
      await rejectStaffMember(tenantId, req.params.membershipId);
      res.json({ success: true, message: 'Staff request rejected' });
    } catch (error) {
      if (error instanceof Error && error.message === 'NOT_FOUND') {
        return res.status(400).json({ error: 'Request not found or already processed' });
      }
      res.status(500).json({ error: getSafeErrorMessage(error, 'Rejection failed') });
    }
  }
);

router.post(
  '/pending-approvals/customers/:customerId/approve',
  ...authenticateWithTenant,
  async (req, res) => {
    try {
      if (!(await requireAdmin(req, res))) return;
      const tenantId = req.tenantId!;
      const { approveCustomerPortal } = await import('../lib/tenant-member-approval.js');
      await approveCustomerPortal(tenantId, req.params.customerId);
      res.json({ success: true, message: 'Customer portal access approved' });
    } catch (error) {
      if (error instanceof Error && error.message === 'NOT_FOUND') {
        return res.status(400).json({ error: 'Request not found or already processed' });
      }
      res.status(500).json({ error: getSafeErrorMessage(error, 'Approval failed') });
    }
  }
);

router.post(
  '/pending-approvals/customers/:customerId/reject',
  ...authenticateWithTenant,
  async (req, res) => {
    try {
      if (!(await requireAdmin(req, res))) return;
      const tenantId = req.tenantId!;
      const { rejectCustomerPortal } = await import('../lib/tenant-member-approval.js');
      await rejectCustomerPortal(tenantId, req.params.customerId);
      res.json({ success: true, message: 'Customer request rejected' });
    } catch (error) {
      if (error instanceof Error && error.message === 'NOT_FOUND') {
        return res.status(400).json({ error: 'Request not found or already processed' });
      }
      res.status(500).json({ error: getSafeErrorMessage(error, 'Rejection failed') });
    }
  }
);

router.get('/roles', ...authenticateWithTenant, async (req, res) => {
  try {
    if (!(await requireAdmin(req, res))) return;
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(403).json({ error: 'Organization context required' });
    }
    const result = await query(
      `SELECT ur.*
       FROM public.user_roles ur
       INNER JOIN public.tenant_members tm ON tm.user_id = ur.user_id
       WHERE tm.tenant_id = $1
       ORDER BY ur.created_at DESC`,
      [tenantId]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Get user roles error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

/** Admin: create staff portal user (not customer self-signup). */
router.post('/', ...authenticateWithTenant, async (req, res) => {
  try {
    if (!(await requireAdmin(req, res))) return;
    const tenantId = req.tenantId!;

    const tenantRow = await query('SELECT plan_code FROM public.tenants WHERE id = $1', [tenantId]);
    const plan = await getPlan(String(tenantRow.rows[0]?.plan_code || 'trial'));
    if (plan) {
      await assertPlanAllowsUsers(tenantId, plan);
    }

    const { email, password, displayName, phone, role } = req.body as {
      email?: string;
      password?: string;
      displayName?: string;
      phone?: string;
      role?: string;
    };

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long' });
    }

    const allowed = ['admin', 'pharmacist', 'cashier', 'customer'];
    const normalizedRole = String(role || 'cashier').toLowerCase();
    if (!allowed.includes(normalizedRole)) {
      return res.status(400).json({ error: `Invalid role. Allowed: ${allowed.join(', ')}` });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existing = await query('SELECT id FROM auth.users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'User already exists with this email' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const userResult = await query(
      `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, created_at, updated_at)
       VALUES ($1, $2, NOW(), NOW(), NOW())
       RETURNING id, email`,
      [normalizedEmail, hashedPassword]
    );
    const userId = userResult.rows[0].id;

    await query(
      `INSERT INTO public.profiles (id, user_id, display_name, phone, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, $2, $3, NOW(), NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         phone = COALESCE(EXCLUDED.phone, profiles.phone),
         updated_at = NOW()`,
      [userId, displayName || normalizedEmail.split('@')[0], phone || null]
    );

    await query('DELETE FROM public.user_roles WHERE user_id = $1', [userId]);
    const enumLabel = await resolveUserRoleEnumLabel(normalizedRole);
    await query(
      `INSERT INTO public.user_roles (id, user_id, role, created_at)
       VALUES (gen_random_uuid(), $1, $2, NOW())`,
      [userId, enumLabel]
    );

    const { findTenantRoleIdByLegacySlug } = await import('../lib/tenant-custom-roles.js');
    const defaultTenantRoleId = await findTenantRoleIdByLegacySlug(tenantId, normalizedRole);

    await query(
      `INSERT INTO public.tenant_members (tenant_id, user_id, member_role, is_default, tenant_role_id)
       VALUES ($1, $2, 'member', FALSE, $3)
       ON CONFLICT (tenant_id, user_id) DO UPDATE SET tenant_role_id = COALESCE(EXCLUDED.tenant_role_id, tenant_members.tenant_role_id)`,
      [tenantId, userId, defaultTenantRoleId]
    );

    const profileResult = await query(
      `SELECT p.*, u.email, ur.role
       FROM public.profiles p
       INNER JOIN auth.users u ON p.user_id = u.id
       LEFT JOIN public.user_roles ur ON ur.user_id = p.user_id
       WHERE p.user_id = $1`,
      [userId]
    );

    res.status(201).json({
      success: true,
      user: profileResult.rows[0],
    });
  } catch (error) {
    console.error('Create user error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.patch('/:userId/role', ...authenticateWithTenant, async (req, res) => {
  try {
    if (!(await requireAdmin(req, res))) return;

    const { userId } = req.params;
    const { role } = req.body as { role?: string };
    const allowed = ['admin', 'pharmacist', 'cashier', 'customer'];
    const normalized = String(role || '').toLowerCase();
    if (!allowed.includes(normalized)) {
      return res.status(400).json({ error: `Invalid role. Allowed: ${allowed.join(', ')}` });
    }

    const enumLabel = await resolveUserRoleEnumLabel(normalized);
    await query('DELETE FROM public.user_roles WHERE user_id = $1', [userId]);
    const insert = await query(
      `INSERT INTO public.user_roles (id, user_id, role, created_at)
       VALUES (gen_random_uuid(), $1, $2, NOW())
       RETURNING *`,
      [userId, enumLabel]
    );

    const tenantId = req.tenantId;
    if (tenantId) {
      const { findTenantRoleIdByLegacySlug, assignMemberTenantRoleByUserId } = await import(
        '../lib/tenant-custom-roles.js'
      );
      const tenantRoleId = await findTenantRoleIdByLegacySlug(tenantId, normalized);
      if (tenantRoleId) {
        try {
          await assignMemberTenantRoleByUserId(tenantId, userId, tenantRoleId);
        } catch {
          /* member row may not exist yet */
        }
      }
    }

    res.json({
      success: true,
      role: normalized,
      role_id: insert.rows[0]?.id,
    });
  } catch (error) {
    console.error('Update user role error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

export default router;
