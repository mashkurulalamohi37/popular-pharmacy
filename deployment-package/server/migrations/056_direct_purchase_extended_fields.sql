-- Direct purchase: invoice header fields; line free qty, cost/sell, discount & VAT modes.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'direct_purchase_orders'
      AND column_name = 'document_date'
  ) THEN
    ALTER TABLE public.direct_purchase_orders RENAME COLUMN document_date TO invoice_date;
  END IF;
END $$;

DROP INDEX IF EXISTS public.idx_direct_purchase_orders_document_date;
CREATE INDEX IF NOT EXISTS idx_direct_purchase_orders_invoice_date
  ON public.direct_purchase_orders(invoice_date);

ALTER TABLE public.direct_purchase_orders
  ADD COLUMN IF NOT EXISTS invoice_due_date DATE,
  ADD COLUMN IF NOT EXISTS grn_date DATE,
  ADD COLUMN IF NOT EXISTS invoice_amount NUMERIC(18,4),
  ADD COLUMN IF NOT EXISTS invoice_no TEXT;

ALTER TABLE public.direct_purchase_order_items
  ADD COLUMN IF NOT EXISTS free_qty NUMERIC(18,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cost_price NUMERIC(18,4),
  ADD COLUMN IF NOT EXISTS sell_price NUMERIC(18,4),
  ADD COLUMN IF NOT EXISTS discount_type TEXT NOT NULL DEFAULT 'fixed',
  ADD COLUMN IF NOT EXISTS discount_value NUMERIC(18,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS vat_type TEXT NOT NULL DEFAULT 'fixed',
  ADD COLUMN IF NOT EXISTS vat_value NUMERIC(18,4) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'direct_purchase_order_items_free_qty_check'
  ) THEN
    ALTER TABLE public.direct_purchase_order_items
      ADD CONSTRAINT direct_purchase_order_items_free_qty_check CHECK (free_qty >= 0);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'direct_purchase_order_items_discount_type_check'
  ) THEN
    ALTER TABLE public.direct_purchase_order_items
      ADD CONSTRAINT direct_purchase_order_items_discount_type_check
      CHECK (discount_type IN ('fixed', 'percentage'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'direct_purchase_order_items_vat_type_check'
  ) THEN
    ALTER TABLE public.direct_purchase_order_items
      ADD CONSTRAINT direct_purchase_order_items_vat_type_check
      CHECK (vat_type IN ('none', 'fixed', 'percentage'));
  END IF;
END $$;

UPDATE public.direct_purchase_order_items SET cost_price = unit_price WHERE cost_price IS NULL;

UPDATE public.direct_purchase_order_items
SET discount_value = discount_amount, discount_type = 'fixed'
WHERE discount_amount IS NOT NULL AND discount_amount <> 0;

UPDATE public.direct_purchase_order_items
SET vat_value = vat_amount, vat_type = 'fixed'
WHERE vat_amount IS NOT NULL AND vat_amount <> 0;

UPDATE public.direct_purchase_order_items
SET vat_type = 'none', vat_value = 0
WHERE COALESCE(vat_amount, 0) = 0;
