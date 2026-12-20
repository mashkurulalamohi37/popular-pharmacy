-- Extend movement_type enum when present (Supabase / enum-based stock_movements)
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

-- GRN: draft_lines only when goods_receipt_notes exists (run 043 / GRN migrations first if you use GRN)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'goods_receipt_notes'
  ) THEN
    EXECUTE 'ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS draft_lines JSONB';
    EXECUTE $c$
      COMMENT ON COLUMN public.goods_receipt_notes.draft_lines IS
        'POST /stock/grn items[] JSON until approved; cleared after stock is posted.'
    $c$;
  ELSE
    RAISE NOTICE '062: skipped goods_receipt_notes.draft_lines — table missing. Apply GRN migrations (e.g. 043) then re-run or add column manually.';
  END IF;
END $$;

-- Stock return receive (Node API parity with Python / frontend)
CREATE TABLE IF NOT EXISTS public.stock_return_receives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receive_number TEXT UNIQUE NOT NULL,
  grn_number TEXT,
  supplier_invoice_no TEXT,
  supplier_id UUID REFERENCES public.suppliers(id),
  location_id UUID NOT NULL REFERENCES public.locations(id),
  supplier_invoice_date DATE,
  receive_date DATE DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'draft',
  notes TEXT,
  total_amount NUMERIC(14,2) DEFAULT 0,
  created_by UUID,
  submitted_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  approved_by UUID,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.stock_return_receive_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receive_id UUID NOT NULL REFERENCES public.stock_return_receives(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id),
  batch_id UUID REFERENCES public.batches(id),
  batch_number TEXT,
  item_code TEXT,
  item_name TEXT,
  generic TEXT,
  uom TEXT,
  receive_qty INTEGER NOT NULL,
  rate NUMERIC(14,4) NOT NULL,
  expiry_date DATE,
  total_amount NUMERIC(14,2) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_stock_return_receives_status ON public.stock_return_receives(status);
CREATE INDEX IF NOT EXISTS idx_stock_return_receives_created ON public.stock_return_receives(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_return_receive_items_receive ON public.stock_return_receive_items(receive_id);
