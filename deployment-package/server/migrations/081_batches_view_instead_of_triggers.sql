-- =============================================================================
-- Migration 081: INSTEAD OF triggers on public.batches view
-- =============================================================================
-- Migration 080 dropped the public.batches TABLE and replaced it with a VIEW
-- over public.edi_itemstock_dtl. The view has a CAST on quantity, so it is
-- NOT automatically updatable. These INSTEAD OF triggers make INSERT,
-- UPDATE and DELETE statements written against public.batches transparently
-- delegate to public.edi_itemstock_dtl.
--
-- Why bother? Some legacy stock.ts code still writes `UPDATE public.batches`,
-- `INSERT INTO public.batches`, `DELETE FROM public.batches WHERE grn_number...`.
-- Rather than rewriting every call site (12+ statements), these triggers act
-- as a single, well-tested compatibility shim.
--
-- For UPDATE the trigger detects whether the quantity moved up or down and
-- bumps the appropriate per-movement counter (recieve_qty for increases,
-- issue_qty for decreases) so balance_qty stays consistent with the audit
-- counters even when callers used the legacy column name.
--
-- For DELETE the trigger soft-deletes (status = 2) rather than hard-removing
-- the underlying row, to keep FK references from the 8 *_items tables intact.
-- =============================================================================

BEGIN;

-- ---------- INSERT trigger ----------
CREATE OR REPLACE FUNCTION public.batches_v_insert() RETURNS trigger AS $$
DECLARE
  v_item_pk_no   bigint;
  v_item_name    varchar;
  v_item_cat     varchar;
  v_item_barcode varchar;
  v_new_id       uuid;
BEGIN
  SELECT m.item_pk_no, m.name, m.category, m.barcode
    INTO v_item_pk_no, v_item_name, v_item_cat, v_item_barcode
    FROM public.medicines m
   WHERE m.id = NEW.medicine_id;

  v_new_id := COALESCE(NEW.id, gen_random_uuid());

  INSERT INTO public.edi_itemstock_dtl (
    id, medicine_id, location_id, supplier_id,
    batch_no, expiry_date,
    mrp, cost_price, item_rate,
    balance_qty, recieve_qty,
    grn_number, received_date,
    item_pk_no, item_name, item_category, item_barcode,
    stockdtl_uid, status, au_entry_by, au_entry_at, created_at, updated_at
  ) VALUES (
    v_new_id, NEW.medicine_id, NEW.location_id, NEW.supplier_id,
    NEW.batch_number, NEW.expiry_date,
    COALESCE(NEW.mrp, 0), COALESCE(NEW.cost_price, 0), COALESCE(NEW.cost_price, 0),
    COALESCE(NEW.quantity, 0), COALESCE(NEW.quantity, 0),
    NEW.grn_number, NEW.received_date,
    v_item_pk_no, v_item_name, v_item_cat, v_item_barcode,
    -- stockdtl_uid is VARCHAR(50). Keep it short: "DTL-" + first 8 chars of the new uuid + "-" + batch_no truncated.
    LEFT(CONCAT('DTL-', SUBSTRING(v_new_id::text, 1, 8), '-', NEW.batch_number), 50),
    1, 1, CURRENT_TIMESTAMP, COALESCE(NEW.created_at, NOW()), COALESCE(NEW.updated_at, NOW())
  );

  NEW.id := v_new_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS batches_v_insert_trigger ON public.batches;
CREATE TRIGGER batches_v_insert_trigger
INSTEAD OF INSERT ON public.batches
FOR EACH ROW EXECUTE FUNCTION public.batches_v_insert();

-- ---------- UPDATE trigger ----------
-- Heuristic on the quantity delta:
--   delta > 0  -> recieve_qty += delta (treated like a receive)
--   delta < 0  -> issue_qty   += |delta| (treated like an issue)
-- This keeps the per-movement counters consistent for callers that bypass
-- updateBatchQuantity(). Code paths that DO call updateBatchQuantity() write
-- to edi_itemstock_dtl directly so they never hit this trigger.
CREATE OR REPLACE FUNCTION public.batches_v_update() RETURNS trigger AS $$
DECLARE
  delta numeric := COALESCE(NEW.quantity, 0) - COALESCE(OLD.quantity, 0);
BEGIN
  UPDATE public.edi_itemstock_dtl
     SET medicine_id   = COALESCE(NEW.medicine_id, medicine_id),
         location_id   = COALESCE(NEW.location_id, location_id),
         supplier_id   = COALESCE(NEW.supplier_id, supplier_id),
         batch_no      = COALESCE(NEW.batch_number, batch_no),
         expiry_date   = COALESCE(NEW.expiry_date, expiry_date),
         mrp           = COALESCE(NEW.mrp, mrp),
         cost_price    = COALESCE(NEW.cost_price, cost_price),
         item_rate     = COALESCE(NEW.cost_price, item_rate),
         grn_number    = COALESCE(NEW.grn_number, grn_number),
         received_date = COALESCE(NEW.received_date, received_date),
         balance_qty   = COALESCE(NEW.quantity, balance_qty),
         recieve_qty   = recieve_qty + GREATEST(delta, 0),
         issue_qty     = issue_qty   + GREATEST(-delta, 0),
         updated_at    = COALESCE(NEW.updated_at, NOW()),
         au_update_at  = CURRENT_TIMESTAMP
   WHERE id = OLD.id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS batches_v_update_trigger ON public.batches;
CREATE TRIGGER batches_v_update_trigger
INSTEAD OF UPDATE ON public.batches
FOR EACH ROW EXECUTE FUNCTION public.batches_v_update();

-- ---------- DELETE trigger (soft-delete to preserve FK references) ----------
CREATE OR REPLACE FUNCTION public.batches_v_delete() RETURNS trigger AS $$
BEGIN
  UPDATE public.edi_itemstock_dtl
     SET status     = 2,
         updated_at = NOW(),
         au_update_at = CURRENT_TIMESTAMP
   WHERE id = OLD.id;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS batches_v_delete_trigger ON public.batches;
CREATE TRIGGER batches_v_delete_trigger
INSTEAD OF DELETE ON public.batches
FOR EACH ROW EXECUTE FUNCTION public.batches_v_delete();

COMMIT;
