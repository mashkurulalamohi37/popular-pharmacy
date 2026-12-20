-- GRN table for environments without Supabase auth.users FK (plain Postgres / no psql).
-- Safe if table already exists: adds missing columns only.
-- Run: node run-migration.js 065_goods_receipt_notes_plain_postgres.sql
-- If suppliers/locations/purchase_orders were created after this file, also run:
--   node run-migration.js 066_grn_foreign_keys_if_parents_exist.sql
--   (or npm run setup:grn / npm run repair:grn-fks)

CREATE SEQUENCE IF NOT EXISTS public.grn_number_seq START 1001;

CREATE OR REPLACE FUNCTION public.generate_grn_number()
RETURNS TEXT AS $$
BEGIN
  RETURN 'GRN' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(nextval('public.grn_number_seq')::TEXT, 3, '0');
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS public.goods_receipt_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_number TEXT NOT NULL,
  purchase_order_id UUID,
  supplier_id UUID NOT NULL,
  location_id UUID NOT NULL,
  invoice_number TEXT,
  invoice_date DATE,
  total_amount DECIMAL(12,2),
  notes TEXT,
  grn_type TEXT DEFAULT 'General Purchase',
  user_id UUID,
  created_at TIMESTAMPTZ DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'goods_receipt_notes_grn_number_key'
  ) THEN
    ALTER TABLE public.goods_receipt_notes ADD CONSTRAINT goods_receipt_notes_grn_number_key UNIQUE (grn_number);
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'draft';
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS approved_by UUID;
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS challan_no TEXT;
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS invoice_amount NUMERIC(18,4);
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS invoice_due_date DATE;
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS draft_lines JSONB;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'suppliers'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'goods_receipt_notes_supplier_id_fkey'
  ) THEN
    ALTER TABLE public.goods_receipt_notes
      ADD CONSTRAINT goods_receipt_notes_supplier_id_fkey
      FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id);
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'locations'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'goods_receipt_notes_location_id_fkey'
  ) THEN
    ALTER TABLE public.goods_receipt_notes
      ADD CONSTRAINT goods_receipt_notes_location_id_fkey
      FOREIGN KEY (location_id) REFERENCES public.locations(id);
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'purchase_orders'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'goods_receipt_notes_purchase_order_id_fkey'
  ) THEN
    ALTER TABLE public.goods_receipt_notes
      ADD CONSTRAINT goods_receipt_notes_purchase_order_id_fkey
      FOREIGN KEY (purchase_order_id) REFERENCES public.purchase_orders(id);
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'movement_type') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movement_type' AND e.enumlabel = 'stock_return_receive'
    ) THEN
      ALTER TYPE public.movement_type ADD VALUE 'stock_return_receive';
    END IF;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_grn_type ON public.goods_receipt_notes(grn_type);
CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_grn_number ON public.goods_receipt_notes(grn_number);
CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_supplier ON public.goods_receipt_notes(supplier_id);
CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_location ON public.goods_receipt_notes(location_id);
CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_created_at ON public.goods_receipt_notes(created_at);
CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_status ON public.goods_receipt_notes(status);
CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_challan_no ON public.goods_receipt_notes(challan_no);

COMMENT ON COLUMN public.goods_receipt_notes.grn_type IS 'Type of GRN: General Purchase or Emergency';
COMMENT ON COLUMN public.goods_receipt_notes.status IS 'Status: draft, submitted, approved';
COMMENT ON COLUMN public.goods_receipt_notes.draft_lines IS 'POST /stock/grn items[] JSON until approved; cleared after stock is posted.';
