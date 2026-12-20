-- Super-admin: subscription validity, purchase history, per-tenant platform notifications

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS plan_valid_until TIMESTAMPTZ;

COMMENT ON COLUMN public.tenants.plan_valid_until IS
  'Paid plan expiry; trial uses trial_ends_at. Whichever is later applies for access checks.';

CREATE TABLE IF NOT EXISTS public.tenant_subscription_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL REFERENCES public.subscription_plans(code),
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'BDT',
  period_months INTEGER NOT NULL DEFAULT 1,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_until TIMESTAMPTZ NOT NULL,
  payment_method TEXT,
  reference_no TEXT,
  notes TEXT,
  allocated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tenant_subscription_orders_tenant
  ON public.tenant_subscription_orders(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.tenant_platform_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  read_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'platform',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT tenant_platform_notifications_severity_check
    CHECK (severity IN ('info', 'warning', 'success', 'error'))
);

CREATE INDEX IF NOT EXISTS idx_tenant_platform_notifications_tenant
  ON public.tenant_platform_notifications(tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tenant_platform_notifications_unread
  ON public.tenant_platform_notifications(tenant_id)
  WHERE is_read = FALSE;
