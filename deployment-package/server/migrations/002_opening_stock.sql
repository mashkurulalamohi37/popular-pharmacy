-- Opening stock entry tables (no fiscal year)
CREATE TABLE IF NOT EXISTS public.opening_stock_entries (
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

CREATE INDEX IF NOT EXISTS idx_opening_stock_entries_store ON public.opening_stock_entries(store_id);
CREATE INDEX IF NOT EXISTS idx_opening_stock_entries_status ON public.opening_stock_entries(status);

CREATE TABLE IF NOT EXISTS public.opening_stock_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id UUID NOT NULL REFERENCES public.opening_stock_entries(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id),
  batch_number TEXT,
  expiry_date DATE,
  mrp DECIMAL(10,2) DEFAULT 0,
  cost_price DECIMAL(10,2) DEFAULT 0,
  current_stock INTEGER DEFAULT 0,
  quantity INTEGER NOT NULL,
  au TEXT,
  category TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_opening_stock_items_entry ON public.opening_stock_items(entry_id);
CREATE INDEX IF NOT EXISTS idx_opening_stock_items_medicine ON public.opening_stock_items(medicine_id);

