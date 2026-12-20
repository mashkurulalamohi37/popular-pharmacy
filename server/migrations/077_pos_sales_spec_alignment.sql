-- POS / Sarkar spec: payment_status, advance & tax audit, service lines

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sales' AND column_name = 'payment_status'
  ) THEN
    ALTER TABLE public.sales ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'completed';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sales' AND column_name = 'advance_applied'
  ) THEN
    ALTER TABLE public.sales ADD COLUMN advance_applied DECIMAL(10,2) NOT NULL DEFAULT 0;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sales' AND column_name = 'advance_saved'
  ) THEN
    ALTER TABLE public.sales ADD COLUMN advance_saved DECIMAL(10,2) NOT NULL DEFAULT 0;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sales' AND column_name = 'tax_type'
  ) THEN
    ALTER TABLE public.sales ADD COLUMN tax_type TEXT;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sales' AND column_name = 'tax_value'
  ) THEN
    ALTER TABLE public.sales ADD COLUMN tax_value DECIMAL(10,2) DEFAULT 0;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sale_items' AND column_name = 'is_service'
  ) THEN
    ALTER TABLE public.sale_items ADD COLUMN is_service BOOLEAN NOT NULL DEFAULT false;
  END IF;
END $$;

UPDATE public.sales
SET payment_status = CASE WHEN COALESCE(amount_due, 0) > 0 THEN 'partial' ELSE 'completed' END
WHERE payment_status IS NULL OR payment_status = '';
