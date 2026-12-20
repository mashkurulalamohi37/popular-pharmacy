-- POS POST /api/sales 500: invoice function + sale columns.
-- Safe to re-run.

CREATE SEQUENCE IF NOT EXISTS public.invoice_sequence START 1;

CREATE OR REPLACE FUNCTION public.generate_invoice_number()
RETURNS TEXT AS $$
DECLARE
  invoice_num TEXT;
BEGIN
  invoice_num := 'INV-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(nextval('public.invoice_sequence')::text, 6, '0');
  RETURN invoice_num;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT UNIQUE NOT NULL,
  customer_name TEXT,
  customer_phone TEXT,
  customer_id UUID,
  patient_id UUID,
  location_id UUID,
  user_id UUID,
  subtotal NUMERIC(12,2) DEFAULT 0,
  discount_type TEXT,
  discount_value NUMERIC(12,2) DEFAULT 0,
  discount_amount NUMERIC(12,2) DEFAULT 0,
  tax_amount NUMERIC(12,2) DEFAULT 0,
  grand_total NUMERIC(12,2) DEFAULT 0,
  amount_due NUMERIC(12,2) DEFAULT 0,
  net_amount NUMERIC(12,2) DEFAULT 0,
  payment_method TEXT DEFAULT 'cash',
  amount_received NUMERIC(12,2) DEFAULT 0,
  change_amount NUMERIC(12,2) DEFAULT 0,
  status TEXT DEFAULT 'completed',
  payment_status TEXT DEFAULT 'completed',
  advance_applied NUMERIC(12,2) DEFAULT 0,
  advance_saved NUMERIC(12,2) DEFAULT 0,
  tax_type TEXT,
  tax_value NUMERIC(12,2) DEFAULT 0,
  tenant_id UUID,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS customer_name TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS customer_phone TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS customer_id UUID;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS patient_id UUID;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS location_id UUID;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS subtotal NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS discount_type TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS discount_value NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS grand_total NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS amount_due NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS net_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'cash';
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS amount_received NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS change_amount NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'completed';
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'completed';
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS advance_applied NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS advance_saved NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS tax_type TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS tax_value NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS public.sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  medicine_id UUID,
  batch_id UUID,
  medicine_name TEXT NOT NULL,
  batch_number TEXT,
  expiry_date DATE,
  quantity INTEGER NOT NULL,
  unit_price NUMERIC(12,2) NOT NULL,
  discount_percent NUMERIC(5,2) DEFAULT 0,
  line_total NUMERIC(12,2) NOT NULL,
  is_service BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS medicine_id UUID;
ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS batch_id UUID;
ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS batch_number TEXT;
ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS expiry_date DATE;
ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS discount_percent NUMERIC(5,2) DEFAULT 0;
ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS is_service BOOLEAN DEFAULT false;
UPDATE public.sale_items SET is_service = false WHERE is_service IS NULL;

ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS advance_balance NUMERIC(14,2) DEFAULT 0;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

DO $$
DECLARE
  tid UUID;
BEGIN
  SELECT id INTO tid FROM public.tenants WHERE upper(company_code) = 'MEDIFLOW-PROD' LIMIT 1;
  IF tid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.locations WHERE tenant_id = tid) THEN
    INSERT INTO public.locations (name, address, is_active, tenant_id)
    VALUES ('Main Store', 'Head office', true, tid);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.locations) THEN
    INSERT INTO public.locations (name, is_active) VALUES ('Main Store', true);
  END IF;
END $$;

SELECT public.generate_invoice_number() AS sample_invoice;
SELECT 'sales_cols' AS rel, COUNT(*)::int AS n
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'sales';
