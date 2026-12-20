-- Subscription invoices and pending payment tracking for tenant accounts

ALTER TABLE public.tenant_subscription_orders
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'paid',
  ADD COLUMN IF NOT EXISTS invoice_number TEXT;

ALTER TABLE public.tenant_subscription_orders DROP CONSTRAINT IF EXISTS tenant_subscription_orders_status_check;
ALTER TABLE public.tenant_subscription_orders
  ADD CONSTRAINT tenant_subscription_orders_status_check
  CHECK (status IN ('pending', 'paid', 'cancelled'));

CREATE TABLE IF NOT EXISTS public.tenant_subscription_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.tenant_subscription_orders(id) ON DELETE SET NULL,
  invoice_number TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'BDT',
  status TEXT NOT NULL DEFAULT 'pending',
  due_date TIMESTAMPTZ,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT tenant_subscription_invoices_status_check
    CHECK (status IN ('pending', 'paid', 'overdue', 'cancelled'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenant_subscription_invoices_number
  ON public.tenant_subscription_invoices(tenant_id, upper(invoice_number));

CREATE INDEX IF NOT EXISTS idx_tenant_subscription_invoices_tenant_status
  ON public.tenant_subscription_invoices(tenant_id, status, created_at DESC);
