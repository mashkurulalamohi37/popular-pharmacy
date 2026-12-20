-- Supplier return: optional GRN reference, invoice fields, batch + financial line (aligned with purchase return items).
-- Skips safely if supplier return tables are missing (apply 017 first).

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'supplier_return_orders'
  ) THEN
    ALTER TABLE public.supplier_return_orders
      ADD COLUMN IF NOT EXISTS grn_reference TEXT,
      ADD COLUMN IF NOT EXISTS supplier_invoice_no TEXT,
      ADD COLUMN IF NOT EXISTS supplier_invoice_date DATE;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'supplier_return_items'
  ) THEN
    ALTER TABLE public.supplier_return_items
      ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS batch_number TEXT,
      ADD COLUMN IF NOT EXISTS free_qty NUMERIC(18,4) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS cost_price NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS mrp NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS discount_type TEXT DEFAULT 'none',
      ADD COLUMN IF NOT EXISTS discount_value NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS tax_type TEXT DEFAULT 'none',
      ADD COLUMN IF NOT EXISTS tax_value NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS vat_type TEXT DEFAULT 'none',
      ADD COLUMN IF NOT EXISTS vat_value NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS vat_amount NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS payable_amount NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS receive_qty INTEGER,
      ADD COLUMN IF NOT EXISTS total_price NUMERIC(18,4);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'supplier_return_items'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_supplier_return_items_batch ON public.supplier_return_items(batch_id);
  END IF;
END $$;
