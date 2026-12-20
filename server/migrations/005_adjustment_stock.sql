-- Stock adjustment entry tables
CREATE TABLE IF NOT EXISTS public.adjustment_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chalan_no TEXT,
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  store_id UUID NOT NULL REFERENCES public.locations(id),
  status TEXT NOT NULL DEFAULT 'draft', -- draft, submitted, approved
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  submitted_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  approved_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_adjustment_entries_store ON public.adjustment_entries(store_id);
CREATE INDEX IF NOT EXISTS idx_adjustment_entries_status ON public.adjustment_entries(status);

CREATE TABLE IF NOT EXISTS public.adjustment_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id UUID NOT NULL REFERENCES public.adjustment_entries(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id),
  batch_id UUID REFERENCES public.batches(id),
  lot_number TEXT,
  expiry_date DATE,
  current_stock INTEGER DEFAULT 0,
  adjust_type TEXT NOT NULL, -- 'positive' or 'negative'
  adjusted_qty INTEGER NOT NULL,
  adjust_reason TEXT,
  remarks TEXT,
  pack_type TEXT,
  category TEXT,
  au TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_adjustment_items_entry ON public.adjustment_items(entry_id);
CREATE INDEX IF NOT EXISTS idx_adjustment_items_medicine ON public.adjustment_items(medicine_id);
CREATE INDEX IF NOT EXISTS idx_adjustment_items_batch ON public.adjustment_items(batch_id);

