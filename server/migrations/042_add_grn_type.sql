-- Add grn_type column to goods_receipt_notes when the table already exists.
-- Table may be created later by 043 or 065; skip if missing (avoids "relation does not exist").
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'goods_receipt_notes'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'goods_receipt_notes'
      AND column_name = 'grn_type'
  ) THEN
    ALTER TABLE public.goods_receipt_notes
      ADD COLUMN grn_type TEXT DEFAULT 'General Purchase';

    CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_grn_type
      ON public.goods_receipt_notes(grn_type);

    COMMENT ON COLUMN public.goods_receipt_notes.grn_type IS 'Type of GRN: General Purchase or Emergency';
  END IF;
END $$;

