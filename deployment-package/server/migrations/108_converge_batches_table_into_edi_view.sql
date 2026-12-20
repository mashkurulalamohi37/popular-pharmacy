-- =============================================================================
-- Migration 108: finish the batches -> edi_itemstock_dtl consolidation on DBs
-- where 080/081/084 never applied (public.batches is still a TABLE).
-- =============================================================================
-- Why: application code writes stock to edi_itemstock_dtl but most screens read
-- public.batches. While batches is a separate table, stock added via Quick Stock
-- Setup / opening stock / GRN never appears in Inventory or POS.
--
-- Safer than 080:
--   * Only runs when public.batches is a real table (no-op on every later boot).
--   * Every batches row keeps its id and quantity: it claims ONE matching edi row
--     (never shared between batches), or a new edi row is inserted for it
--     (080 silently dropped batches-only rows).
--   * Quantity follows batches (what Inventory showed); differences are logged.
--   * Duplicate edi rows and never-visible legacy edi rows (no location) are
--     soft-deleted (status = 2) and logged, so Inventory totals do not jump.
--   * Old table is RENAMED to public._legacy_batches, not dropped.
--   * Full audit in public._migration_108_log; backups in _migration_108_backup_*.
-- =============================================================================

BEGIN;

-- Trigger functions for the compatibility view (identical to migration 084).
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

DO $conv$
DECLARE
  b           record;
  fk          record;
  v_pk        bigint;
  v_item_pk   bigint;
  v_item_name varchar;
  v_item_cat  varchar;
  v_barcode   varchar;
BEGIN
  -- Only convert when batches is still a physical table.
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = 'batches' AND c.relkind = 'r'
  ) THEN
    RAISE NOTICE '108: public.batches is not a table; nothing to do';
    RETURN;
  END IF;

  -- ---------- Backups + audit log ----------
  DROP TABLE IF EXISTS public._migration_108_backup_batches;
  CREATE TABLE public._migration_108_backup_batches AS TABLE public.batches;
  DROP TABLE IF EXISTS public._migration_108_backup_edi_itemstock_dtl;
  CREATE TABLE public._migration_108_backup_edi_itemstock_dtl AS TABLE public.edi_itemstock_dtl;

  CREATE TABLE IF NOT EXISTS public._migration_108_log (
    id             bigserial PRIMARY KEY,
    action         text NOT NULL,
    batch_id       uuid,
    stockdtl_pk_no bigint,
    batches_qty    numeric,
    edi_qty        numeric,
    note           text,
    logged_at      timestamptz NOT NULL DEFAULT now()
  );

  CREATE TEMP TABLE _m108_claimed (stockdtl_pk_no bigint PRIMARY KEY) ON COMMIT DROP;

  -- ---------- 1. Map every batches row onto exactly one edi row ----------
  FOR b IN
    SELECT bt.*, m.item_pk_no AS m_item_pk_no, m.name AS m_name,
           m.category AS m_category, m.barcode AS m_barcode
      FROM public.batches bt
      LEFT JOIN public.medicines m ON m.id = bt.medicine_id
     ORDER BY bt.created_at NULLS LAST, bt.id
  LOOP
    SELECT e.stockdtl_pk_no INTO v_pk
      FROM public.edi_itemstock_dtl e
     WHERE e.status = 1
       AND e.item_pk_no = b.m_item_pk_no
       AND e.batch_no = b.batch_number
       AND e.expiry_date IS NOT DISTINCT FROM b.expiry_date
       AND (e.location_id IS NULL OR e.location_id = b.location_id)
       AND NOT EXISTS (SELECT 1 FROM _m108_claimed c WHERE c.stockdtl_pk_no = e.stockdtl_pk_no)
     ORDER BY (e.location_id = b.location_id) DESC NULLS LAST,
              e.balance_qty DESC NULLS LAST, e.stockdtl_pk_no DESC
     LIMIT 1;

    IF v_pk IS NOT NULL THEN
      INSERT INTO public._migration_108_log (action, batch_id, stockdtl_pk_no, batches_qty, edi_qty, note)
      SELECT CASE WHEN e.balance_qty = GREATEST(COALESCE(b.quantity, 0), 0)
                  THEN 'linked' ELSE 'linked_qty_conflict' END,
             b.id, e.stockdtl_pk_no, b.quantity, e.balance_qty,
             'edi row adopted batches id/qty/location'
        FROM public.edi_itemstock_dtl e WHERE e.stockdtl_pk_no = v_pk;

      -- Free the batches id if some other edi row already holds it (107 random ids never collide, but be safe).
      UPDATE public.edi_itemstock_dtl SET id = gen_random_uuid()
       WHERE id = b.id AND stockdtl_pk_no <> v_pk;

      UPDATE public.edi_itemstock_dtl e
         SET id            = b.id,
             medicine_id   = b.medicine_id,
             location_id   = b.location_id,
             supplier_id   = b.supplier_id,
             mrp           = COALESCE(b.mrp, e.mrp, 0),
             trade_price   = COALESCE(b.cost_price, e.trade_price, 0),
             item_rate     = COALESCE(b.cost_price, e.item_rate, 0),
             balance_qty   = GREATEST(COALESCE(b.quantity, 0), 0),
             grn_number    = COALESCE(b.grn_number, e.grn_number),
             received_date = COALESCE(b.received_date, e.received_date),
             created_at    = COALESCE(b.created_at, e.created_at),
             updated_at    = now()
       WHERE e.stockdtl_pk_no = v_pk;
    ELSIF b.m_item_pk_no IS NOT NULL THEN
      UPDATE public.edi_itemstock_dtl SET id = gen_random_uuid() WHERE id = b.id;

      INSERT INTO public.edi_itemstock_dtl (
        id, medicine_id, location_id, supplier_id,
        batch_no, expiry_date, mrp, trade_price, item_rate,
        opening_qty, balance_qty,
        grn_number, received_date,
        item_pk_no, item_name, item_category, item_barcode,
        stockdtl_uid, status, au_entry_by, au_entry_at, created_at, updated_at
      ) VALUES (
        b.id, b.medicine_id, b.location_id, b.supplier_id,
        b.batch_number, b.expiry_date, COALESCE(b.mrp, 0), COALESCE(b.cost_price, 0), COALESCE(b.cost_price, 0),
        GREATEST(COALESCE(b.quantity, 0), 0), GREATEST(COALESCE(b.quantity, 0), 0),
        b.grn_number, b.received_date,
        b.m_item_pk_no, COALESCE(b.m_name, 'Unknown'), b.m_category, b.m_barcode,
        LEFT(CONCAT('DTL-', SUBSTRING(b.id::text, 1, 8), '-', b.batch_number), 50),
        1, 1, CURRENT_TIMESTAMP, COALESCE(b.created_at, now()), now()
      ) RETURNING stockdtl_pk_no INTO v_pk;

      INSERT INTO public._migration_108_log (action, batch_id, stockdtl_pk_no, batches_qty, note)
      VALUES ('inserted_from_batches', b.id, v_pk, b.quantity, 'batches-only row copied into edi');
    ELSE
      INSERT INTO public._migration_108_log (action, batch_id, batches_qty, note)
      VALUES ('skipped_no_medicine', b.id, b.quantity, 'medicine missing; row kept only in _legacy_batches');
    END IF;

    IF v_pk IS NOT NULL THEN
      INSERT INTO _m108_claimed VALUES (v_pk) ON CONFLICT DO NOTHING;
    END IF;
    v_pk := NULL;
  END LOOP;

  -- ---------- 2. Hide edi rows that Inventory never showed ----------
  -- (a) duplicates of a batches row that another edi row already represents
  INSERT INTO public._migration_108_log (action, stockdtl_pk_no, edi_qty, note)
  SELECT 'hidden_duplicate', e.stockdtl_pk_no, e.balance_qty, 'duplicate of a linked batches row'
    FROM public.edi_itemstock_dtl e
   WHERE e.status = 1
     AND NOT EXISTS (SELECT 1 FROM _m108_claimed c WHERE c.stockdtl_pk_no = e.stockdtl_pk_no)
     AND EXISTS (
       SELECT 1 FROM public.batches bt JOIN public.medicines m ON m.id = bt.medicine_id
        WHERE m.item_pk_no = e.item_pk_no AND bt.batch_number = e.batch_no
          AND bt.expiry_date IS NOT DISTINCT FROM e.expiry_date);

  -- (b) legacy edi-only rows with no store location (invisible in every store view)
  INSERT INTO public._migration_108_log (action, stockdtl_pk_no, edi_qty, note)
  SELECT 'hidden_no_location', e.stockdtl_pk_no, e.balance_qty, 'legacy edi-only row without location'
    FROM public.edi_itemstock_dtl e
   WHERE e.status = 1
     AND e.location_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM _m108_claimed c WHERE c.stockdtl_pk_no = e.stockdtl_pk_no)
     AND NOT EXISTS (SELECT 1 FROM public._migration_108_log l
                      WHERE l.action = 'hidden_duplicate' AND l.stockdtl_pk_no = e.stockdtl_pk_no);

  UPDATE public.edi_itemstock_dtl e
     SET status = 2, updated_at = now()
   WHERE e.stockdtl_pk_no IN (
     SELECT stockdtl_pk_no FROM public._migration_108_log
      WHERE action IN ('hidden_duplicate', 'hidden_no_location'));

  -- ---------- 3. Repoint every FK that references batches(id) to edi_itemstock_dtl(id) ----------
  FOR fk IN
    SELECT con.conname, rel.relname AS tbl, att.attname AS col
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_namespace rn ON rn.oid = rel.relnamespace
      JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
     WHERE con.contype = 'f'
       AND con.confrelid = 'public.batches'::regclass
       AND rn.nspname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', fk.tbl, fk.conname);
    EXECUTE format(
      'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES public.edi_itemstock_dtl(id) NOT VALID',
      fk.tbl, fk.conname, fk.col);
    INSERT INTO public._migration_108_log (action, note)
    VALUES ('fk_repointed', format('%s.%s (%s)', fk.tbl, fk.col, fk.conname));
  END LOOP;

  -- ---------- 4. Swap the table for the compatibility view ----------
  ALTER TABLE public.batches RENAME TO _legacy_batches;

  EXECUTE $v$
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
      WHERE eisd.status = 1
  $v$;
  EXECUTE $c$COMMENT ON VIEW public.batches IS
    'Backwards-compat view over public.edi_itemstock_dtl (migration 108). Old table: public._legacy_batches.'$c$;

  EXECUTE 'CREATE TRIGGER batches_v_insert_trigger INSTEAD OF INSERT ON public.batches
           FOR EACH ROW EXECUTE FUNCTION public.batches_v_insert()';
  EXECUTE 'CREATE TRIGGER batches_v_update_trigger INSTEAD OF UPDATE ON public.batches
           FOR EACH ROW EXECUTE FUNCTION public.batches_v_update()';
  EXECUTE 'CREATE TRIGGER batches_v_delete_trigger INSTEAD OF DELETE ON public.batches
           FOR EACH ROW EXECUTE FUNCTION public.batches_v_delete()';

  RAISE NOTICE '108: public.batches converted to view over edi_itemstock_dtl';
END
$conv$;

COMMIT;
