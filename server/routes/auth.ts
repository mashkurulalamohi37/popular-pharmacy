import express from 'express';
import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { query, getClient } from '../config/database.js';
import { authenticateToken } from '../middleware/auth.js';
import { resolveUserRoleEnumLabel } from '../lib/user-role-enum.js';
import { getCustomerIdForUser, normalizePhone } from '../lib/customer-auth.js';
import {
  getTenantById,
  listTenantsForUser,
  resolveActiveTenantId,
  resolveTenantByCompanyCodeOrSlug,
  resolveMembershipForLogin,
  isPlatformAdmin,
  getMembershipForUser,
} from '../lib/tenant-context.js';
import { writeAuditLog } from '../lib/audit-log.js';
import { signInRateLimiter } from '../middleware/signin-rate-limit.js';
import { resolveAppRoleForUi } from '../lib/app-role-map.js';
import { listPermissionsForRole } from '../lib/permissions.js';

const router = express.Router();

interface AuthTokenContext {
  tenantId?: string | null;
  membershipId?: string | null;
  tenantRole?: string | null;
  membershipStatus?: string | null;
  customerPortalPending?: boolean;
}

async function issueAuthResponse(
  res: express.Response,
  user: { id: string; email: string },
  profile: Record<string, unknown> | null,
  role: string,
  customerId?: string | null,
  ctx: AuthTokenContext = {},
  req?: express.Request
) {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error('JWT_SECRET environment variable is required');
  }

  let normalizedRole = typeof role === 'string' ? role.toLowerCase() : 'cashier';
  const tenants = normalizedRole === 'customer' ? [] : await listTenantsForUser(user.id);

  let tenantId = ctx.tenantId ?? null;
  let membershipId = ctx.membershipId ?? null;
  let tenantRole = ctx.tenantRole ?? null;

  if (normalizedRole !== 'customer' && !tenantId) {
    tenantId = await resolveActiveTenantId(user.id, null);
    if (tenantId) {
      const m = await resolveMembershipForLogin(user.id, tenantId);
      if (m) {
        membershipId = m.membershipId;
        tenantRole = m.member_role;
      }
    }
  }

  if (tenantId && tenantRole === 'owner') {
    const { promoteTenantOwnerToPlatformAdmin } = await import(
      '../lib/activate-approved-owner.js'
    );
    await promoteTenantOwnerToPlatformAdmin(tenantId);
    const { isDefaultPlatformOperatorEmail } = await import('../lib/platform-operator.js');
    if (normalizedRole === 'platform_admin' && !isDefaultPlatformOperatorEmail(user.email)) {
      normalizedRole = 'admin';
    }
  }

  const tokenExpiresIn = process.env.JWT_EXPIRES_IN || '7d';
  const signOpts: SignOptions = { expiresIn: tokenExpiresIn as SignOptions['expiresIn'] };
  const token = jwt.sign(
    {
      userId: user.id,
      email: user.email,
      tenantId: tenantId ?? undefined,
      membershipId: membershipId ?? undefined,
      tenantRole: tenantRole ?? undefined,
    },
    jwtSecret,
    signOpts
  );

  const tenant = tenantId ? await getTenantById(tenantId) : null;
  const tenantStatus =
    tenant && typeof tenant === 'object' && 'status' in tenant
      ? String((tenant as { status?: string }).status ?? '')
      : null;
  const uiRole = resolveAppRoleForUi(normalizedRole, tenantRole, tenantStatus);
  const permissions =
    tenantRole && tenantId ? await listPermissionsForRole(tenantRole) : [];

  let menuAccess = {
    allowed_menu_keys: null as string[] | null,
    menu_access_unrestricted: true,
    tenant_role_id: null as string | null,
    tenant_role_name: null as string | null,
  };
  if (tenantId && normalizedRole !== 'customer' && ctx.membershipStatus !== 'invited') {
    const { resolveMenuAccessForMember } = await import('../lib/tenant-custom-roles.js');
    menuAccess = await resolveMenuAccessForMember(
      tenantId,
      user.id,
      membershipId,
      normalizedRole,
      tenantRole,
      tenantStatus
    );
  }

  if (req && tenantId) {
    await writeAuditLog({
      tenantId,
      userId: user.id,
      membershipId,
      action: 'auth.login_success',
      resourceType: 'session',
      req,
    });
  }

  const { isPlatformOperator } = await import('../lib/platform-operator.js');
  const is_platform_operator = await isPlatformOperator(user.id);

  res.json({
    user,
    profile,
    role: uiRole,
    legacy_role: normalizedRole,
    tenant_role: tenantRole,
    customer_id: customerId ?? null,
    tenant,
    tenants,
    membership_id: membershipId,
    permissions,
    enabled_modules: tenant?.enabled_modules ?? [],
    is_platform_operator,
    membership_status: ctx.membershipStatus ?? null,
    customer_portal_pending: Boolean(ctx.customerPortalPending),
    organization_in_token: Boolean(ctx.tenantId && ctx.membershipId),
    allowed_menu_keys: menuAccess.allowed_menu_keys,
    menu_access_unrestricted: menuAccess.menu_access_unrestricted,
    tenant_role_id: menuAccess.tenant_role_id,
    tenant_role_name: menuAccess.tenant_role_name,
    token,
    session: {
      access_token: token,
      user,
    },
  });
}

// Sign up
router.post('/signup', async (req, res) => {
  try {
    const { email, password, displayName } = req.body;

    // Validate input
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    // Password validation
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long' });
    }

    // Check if user exists
    const userCheck = await query(
      'SELECT id FROM auth.users WHERE email = $1',
      [email.toLowerCase().trim()]
    );

    if (userCheck.rows.length > 0) {
      return res.status(400).json({ error: 'User already exists' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user (normalize email to lowercase)
    const normalizedEmail = email.toLowerCase().trim();
    const userResult = await query(
      `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, created_at, updated_at)
       VALUES ($1, $2, NOW(), NOW(), NOW())
       RETURNING id, email`,
      [normalizedEmail, hashedPassword]
    );

    const userId = userResult.rows[0].id;

    // Create profile
    await query(
      `INSERT INTO public.profiles (id, user_id, display_name, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, $2, NOW(), NOW())
       ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = NOW()`,
      [userId, displayName || email.split('@')[0]]
    );

    const cashierLabel = await resolveUserRoleEnumLabel('cashier');
    await query(
      `INSERT INTO public.user_roles (id, user_id, role, created_at)
       VALUES (gen_random_uuid(), $1, $2, NOW())
       ON CONFLICT (user_id, role) DO NOTHING`,
      [userId, cashierLabel]
    );

    // Get profile and role
    const profileResult = await query(
      'SELECT * FROM public.profiles WHERE user_id = $1',
      [userId]
    );

    const roleResult = await query(
      'SELECT role FROM public.user_roles WHERE user_id = $1',
      [userId]
    );

    const userRole = roleResult.rows[0]?.role || 'cashier';
    await issueAuthResponse(res, userResult.rows[0], profileResult.rows[0] || null, userRole);
  } catch (error) {
    console.error('Signup error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred during signup' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

// Sign in (alias /login for SaaS spec; accepts email or identifier)
router.post(['/signin', '/login'], signInRateLimiter, async (req, res) => {
  try {
    const {
      email: emailField,
      identifier,
      password,
      companyCode: companyCodeField,
      company_code,
      workspaceCode,
    } = req.body;
    const email = emailField || identifier;
    const workspace = String(companyCodeField || company_code || workspaceCode || '').trim();

    if (process.env.NODE_ENV !== 'production') {
      console.log('=== SIGNIN ATTEMPT ===');
      console.log('Email received:', email);
      console.log('Password received:', password ? `[${password.length} chars]` : 'missing');
    }

    // Validate input
    if (!email || !password) {
      console.log('❌ Missing email or password');
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Normalize email to lowercase
    const normalizedEmail = email.toLowerCase().trim();
    console.log('Normalized email:', normalizedEmail);

    // Get user
    const userResult = await query(
      'SELECT id, email, encrypted_password FROM auth.users WHERE email = $1',
      [normalizedEmail]
    );

    console.log('User query result:', userResult.rows.length > 0 ? 'Found' : 'Not found');

    if (userResult.rows.length === 0) {
      await writeAuditLog({
        action: 'auth.login_failed',
        resourceType: 'session',
        metadata: { reason: 'unknown_email', email: normalizedEmail },
        req,
      });
      return res.status(401).json({ error: 'Invalid login information' });
    }

    const user = userResult.rows[0];
    console.log('User found:', user.email);
    console.log('Stored hash length:', user.encrypted_password?.length || 0);
    console.log('Stored hash preview:', user.encrypted_password?.substring(0, 30) || 'N/A');

    const storedHash = user.encrypted_password;
    if (storedHash == null || typeof storedHash !== 'string' || storedHash.trim() === '') {
      console.error('❌ User row has no bcrypt hash (encrypted_password empty/null)');
      return res.status(401).json({ error: 'Invalid login information' });
    }

    // Check password
    console.log('Comparing password...');
    const validPassword = await bcrypt.compare(password, storedHash);
    console.log('Password comparison result:', validPassword);
    
    if (!validPassword) {
      console.log('❌ Password mismatch');
      await writeAuditLog({
        userId: user.id,
        action: 'auth.login_failed',
        resourceType: 'session',
        metadata: { reason: 'invalid_password', email: normalizedEmail },
        req,
      });
      // Additional debug: test with trimmed password
      const trimmedPassword = password.trim();
      if (trimmedPassword !== password) {
        console.log('⚠️ Password has leading/trailing whitespace');
        const trimmedMatch = await bcrypt.compare(trimmedPassword, storedHash);
        console.log('Trimmed password match:', trimmedMatch);
      }
      return res.status(401).json({ error: 'Invalid login information' });
    }
    
    console.log('✅ Password verified successfully');

    // Get profile and role (handle missing tables gracefully)
    let profileResult: { rows: Record<string, unknown>[] } = { rows: [] };
    let roleResult: { rows: { role: string }[] } = { rows: [] };

    try {
      profileResult = await query(
        'SELECT * FROM public.profiles WHERE user_id = $1',
        [user.id]
      );
    } catch (error) {
      console.log('Profiles table does not exist, skipping profile lookup');
    }

    try {
      roleResult = await query(
        'SELECT role FROM public.user_roles WHERE user_id = $1',
        [user.id]
      );
    } catch (error) {
      console.log('User_roles table does not exist, using default role');
    }

    const userRole = roleResult.rows[0]?.role || 'cashier';
    const customerId = await getCustomerIdForUser(user.id);
    const roleNorm = String(userRole).toLowerCase();

    if (roleNorm === 'customer') {
      await issueAuthResponse(
        res,
        { id: user.id, email: user.email },
        profileResult.rows[0] || null,
        userRole,
        customerId,
        {},
        req
      );
      return;
    }

    const platformAdmin = await isPlatformAdmin(user.id);
    if (!workspace && !platformAdmin) {
      return res.status(400).json({ error: 'Company workspace code is required' });
    }

    let tenantId: string | null = null;
    let membershipId: string | null = null;
    let tenantRole: string | null = null;
    let membership: Awaited<ReturnType<typeof resolveMembershipForLogin>> = null;

    if (workspace) {
      const resolved = await resolveTenantByCompanyCodeOrSlug(workspace);
      if (!resolved) {
        await writeAuditLog({
          userId: user.id,
          action: 'auth.login_failed',
          resourceType: 'session',
          metadata: { reason: 'unknown_workspace', workspace },
          req,
        });
        return res.status(401).json({ error: 'Invalid login information' });
      }
      tenantId = resolved.tenant_id;
      membership = await resolveMembershipForLogin(user.id, tenantId);
      if (!membership) {
        await writeAuditLog({
          tenantId,
          userId: user.id,
          action: 'auth.login_failed',
          resourceType: 'session',
          metadata: { reason: 'no_membership', workspace },
          req,
        });
        return res.status(401).json({ error: 'Invalid login information' });
      }
      membershipId = membership.membershipId;
      tenantRole = membership.member_role;
    }

    const membershipStatus = membership?.status ?? null;

    let customerPortalPending = false;
    if (roleNorm === 'customer' && customerId) {
      const custRow = await query(
        'SELECT is_active, tenant_id FROM public.customers WHERE id = $1',
        [customerId]
      );
      const active = Boolean(custRow.rows[0]?.is_active);
      const linkedTenant = custRow.rows[0]?.tenant_id;
      customerPortalPending = Boolean(linkedTenant && !active);
    }

    await issueAuthResponse(
      res,
      { id: user.id, email: user.email },
      profileResult.rows[0] || null,
      userRole,
      customerId,
      {
        tenantId,
        membershipId,
        tenantRole,
        membershipStatus,
        customerPortalPending,
      },
      req
    );
  } catch (error) {
    // Log everything about the error
    console.error('=== SIGNIN ERROR ===');
    console.error('Error type:', typeof error);
    console.error('Error:', error);
    
    // Handle AggregateError specifically
    if (error && typeof error === 'object' && 'name' in error && (error as any).name === 'AggregateError') {
      const aggError = error as any;
      console.error('AggregateError detected - multiple connection failures');
      if (aggError.errors && Array.isArray(aggError.errors)) {
        aggError.errors.forEach((err: any, index: number) => {
          console.error(`Error ${index + 1}:`, err.message || err.code || err);
        });
      }
    }
    
    console.error('Error JSON:', JSON.stringify(error, Object.getOwnPropertyNames(error), 2));
    if (error instanceof Error) {
      console.error('Error name:', error.name);
      console.error('Error message:', error.message);
      console.error('Error stack:', error.stack);
    }
    console.error('========================');
    
    let errorMessage = 'An error occurred during signin';
    
    // Always show detailed errors in development
    if (process.env.NODE_ENV !== 'production') {
      // Handle AggregateError (database connection failures)
      if (error && typeof error === 'object' && 'name' in error && (error as any).name === 'AggregateError') {
        const aggError = error as any;
        if (aggError.errors && Array.isArray(aggError.errors)) {
          const hasConnectionError = aggError.errors.some((err: any) => 
            err?.code === 'ECONNREFUSED' || err?.message?.includes('ECONNREFUSED')
          );
          if (hasConnectionError) {
            errorMessage = 'Database connection failed. Please check if the database is running. Make sure Docker Desktop is running and PostgreSQL container is started.';
          } else {
            errorMessage = `Database error: ${aggError.errors.map((e: any) => e?.message || e?.code || String(e)).join(', ')}`;
          }
        } else {
          errorMessage = 'Database connection error (AggregateError). Please check database configuration.';
        }
      } else if (error instanceof Error) {
        errorMessage = error.message || error.name || 'Unknown error';
        // Check for database connection errors
        if (error.message && (error.message.includes('ECONNREFUSED') || error.message.includes('timeout'))) {
          errorMessage = 'Database connection failed. Please check if the database is running.';
        } else if (error.message && error.message.includes('relation') && error.message.includes('does not exist')) {
          errorMessage = 'Database table not found. Please run migrations.';
        } else if (error.message && error.message.includes('password') && error.message.includes('authentication')) {
          // Only show this if it's actually a PostgreSQL password auth error
          errorMessage = `Database connection failed: ${error.message}`;
        }
      } else if (error && typeof error === 'object' && 'message' in error) {
        errorMessage = String((error as any).message) || 'Unknown error';
      } else {
        errorMessage = String(error) || 'Unknown error';
      }
    }
    
    // Make sure we always send a response
    if (!res.headersSent) {
      res.status(500).json({ error: errorMessage });
    }
  }
});

// Get current user
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const userId = req.user!.userId;

    const userResult = await query(
      'SELECT id, email FROM auth.users WHERE id = $1',
      [userId]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Get profile and role (handle missing tables gracefully)
    let profileResult: { rows: Record<string, unknown>[] } = { rows: [] };
    let roleResult: { rows: { role: string }[] } = { rows: [] };

    try {
      profileResult = await query(
        'SELECT * FROM public.profiles WHERE user_id = $1',
        [userId]
      );
    } catch (error) {
      console.log('Profiles table does not exist, skipping profile lookup');
    }

    try {
      roleResult = await query(
        'SELECT role FROM public.user_roles WHERE user_id = $1',
        [userId]
      );
    } catch (error) {
      console.log('User_roles table does not exist, using default role');
    }

    const userRole =
      roleResult.rows[0]?.role ||
      (userResult.rows[0].email === 'admin@mediflow.com' ? 'admin' : 'cashier');
    const customerId = await getCustomerIdForUser(userId);
    let roleNormalized =
      typeof userRole === 'string' ? userRole.toLowerCase() : 'cashier';
    const tenants =
      roleNormalized === 'customer' ? [] : await listTenantsForUser(userId);
    const tenantId =
      roleNormalized === 'customer'
        ? null
        : await resolveActiveTenantId(
            userId,
            (req.user as { tenantId?: string })?.tenantId
          );
    const tenant = tenantId ? await getTenantById(tenantId) : null;
    let tenantRole: string | null = (req.user as { tenantRole?: string })?.tenantRole ?? null;
    if (tenantId && !tenantRole) {
      const m = await resolveMembershipForLogin(userId, tenantId);
      tenantRole = m?.member_role ?? null;
    }

    const tenantStatus = tenant?.status ? String(tenant.status) : null;
    if (tenantId && tenantStatus === 'active' && tenantRole === 'owner') {
      const { promoteTenantOwnerToPlatformAdmin } = await import(
        '../lib/activate-approved-owner.js'
      );
      await promoteTenantOwnerToPlatformAdmin(tenantId);
      if (roleNormalized === 'platform_admin') {
        const email = String((req.user as { email?: string })?.email || '').toLowerCase();
        if (email !== 'admin@mediflow.com') {
          roleNormalized = 'admin';
        }
      }
    }

    let membershipStatus: string | null = null;
    const jwtTenantId = (req.user as { tenantId?: string })?.tenantId ?? null;
    const jwtMembershipId = (req.user as { membershipId?: string })?.membershipId ?? null;
    if (tenantId && jwtMembershipId) {
      const m = await getMembershipForUser(userId, tenantId, jwtMembershipId);
      membershipStatus = m?.status ?? null;
    } else if (roleNormalized !== 'customer') {
      const invited = await query(
        `SELECT tm.id, tm.tenant_id, tm.member_role, tm.status, t.name, t.company_code
         FROM public.tenant_members tm
         INNER JOIN public.tenants t ON t.id = tm.tenant_id
         WHERE tm.user_id = $1 AND tm.status = 'invited'
         ORDER BY tm.invited_at DESC NULLS LAST, tm.created_at DESC
         LIMIT 1`,
        [userId]
      );
      if (invited.rows.length > 0) {
        membershipStatus = 'invited';
        const inv = invited.rows[0] as {
          tenant_id: string;
          member_role: string;
          name: string;
          company_code: string;
        };
        if (!tenantRole) tenantRole = inv.member_role;
      }
    }

    const organizationInToken = Boolean(jwtTenantId && jwtMembershipId);

    const uiRole = resolveAppRoleForUi(roleNormalized, tenantRole, tenantStatus);
    const permissions =
      tenantRole && tenantId && membershipStatus !== 'invited'
        ? await listPermissionsForRole(tenantRole)
        : [];

    let menuAccess = {
      allowed_menu_keys: null as string[] | null,
      menu_access_unrestricted: true,
      tenant_role_id: null as string | null,
      tenant_role_name: null as string | null,
    };
    if (tenantId && roleNormalized !== 'customer' && membershipStatus !== 'invited') {
      const { resolveMenuAccessForMember } = await import('../lib/tenant-custom-roles.js');
      menuAccess = await resolveMenuAccessForMember(
        tenantId,
        userId,
        jwtMembershipId,
        roleNormalized,
        tenantRole,
        tenantStatus
      );
    }

    let customerPortalPending = false;
    let linkedPharmacy: { id: string; name: string; company_code: string } | null = null;
    if (roleNormalized === 'customer' && customerId) {
      const custRow = await query(
        `SELECT c.is_active, c.tenant_id, t.name, t.company_code
         FROM public.customers c
         LEFT JOIN public.tenants t ON t.id = c.tenant_id
         WHERE c.id = $1`,
        [customerId]
      );
      if (custRow.rows[0]) {
        const row = custRow.rows[0] as {
          is_active: boolean;
          tenant_id: string | null;
          name: string | null;
          company_code: string | null;
        };
        customerPortalPending = Boolean(row.tenant_id && !row.is_active);
        if (row.tenant_id && row.name) {
          linkedPharmacy = {
            id: String(row.tenant_id),
            name: String(row.name),
            company_code: String(row.company_code ?? ''),
          };
        }
      }
    }

    const { isPlatformOperator } = await import('../lib/platform-operator.js');
    const is_platform_operator = await isPlatformOperator(userId);

    res.json({
      user: userResult.rows[0],
      profile: profileResult.rows[0] || null,
      role: uiRole,
      legacy_role: roleNormalized,
      tenant_role: tenantRole,
      customer_id: customerId,
      tenant,
      tenants,
      permissions,
      enabled_modules: tenant?.enabled_modules ?? [],
      is_platform_operator,
      membership_status: membershipStatus,
      customer_portal_pending: customerPortalPending,
      linked_pharmacy: linkedPharmacy,
      organization_in_token: organizationInToken,
      allowed_menu_keys: menuAccess.allowed_menu_keys,
      menu_access_unrestricted: menuAccess.menu_access_unrestricted,
      tenant_role_id: menuAccess.tenant_role_id,
      tenant_role_name: menuAccess.tenant_role_name,
    });
  } catch (error) {
    console.error('Get user error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred while fetching user data' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

/** After signup: link staff or customer account to a pharmacy (owner approval required). */
router.post('/join-workspace', authenticateToken, async (req, res) => {
  try {
    const { companyCode, accountType } = req.body as {
      companyCode?: string;
      accountType?: string;
    };
    const code = String(companyCode || '').trim();
    const type = String(accountType || 'staff').toLowerCase();
    if (!code) {
      return res.status(400).json({ error: 'Company ID is required' });
    }

    const userId = req.user!.userId;

    if (type === 'customer') {
      const profile = await query(
        'SELECT display_name, phone FROM public.profiles WHERE user_id = $1',
        [userId]
      );
      const userRow = await query('SELECT email FROM auth.users WHERE id = $1', [userId]);
      const { requestCustomerPharmacyLink } = await import('../lib/join-organization.js');
      const result = await requestCustomerPharmacyLink(userId, code, {
        displayName: profile.rows[0]?.display_name as string | undefined,
        phone: profile.rows[0]?.phone as string | undefined,
        email: userRow.rows[0]?.email as string | undefined,
      });
      return res.json({
        success: true,
        account_type: 'customer',
        tenant_id: result.tenantId,
        customer_id: result.customerId,
        pending_owner_approval: true,
        already_pending: result.alreadyPending,
      });
    }

    const { requestStaffJoin } = await import('../lib/join-organization.js');
    const result = await requestStaffJoin(userId, code);
    return res.json({
      success: true,
      account_type: 'staff',
      tenant_id: result.tenantId,
      membership_id: result.membershipId,
      pending_owner_approval: true,
      already_pending: result.alreadyPending,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'COMPANY_NOT_FOUND') {
      return res.status(404).json({ error: 'Company not found. Check your Company ID.' });
    }
    if (msg === 'TENANT_NOT_ACCEPTING_MEMBERS') {
      return res.status(400).json({
        error: 'This pharmacy is not accepting new members yet. Try again after it is approved.',
      });
    }
    if (msg === 'ALREADY_MEMBER' || msg === 'ALREADY_APPROVED') {
      return res.status(400).json({ error: 'You already have access to this pharmacy.' });
    }
    if (msg === 'CUSTOMER_LINKED_OTHER_PHARMACY') {
      return res.status(400).json({ error: 'Your account is already linked to another pharmacy.' });
    }
    console.error('join-workspace error:', error);
    res.status(500).json({
      error: process.env.NODE_ENV === 'production' ? 'Failed to submit join request' : msg,
    });
  }
});

// Customer self-service registration (links or creates public.customers row)
router.post('/customer/signup', async (req, res) => {
  const client = await getClient();
  try {
    const { email, password, displayName, phone, companyCode } = req.body;

    if (!email || !password || !phone) {
      return res.status(400).json({ error: 'Email, password, and phone are required' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const normalizedPhone = normalizePhone(phone);
    if (normalizedPhone.length < 11) {
      return res.status(400).json({ error: 'Please enter a valid phone number (at least 11 digits)' });
    }

    const existingUser = await client.query(
      'SELECT id FROM auth.users WHERE email = $1',
      [normalizedEmail]
    );
    if (existingUser.rows.length > 0) {
      return res.status(400).json({ error: 'User already exists' });
    }

    const phoneTaken = await client.query(
      `SELECT id, user_id FROM public.customers WHERE phone = $1 OR phone = $2 LIMIT 1`,
      [normalizedPhone, phone.trim()]
    );
    if (phoneTaken.rows[0]?.user_id) {
      return res.status(400).json({ error: 'This phone number is already linked to an account' });
    }

    await client.query('BEGIN');

    const hashedPassword = await bcrypt.hash(password, 10);
    const userResult = await client.query(
      `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, created_at, updated_at)
       VALUES ($1, $2, NOW(), NOW(), NOW())
       RETURNING id, email`,
      [normalizedEmail, hashedPassword]
    );
    const userId = userResult.rows[0].id;

    await client.query(
      `INSERT INTO public.profiles (id, user_id, display_name, phone, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, $2, $3, NOW(), NOW())
       ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, phone = EXCLUDED.phone`,
      [userId, displayName || normalizedEmail.split('@')[0], normalizedPhone]
    );

    await client.query('DELETE FROM public.user_roles WHERE user_id = $1', [userId]);
    const customerRoleLabel = await resolveUserRoleEnumLabel('customer');
    await client.query(
      `INSERT INTO public.user_roles (id, user_id, role, created_at)
       VALUES (gen_random_uuid(), $1, $2, NOW())`,
      [userId, customerRoleLabel]
    );

    let customerId: string;
    if (phoneTaken.rows[0]?.id) {
      customerId = String(phoneTaken.rows[0].id);
      await client.query(
        `UPDATE public.customers
         SET user_id = $1, email = COALESCE(NULLIF(email, ''), $2), name = COALESCE(NULLIF(name, ''), $3), updated_at = NOW()
         WHERE id = $4`,
        [userId, normalizedEmail, displayName || normalizedEmail.split('@')[0], customerId]
      );
    } else {
      const customerInsert = await client.query(
        `INSERT INTO public.customers (name, phone, email, user_id, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, TRUE, NOW(), NOW())
         RETURNING id`,
        [displayName || normalizedEmail.split('@')[0], normalizedPhone, normalizedEmail, userId]
      );
      customerId = String(customerInsert.rows[0].id);
    }

    await client.query('COMMIT');

    const workspaceCode = String(companyCode || '').trim();
    let customerPortalPending = false;
    if (workspaceCode) {
      try {
        const { requestCustomerPharmacyLink } = await import('../lib/join-organization.js');
        await requestCustomerPharmacyLink(userId, workspaceCode, {
          displayName: displayName || normalizedEmail.split('@')[0],
          phone: normalizedPhone,
          email: normalizedEmail,
        });
        customerPortalPending = true;
      } catch (linkErr) {
        console.warn('Customer pharmacy link after signup:', linkErr);
      }
    }

    const profileResult = await client.query(
      'SELECT * FROM public.profiles WHERE user_id = $1',
      [userId]
    );

    await issueAuthResponse(
      res,
      userResult.rows[0],
      profileResult.rows[0] || null,
      'customer',
      customerId,
      { customerPortalPending }
    );
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Customer signup error:', error);
    const errorMessage =
      process.env.NODE_ENV === 'production'
        ? 'An error occurred during signup'
        : error instanceof Error
          ? error.message
          : 'Unknown error';
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

export default router;

