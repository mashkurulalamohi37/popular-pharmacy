-- Create sequence for cycle count numbers
CREATE SEQUENCE IF NOT EXISTS cycle_count_number_seq START 1;

-- Create function to generate cycle count numbers
CREATE OR REPLACE FUNCTION public.generate_cycle_count_number()
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $function$
BEGIN
  RETURN 'CC-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' || LPAD(nextval('cycle_count_number_seq')::TEXT, 4, '0');
END;
$function$;

-- Create cycle_counts table
CREATE TABLE public.cycle_counts (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  count_number TEXT NOT NULL,
  location_id UUID NOT NULL REFERENCES public.locations(id),
  status TEXT NOT NULL DEFAULT 'in_progress',
  notes TEXT,
  created_by UUID,
  completed_by UUID,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  completed_at TIMESTAMP WITH TIME ZONE
);

-- Create cycle_count_items table
CREATE TABLE public.cycle_count_items (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  cycle_count_id UUID NOT NULL REFERENCES public.cycle_counts(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id),
  system_quantity INTEGER NOT NULL,
  counted_quantity INTEGER,
  variance INTEGER,
  is_counted BOOLEAN DEFAULT false,
  notes TEXT,
  counted_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.cycle_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cycle_count_items ENABLE ROW LEVEL SECURITY;

-- RLS policies for cycle_counts
CREATE POLICY "Authenticated users can read cycle_counts" ON public.cycle_counts FOR SELECT USING (true);
CREATE POLICY "Authenticated users can insert cycle_counts" ON public.cycle_counts FOR INSERT WITH CHECK (true);
CREATE POLICY "Authenticated users can update cycle_counts" ON public.cycle_counts FOR UPDATE USING (true);

-- RLS policies for cycle_count_items
CREATE POLICY "Authenticated users can read cycle_count_items" ON public.cycle_count_items FOR SELECT USING (true);
CREATE POLICY "Authenticated users can insert cycle_count_items" ON public.cycle_count_items FOR INSERT WITH CHECK (true);
CREATE POLICY "Authenticated users can update cycle_count_items" ON public.cycle_count_items FOR UPDATE USING (true);

-- Create indexes
CREATE INDEX idx_cycle_counts_location ON public.cycle_counts(location_id);
CREATE INDEX idx_cycle_counts_status ON public.cycle_counts(status);
CREATE INDEX idx_cycle_count_items_cycle_count ON public.cycle_count_items(cycle_count_id);
CREATE INDEX idx_cycle_count_items_batch ON public.cycle_count_items(batch_id);