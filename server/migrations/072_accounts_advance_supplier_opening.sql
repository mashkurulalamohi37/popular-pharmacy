-- Customer prepaid advance (POS / accounts)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'customers' AND column_name = 'advance_balance'
  ) THEN
    ALTER TABLE public.customers
      ADD COLUMN advance_balance NUMERIC(14, 2) NOT NULL DEFAULT 0;
  END IF;
END $$;

-- Opening amount owed to supplier (before POs in system)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'suppliers' AND column_name = 'opening_payable'
  ) THEN
    ALTER TABLE public.suppliers
      ADD COLUMN opening_payable NUMERIC(14, 2) NOT NULL DEFAULT 0;
  END IF;
END $$;
