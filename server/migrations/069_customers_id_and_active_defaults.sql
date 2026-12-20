-- Restore id / is_active defaults on public.customers (some DBs lost them vs 015_customers.sql).
-- INSERT routes then work with or without explicit gen_random_uuid() / is_active.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'customers'
      AND column_name = 'id'
      AND udt_name = 'uuid'
  ) THEN
    ALTER TABLE public.customers ALTER COLUMN id SET DEFAULT gen_random_uuid();
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'customers'
      AND column_name = 'is_active'
  ) THEN
    UPDATE public.customers SET is_active = true WHERE is_active IS NULL;
    ALTER TABLE public.customers ALTER COLUMN is_active SET DEFAULT true;
    ALTER TABLE public.customers ALTER COLUMN is_active SET NOT NULL;
  END IF;
END $$;
