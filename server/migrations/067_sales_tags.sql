-- Optional labels on POS sales (sales history, reporting filters)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sales' AND column_name = 'tags'
  ) THEN
    ALTER TABLE public.sales ADD COLUMN tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_sales_tags ON public.sales USING GIN (tags);
