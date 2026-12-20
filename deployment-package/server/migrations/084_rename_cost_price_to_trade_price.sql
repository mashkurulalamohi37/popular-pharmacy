-- Rename cost_price -> trade_price across stock / master tables and refresh batches view + triggers.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1) Drop writable batches view shim (recreated below with trade_price)
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS batches_v_insert_trigger ON public.batches;
DROP TRIGGER IF EXISTS batches_v_update_trigger ON public.batches;
DROP TRIGGER IF EXISTS batches_v_delete_trigger ON public.batches;
DROP FUNCTION IF EXISTS public.batches_v_insert() CASCADE;
DROP FUNCTION IF EXISTS public.batches_v_update() CASCADE;
DROP FUNCTION IF EXISTS public.batches_v_delete() CASCADE;
DROP VIEW IF EXISTS public.batches CASCADE;

-- ---------------------------------------------------------------------------
-- 2) Rename physical columns (idempotent)
-- ---------------------------------------------------------------------------
DO $rn$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'edi_itemstock_dtl' AND column_name = 'cost_price'
  ) THEN
    ALTER TABLE public.edi_itemstock_dtl RENAME COLUMN cost_price TO trade_price;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'medicines' AND column_name = 'cost_price'
  ) THEN
    ALTER TABLE public.medicines RENAME COLUMN cost_price TO trade_price;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'opening_stock_items' AND column_name = 'cost_price'
  ) THEN
    ALTER TABLE public.opening_stock_items RENAME COLUMN cost_price TO trade_price;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'direct_purchase_order_items' AND column_name = 'cost_price'
  ) THEN
    ALTER TABLE public.direct_purchase_order_items RENAME COLUMN cost_price TO trade_price;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'purchase_return_items' AND column_name = 'cost_price'
  ) THEN
    ALTER TABLE public.purchase_return_items RENAME COLUMN cost_price TO trade_price;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'supplier_return_items' AND column_name = 'cost_price'
  ) THEN
    ALTER TABLE public.supplier_return_items RENAME COLUMN cost_price TO trade_price;
  END IF;
END;
$rn$;

-- ---------------------------------------------------------------------------
-- 3) Opening stock reporting views
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.opening_stock_master_vw AS
SELECT
  row_number() OVER (ORDER BY e.chalan_no, e.entry_date) AS sl,
  e.chalan_no,
  e.entry_date AS chalan_date,
  e.status,
  COALESCE(CASE WHEN e.status IN ('submitted','approved') THEN 1 ELSE 0 END,0) AS submit_ind,
  COALESCE(CASE WHEN e.status = 'approved' THEN 1 ELSE 0 END,0) AS approved_ind,
  u.email AS user_name,
  l.name AS store_name,
  COUNT(i.id) AS no_of_item,
  COALESCE(SUM(i.quantity * COALESCE(i.trade_price,0)),0) AS total_amt
FROM public.opening_stock_entries e
LEFT JOIN public.opening_stock_items i ON e.id = i.entry_id
LEFT JOIN public.locations l ON e.store_id = l.id
LEFT JOIN auth.users u ON e.created_by = u.id
GROUP BY e.chalan_no, e.entry_date, e.status, u.email, l.name, e.id;

CREATE OR REPLACE VIEW public.opening_stock_dtl_vw AS
SELECT
  i.id AS stockreceive_dtl_pk_no,
  e.chalan_no,
  e.entry_date AS chalan_date,
  e.entry_date AS recieve_date,
  e.id AS stockreceive_pk_no,
  i.medicine_id AS item_pk_no,
  m.name AS item_name,
  i.batch_number AS batch_no,
  i.expiry_date,
  i.trade_price AS item_rate,
  i.quantity AS item_qty,
  i.category AS item_category,
  i.au AS item_uom_name,
  e.store_id,
  l.name AS store_name,
  u.email AS user_name,
  e.status,
  COALESCE(CASE WHEN e.status = 'approved' THEN 1 ELSE 0 END,0) AS approved_ind,
  e.approved_at AS approved_date
FROM public.opening_stock_items i
JOIN public.opening_stock_entries e ON i.entry_id = e.id
LEFT JOIN public.medicines m ON i.medicine_id = m.id
LEFT JOIN public.locations l ON e.store_id = l.id
LEFT JOIN auth.users u ON e.created_by = u.id;

-- ---------------------------------------------------------------------------
-- 4) public.batches compatibility view + INSTEAD OF triggers (was migration 081)
-- ---------------------------------------------------------------------------
CREATE VIEW public.batches AS
  SELECT
    eisd.id,
    eisd.medicine_id,
    eisd.location_id,
    eisd.supplier_id,
    eisd.batch_no              AS batch_number,
    eisd.expiry_date,
    eisd.mrp,
    eisd.trade_price,
    eisd.balance_qty::int      AS quantity,
    eisd.grn_number,
    eisd.received_date,
    eisd.created_at,
    eisd.updated_at
  FROM public.edi_itemstock_dtl eisd
  WHERE eisd.status = 1;

COMMENT ON VIEW public.batches IS
  'Backwards-compat view over public.edi_itemstock_dtl. Column trade_price (formerly cost_price).';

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
    mrp, trade_price, item_rate,
    balance_qty, recieve_qty,
    grn_number, received_date,
    item_pk_no, item_name, item_category, item_barcode,
    stockdtl_uid, status, au_entry_by, au_entry_at, created_at, updated_at
  ) VALUES (
    v_new_id, NEW.medicine_id, NEW.location_id, NEW.supplier_id,
    NEW.batch_number, NEW.expiry_date,
    COALESCE(NEW.mrp, 0), COALESCE(NEW.trade_price, 0), COALESCE(NEW.trade_price, 0),
    COALESCE(NEW.quantity, 0), COALESCE(NEW.quantity, 0),
    NEW.grn_number, NEW.received_date,
    v_item_pk_no, v_item_name, v_item_cat, v_item_barcode,
    LEFT(CONCAT('DTL-', SUBSTRING(v_new_id::text, 1, 8), '-', NEW.batch_number), 50),
    1, 1, CURRENT_TIMESTAMP, COALESCE(NEW.created_at, NOW()), COALESCE(NEW.updated_at, NOW())
  );

  NEW.id := v_new_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER batches_v_insert_trigger
INSTEAD OF INSERT ON public.batches
FOR EACH ROW EXECUTE FUNCTION public.batches_v_insert();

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
         trade_price   = COALESCE(NEW.trade_price, trade_price),
         item_rate     = COALESCE(NEW.trade_price, item_rate),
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

CREATE TRIGGER batches_v_update_trigger
INSTEAD OF UPDATE ON public.batches
FOR EACH ROW EXECUTE FUNCTION public.batches_v_update();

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

CREATE TRIGGER batches_v_delete_trigger
INSTEAD OF DELETE ON public.batches
FOR EACH ROW EXECUTE FUNCTION public.batches_v_delete();

COMMIT;
