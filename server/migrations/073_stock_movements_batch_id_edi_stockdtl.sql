-- stock_movements.batch_id was UUID → public.batches(id). POS/stock now use edi_itemstock_dtl.stockdtl_pk_no (bigint).
-- Store as TEXT so values like "1" or full UUID strings both work.

-- Drop only FK from stock_movements.batch_id → public.batches (allows storing EDI pk text).
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class rel ON rel.oid = c.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_class ref ON ref.oid = c.confrelid
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'stock_movements'
      AND c.contype = 'f'
      AND ref.relname = 'batches'
  LOOP
    EXECUTE format('ALTER TABLE public.stock_movements DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.stock_movements
  ALTER COLUMN batch_id DROP NOT NULL;

ALTER TABLE public.stock_movements
  ALTER COLUMN batch_id TYPE TEXT USING (
    CASE
      WHEN batch_id IS NULL THEN NULL
      ELSE batch_id::text
    END
  );

COMMENT ON COLUMN public.stock_movements.batch_id IS
  'public.batches.id (UUID) or edi_itemstock_dtl.stockdtl_pk_no as text';
