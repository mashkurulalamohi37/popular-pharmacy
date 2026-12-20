-- Attach GRN foreign keys when parent tables exist (e.g. 065 ran before suppliers/locations/POs).
-- Idempotent. Safe to re-run after creating those tables or cleaning orphan IDs.
-- Run: node run-migration.js 066_grn_foreign_keys_if_parents_exist.sql

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'suppliers'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'goods_receipt_notes'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class rel ON rel.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = rel.relnamespace
    WHERE n.nspname = 'public'
      AND rel.relname = 'goods_receipt_notes'
      AND c.conname = 'goods_receipt_notes_supplier_id_fkey'
  ) THEN
    ALTER TABLE public.goods_receipt_notes
      ADD CONSTRAINT goods_receipt_notes_supplier_id_fkey
      FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id);
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN foreign_key_violation THEN
    RAISE NOTICE '066: supplier_id FK skipped — orphan supplier_id on goods_receipt_notes; fix rows then re-run.';
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'locations'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'goods_receipt_notes'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class rel ON rel.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = rel.relnamespace
    WHERE n.nspname = 'public'
      AND rel.relname = 'goods_receipt_notes'
      AND c.conname = 'goods_receipt_notes_location_id_fkey'
  ) THEN
    ALTER TABLE public.goods_receipt_notes
      ADD CONSTRAINT goods_receipt_notes_location_id_fkey
      FOREIGN KEY (location_id) REFERENCES public.locations(id);
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN foreign_key_violation THEN
    RAISE NOTICE '066: location_id FK skipped — orphan location_id on goods_receipt_notes; fix rows then re-run.';
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'purchase_orders'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'goods_receipt_notes'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class rel ON rel.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = rel.relnamespace
    WHERE n.nspname = 'public'
      AND rel.relname = 'goods_receipt_notes'
      AND c.conname = 'goods_receipt_notes_purchase_order_id_fkey'
  ) THEN
    ALTER TABLE public.goods_receipt_notes
      ADD CONSTRAINT goods_receipt_notes_purchase_order_id_fkey
      FOREIGN KEY (purchase_order_id) REFERENCES public.purchase_orders(id);
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN foreign_key_violation THEN
    RAISE NOTICE '066: purchase_order_id FK skipped — orphan purchase_order_id on goods_receipt_notes; fix rows then re-run.';
END $$;
