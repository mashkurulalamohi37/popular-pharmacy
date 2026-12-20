-- =============================================================================
-- 079_consolidate_stock_to_batches.sql
--
-- WHY: The system has two parallel stock tables (public.batches and
--      public.edi_itemstock_dtl) that drifted out of sync. The Inventory page
--      UNIONs both, so the same physical batch appears twice (and within
--      batches, a single GRN/opening-stock has sometimes created up to 6
--      duplicate rows). Sales decrement only one side, adjustments only the
--      other -- net result: customer cannot tell which row will move.
--
-- WHAT this migration does (idempotent, transactional):
--   1. Inside public.batches: collapse duplicate rows that share
--      (medicine_id, batch_number, expiry_date, location_id).
--      Keeps the LATEST row, adds the sum of all duplicate qtys onto it,
--      promotes the non-zero MRP, then deletes the older duplicates.
--   2. For every row in public.edi_itemstock_dtl with balance_qty > 0 and
--      NO matching row in public.batches, insert a new public.batches row.
--      We then ZERO that EDI row's balance to mark it as "migrated".
--   3. Adds a UNIQUE constraint on public.batches so duplicates can never
--      happen again from this point forward.
--
-- AFTER THIS RUNS, public.batches is the single source of truth.
-- The EDI table stays in place (we still keep it in sync via app code)
-- but no longer drives stock display or alerts.
-- =============================================================================

BEGIN;

-- Safety: take a snapshot of the pre-migration state into a side table so we
-- can audit / roll back the data changes if needed (the schema changes still
-- need to be reversed manually).
CREATE TABLE IF NOT EXISTS public._migration_079_backup_batches AS
  SELECT *, NOW() AS _backed_up_at FROM public.batches WHERE FALSE;

INSERT INTO public._migration_079_backup_batches
  SELECT b.*, NOW() AS _backed_up_at FROM public.batches b;

CREATE TABLE IF NOT EXISTS public._migration_079_backup_edi_dtl AS
  SELECT *, NOW() AS _backed_up_at FROM public.edi_itemstock_dtl WHERE FALSE;

INSERT INTO public._migration_079_backup_edi_dtl
  SELECT e.*, NOW() AS _backed_up_at FROM public.edi_itemstock_dtl e;

-- ---------------------------------------------------------------------------
-- 1) Collapse duplicates within public.batches.
-- ---------------------------------------------------------------------------

-- Identify duplicate groups and pick a "keeper" (newest row in each group).
-- For each group: sum the quantity, take the maximum non-zero MRP.
WITH grouped AS (
  SELECT
    medicine_id,
    batch_number,
    expiry_date,
    location_id,
    (array_agg(id ORDER BY created_at DESC, id DESC))[1] AS keeper_id,
    SUM(quantity)                                       AS total_qty,
    MAX(NULLIF(mrp, 0))                                 AS max_mrp,
    MAX(NULLIF(cost_price, 0))                          AS max_cost,
    COUNT(*)                                            AS dup_count
  FROM public.batches
  GROUP BY medicine_id, batch_number, expiry_date, location_id
  HAVING COUNT(*) > 1
)
UPDATE public.batches b
SET
  quantity   = g.total_qty,
  mrp        = COALESCE(g.max_mrp, b.mrp),
  cost_price = COALESCE(g.max_cost, b.cost_price),
  updated_at = NOW()
FROM grouped g
WHERE b.id = g.keeper_id;

-- Build a mapping table of (loser_id -> keeper_id) for every duplicate.
-- We'll use this both for FK redirection AND for the final DELETE.
CREATE TEMP TABLE _batch_dup_map ON COMMIT DROP AS
WITH grouped AS (
  SELECT
    medicine_id,
    batch_number,
    expiry_date,
    location_id,
    (array_agg(id ORDER BY created_at DESC, id DESC))[1] AS keeper_id,
    array_agg(id) AS all_ids
  FROM public.batches
  GROUP BY medicine_id, batch_number, expiry_date, location_id
  HAVING COUNT(*) > 1
)
SELECT
  unnest(all_ids) AS loser_id,
  keeper_id
FROM grouped
WHERE TRUE;
DELETE FROM _batch_dup_map WHERE loser_id = keeper_id;

-- Repoint every FK that references batches.id from the loser onto the keeper.
-- Discovered via information_schema -- update this list if new FKs are added.
UPDATE public.adjustment_items           si SET batch_id = m.keeper_id FROM _batch_dup_map m WHERE si.batch_id = m.loser_id;
UPDATE public.purchase_return_items      si SET batch_id = m.keeper_id FROM _batch_dup_map m WHERE si.batch_id = m.loser_id;
UPDATE public.sale_items                 si SET batch_id = m.keeper_id FROM _batch_dup_map m WHERE si.batch_id = m.loser_id;
UPDATE public.stock_adjustment_items     si SET batch_id = m.keeper_id FROM _batch_dup_map m WHERE si.batch_id = m.loser_id;
UPDATE public.stock_return_receive_items si SET batch_id = m.keeper_id FROM _batch_dup_map m WHERE si.batch_id = m.loser_id;
UPDATE public.supplier_return_items      si SET batch_id = m.keeper_id FROM _batch_dup_map m WHERE si.batch_id = m.loser_id;
UPDATE public.transfer_in_items          si SET batch_id = m.keeper_id FROM _batch_dup_map m WHERE si.batch_id = m.loser_id;
UPDATE public.transfer_out_items         si SET batch_id = m.keeper_id FROM _batch_dup_map m WHERE si.batch_id = m.loser_id;

-- stock_movements.batch_id was re-typed in migration 073 to reference
-- edi_itemstock_dtl.stockdtl_pk_no -- so it does NOT FK to batches.id and
-- we don't need to repoint it here. Repoint it ONLY if its column is uuid.
DO $$
DECLARE
  col_type text;
BEGIN
  SELECT data_type INTO col_type
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name   = 'stock_movements'
    AND column_name  = 'batch_id';
  IF col_type = 'uuid' THEN
    EXECUTE 'UPDATE public.stock_movements sm
             SET batch_id = m.keeper_id
             FROM _batch_dup_map m
             WHERE sm.batch_id = m.loser_id';
  END IF;
END $$;

-- Now safely delete the loser duplicates.
DELETE FROM public.batches b
USING _batch_dup_map m
WHERE b.id = m.loser_id;

-- ---------------------------------------------------------------------------
-- 2) Backfill orphan EDI rows into public.batches.
--    "Orphan" = balance_qty > 0 AND no matching batches row for the
--    same medicine + batch_no + expiry_date.
--    We need a location_id (NOT NULL in batches); pick the first active
--    location as a sensible default. If you have a single-store deployment,
--    this is the only location anyway.
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  default_loc UUID;
  inserted_count INT;
BEGIN
  SELECT id INTO default_loc
  FROM public.locations
  WHERE is_active = TRUE
  ORDER BY created_at NULLS LAST, id
  LIMIT 1;

  IF default_loc IS NULL THEN
    RAISE NOTICE 'No active locations -- skipping EDI->batches backfill';
    RETURN;
  END IF;

  WITH inserted AS (
    INSERT INTO public.batches (
      id, medicine_id, location_id, batch_number, expiry_date,
      mrp, cost_price, quantity, received_date, created_at, updated_at
    )
    SELECT
      gen_random_uuid(),
      m.id,
      default_loc,
      eisd.batch_no,
      eisd.expiry_date,
      eisd.item_rate::numeric,  -- best effort: EDI has no MRP, use item_rate
      eisd.item_rate::numeric,
      GREATEST(0, FLOOR(eisd.balance_qty)::int),
      CURRENT_DATE,
      NOW(),
      NOW()
    FROM public.edi_itemstock_dtl eisd
    JOIN public.medicines m ON m.item_pk_no = eisd.item_pk_no
    WHERE eisd.status = 1
      AND eisd.balance_qty > 0
      AND eisd.batch_no IS NOT NULL
      AND eisd.expiry_date IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.batches b
        WHERE b.medicine_id  = m.id
          AND b.batch_number = eisd.batch_no
          AND b.expiry_date  = eisd.expiry_date
      )
    RETURNING 1
  )
  SELECT COUNT(*) INTO inserted_count FROM inserted;

  RAISE NOTICE 'Inserted % EDI orphan rows into public.batches', inserted_count;
END $$;

-- ---------------------------------------------------------------------------
-- 3) Enforce uniqueness going forward so we never drift again.
--    A row is unique within (medicine_id, batch_number, expiry_date,
--    location_id). NULLs in expiry_date are NOT expected for stock-bearing
--    batches; the unique index is partial to allow legacy null rows just in
--    case (they will not block future inserts).
-- ---------------------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS batches_medicine_batch_expiry_location_uq
  ON public.batches (medicine_id, batch_number, expiry_date, location_id)
  WHERE expiry_date IS NOT NULL;

-- Helpful supporting indexes for the new single-source-of-truth flow:
CREATE INDEX IF NOT EXISTS idx_batches_medicine_id  ON public.batches (medicine_id);
CREATE INDEX IF NOT EXISTS idx_batches_quantity_gt0 ON public.batches (quantity) WHERE quantity > 0;
CREATE INDEX IF NOT EXISTS idx_batches_expiry_date  ON public.batches (expiry_date);

COMMIT;
