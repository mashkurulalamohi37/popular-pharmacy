# MediFlow Pro — Full QA & SaaS Gap Analysis Report

**Document version:** 1.1  
**Product:** MediFlow Pro — Multi-Tenant Pharmacy Management SaaS  
**Codebase:** `mediflow-pro` (React + Vite + Express + PostgreSQL)  
**Review type:** Static architecture audit, module-by-module functional/security review, API & schema analysis  
**Review date:** May 2026  
**Audience:** Management, Product, Development, QA, DevOps  
**Classification:** Internal — Pre-production / pilot readiness assessment  
**Related docs:** [SAAS_ARCHITECTURE.md](./SAAS_ARCHITECTURE.md), [SAAS_READINESS.md](./SAAS_READINESS.md)

---

## Table of contents

1. [Executive Summary](#1-executive-summary)  
2. [Product Overview](#2-product-overview)  
3. [QA Environment](#3-qa-environment)  
4. [Current Application Strengths](#4-current-application-strengths)  
5. [Critical Issues](#5-critical-issues)  
6. [High Priority Issues](#6-high-priority-issues)  
7. [Medium Priority Issues](#7-medium-priority-issues)  
8. [Low Priority Issues](#8-low-priority-issues)  
9. [SaaS Architecture Gap Analysis](#9-saas-architecture-gap-analysis)  
10. [Pharmacy Business Gap Analysis](#10-pharmacy-business-gap-analysis)  
11. [Pharmacy Safety & Compliance Concerns](#11-pharmacy-safety--compliance-concerns)  
12. [Security Gap Analysis](#12-security-gap-analysis)  
13. [UI/UX Gap Analysis](#13-uiux-gap-analysis)  
14. [API Gap Analysis](#14-api-gap-analysis)  
15. [Database Gap Analysis](#15-database-gap-analysis)  
16. [Performance Gap Analysis](#16-performance-gap-analysis)  
17. [Missing Advanced Features](#17-missing-advanced-features)  
18. [Complete Test Case Summary](#18-complete-test-case-summary)  
19. [Test Execution Summary](#19-test-execution-summary)  
20. [Bug Summary](#20-bug-summary)  
21. [Risk Assessment](#21-risk-assessment)  
22. [Product Maturity Score](#22-product-maturity-score-out-of-100)  
23. [Recommended Development Roadmap](#23-recommended-development-roadmap)  
24. [Immediate Action Plan](#24-immediate-action-plan)  
25. [QA Sign-off Criteria](#25-qa-sign-off-criteria)  
26. [Release Decision](#26-release-decision)  
27. [Final Recommendation](#27-final-recommendation)  
28. [Appendix A — Application Module Map](#appendix-a--application-module-map)  
29. [Appendix B — Module-by-Module QA Findings](#appendix-b--module-by-module-qa-findings)  
30. [Appendix C — Gap Analysis Master Table](#appendix-c--gap-analysis-master-table)  
31. [Appendix D — Automation QA Plan](#appendix-d--automation-qa-plan)  
32. [Document control](#document-control)

---

## 1. Executive Summary

MediFlow Pro is a **feature-rich pharmacy operations platform** with a **growing SaaS control plane** (tenant registration, subscription plans, platform admin console, tenant RBAC). The product delivers **real value** for POS, batch stock, purchasing/GRN, requisitions, returns, prescriptions, and accounts ledger when users sign in with a **company workspace code** and belong to an **active tenant**.

It is **not yet enterprise-ready** for unmanaged multi-tenant production. Primary risks:

- **Inconsistent tenant isolation** on requisitions, reminders, and parts of inventory APIs  
- **E-commerce UI without backend routes** in the main Express server  
- **Unsigned billing webhooks**  
- **No automated test suite** (0 test files found)  
- **Platform role conflation** (tenant owners can become `platform_admin`)

| Dimension | Score (/100) | Status |
|-----------|-------------|--------|
| **Overall product maturity** | **61** | Pilot-ready with remediation |
| Pharmacy operations | 71 | Strong |
| SaaS platform | 62 | Partial |
| Security | 52 | Needs hardening |
| QA automation | 25 | Critical gap |

**Recommendation:** Run a **controlled pilot** (1–3 pharmacies, hands-on support) after a **4–6 week critical-fix sprint**. Do **not** market as enterprise multi-tenant SaaS until Critical issues in Section 5 are closed and CI smoke tests pass (see Sections 19, 25, and 26).

---

## 2. Product Overview

### 2.1 Technology stack

| Layer | Technology | Primary path |
|-------|------------|--------------|
| Frontend | React 18, TypeScript, Vite 5, TanStack Query, React Router 6, Tailwind/Radix | `src/` |
| Backend | Node.js, Express 4, `pg`, JWT, bcrypt, Redis, MinIO | `server/` |
| Database | PostgreSQL, SQL migrations `001`–`105+` | `server/migrations/` |
| Auth | JWT + `authenticateWithTenant` chain | `server/middleware/` |
| Legacy / parallel | FastAPI (`backend-api/`), Supabase OCR | Not primary for React UI |
| Deploy mirror | `deployment-package/` | **May drift** from `server/` + `src/` |

**Note:** Root README may still reference Vue/FastAPI; **live dev path** is React + Express (`npm run dev`).

### 2.2 Authentication and authorization flow

```
Login (company code + email + password)
  → JWT (userId, tenantId, membershipId, tenantRole)
  → authenticateToken
  → attachTenantContext (tenant from JWT, not X-Tenant-Id header)
  → enforceTenantModule (plan enabled_modules)
  → enforceApiPermission (RBAC / menu grants)
  → Route handler
```

| Component | File |
|-----------|------|
| JWT | `server/middleware/auth.ts` |
| Tenant context | `server/middleware/tenant.ts` |
| Full chain | `server/middleware/auth-with-tenant.ts` |
| Plan modules | `server/middleware/tenant-api-guards.ts` |
| UI guards | `src/components/auth/TenantAccessGuards.tsx`, `ProtectedRoute` |
| Menu RBAC | `src/hooks/useMenuAccess.ts`, `src/lib/navigation-registry.ts` |

**UI roles:** `admin`, `pharmacist`, `cashier`, `customer`, `platform_admin` (`src/hooks/useAuth.ts`).

### 2.3 API surface (mounted in `server/index.ts`)

| Mount | Router |
|-------|--------|
| `/api/auth` | `routes/auth.ts` |
| `/api/public` | `routes/public-tenant.ts` |
| `/api/tenants` | `routes/tenants.ts` |
| `/api/saas-admin` | `routes/saas-admin.ts` |
| `/api/billing` | `routes/billing.ts` |
| `/api/tenant-notifications` | `routes/tenant-platform-notifications.ts` |
| `/api/inventory` | `routes/inventory.ts`, `routes/product-classification.ts` |
| `/api/sales` | `routes/sales.ts` |
| `/api/customers` | `routes/customers.ts` |
| `/api/purchasing` | `routes/purchasing.ts` |
| `/api/stock` | `routes/stock.ts` |
| `/api/users`, `/api/profiles` | `routes/users.ts` |
| `/api/tenant-roles` | `routes/tenant-roles.ts` |
| `/api/dashboard` | `routes/dashboard.ts` |
| `/api/requisitions` | `routes/requisitions.ts` |
| `/api/accounts` | `routes/accounts.ts` |
| `/api/prescriptions` | `routes/prescriptions.ts` |
| `/api/patients` | `routes/patients.ts` |
| `/api/reminders` | `routes/reminders.ts` |

**Not mounted:** `/admin/ecommerce/*`, `/ecommerce/*` (expected by `src/lib/api-client.ts`) — **Critical gap**.

### 2.4 Business flow (high level)

1. Register organization → `pending_approval`  
2. Platform approves → tenant active, modules enabled  
3. Setup stores, medicines, suppliers  
4. Stock in via GRN / opening stock  
5. POS sales → stock out → accounts ledger (`SALE_RECEIPT`)  
6. Optional: Rx → dispense; requisitions; returns; supplier payments  

---

## 3. QA Environment

This section documents the scope and constraints of the QA and SaaS gap analysis performed for MediFlow Pro.

| Item | Details |
|------|---------|
| Application Name | MediFlow Pro |
| Product Type | Multi-Tenant Pharmacy Management SaaS |
| Review Type | Static Architecture Audit, Functional QA Review, SaaS Gap Analysis, Security Review |
| Environment | Local / Staging / Pre-production |
| Frontend Technology | React 18, TypeScript, Vite |
| Backend Technology | Node.js, Express |
| Database | PostgreSQL |
| Authentication | JWT-based authentication with tenant context |
| Browser Scope | Chrome, Edge, Firefox |
| Device Scope | Desktop, Tablet, Mobile Responsive Review |
| Test Data | Demo tenants, pharmacy users, medicines, batches, stock, sales, purchases, prescriptions |
| Limitation | This review is based on static codebase and functional architecture review. Full penetration testing, load testing, and live UAT are not yet completed. |

---

## 4. Current Application Strengths

| Area | Strength | Evidence |
|------|----------|----------|
| POS & sales | Batch checkout, advance, partial pay, Rx mode, barcode | `src/pages/POS.tsx`, `server/routes/sales.ts` |
| Stock | Batch model (`batches` / `edi_itemstock_dtl`), FIFO | `server/lib/edi-batch-operations.ts` |
| Procurement | PO, direct PO, GRN approve | `purchasing.ts`, `stock.ts` |
| Returns | Sales / purchase / supplier / stock-return-receive | `stock.ts` |
| Accounts | Ledger, AR/AP, P&L, POS→ledger sync | `accounts.ts`, `sync-sales-ledger.ts` |
| Prescriptions | OCR, dispense, permissions | `prescriptions.ts` |
| SaaS foundation | Tenants, plans, limits, platform admin | Migrations `093`–`105` |
| RBAC | Custom roles + menu grants | `105_tenant_custom_roles.sql`, `RoleManagementPanel.tsx` |
| UI | Modern layout, confirmations, steps pagination | `MainLayout`, `useActionConfirm.tsx` |
| Workflows | Submit/approve pattern on stock ops | Opening stock, adjustments, GRN, returns |

---

## 5. Critical Issues

| ID | Issue | Business impact | Location | Practical solution |
|----|-------|-----------------|----------|-------------------|
| **C-01** | Requisition APIs lack tenant isolation on most handlers | Cross-tenant data access (IDOR) | `server/routes/requisitions.ts` | `getReqTenantId` + `assertLocationInTenant` on every route |
| **C-02** | Reminders APIs have no `tenant_id` filtering | Cross-tenant customer/reminder exposure | `server/routes/reminders.ts` | Join `customers.tenant_id` on all queries |
| **C-03** | `GET /api/inventory/batches` without tenant filter | Cross-tenant stock visible | `server/routes/inventory.ts` (~L38) | `AND m.tenant_id = $1` |
| **C-04** | Medicine approve/update/delete without tenant assert | Cross-tenant tampering | `inventory.ts` PATCH/DELETE | `assertMedicineInTenant` before mutate |
| **C-05** | E-commerce UI calls APIs not mounted on server | Feature broken (404) | `api-client.ts`; no `server/routes/ecommerce*` | Implement router or hide menu until ready |
| **C-06** | Billing webhooks unsigned / unauthenticated | Forged tenant suspend/reactivate | `server/routes/billing.ts` | Stripe/Razorpay signature verification |
| **C-07** | Zero automated tests in repository | Every release = regression risk | Repo-wide | Playwright smoke + API tests in CI |

---

## 6. High Priority Issues

| ID | Issue | Impact | Location | Fix |
|----|-------|--------|----------|-----|
| **H-01** | Tenant owner promoted to `platform_admin` on approval | Super Admin exposed to pharmacy owners | `server/lib/activate-approved-owner.ts` | Separate platform operator from tenant owner |
| **H-02** | `GET /api/users/roles` returns all tenants' roles | Information leak | `server/routes/users.ts` L193 | Tenant-scoped query; admin-only |
| **H-03** | Password minimum 6 characters | Weak accounts | `auth.ts`, `users.ts` | 8+ chars, complexity rules |
| **H-04** | Default `enabled_modules` omits ecommerce, prescription, patient | Features hidden until approval script | `094_saas_production.sql` | Align with `FULL_TENANT_ENABLED_MODULES` |
| **H-05** | Stock alerts computed client-side (all batches) | Performance failure at scale | `src/hooks/useStockAlerts.ts` | `GET /api/inventory/alerts` |
| **H-06** | `deployment-package/` may drift from `server/` + `src/` | Wrong production behavior | Parallel tree | CI diff or single deploy source |
| **H-07** | No hard block for expired batches at POS | Patient safety / compliance | `POS.tsx` | Reject expired on add-to-cart |
| **H-08** | JWT 7-day expiry, no refresh token | Large compromise window | `auth.ts` | Refresh token flow |
| **H-09** | Legacy ledger rows with `tenant_id` NULL | Wrong accounts totals | `account_transactions` | Repair + `sync-sales-ledger.ts` (partial fix exists) |
| **H-10** | Product classification globally writable | Shared catalog corruption | `product-classification.ts` | Per-tenant or read-only for tenants |

---

## 7. Medium Priority Issues

| ID | Issue | Location | Fix |
|----|-------|----------|-----|
| **M-01** | Sidebar missing transfer, misc, production-out, requisition receive | `navigation-registry.ts` | Add items matching `App.tsx` |
| **M-02** | `/reports` not in navigation | `Reports.tsx` | Add under Report group |
| **M-03** | `has_sales_return` hardcoded false | `sales.ts` | Join return tables |
| **M-04** | No sale void/cancel API | `sales.ts` | Reversal workflow |
| **M-05** | "Audit Logs" = stock movements only | `AuditLogs.tsx` | Rename or extend |
| **M-06** | Duplicate platform routes | `tenants.ts` vs `saas-admin.ts` | Consolidate |
| **M-07** | `initial_capital` may not be tenant-scoped | `accounts.ts` | Per-tenant capital |
| **M-08** | Orphan pages unrouted | `GoodsReceipt`, `CycleCounting`, `DamageWastage` | Wire or delete |
| **M-09** | Rate limit off in development | `index.ts` | Enforce in staging/prod |
| **M-10** | Dynamic ORDER BY from query string | `users.ts` | Column allowlist |
| **M-11** | E-commerce tables lack `tenant_id` | `045_create_ecommerce_tables.sql` | Migration 106 |
| **M-12** | No OpenAPI specification | — | Generate v1 spec |

---

## 8. Low Priority Issues

| ID | Issue | Fix |
|----|-------|-----|
| **L-01** | Three parallel return UIs | Optional Returns hub page |
| **L-02** | No generic/strength master CRUD | Future master data |
| **L-03** | README stack mismatch | Update documentation |
| **L-04** | `SaasControlPlane.tsx` unrouted | Remove dead code |
| **L-05** | `/api/metrics` exposes process info | Protect in production |
| **L-06** | No loyalty / insurance / EMR | Roadmap |
| **L-07** | No in-app onboarding tour | Phase 2 UX |

---

## 9. SaaS Architecture Gap Analysis

| Capability | Status | Priority | Recommendation |
|------------|--------|----------|----------------|
| Multi-tenant model (`tenants`, `tenant_members`) | Available | — | Maintain |
| `tenant_id` on business tables | Partially available | High | Complete + enforce in app |
| PostgreSQL RLS | Partially available | High | Use `mediflow_app` DB role |
| Subscription plans | Available | — | `093_saas_tenancy.sql` |
| Trial / `plan_valid_until` | Available | — | — |
| `enabled_modules` by plan | Partially available | High | Enforce on API, not only UI |
| User/location limits | Partially available | High | Block over-limit invites |
| Live payment gateway | **Missing** | Critical | Stripe/Razorpay |
| Auto-renewal | **Missing** | High | Billing jobs |
| Webhook security | **Missing** | Critical | HMAC verification |
| Tenant onboarding | Available | — | `pending_approval` |
| Suspend / reactivate | Available | — | Platform + webhooks |
| Tenant branding | Available | — | Company code, logo |
| Super Admin console | Available | — | `/platform/admin` |
| Tenant billing UI | Available | — | `/accounts/subscription` etc. |
| Platform vs tenant role separation | Partially available | **Critical** | Fix owner promotion |
| Impersonation (support) | **Missing** | Medium | Audited feature |
| Storage/API metering | **Missing** | Low | Future |
| Single deploy artifact | Partially available | High | Fix package drift |

**SaaS architecture score: 62/100**

---

## 10. Pharmacy Business Gap Analysis

| Feature | Status | Priority |
|---------|--------|----------|
| Medicine master, barcode, approve workflow | Available | — |
| Batch + expiry | Available | — |
| FIFO (POS, GRN, requisition) | Available | — |
| POS cash/credit/advance | Available | — |
| Customer dues & collection | Available | — |
| Supplier PO & GRN | Available | — |
| Sales/purchase/supplier returns | Available | — |
| Opening stock & adjustments | Available | — |
| Requisitions issue/receive | Available (fix security) | — |
| Prescriptions + OCR + dispense | Available | — |
| Accounts P&L, expenses | Available | — |
| **Block expired stock at POS** | **Missing** | Critical |
| Rx-required flag | **Missing** | High |
| Controlled drug flag | **Missing** | High |
| Cash drawer / Z-report | **Missing** | High |
| E-commerce (online store) | **UI only** | Critical |
| Server-side expiry/low-stock alerts | **Missing** | High |
| Fast/slow mover reports | **Missing** | Medium |
| Insurance | **Missing** | Low |
| Drug interaction (server API) | **Missing** | Medium |

**Pharmacy domain score: 71/100**

---

## 11. Pharmacy Safety & Compliance Concerns

The following pharmacy-specific risks were identified during static review. They align with Critical and High findings elsewhere in this report (tenant isolation, POS expired-batch blocking, Rx/controlled medicine flags, and partial audit coverage).

| Area | Current Risk | Business / Safety Impact | Recommendation | Priority |
|------|--------------|--------------------------|----------------|----------|
| Expired Medicine Sale | Expired batches may not be fully blocked at POS/API level | Patient safety risk and compliance issue | Add hard validation at both frontend and backend before sale confirmation | Critical |
| Controlled Medicine | No controlled drug classification found | Risk of selling regulated medicines without proper tracking | Add controlled medicine flag, approval workflow, and audit trail | High |
| Prescription Medicine | No clear Rx-required medicine flag found | Prescription-only medicines may be sold without prescription | Add Rx-required flag and validate prescription before dispensing | High |
| Batch Traceability | Batch-wise stock exists but recall reporting needs strengthening | Difficult to trace affected medicine batches during recall | Add batch-wise sales traceability and batch recall report | High |
| Audit Trail | Audit is partial and mostly stock-focused | Financial and medicine changes may not be fully traceable | Extend audit logs to medicine, sales, returns, payments, users, and settings | High |
| Patient Safety | Drug interaction warning is not available | Potential clinical safety concern | Add future drug interaction warning and alternative medicine suggestion | Medium |
| Stock Accuracy | Client-side alerts may not scale properly | Late detection of stock shortage or expiry | Move low-stock and expiry alerts to server-side calculation | High |
| Data Privacy | Tenant isolation gaps found in some APIs | Pharmacy/customer data exposure risk | Enforce tenant filtering and negative isolation tests | Critical |

These pharmacy safety gaps should be treated as product-critical because they directly affect patient safety, operational trust, and regulatory readiness.

---

## 12. Security Gap Analysis

| Category | Finding | Severity | Mitigation |
|----------|---------|----------|------------|
| Broken access control | Requisitions, reminders, inventory | **Critical** | Tenant asserts all handlers |
| Authentication | Weak password, long JWT | High | Policy + refresh |
| Authorization | Global roles API; owner→platform_admin | High | Scope + role fix |
| Billing | Unsigned webhooks | **Critical** | Signature validation |
| Injection | Dynamic ORDER BY | Medium | Allowlist |
| Secrets hygiene | `.env` in git status (ops) | High | Never commit secrets |
| Audit coverage | Sparse `writeAuditLog` | Medium | Extend to financial CRUD |
| CORS | Allows missing Origin | Medium | Tighten production |

**Security score: 52/100**

---

## 13. UI/UX Gap Analysis

| Area | Score | Notes | Action |
|------|-------|-------|--------|
| Visual design | Good | Tailwind, consistent cards | — |
| Dashboard | Good | Real API widgets | — |
| POS | Mixed | Very large page | Split components |
| Navigation | Mixed | Missing routes vs `App.tsx` | Update nav registry |
| E-commerce menu | Poor | Shows module without backend | Hide or implement |
| Accounts labels | Improved | Period vs balance helper text | Deploy latest `src/` |
| Mobile | Unverified | Desktop-first | Responsive audit |
| Onboarding | Weak | Multiple pending states | Unified messaging |

**UI/UX score: 65/100**

---

## 14. API Gap Analysis

### 12.1 Quality by router

| Router | Auth | Tenant scope | Notes |
|--------|------|--------------|-------|
| `sales.ts` | Full chain | Strong | Post-commit ledger |
| `stock.ts` | Full chain | Strong (large file) | Many workflows |
| `purchasing.ts` | Full chain | Strong | — |
| `accounts.ts` | Full chain | Strong | Recent ledger fixes |
| `prescriptions.ts` | Full chain + perms | Strong | — |
| `patients.ts` | Full chain + perms | Strong | — |
| `dashboard.ts` | Full chain | Strong | — |
| `inventory.ts` | Full chain | **Weak** on batches/medicine mutate |
| `requisitions.ts` | Full chain | **Weak** on most handlers |
| `reminders.ts` | Token only | **None** | Critical |
| `saas-admin.ts` | Platform admin | OK (cross-tenant) | — |
| `billing.ts` | Mixed | Webhooks **Critical** | — |
| **ecommerce** | **Not Found** | — | **Critical** |

### 12.2 Missing API capabilities

- OpenAPI / contract documentation  
- Unified `/api/alerts`  
- Sale void/cancel  
- E-commerce full REST surface  

**API score: 66/100**

---

## 15. Database Gap Analysis

| Area | Assessment | Action |
|------|------------|--------|
| Migrations 001–105+ | Strong coverage | Fix duplicate numbering in tree |
| `tenant_id` phased in | 095, 096, 097 | Audit remaining tables |
| FKs / indexes | Generally good | Index `account_transactions(tenant_id, date)` |
| RLS policies | In 094+ | Non-superuser DB role in prod |
| E-commerce `045` | **No tenant_id** | Migration 106 |
| Soft delete | Inconsistent | Standardize on `is_active` |
| Stock history | `stock_movements` enums | Maintain |

**Database score: 70/100**

---

## 16. Performance Gap Analysis

| Risk | Severity | Location | Mitigation |
|------|----------|----------|------------|
| Client-side all-batch alerts | High | `useStockAlerts.ts` | Server aggregation endpoint |
| Large POS bundle | Medium | `POS.tsx` | Code splitting |
| Unbounded reports | Medium | `inventory.ts` | Pagination |
| Dashboard aggregates | Medium | `pharmacy-dashboard.ts` | Redis cache 60s |
| Cross-tenant queries | High | Security fixes | Smaller result sets |

**Performance score: 58/100**

---

## 17. Missing Advanced Features

| Feature | Business value | Priority | Complexity | Phase |
|---------|----------------|----------|------------|-------|
| Live subscription payments | Revenue | Critical | High | 1 |
| Server alerts + POS expiry block | Compliance | Critical | Medium | 1 |
| Barcode hardware | POS speed | High | Medium | 2 |
| SMS/WhatsApp | Retention | High | Medium | 2 |
| In-app onboarding | Adoption | High | Low | 2 |
| AI reorder | Stock optimization | Medium | High | 3 |
| Mobile app | Field sales | Medium | High | 3 |
| Accounting integration | Finance | High | High | 3 |
| Tenant health analytics | SaaS churn | Medium | Medium | 2 |
| Public partner API | Ecosystem | Medium | High | 4 |

---

## 18. Complete Test Case Summary

**Automated tests found:** **0** files (`*.spec.ts`, `*.test.ts`, `*.mjs` test suites).

### 18.1 Recommended test inventory

| Category | Recommended count | Focus |
|----------|-------------------|--------|
| Authentication & onboarding | 12 | Company code, pending states |
| Tenant isolation (negative) | 15 | **Gate release** |
| POS & sales | 10 | Stock, ledger, AR |
| Inventory | 8 | Tenant batch/medicine |
| Purchasing & GRN | 6 | PO → receive |
| Stock operations | 8 | Opening, return |
| Requisitions | 6 | Issue, receive |
| Accounts | 10 | Dashboard, payment |
| Prescriptions | 5 | Dispense |
| SaaS platform | 8 | Approve, limits |
| Security | 8 | Webhook, RBAC |
| UI smoke | 12 | Nav, page load |
| **Priority pack total** | **48** | CI smoke |
| **Full regression target** | **~220** | Pre-GA |

### 18.2 Release smoke (12) — run every build

| ID | Module | Steps (summary) | Expected |
|----|--------|-----------------|----------|
| SM-01 | Auth | Login with company code | JWT contains `tenantId` |
| SM-02 | POS | Cash sale one line | Stock decreases; invoice created |
| SM-03 | Accounts | Open dashboard | Income reflects sale |
| SM-04 | Inventory | Tenant B PATCH Tenant A medicine id | 404 |
| SM-05 | Requisitions | Tenant B GET Tenant A requisition | 404 |
| SM-06 | Sales | Sales history | New invoice listed |
| SM-07 | GRN | Approve receive | Batch qty increases |
| SM-08 | SaaS | Approve pending org | Tenant active |
| SM-09 | RBAC | Cashier open `/accounts` | Denied if role excludes |
| SM-10 | Billing | POST forged webhook | 401/403 |
| SM-11 | Dashboard | Load `/` | 200, widgets render |
| SM-12 | Build | Migrate clean DB + start API | Health 200 |

### 18.3 Sample detailed test case format

```
Test Case ID:    POS-001
Module:          POS / Sales
Scenario:        Full cash sale reduces stock and posts ledger
Precondition:    Admin logged in; medicine with batch qty >= 1
Test Steps:      1. Open POS  2. Add batch line  3. Pay cash  4. Complete sale
Test Data:       Qty 1, cash = grand total
Expected Result: Sale saved; batch qty -1; SALE_RECEIPT in accounts; dashboard income > 0
Priority:        Critical
Severity:        High if fail
```

---

## 19. Test Execution Summary

Section 18 defines recommended test coverage and high-risk scenarios. **Formal test execution has not been completed** because no automated test suite was found in the repository (`*.spec.ts`, `*.test.ts`, Playwright/Jest CI jobs). All counts below represent **planned** coverage; no pass/fail results have been recorded.

| Test Category | Total Recommended Test Cases | Passed | Failed | Blocked | Not Run | Status |
|--------------|------------------------------|--------|--------|---------|---------|--------|
| Functional Testing | 80 | 0 | 0 | 0 | 80 | Pending Execution |
| API Testing | 40 | 0 | 0 | 0 | 40 | Pending Execution |
| Security Testing | 25 | 0 | 0 | 0 | 25 | Pending Execution |
| SaaS Tenant Isolation Testing | 20 | 0 | 0 | 0 | 20 | Critical Pending |
| UI/UX Testing | 30 | 0 | 0 | 0 | 30 | Pending Execution |
| Regression Testing | 45 | 0 | 0 | 0 | 45 | Pending Execution |
| Performance Testing | 15 | 0 | 0 | 0 | 15 | Pending Execution |
| Smoke Testing | 12 | 0 | 0 | 0 | 12 | Must Automate First |

At this stage, the QA review has identified required test coverage and high-risk areas. Formal execution should start after Critical fixes are completed and the smoke test suite is automated.

---

## 20. Bug Summary

| Bug ID | Title | Module | Severity | Status |
|--------|-------|--------|----------|--------|
| BUG-001 | Requisition APIs lack tenant isolation | Requisitions | Critical | Open |
| BUG-002 | Reminders APIs lack tenant isolation | Reminders | Critical | Open |
| BUG-003 | GET `/inventory/batches` cross-tenant | Inventory | Critical | Open |
| BUG-004 | Medicine mutate without tenant check | Inventory | Critical | Open |
| BUG-005 | E-commerce APIs not implemented | E-commerce | Critical | Open |
| BUG-006 | Unsigned billing webhooks | Billing | Critical | Open |
| BUG-007 | Owner auto `platform_admin` | SaaS | High | Open |
| BUG-008 | `GET /users/roles` global leak | Users | High | Open |
| BUG-009 | E-commerce hidden (default modules) | SaaS/Nav | High | Open |
| BUG-010 | Accounts dashboard card mismatch | Accounts | High | Fixed in `src/` — verify deploy |
| BUG-011 | Sidebar missing stock routes | UX | Medium | Open |
| BUG-012 | `/reports` not in navigation | Reports | Medium | Open |
| BUG-013 | `has_sales_return` always false | Sales | Medium | Open |
| BUG-014 | No automated tests | QA | High | Open |
| BUG-015 | Client-side alerts performance | Alerts | High | Open |
| BUG-016 | Product classification global write | Master data | Medium | Open |

### Sample bug report template

```
Bug ID:          BUG-001
Title:           Requisition GET by ID allows cross-tenant access
Module:          Requisitions
Severity:        Critical
Priority:        P0
Environment:     Local / PostgreSQL 15432 / API 13002
Steps:           1. Tenant A creates requisition  2. Tenant B GET /api/requisitions/:id
Expected:        404 Not Found
Actual:          200 with Tenant A data
Root Cause:      Handler missing getReqTenantId / location tenant join
Suggested Fix:   server/routes/requisitions.ts — filter by locations.tenant_id
Developer Note:  Apply pattern from GET / list handler (line ~266)
Retest Status:   Pending
```

---

## 21. Risk Assessment

| Risk | Likelihood | Impact | Level | Owner |
|------|------------|--------|-------|-------|
| Cross-tenant API data leak | High (until fix) | Severe | **Extreme** | Backend |
| Forged billing webhook | Medium | Severe | **High** | Backend |
| E-commerce marketed but broken | High | Major | **High** | Product |
| No regression tests | High | Major | **High** | QA |
| Expired drug sold | Medium | Severe | **High** | Product |
| Platform/tenant role blur | Medium | Major | **Medium** | Backend |
| Performance at large catalog | Medium | Major | **Medium** | Backend |
| Deploy package drift | Medium | Major | **Medium** | DevOps |

**Current launch risk: HIGH**  
**After Phase 1 sprint + smoke CI: MEDIUM** (controlled pilot only)

---

## 22. Product Maturity Score (out of 100)

| Area | Weight | Score | Weighted |
|------|--------|-------|----------|
| SaaS architecture | 12% | 62 | 7.4 |
| Pharmacy domain | 15% | 71 | 10.7 |
| Functional completeness | 12% | 68 | 8.2 |
| UI/UX | 8% | 65 | 5.2 |
| Security | 15% | 52 | 7.8 |
| Performance | 8% | 58 | 4.6 |
| Database | 10% | 70 | 7.0 |
| API quality | 10% | 66 | 6.6 |
| Reporting & analytics | 5% | 55 | 2.8 |
| Scalability | 5% | 60 | 3.0 |
| Maintainability | 5% | 58 | 2.9 |
| Automation readiness | 5% | 25 | 1.3 |
| **Total** | **100%** | — | **≈ 61** |

| Band | Meaning |
|------|---------|
| 80–100 | Enterprise production |
| 65–79 | Strong pilot / regional rollout |
| **50–64** | **Current — pilot with remediation** |
| &lt;50 | Not for external customers |

**Score note (v1.1):** The overall maturity score remains **61/100** because formal test execution (Section 19) is pending and QA sign-off criteria (Section 25) are not yet met. The score will be revised after Critical fixes, automated smoke CI, and retest evidence—not upon documentation updates alone.

---

## 23. Recommended Development Roadmap

### Phase 1 — Stabilization (Weeks 1–2) — Must have

| # | Deliverable | Files / area |
|---|-------------|--------------|
| 1 | Tenant isolation: requisitions, reminders, inventory | `requisitions.ts`, `reminders.ts`, `inventory.ts` |
| 2 | Billing webhook signatures | `billing.ts`, `billing-webhooks.ts` |
| 3 | E-commerce: implement API **or** hide menu | `ecommerce.ts` or `navigation-registry.ts` |
| 4 | Fix owner → platform_admin promotion | `activate-approved-owner.ts` |
| 5 | Scope `GET /users/roles` | `users.ts` |
| 6 | Playwright smoke CI (12 tests) | `tests/e2e/` |
| 7 | Sync deployment-package | CI check |

### Phase 2 — Hardening (Weeks 3–4)

| # | Deliverable |
|---|-------------|
| 8 | Server-side alerts + POS expired block |
| 9 | Password policy + JWT refresh |
| 10 | Navigation completeness |
| 11 | OpenAPI v1 |
| 12 | API tenant-isolation test pack |

### Phase 3 — Growth (Months 2–3)

Live payments, sale void, Rx/controlled flags, Z-report, 80% regression automation.

### Phase 4 — Differentiation (Months 4–12)

SMS/WhatsApp, mobile, AI reorder, accounting integration, partner API, multi-branch BI.

---

## 24. Immediate Action Plan (14 days)

| Days | Task | Success criteria |
|------|------|------------------|
| 1–2 | Fix `requisitions.ts` tenant scope | TI-03 pass |
| 2–3 | Fix `reminders.ts` tenant scope | Customer queries scoped |
| 3–4 | Fix `inventory.ts` batches + medicine CRUD | INV-02, INV-03 pass |
| 4 | Webhook HMAC | SM-10 pass |
| 5 | E-commerce decision + implement/hide | No menu 404 |
| 6 | Remove owner auto platform_admin | Owners no Super Admin |
| 7 | Playwright smoke in CI | 12/12 green |
| 8–10 | Nav fixes + deploy sync | All routes reachable |
| 10–14 | Pilot sign-off with 1 tenant | Zero Critical open |

**Team:** 2 backend, 1 frontend, 1 QA, 0.5 DevOps (2 weeks).

---

## 25. QA Sign-off Criteria

The application should not be approved for public SaaS production until the following conditions are met:

| SL | Sign-off Requirement | Current Status | Required Before |
|----|----------------------|----------------|-----------------|
| 1 | All Critical bugs are fixed and retested | Pending | Controlled Pilot |
| 2 | Tenant isolation tests pass for all business modules | Pending | Controlled Pilot |
| 3 | Billing webhook signature validation is implemented | Pending | Controlled Pilot |
| 4 | E-commerce APIs are fully implemented or UI is hidden | Pending | Controlled Pilot |
| 5 | Minimum 12 smoke test cases are automated in CI/CD | Pending | Controlled Pilot |
| 6 | No High severity security issue remains open | Pending | Public Launch |
| 7 | POS expired-batch blocking is implemented | Pending | Public Launch |
| 8 | Platform Admin and Tenant Admin roles are clearly separated | Pending | Controlled Pilot |
| 9 | Deployment package is synced with latest source code | Pending | Controlled Pilot |
| 10 | Final regression testing reaches at least 95% pass rate | Pending | Public Launch |
| 11 | Pharmacy safety and compliance rules are validated | Pending | Public Launch |
| 12 | Performance testing is completed for expected tenant load | Pending | Public Launch |

---

## 26. Release Decision

| Release Type | Decision | Condition / Remarks |
|-------------|----------|---------------------|
| Internal Demo | Approved | Can be used for internal demonstration and stakeholder walkthrough |
| Developer Testing | Approved | Developers may continue feature testing and bug fixing |
| Controlled Pilot | Conditionally Approved | Allowed only after all Critical issues are fixed and smoke tests pass |
| Public SaaS Launch | Not Approved | Security, automation, billing, and tenant-isolation gaps must be resolved |
| Enterprise Client Deployment | Not Approved | Requires security audit, regression testing, tenant isolation verification, and performance testing |
| E-commerce Launch | Not Approved | Backend APIs and tenant-aware database structure must be implemented first |

---

## 27. Final Recommendation

### Management

Invest **4–6 weeks** in Critical + High fixes before broad commercial launch. Position today as **pilot-capable pharmacy ERP with SaaS onboarding**, not **enterprise multi-tenant SaaS at scale**. Target maturity **~72–75** after Phase 1–2.

### Product

| Do now | Defer |
|--------|-------|
| Close Critical security | AI / ML features |
| Honest e-commerce scope | Insurance |
| Clarify Super Admin vs tenant admin | National chain BI |

### Development

**P0 files:** `requisitions.ts`, `reminders.ts`, `inventory.ts`, `billing.ts`. PR checklist: every new route uses `getReqTenantId` + entity assert.

### QA

CI smoke mandatory; block release on tenant-isolation failures. Expand to 48-case priority pack before pilot.

### Sign-off gates

See **Section 25 (QA Sign-off Criteria)** and **Section 26 (Release Decision)** for the authoritative checklist and release matrix.

| Gate | Ready? |
|------|--------|
| Controlled pilot (1–3 sites) | Conditionally — after Section 25 items 1–5, 8–9 |
| Unmanaged multi-tenant production | **No** |
| E-commerce marketed | **No** until BUG-005 fixed |
| Enterprise security audit | **No** |

---

## Appendix A — Application Module Map

| # | Module | Status | Frontend (examples) | Backend |
|---|--------|--------|---------------------|---------|
| 1 | Super Admin / Platform | Available | `PlatformAdminConsole.tsx` | `saas-admin.ts` |
| 2 | Tenant / Onboarding | Available | `RegisterOrganization.tsx` | `tenants.ts`, `billing.ts` |
| 3 | User Management | Available | `UserManagement.tsx` | `users.ts` |
| 4 | Role & Permission | Partial | `RoleManagementPanel.tsx` | `tenant-roles.ts` |
| 5 | Dashboard | Available | `Index.tsx` | `dashboard.ts` |
| 6 | POS / Sales | Available | `POS.tsx`, `SalesHistory.tsx` | `sales.ts` |
| 7 | Medicine / Inventory | Available | `MedicineItemSetup.tsx` | `inventory.ts` |
| 8 | Purchasing / GRN | Available | `ReceiveEntry.tsx`, PO pages | `purchasing.ts`, `stock.ts` |
| 9 | Stock Operations | Available | Opening, adjustment, transfer pages | `stock.ts` |
| 10 | Requisitions | Available (security gap) | `Requisition*.tsx` | `requisitions.ts` |
| 11 | Returns | Available | `SalesReturn*.tsx`, etc. | `stock.ts` |
| 12 | Accounts | Available | `Accounts*.tsx` | `accounts.ts` |
| 13 | Prescriptions | Available | `Prescriptions.tsx`, `Dispensing.tsx` | `prescriptions.ts` |
| 14 | Patients | Available | `Patients.tsx` | `patients.ts` |
| 15 | E-commerce | **UI only** | `Ecommerce*.tsx` | **Not Found** |
| 16 | Customer Reminders | Partial (security) | `CustomerReminders.tsx` | `reminders.ts` |
| 17 | Customers | Available | `CustomerSetup.tsx` | `customers.ts` |
| 18 | Reports | Partial | `Reports.tsx`, stock reports | `inventory.ts`, `sales.ts` |
| 19 | Stock Alerts | Partial | `StockAlerts.tsx` | Client-side only |
| 20 | Settings | Available | `Settings.tsx` | `tenants.ts` |
| 21 | Audit (stock) | Partial | `AuditLogs.tsx` | `stock.ts` `/movements` |
| 22 | E-commerce nav | Partial | `navigation-registry.ts` | Module filter |

### Sidebar sections (`navigation-registry.ts`)

| Section | Label | Contents |
|---------|-------|----------|
| `mainNavigation` | Operations | POS, inventory, purchasing, stock ops, reports |
| `preSystemNavigation` | Finance & E-commerce | Accounts, Organization Account, **E-commerce** |
| `systemNavigation` | System & Setup | **Super Admin** (platform only), alerts, master data, users, settings |

**E-commerce is not under Super Admin** — it is tenant pharmacy admin (`requiredRoles: ["admin"]`), hidden if `ecommerce` ∉ `enabled_modules`.

---

## Appendix B — Module-by-Module QA Findings

Each module follows: Existing Features → Files → APIs → DB → Gaps → Tests → Bugs → Actions → Priority.

---

### B.1 Authentication & Onboarding

| Field | Detail |
|-------|--------|
| **Existing Features** | Company-code login, signup, join workspace, customer signup, JWT, pending flows, sign-in rate limit |
| **Files Reviewed** | `Auth.tsx`, `RegisterOrganization.tsx`, `auth.ts`, `tenant.ts`, `activate-approved-owner.ts` |
| **APIs** | `POST /signup`, `/signin`, `GET /me`, `POST /join-workspace`, `POST /tenants/register` |
| **Database** | `auth.users`, `tenants`, `tenant_members`, `104_tenant_pending_approval.sql` |
| **Functional Gaps** | No refresh token, password reset UI, email verification |
| **Validation Gaps** | Password min 6 only |
| **Security** | Owner → `platform_admin`; long JWT |
| **UI/UX** | Multiple pending screens confusing |
| **SaaS** | Onboarding solid; role promotion wrong |
| **Test Cases** | AUTH-01–04 (login, wrong code, pending org, weak password) |
| **Bugs** | AUTH-B01 owner platform_admin |
| **Recommendations** | `activate-approved-owner.ts`, `auth.ts` password policy |
| **Priority** | High |
| **Developer Action** | Stop auto platform_admin; add refresh tokens |

---

### B.2 Super Admin / Platform SaaS

| Field | Detail |
|-------|--------|
| **Existing Features** | Companies, users, packages, notifications, approve/suspend, allocate plan |
| **Files** | `PlatformAdminConsole.tsx`, `saas-admin.ts` |
| **APIs** | `/api/saas-admin/*` |
| **Database** | `tenants`, `subscription_plans`, `102`, `103` |
| **Functional Gaps** | No cross-tenant ecommerce admin |
| **Security** | `requirePlatformAdmin`; hardcoded operator email |
| **UI/UX** | Legacy `PlatformTenants` redirect |
| **Test Cases** | SAAS-01–03 |
| **Priority** | High (role separation) |

---

### B.3 Tenant Subscription & Billing

| Field | Detail |
|-------|--------|
| **Existing Features** | Subscription page, billing history, invoices, pending payments |
| **Files** | `TenantSubscriptionPage.tsx`, `billing.ts` |
| **APIs** | `GET /billing/subscription`, webhooks (unsigned) |
| **Security** | **C-06** unsigned webhooks |
| **Priority** | Critical |

---

### B.4 User Management & RBAC

| Field | Detail |
|-------|--------|
| **Existing Features** | Staff CRUD, approvals, custom roles, menu grants |
| **Files** | `UserManagement.tsx`, `RoleManagementPanel.tsx`, `users.ts`, `tenant-roles.ts` |
| **Security** | **H-02** global `/users/roles`; ORDER BY injection risk |
| **Priority** | High |

---

### B.5 Dashboard

| Field | Detail |
|-------|--------|
| **Existing Features** | Sales, patients, Rx pending, expiry, low stock, recent sales |
| **Files** | `Index.tsx`, `pharmacy-dashboard.ts` |
| **APIs** | `GET /api/dashboard` (tenant-scoped) |
| **Performance** | Multiple aggregates — consider cache |
| **Priority** | Medium |

---

### B.6 POS & Sales

| Field | Detail |
|-------|--------|
| **Existing Features** | Batch lines, advance, partial pay, Rx, barcode, history, tags, ledger sync |
| **Files** | `POS.tsx`, `sales.ts`, `sync-sales-ledger.ts` |
| **APIs** | `POST /sales`, `GET /sales`, `GET /lookup` |
| **Database** | `sales`, `sale_items`, `stock_movements`, `067_sales_tags` |
| **Gaps** | No void; expired block; `has_sales_return` false |
| **Priority** | High (ledger), Medium (void) |

---

### B.7 Medicine & Inventory Master

| Field | Detail |
|-------|--------|
| **Existing Features** | CRUD, approve, classification, manufacturers, locations, batch view |
| **Files** | `MedicineItemSetup.tsx`, `inventory.ts` |
| **Security** | **C-03**, **C-04** cross-tenant batches and medicine mutate |
| **Priority** | **Critical** |

---

### B.8 Purchasing, Suppliers & GRN

| Field | Detail |
|-------|--------|
| **Existing Features** | Suppliers, PO, direct PO, GRN, batch on receive |
| **Files** | `ReceiveEntry.tsx`, `purchasing.ts`, `grn-receipt-stock.ts` |
| **APIs** | `/purchasing/*`, `/stock/grn/*` |
| **Gaps** | `GoodsReceipt.tsx` orphan |
| **Priority** | Medium |

---

### B.9 Stock Operations

| Field | Detail |
|-------|--------|
| **Existing Features** | Opening, adjustment, transfer, misc, production, movements |
| **Files** | `stock.ts` (large), many `*Page.tsx` |
| **UI/UX** | Nav missing several routes |
| **Priority** | Medium (nav), Low (function) |

---

### B.10 Requisitions

| Field | Detail |
|-------|--------|
| **Existing Features** | Create, templates, issue FIFO, receive |
| **Security** | **C-01** only list GET uses tenant |
| **Priority** | **Critical** |
| **Fix** | `server/routes/requisitions.ts` — all handlers |

---

### B.11 Returns

| Field | Detail |
|-------|--------|
| **Existing Features** | Four return types with approve |
| **Files** | `stock.ts`, return pages |
| **Priority** | Low (polish) |

---

### B.12 Accounts & Finance

| Field | Detail |
|-------|--------|
| **Existing Features** | Summary, dues, payments, supplier AP, P&L, expenses, sync |
| **Files** | `Accounts*.tsx`, `accounts.ts`, `sync-sales-ledger.ts` |
| **Recent fixes** | Customer Payments includes POS; date filter COALESCE |
| **Deploy** | Sync `deployment-package` Accounts dashboard |
| **Priority** | Medium |

---

### B.13 Prescriptions & Dispensing

| Field | Detail |
|-------|--------|
| **Existing Features** | OCR, dispense, permissions, POS Rx mode |
| **Files** | `prescriptions.ts`, `Dispensing.tsx` |
| **Gaps** | Server drug interaction API |
| **Priority** | Medium |

---

### B.14 Patients

| Field | Detail |
|-------|--------|
| **Existing Features** | CRUD, tenant-scoped, permissions |
| **Priority** | Low |

---

### B.15 E-commerce

| Field | Detail |
|-------|--------|
| **Existing Features (UI)** | Settings, catalog, orders, reviews, delivery, analytics, store |
| **APIs** | **Not Found** in `server/index.ts` |
| **Database** | `045_create_ecommerce_tables.sql` (no `tenant_id`) |
| **Nav** | `preSystemNavigation`; hidden without `ecommerce` module |
| **Priority** | **Critical** if module enabled |

---

### B.16 Customer Reminders

| Field | Detail |
|-------|--------|
| **Security** | **C-02** no tenant_id |
| **Priority** | **Critical** |

---

### B.17–B.22 Customers, Reports, Alerts, Settings, Audit, Classification

| Module | Key finding | Priority |
|--------|-------------|----------|
| Customers | Tenant-scoped OK | Low |
| Reports | `/reports` hidden from nav | Medium |
| Alerts | Client-side; no API | High |
| Settings | OK | Low |
| Audit UI | Stock movements only | Low |
| Classification | Global writable | Medium |

---

## Appendix C — Gap Analysis Master Table

| SL | Area | Current Status | Expected Standard | Gap | Business Impact | Priority | Solution | Effort | Phase |
|----|------|----------------|-------------------|-----|-----------------|----------|----------|--------|-------|
| 1 | Requisition tenant isolation | Partial | All handlers scoped | IDOR | Data breach | Critical | Tenant asserts | M | 1 |
| 2 | Reminder tenant isolation | Missing | Tenant scoped | IDOR | Data breach | Critical | Filter by tenant | M | 1 |
| 3 | Inventory batches tenant | Missing | Tenant filter | Stock leak | Major | Critical | SQL tenant_id | S | 1 |
| 4 | Medicine mutate tenant | Missing | assertMedicineInTenant | Tampering | Major | Critical | Assert helper | S | 1 |
| 5 | E-commerce API | Missing | REST mounted | 404 | Trust/revenue | Critical | New router | L | 1 |
| 6 | Billing webhooks | Missing | Signed | Forgery | Suspend abuse | Critical | HMAC | S | 1 |
| 7 | Automated tests | Missing | CI smoke | Regression | Quality | Critical | Playwright | M | 1 |
| 8 | Platform role | Partial | Separated roles | Owner as SA | Security | High | activate-approved-owner | S | 1 |
| 9 | Global user roles API | Wrong | Tenant scoped | Leak | Privacy | High | users.ts | S | 1 |
| 10 | Password policy | Weak | Strong policy | Brute force | Security | High | Validation | S | 2 |
| 11 | POS expired block | Missing | Hard stop | Compliance | Safety | High | POS validation | S | 2 |
| 12 | Server alerts | Missing | API endpoint | Scale | Ops | High | inventory/alerts | M | 2 |
| 13 | Nav completeness | Partial | All routes in menu | UX | Training cost | Medium | nav registry | S | 2 |
| 14 | Sale void | Missing | Reversal API | Operations | Medium | Medium | sales.ts | M | 3 |
| 15 | Live payments | Stub | Stripe live | Revenue | High | Critical | billing | L | 2–3 |

---

## Appendix D — Automation QA Plan

### Tools

| Tool | Use |
|------|-----|
| Playwright | E2E UI |
| Supertest / Newman | API |
| GitHub Actions | CI on PR + nightly |

### Folder structure (proposed)

```
tests/
  e2e/
    smoke-auth.spec.ts
    smoke-pos.spec.ts
    smoke-accounts.spec.ts
    tenant-isolation.spec.ts
  api/
    postman/ or newman/
  fixtures/
    tenants.json
    users.json
```

### Existing probe scripts (manual)

- `server/scripts/probe-accounts-summary.mjs`
- `server/scripts/probe-all-accounts-endpoints.mjs`
- `server/scripts/debug-accounts-dashboard.mjs`

### Sample Playwright (add `data-testid` on dashboard)

```typescript
// tests/e2e/smoke-accounts.spec.ts
import { test, expect } from '@playwright/test';

test('accounts dashboard shows income after login', async ({ page }) => {
  await page.goto('/auth');
  await page.fill('[name="company_code"]', process.env.WORKSPACE_CODE!);
  await page.fill('[name="email"]', process.env.ADMIN_EMAIL!);
  await page.fill('[name="password"]', process.env.ADMIN_PASSWORD!);
  await page.click('button[type="submit"]');
  await page.goto('/accounts');
  await expect(page.getByTestId('total-income')).not.toHaveText('৳0.00');
});
```

### CI gate

- PR: 12 smoke tests + lint + migrate on empty DB  
- Nightly: 48 priority pack  
- Block merge on Critical tenant-isolation failures  

---

## Document control

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | May 2026 | QA / Architecture review | Initial full consolidated report |
| 1.1 | May 2026 | QA / Architecture review | Added Sections 3, 11, 19, 25, 26; renumbered TOC; maturity score 61 unchanged pending execution |

**Review methodology:** Static analysis of `src/`, `server/`, `server/migrations/`; API probes; module walkthrough; no full penetration test or load test.

**Next review trigger:** After Phase 1 Critical fixes merged; re-run smoke + tenant-isolation pack.

---

*End of report*
