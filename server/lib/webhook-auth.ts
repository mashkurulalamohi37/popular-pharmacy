import { timingSafeEqual } from 'crypto';
import type { Request } from 'express';

const MIN_SECRET_LENGTH = 16;

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Billing webhooks must present BILLING_WEBHOOK_SECRET.
 * Unsigned webhooks are allowed only when ALLOW_UNSIGNED_WEBHOOKS=true outside production.
 */
export function isBillingWebhookAuthorized(req: Request): boolean {
  const allowUnsigned =
    process.env.NODE_ENV !== 'production' && process.env.ALLOW_UNSIGNED_WEBHOOKS === 'true';
  if (allowUnsigned) return true;

  const expected = String(process.env.BILLING_WEBHOOK_SECRET || '').trim();
  if (expected.length < MIN_SECRET_LENGTH) return false;

  const provided = String(
    req.get('x-webhook-secret') || req.get('x-billing-webhook-secret') || ''
  ).trim();
  if (!provided) return false;
  return secretsMatch(provided, expected);
}
