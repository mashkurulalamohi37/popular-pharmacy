-- Accounts / supplier balance: classic purchase_orders need amount_paid + amount_due.
-- Safe if table or columns already exist.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'purchase_orders'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'purchase_orders' AND column_name = 'amount_paid'
    ) THEN
      ALTER TABLE public.purchase_orders
        ADD COLUMN amount_paid NUMERIC(18, 4) NOT NULL DEFAULT 0;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'purchase_orders' AND column_name = 'amount_due'
    ) THEN
      ALTER TABLE public.purchase_orders
        ADD COLUMN amount_due NUMERIC(18, 4) NOT NULL DEFAULT 0;
    END IF;
  END IF;
END $$;

-- Backfill: treat full PO total as due until payments are recorded.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'purchase_orders' AND column_name = 'amount_due'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'purchase_orders' AND column_name = 'amount_paid'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'purchase_orders' AND column_name = 'total_amount'
  ) THEN
    UPDATE public.purchase_orders
    SET amount_due = GREATEST(0, COALESCE(total_amount, 0) - COALESCE(amount_paid, 0))
    WHERE COALESCE(amount_due, 0) = 0 AND COALESCE(total_amount, 0) > 0;
  END IF;
END $$;
