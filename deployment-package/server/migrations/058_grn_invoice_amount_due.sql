-- GRN header: supplier invoice amount & due date (receive with PO).
-- Skips safely if goods_receipt_notes does not exist yet (run 043, 044, etc. first to create GRN tables).

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'goods_receipt_notes'
  ) THEN
    ALTER TABLE public.goods_receipt_notes
      ADD COLUMN IF NOT EXISTS invoice_amount NUMERIC(18,4),
      ADD COLUMN IF NOT EXISTS invoice_due_date DATE;
  END IF;
END $$;
