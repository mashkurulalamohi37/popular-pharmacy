import type { Request, Response, NextFunction } from 'express';
import { requirePermission } from '../lib/permissions.js';
import { writeAuditLog } from '../lib/audit-log.js';

/**
 * Enforce SaaS permission for the current membership role.
 * Logs permission_denied to saas_audit_logs.
 */
export function requirePerm(permissionCode: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const check = await requirePermission(req.tenantMemberRole, permissionCode);
      if (!check.allowed) {
        await writeAuditLog({
          tenantId: req.tenantId,
          userId: req.user?.userId,
          membershipId: req.membershipId,
          action: 'auth.permission_denied',
          resourceType: 'permission',
          resourceId: permissionCode,
          metadata: { path: req.originalUrl, method: req.method },
          req,
        });
        res.status(403).json({ error: check.message, code: 'FORBIDDEN', permission: permissionCode });
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
