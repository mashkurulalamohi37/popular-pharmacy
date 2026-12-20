# SaaS readiness checklist

## Run after pull

```powershell
cd server
node run-migration.js 101_saas_billing_rbac_completion.sql
npm run dev
```

## Implemented

| Feature | Location |
|---------|----------|
| Two-step login | `/login` → `WorkspaceLogin.tsx` |
| Public branding | `GET /api/public/tenant-branding/:code` |
| Auth login alias | `POST /api/auth/login` (= signin) |
| JWT tenant context | `middleware/tenant.ts` |
| Module entitlements | `middleware/tenant-api-guards.ts` + `lib/tenant-modules.ts` |
| RBAC on API routes | `lib/api-permission-map.ts` (auto on `authenticateWithTenant`) |
| Permissions in session | `permissions` on signin + `/auth/me` |
| Sidebar module filter | `src/lib/tenant-modules.ts` |
| Billing stub | `GET /api/billing/subscription`, webhooks `/api/billing/webhooks/*` |
| Isolation test | `npm run test:tenant-isolation` |
| CI | `.github/workflows/mediflow-node-api.yml` |

## Verify isolation (two tenants)

```powershell
$env:API_URL="http://127.0.0.1:3001/api"
$env:TEST_USER_A_EMAIL="..."
$env:TEST_USER_A_PASSWORD="..."
$env:TEST_TENANT_A_CODE="..."
$env:TEST_USER_B_EMAIL="..."
$env:TEST_USER_B_PASSWORD="..."
$env:TEST_TENANT_B_CODE="..."
cd server
npm run test:tenant-isolation
```

## Future (enterprise)

- Stripe signature verification (`STRIPE_WEBHOOK_SECRET`)
- Per-tenant database routing
- MFA for `tenant_admin` / `owner`
- SCIM / OIDC
