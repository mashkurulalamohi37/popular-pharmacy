-- Create supplier_returns table
CREATE TABLE public.supplier_returns (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  return_number TEXT NOT NULL,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id),
  location_id UUID NOT NULL REFERENCES public.locations(id),
  return_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT,
  total_amount NUMERIC DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  created_by UUID
);

-- Create supplier_return_items table
CREATE TABLE public.supplier_return_items (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  return_id UUID NOT NULL REFERENCES public.supplier_returns(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id),
  quantity INTEGER NOT NULL,
  reason TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.supplier_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_return_items ENABLE ROW LEVEL SECURITY;

-- RLS policies for supplier_returns
CREATE POLICY "Authenticated users can read supplier_returns" 
ON public.supplier_returns FOR SELECT USING (true);

CREATE POLICY "Authenticated users can insert supplier_returns" 
ON public.supplier_returns FOR INSERT WITH CHECK (true);

CREATE POLICY "Authenticated users can update supplier_returns" 
ON public.supplier_returns FOR UPDATE USING (true);

-- RLS policies for supplier_return_items
CREATE POLICY "Authenticated users can read supplier_return_items" 
ON public.supplier_return_items FOR SELECT USING (true);

CREATE POLICY "Authenticated users can insert supplier_return_items" 
ON public.supplier_return_items FOR INSERT WITH CHECK (true);

-- Create sequence for return numbers
CREATE SEQUENCE IF NOT EXISTS return_number_seq START 1;

-- Create function to generate return numbers
CREATE OR REPLACE FUNCTION public.generate_return_number()
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RETURN 'RTN-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' || LPAD(nextval('return_number_seq')::TEXT, 4, '0');
END;
$$;

-- Create indexes
CREATE INDEX idx_supplier_returns_supplier_id ON public.supplier_returns(supplier_id);
CREATE INDEX idx_supplier_returns_location_id ON public.supplier_returns(location_id);
CREATE INDEX idx_supplier_returns_status ON public.supplier_returns(status);
CREATE INDEX idx_supplier_return_items_return_id ON public.supplier_return_items(return_id);
CREATE INDEX idx_supplier_return_items_batch_id ON public.supplier_return_items(batch_id);