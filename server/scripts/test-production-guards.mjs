/**
 * Unit checks for production webhook authorization.
 * Usage: npx tsx scripts/test-production-guards.mjs
 */
import assert from 'node:assert/strict';
import { isBillingWebhookAuthorized } from '../lib/webhook-auth.ts';

function fakeReq(headers) {
  return {
    get(name) {
      return headers[String(name).toLowerCase()] || undefined;
    },
  };
}

const previousEnv = process.env.NODE_ENV;
const previousSecret = process.env.BILLING_WEBHOOK_SECRET;
const previousAllow = process.env.ALLOW_UNSIGNED_WEBHOOKS;

try {
  process.env.NODE_ENV = 'production';
  process.env.BILLING_WEBHOOK_SECRET = 'production-webhook-secret';
  delete process.env.ALLOW_UNSIGNED_WEBHOOKS;

  assert.equal(
    isBillingWebhookAuthorized(fakeReq({ 'x-webhook-secret': 'production-webhook-secret' })),
    true
  );
  assert.equal(isBillingWebhookAuthorized(fakeReq({})), false);
  assert.equal(
    isBillingWebhookAuthorized(fakeReq({ 'x-webhook-secret': 'wrong-secret-value-here' })),
    false
  );

  process.env.NODE_ENV = 'development';
  process.env.ALLOW_UNSIGNED_WEBHOOKS = 'true';
  assert.equal(isBillingWebhookAuthorized(fakeReq({})), true);

  console.log('PASS production webhook authorization');
} finally {
  process.env.NODE_ENV = previousEnv;
  if (previousSecret === undefined) delete process.env.BILLING_WEBHOOK_SECRET;
  else process.env.BILLING_WEBHOOK_SECRET = previousSecret;
  if (previousAllow === undefined) delete process.env.ALLOW_UNSIGNED_WEBHOOKS;
  else process.env.ALLOW_UNSIGNED_WEBHOOKS = previousAllow;
}
