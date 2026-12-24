-- Ensure the batch columns introduced by migration 080 exist on edi_itemstock_dtl.
-- 080 runs in a single transaction that first backs up public.batches; on databases
-- where that step fails the whole migration rolls back, leaving edi_itemstock_dtl
-- without location_id / medicine_id / id and breaking every stock write
-- (e.g. "column location_id does not exist" from getOrCreateBatch).
-- Additive and idempotent: safe to run on every startup.

ALTER TABLE public.edi_itemstock_dtl
  ADD COLUMN IF NOT EXISTS id            UUID        DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS medicine_id   UUID,
  ADD COLUMN IF NOT EXISTS location_id   UUID,
  ADD COLUMN IF NOT EXISTS supplier_id   UUID,
  ADD COLUMN IF NOT EXISTS mrp           NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS grn_number    VARCHAR(255),
  ADD COLUMN IF NOT EXISTS received_date DATE,
  ADD COLUMN IF NOT EXISTS created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at    TIMESTAMPTZ NOT NULL DEFAULT now();

-- Trade price column: 080 added cost_price, 084 renamed it to trade_price.
DO $tp$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'edi_itemstock_dtl' AND column_name = 'trade_price'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'edi_itemstock_dtl' AND column_name = 'cost_price'
    ) THEN
      ALTER TABLE public.edi_itemstock_dtl RENAME COLUMN cost_price TO trade_price;
    ELSE
      ALTER TABLE public.edi_itemstock_dtl ADD COLUMN trade_price NUMERIC(12,2) NOT NULL DEFAULT 0;
    END IF;
  END IF;
END
$tp$;

UPDATE public.edi_itemstock_dtl SET id = gen_random_uuid() WHERE id IS NULL;

UPDATE public.edi_itemstock_dtl eisd
   SET medicine_id = m.id
  FROM public.medicines m
 WHERE m.item_pk_no = eisd.item_pk_no
   AND eisd.medicine_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_edi_itemstock_dtl_id ON public.edi_itemstock_dtl (id);
CREATE INDEX IF NOT EXISTS idx_edi_itemstock_dtl_medicine_id ON public.edi_itemstock_dtl (medicine_id);
CREATE INDEX IF NOT EXISTS idx_edi_itemstock_dtl_location_id ON public.edi_itemstock_dtl (location_id);
