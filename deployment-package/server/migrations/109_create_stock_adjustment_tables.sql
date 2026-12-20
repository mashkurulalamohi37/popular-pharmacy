-- Create the Adjust Stock tables used by routes/stock.ts (/stock/adjustment*).
-- No earlier migration creates public.stock_adjustments / stock_adjustment_items
-- (only scripts/fix-prod-*.sql altered them assuming they existed), so on fresh
-- databases Adjust Stock Entry / List / Approve all fail and 080 + 085 warn on boot.
-- Idempotent: safe to run on every startup.

CREATE TABLE IF NOT EXISTS public.stock_adjustments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chalan_no    TEXT,
  entry_date   DATE DEFAULT CURRENT_DATE,
  store_id     UUID REFERENCES public.locations(id),
  status       TEXT NOT NULL DEFAULT 'draft',
  notes        TEXT,
  created_by   UUID,
  submitted_at TIMESTAMPTZ,
  approved_at  TIMESTAMPTZ,
  approved_by  UUID,
  tenant_id    UUID,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Columns later code expects, for tables created by older scripts.
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS chalan_no TEXT;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS entry_date DATE DEFAULT CURRENT_DATE;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS created_by UUID;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS approved_by UUID;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.stock_adjustment_items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  adjustment_id UUID NOT NULL REFERENCES public.stock_adjustments(id) ON DELETE CASCADE,
  medicine_id   UUID REFERENCES public.medicines(id),
  batch_id      UUID,
  adjusted_qty  NUMERIC(12,2) NOT NULL DEFAULT 0,
  adjust_type   TEXT,
  adjust_reason TEXT,
  remarks       TEXT,
  created_at    TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_adjustments_store_id ON public.stock_adjustments (store_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_tenant_id ON public.stock_adjustments (tenant_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_status ON public.stock_adjustments (status);
CREATE INDEX IF NOT EXISTS idx_stock_adjustment_items_adjustment_id ON public.stock_adjustment_items (adjustment_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustment_items_batch_id ON public.stock_adjustment_items (batch_id);

-- Batch FK targets the canonical stock table (batches is a view since 080/108).
-- User FKs to auth.users let routes/stock.ts record created_by / approved_by
-- (it only writes them when these FKs exist; same as migration 085).
DO $fk$
BEGIN
  IF to_regclass('public.edi_itemstock_dtl') IS NOT NULL
     AND EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public'
                  AND tablename = 'edi_itemstock_dtl' AND indexdef ILIKE '%UNIQUE%(id)%')
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_adjustment_items_batch_id_fkey') THEN
    ALTER TABLE public.stock_adjustment_items
      ADD CONSTRAINT stock_adjustment_items_batch_id_fkey
      FOREIGN KEY (batch_id) REFERENCES public.edi_itemstock_dtl(id) NOT VALID;
  END IF;

  IF to_regclass('auth.users') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_adjustments_created_by_fkey') THEN
      ALTER TABLE public.stock_adjustments
        ADD CONSTRAINT stock_adjustments_created_by_fkey
        FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_adjustments_approved_by_fkey') THEN
      ALTER TABLE public.stock_adjustments
        ADD CONSTRAINT stock_adjustments_approved_by_fkey
        FOREIGN KEY (approved_by) REFERENCES auth.users(id) ON DELETE SET NULL NOT VALID;
    END IF;
  END IF;
END
$fk$;
