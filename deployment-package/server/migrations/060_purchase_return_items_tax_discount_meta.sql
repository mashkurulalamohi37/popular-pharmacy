-- Purchase return line: discount / tax / VAT entry mode (fixed vs %) + raw values (amounts stay derived).

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'purchase_return_items'
  ) THEN
    ALTER TABLE public.purchase_return_items
      ADD COLUMN IF NOT EXISTS discount_type TEXT DEFAULT 'none',
      ADD COLUMN IF NOT EXISTS discount_value NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS tax_type TEXT DEFAULT 'none',
      ADD COLUMN IF NOT EXISTS tax_value NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS vat_type TEXT DEFAULT 'none',
      ADD COLUMN IF NOT EXISTS vat_value NUMERIC(18,4);
  END IF;
END $$;
