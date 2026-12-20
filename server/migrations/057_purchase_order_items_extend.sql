-- Extra line fields for classic purchase orders (PO entry form).

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'purchase_order_items'
  ) THEN
    ALTER TABLE public.purchase_order_items
      ADD COLUMN IF NOT EXISTS free_qty NUMERIC(18,4) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS mrp NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS vat_amount NUMERIC(18,4) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(18,4) DEFAULT 0;
  END IF;
END $$;
