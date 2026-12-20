-- =============================================================================
-- Migration 080: Merge public.batches INTO public.edi_itemstock_dtl
-- =============================================================================
-- Goal: a single canonical stock table (public.edi_itemstock_dtl) that owns
-- every column previously in public.batches PLUS edi's per-movement counters.
--
-- This migration:
--   1. Backs up both tables.
--   2. Adds 10 new columns to edi_itemstock_dtl that were unique to batches
--      (id UUID, medicine_id UUID, location_id UUID, supplier_id UUID,
--       mrp, cost_price, grn_number, received_date, created_at, updated_at).
--   3. For each batches row, finds the matching edi row(s) and copies the
--      canonical data into the "keeper" (highest balance_qty, then highest
--      stockdtl_pk_no). Sibling duplicates are soft-deleted (status = 2).
--   4. Zero-balance orphan edi rows (no matching batches sibling) are
--      soft-deleted (status = 2).
--   5. Backfills medicine_id for every remaining active edi row from item_pk_no.
--   6. Drops the 8 FK constraints pointing at batches(id), recreates them
--      pointing at edi_itemstock_dtl(id). Adds FKs for medicine_id,
--      location_id, supplier_id.
--   7. Adds a partial UNIQUE index on (medicine_id, batch_no, expiry_date,
--      location_id) WHERE status = 1.
--   8. Drops public.batches (table) and replaces it with a backwards-compat
--      VIEW that exposes the legacy column shape, so any code path I haven't
--      switched yet keeps reading correctly. All writes must target
--      edi_itemstock_dtl directly.
--
-- Safety: wrapped in a single transaction; backup tables are created BEFORE
-- any destructive operation. Reversible via 080_rollback.sql.
-- =============================================================================

BEGIN;

-- ---------- 1. Backups ----------
DROP TABLE IF EXISTS public._migration_080_backup_batches;
CREATE TABLE public._migration_080_backup_batches AS TABLE public.batches;

DROP TABLE IF EXISTS public._migration_080_backup_edi_itemstock_dtl;
CREATE TABLE public._migration_080_backup_edi_itemstock_dtl AS TABLE public.edi_itemstock_dtl;

-- ---------- 2. Schema additions on edi_itemstock_dtl ----------
ALTER TABLE public.edi_itemstock_dtl
  ADD COLUMN IF NOT EXISTS id            UUID        DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS medicine_id   UUID,
  ADD COLUMN IF NOT EXISTS location_id   UUID,
  ADD COLUMN IF NOT EXISTS supplier_id   UUID,
  ADD COLUMN IF NOT EXISTS mrp           NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cost_price    NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS grn_number    VARCHAR(255),
  ADD COLUMN IF NOT EXISTS received_date DATE,
  ADD COLUMN IF NOT EXISTS created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at    TIMESTAMPTZ NOT NULL DEFAULT now();

-- ---------- 3. Backfill medicine_id from item_pk_no for ALL rows ----------
UPDATE public.edi_itemstock_dtl eisd
   SET medicine_id = m.id
  FROM public.medicines m
 WHERE m.item_pk_no = eisd.item_pk_no
   AND eisd.medicine_id IS NULL;

-- ---------- 4. Pair batches rows with edi rows; pick keeper + copy canonical data ----------
-- "Keeper" wins on highest balance_qty, tie-break highest stockdtl_pk_no.
WITH ranked AS (
  SELECT
    b.id            AS canonical_id,
    b.medicine_id   AS b_medicine_id,
    b.location_id   AS b_location_id,
    b.supplier_id   AS b_supplier_id,
    b.mrp           AS b_mrp,
    b.cost_price    AS b_cost,
    b.quantity      AS b_qty,
    b.grn_number    AS b_grn,
    b.received_date AS b_recv,
    b.created_at    AS b_created,
    b.updated_at    AS b_updated,
    eisd.stockdtl_pk_no,
    ROW_NUMBER() OVER (
      PARTITION BY b.id
      ORDER BY eisd.balance_qty DESC NULLS LAST,
               eisd.stockdtl_pk_no DESC
    ) AS rn
  FROM public.batches b
  JOIN public.medicines m ON m.id = b.medicine_id
  JOIN public.edi_itemstock_dtl eisd
    ON eisd.item_pk_no  = m.item_pk_no
   AND eisd.batch_no    = b.batch_number
   AND eisd.expiry_date IS NOT DISTINCT FROM b.expiry_date
   AND eisd.status      = 1
),
keepers AS (
  SELECT * FROM ranked WHERE rn = 1
),
losers AS (
  SELECT stockdtl_pk_no FROM ranked WHERE rn > 1
)
-- 4a. Keepers: take canonical UUID + every batches column.
UPDATE public.edi_itemstock_dtl eisd
   SET id            = k.canonical_id,
       medicine_id   = k.b_medicine_id,
       location_id   = k.b_location_id,
       supplier_id   = k.b_supplier_id,
       mrp           = k.b_mrp,
       cost_price    = k.b_cost,
       item_rate     = k.b_cost,
       balance_qty   = k.b_qty,
       grn_number    = k.b_grn,
       received_date = k.b_recv,
       created_at    = k.b_created,
       updated_at    = k.b_updated
  FROM keepers k
 WHERE k.stockdtl_pk_no = eisd.stockdtl_pk_no;

-- 4b. Losers: mark as superseded (status = 2).
UPDATE public.edi_itemstock_dtl eisd
   SET status = 2,
       updated_at = now()
  FROM (
    SELECT stockdtl_pk_no FROM (
      SELECT
        eisd2.stockdtl_pk_no,
        ROW_NUMBER() OVER (
          PARTITION BY b.id
          ORDER BY eisd2.balance_qty DESC NULLS LAST,
                   eisd2.stockdtl_pk_no DESC
        ) AS rn
      FROM public.batches b
      JOIN public.medicines m ON m.id = b.medicine_id
      JOIN public.edi_itemstock_dtl eisd2
        ON eisd2.item_pk_no  = m.item_pk_no
       AND eisd2.batch_no    = b.batch_number
       AND eisd2.expiry_date IS NOT DISTINCT FROM b.expiry_date
       AND eisd2.status      = 1
    ) inner_ranked WHERE rn > 1
  ) losers
 WHERE losers.stockdtl_pk_no = eisd.stockdtl_pk_no;

-- ---------- 5. Soft-delete zero-balance orphan rows ----------
-- "Orphan" = no batches row matches its (medicine_id, batch_no, expiry_date)
-- AND balance_qty <= 0 AND no FK references it from any *_items table.
-- These are seed cruft left over from earlier imports.
UPDATE public.edi_itemstock_dtl eisd
   SET status = 2,
       updated_at = now()
 WHERE eisd.status = 1
   AND eisd.balance_qty <= 0
   AND NOT EXISTS (
         SELECT 1 FROM public.batches b
          WHERE b.medicine_id   = eisd.medicine_id
            AND b.batch_number  = eisd.batch_no
            AND b.expiry_date  IS NOT DISTINCT FROM eisd.expiry_date
   )
   AND NOT EXISTS (SELECT 1 FROM public.sale_items                 WHERE batch_id = eisd.id)
   AND NOT EXISTS (SELECT 1 FROM public.stock_adjustment_items     WHERE batch_id = eisd.id)
   AND NOT EXISTS (SELECT 1 FROM public.adjustment_items           WHERE batch_id = eisd.id)
   AND NOT EXISTS (SELECT 1 FROM public.purchase_return_items      WHERE batch_id = eisd.id)
   AND NOT EXISTS (SELECT 1 FROM public.supplier_return_items      WHERE batch_id = eisd.id)
   AND NOT EXISTS (SELECT 1 FROM public.stock_return_receive_items WHERE batch_id = eisd.id)
   AND NOT EXISTS (SELECT 1 FROM public.transfer_in_items          WHERE batch_id = eisd.id)
   AND NOT EXISTS (SELECT 1 FROM public.transfer_out_items         WHERE batch_id = eisd.id);

-- ---------- 6. Ensure every active row now has an id (UUID for any leftover edge-cases) ----------
UPDATE public.edi_itemstock_dtl
   SET id = gen_random_uuid()
 WHERE status = 1
   AND id IS NULL;

ALTER TABLE public.edi_itemstock_dtl
  ALTER COLUMN id SET NOT NULL;

-- Need UNIQUE (id) for FKs to reference it.
CREATE UNIQUE INDEX IF NOT EXISTS edi_itemstock_dtl_id_unique
  ON public.edi_itemstock_dtl (id);

-- ---------- 7. Repoint the 8 FKs from batches(id) -> edi_itemstock_dtl(id) ----------
ALTER TABLE public.adjustment_items           DROP CONSTRAINT IF EXISTS adjustment_items_batch_id_fkey;
ALTER TABLE public.purchase_return_items      DROP CONSTRAINT IF EXISTS purchase_return_items_batch_id_fkey;
ALTER TABLE public.sale_items                 DROP CONSTRAINT IF EXISTS sale_items_batch_id_fkey;
ALTER TABLE public.stock_adjustment_items     DROP CONSTRAINT IF EXISTS stock_adjustment_items_batch_id_fkey;
ALTER TABLE public.stock_return_receive_items DROP CONSTRAINT IF EXISTS stock_return_receive_items_batch_id_fkey;
ALTER TABLE public.supplier_return_items      DROP CONSTRAINT IF EXISTS supplier_return_items_batch_id_fkey;
ALTER TABLE public.transfer_in_items          DROP CONSTRAINT IF EXISTS transfer_in_items_batch_id_fkey;
ALTER TABLE public.transfer_out_items         DROP CONSTRAINT IF EXISTS transfer_out_items_batch_id_fkey;

ALTER TABLE public.adjustment_items
  ADD CONSTRAINT adjustment_items_batch_id_fkey
  FOREIGN KEY (batch_id) REFERENCES public.edi_itemstock_dtl(id);
ALTER TABLE public.purchase_return_items
  ADD CONSTRAINT purchase_return_items_batch_id_fkey
  FOREIGN KEY (batch_id) REFERENCES public.edi_itemstock_dtl(id);
ALTER TABLE public.sale_items
  ADD CONSTRAINT sale_items_batch_id_fkey
  FOREIGN KEY (batch_id) REFERENCES public.edi_itemstock_dtl(id);
ALTER TABLE public.stock_adjustment_items
  ADD CONSTRAINT stock_adjustment_items_batch_id_fkey
  FOREIGN KEY (batch_id) REFERENCES public.edi_itemstock_dtl(id);
ALTER TABLE public.stock_return_receive_items
  ADD CONSTRAINT stock_return_receive_items_batch_id_fkey
  FOREIGN KEY (batch_id) REFERENCES public.edi_itemstock_dtl(id);
ALTER TABLE public.supplier_return_items
  ADD CONSTRAINT supplier_return_items_batch_id_fkey
  FOREIGN KEY (batch_id) REFERENCES public.edi_itemstock_dtl(id);
ALTER TABLE public.transfer_in_items
  ADD CONSTRAINT transfer_in_items_batch_id_fkey
  FOREIGN KEY (batch_id) REFERENCES public.edi_itemstock_dtl(id);
ALTER TABLE public.transfer_out_items
  ADD CONSTRAINT transfer_out_items_batch_id_fkey
  FOREIGN KEY (batch_id) REFERENCES public.edi_itemstock_dtl(id);

-- ---------- 8. New FKs from edi -> medicines / locations / suppliers ----------
ALTER TABLE public.edi_itemstock_dtl
  DROP CONSTRAINT IF EXISTS edi_itemstock_dtl_medicine_id_fkey,
  DROP CONSTRAINT IF EXISTS edi_itemstock_dtl_location_id_fkey,
  DROP CONSTRAINT IF EXISTS edi_itemstock_dtl_supplier_id_fkey;

ALTER TABLE public.edi_itemstock_dtl
  ADD CONSTRAINT edi_itemstock_dtl_medicine_id_fkey
  FOREIGN KEY (medicine_id) REFERENCES public.medicines(id);
ALTER TABLE public.edi_itemstock_dtl
  ADD CONSTRAINT edi_itemstock_dtl_location_id_fkey
  FOREIGN KEY (location_id) REFERENCES public.locations(id);
ALTER TABLE public.edi_itemstock_dtl
  ADD CONSTRAINT edi_itemstock_dtl_supplier_id_fkey
  FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id);

-- ---------- 9. Replace unique constraint that lived on batches ----------
CREATE UNIQUE INDEX IF NOT EXISTS edi_itemstock_dtl_active_unique
  ON public.edi_itemstock_dtl (medicine_id, batch_no, expiry_date, location_id)
  WHERE status = 1 AND expiry_date IS NOT NULL;

-- ---------- 10. Drop public.batches table and replace with a backwards-compat VIEW ----------
-- The view exposes the LEGACY column names (batch_number, quantity) over the
-- consolidated edi table. It is intentionally READ-ONLY (no INSTEAD OF triggers)
-- because every WRITE in application code is being repointed to
-- public.edi_itemstock_dtl directly.
DROP TABLE public.batches CASCADE;

CREATE VIEW public.batches AS
  SELECT
    eisd.id,
    eisd.medicine_id,
    eisd.location_id,
    eisd.supplier_id,
    eisd.batch_no              AS batch_number,
    eisd.expiry_date,
    eisd.mrp,
    eisd.cost_price,
    eisd.balance_qty::int      AS quantity,
    eisd.grn_number,
    eisd.received_date,
    eisd.created_at,
    eisd.updated_at
  FROM public.edi_itemstock_dtl eisd
  WHERE eisd.status = 1;

COMMENT ON VIEW public.batches IS
  'Backwards-compat view over public.edi_itemstock_dtl (migration 080). READS ONLY -- writes must target edi_itemstock_dtl directly.';

COMMIT;
