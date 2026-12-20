-- Purchase return line: financial snapshot + GRN receive qty reference.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'purchase_return_items'
  ) THEN
    ALTER TABLE public.purchase_return_items
      ADD COLUMN IF NOT EXISTS free_qty NUMERIC(18,4) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS cost_price NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS mrp NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS vat_amount NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS payable_amount NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS receive_qty INTEGER;
  END IF;
END $$;
