-- Dispensing audit trail (EDI batch id as TEXT — no FK to legacy batches table)

CREATE TABLE IF NOT EXISTS public.dispensing_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_item_id UUID NOT NULL REFERENCES public.prescription_items(id) ON DELETE CASCADE,
  batch_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  dispensed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_dispensing_records_item
  ON public.dispensing_records(prescription_item_id);

CREATE INDEX IF NOT EXISTS idx_dispensing_records_dispensed_at
  ON public.dispensing_records(dispensed_at DESC);

-- Legacy Supabase schema used batch_id UUID → batches(id); relax for EDI ids
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'dispensing_records'
      AND column_name = 'batch_id'
      AND udt_name = 'uuid'
  ) THEN
    ALTER TABLE public.dispensing_records DROP CONSTRAINT IF EXISTS dispensing_records_batch_id_fkey;
    ALTER TABLE public.dispensing_records
      ALTER COLUMN batch_id TYPE TEXT USING batch_id::text;
  END IF;
EXCEPTION
  WHEN others THEN
    RAISE NOTICE 'dispensing_records batch_id migration skipped: %', SQLERRM;
END $$;

COMMENT ON TABLE public.dispensing_records IS
  'Per-line prescription dispense audit; batch_id is edi_itemstock_dtl id or stockdtl_pk_no text';
