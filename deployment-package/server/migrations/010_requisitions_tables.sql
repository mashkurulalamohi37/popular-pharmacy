-- Requisitions tables
-- Create requisitions table
CREATE TABLE IF NOT EXISTS public.requisitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requisition_number TEXT UNIQUE NOT NULL,
  requisition_date DATE NOT NULL,
  requisition_from UUID REFERENCES public.locations(id) NOT NULL,
  requisition_to UUID REFERENCES public.locations(id) NOT NULL,
  status TEXT DEFAULT 'draft', -- draft, submitted, received, cancelled
  issue_number TEXT,
  issue_date DATE,
  notes TEXT,
  entry_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create requisition_items table
CREATE TABLE IF NOT EXISTS public.requisition_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requisition_id UUID REFERENCES public.requisitions(id) ON DELETE CASCADE NOT NULL,
  medicine_id UUID REFERENCES public.medicines(id),
  item_code TEXT,
  item_name TEXT NOT NULL,
  pack_type TEXT,
  au TEXT, -- Acquisition Unit
  category TEXT,
  current_stock INTEGER DEFAULT 0,
  requisition_qty INTEGER NOT NULL DEFAULT 0,
  issue_qty INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Create requisition_templates table (optional, for saving templates)
CREATE TABLE IF NOT EXISTS public.requisition_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  requisition_from UUID REFERENCES public.locations(id),
  requisition_to UUID REFERENCES public.locations(id),
  items JSONB NOT NULL,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_requisitions_date ON public.requisitions(requisition_date);
CREATE INDEX IF NOT EXISTS idx_requisitions_from ON public.requisitions(requisition_from);
CREATE INDEX IF NOT EXISTS idx_requisitions_to ON public.requisitions(requisition_to);
CREATE INDEX IF NOT EXISTS idx_requisitions_status ON public.requisitions(status);
CREATE INDEX IF NOT EXISTS idx_requisition_items_requisition_id ON public.requisition_items(requisition_id);
CREATE INDEX IF NOT EXISTS idx_requisition_items_medicine_id ON public.requisition_items(medicine_id);

-- Enable RLS (if using RLS)
-- ALTER TABLE public.requisitions ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.requisition_items ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE public.requisition_templates ENABLE ROW LEVEL SECURITY;

