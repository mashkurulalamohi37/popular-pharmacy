import express from 'express';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import { getSafeErrorMessage } from '../lib/errors.js';
import {
  listTenantRoles,
  createTenantRole,
  updateTenantRole,
  deleteTenantRole,
  setRoleMenuKeys,
  assignMemberTenantRole,
  assignMemberTenantRoleByUserId,
} from '../lib/tenant-custom-roles.js';

const router = express.Router();

async function requireRoleManager(req: express.Request, res: express.Response): Promise<boolean> {
  const userId = req.user?.userId;
  const tenantId = req.tenantId;
  if (!userId || !tenantId) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
  const { userCanManageMemberApprovals } = await import('../lib/tenant-member-approval.js');
  if (await userCanManageMemberApprovals(userId, tenantId)) {
    return true;
  }
  res.status(403).json({ error: 'Admin access required' });
  return false;
}

router.get('/', ...authenticateWithTenant, async (req, res) => {
  try {
    if (!(await requireRoleManager(req, res))) return;
    const roles = await listTenantRoles(req.tenantId!);
    res.json(roles);
  } catch (error) {
    console.error('List tenant roles error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/', ...authenticateWithTenant, async (req, res) => {
  try {
    if (!(await requireRoleManager(req, res))) return;
    const { name, description, menu_keys } = req.body as {
      name?: string;
      description?: string;
      menu_keys?: string[];
    };
    const role = await createTenantRole(req.tenantId!, { name: name ?? '', description, menu_keys });
    res.status(201).json(role);
  } catch (error) {
    if (error instanceof Error && error.message === 'NAME_REQUIRED') {
      return res.status(400).json({ error: 'Role name is required' });
    }
    console.error('Create tenant role error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.patch('/:roleId', ...authenticateWithTenant, async (req, res) => {
  try {
    if (!(await requireRoleManager(req, res))) return;
    const { name, description } = req.body as { name?: string; description?: string };
    const role = await updateTenantRole(req.tenantId!, req.params.roleId, { name, description });
    res.json(role);
  } catch (error) {
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Role not found' });
    }
    if (error instanceof Error && error.message === 'NAME_REQUIRED') {
      return res.status(400).json({ error: 'Role name is required' });
    }
    console.error('Update tenant role error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.delete('/:roleId', ...authenticateWithTenant, async (req, res) => {
  try {
    if (!(await requireRoleManager(req, res))) return;
    await deleteTenantRole(req.tenantId!, req.params.roleId);
    res.json({ success: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'NOT_FOUND') return res.status(404).json({ error: 'Role not found' });
    if (msg === 'SYSTEM_ROLE') return res.status(400).json({ error: 'System roles cannot be deleted' });
    if (msg === 'ROLE_IN_USE') {
      return res.status(400).json({ error: 'Role is assigned to users. Reassign them first.' });
    }
    console.error('Delete tenant role error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.put('/:roleId/menus', ...authenticateWithTenant, async (req, res) => {
  try {
    if (!(await requireRoleManager(req, res))) return;
    const { menu_keys } = req.body as { menu_keys?: string[] };
    if (!Array.isArray(menu_keys)) {
      return res.status(400).json({ error: 'menu_keys array is required' });
    }
    const role = await setRoleMenuKeys(req.tenantId!, req.params.roleId, menu_keys);
    res.json(role);
  } catch (error) {
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Role not found' });
    }
    console.error('Set role menus error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.patch('/members/:membershipId/assign', ...authenticateWithTenant, async (req, res) => {
  try {
    if (!(await requireRoleManager(req, res))) return;
    const { tenant_role_id } = req.body as { tenant_role_id?: string | null };
    await assignMemberTenantRole(
      req.tenantId!,
      req.params.membershipId,
      tenant_role_id ?? null
    );
    res.json({ success: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'NOT_FOUND') return res.status(404).json({ error: 'Member not found' });
    if (msg === 'ROLE_NOT_FOUND') return res.status(400).json({ error: 'Invalid role' });
    console.error('Assign member role error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.patch('/users/:userId/assign', ...authenticateWithTenant, async (req, res) => {
  try {
    if (!(await requireRoleManager(req, res))) return;
    const { tenant_role_id } = req.body as { tenant_role_id?: string | null };
    await assignMemberTenantRoleByUserId(
      req.tenantId!,
      req.params.userId,
      tenant_role_id ?? null
    );
    res.json({ success: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'NOT_FOUND') return res.status(404).json({ error: 'Member not found' });
    if (msg === 'ROLE_NOT_FOUND') return res.status(400).json({ error: 'Invalid role' });
    console.error('Assign user role error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

export default router;
