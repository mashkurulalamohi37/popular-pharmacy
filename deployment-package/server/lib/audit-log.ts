import type { Request } from 'express';
import { query } from '../config/database.js';

export interface AuditLogInput {
  tenantId?: string | null;
  userId?: string | null;
  membershipId?: string | null;
  action: string;
  resourceType?: string;
  resourceId?: string;
  requestId?: string;
  oldValues?: Record<string, unknown>;
  newValues?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  req?: Request;
}

export async function writeAuditLog(input: AuditLogInput): Promise<void> {
  const ip =
    (input.req?.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    input.req?.socket?.remoteAddress ||
    null;
  const userAgent = input.req?.headers['user-agent'] ?? null;

  try {
    await query(
      `INSERT INTO public.saas_audit_logs (
        tenant_id, user_id, membership_id, action, resource_type, resource_id,
        request_id, ip_address, user_agent, old_values, new_values, metadata
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::inet, $9, $10, $11, $12)`,
      [
        input.tenantId ?? null,
        input.userId ?? null,
        input.membershipId ?? null,
        input.action,
        input.resourceType ?? null,
        input.resourceId ?? null,
        input.requestId ?? null,
        ip && /^[\d.:a-fA-F]+$/.test(ip) ? ip : null,
        userAgent,
        input.oldValues ? JSON.stringify(input.oldValues) : null,
        input.newValues ? JSON.stringify(input.newValues) : null,
        JSON.stringify(input.metadata ?? {}),
      ]
    );
  } catch (error) {
    console.error('saas_audit_logs write skipped:', error instanceof Error ? error.message : error);
  }
}
