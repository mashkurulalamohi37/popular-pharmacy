-- Extended medicine master fields (pharma type, stock limits, pricing/tax, attributes)

ALTER TABLE public.medicines
  ADD COLUMN IF NOT EXISTS pharma_type TEXT,
  ADD COLUMN IF NOT EXISTS strength TEXT,
  ADD COLUMN IF NOT EXISTS dar TEXT,
  ADD COLUMN IF NOT EXISTS rack_name TEXT,
  ADD COLUMN IF NOT EXISTS min_qty INTEGER,
  ADD COLUMN IF NOT EXISTS max_qty INTEGER,
  ADD COLUMN IF NOT EXISTS vat_percent DECIMAL(10,2),
  ADD COLUMN IF NOT EXISTS discount_required BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS medicine_description TEXT,
  ADD COLUMN IF NOT EXISTS is_vaccine BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS other_attributes JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS cost_price DECIMAL(14,4),
  ADD COLUMN IF NOT EXISTS mrp DECIMAL(14,4),
  ADD COLUMN IF NOT EXISTS sell_price DECIMAL(14,4),
  ADD COLUMN IF NOT EXISTS no_of_strips INTEGER,
  ADD COLUMN IF NOT EXISTS free_strips INTEGER,
  ADD COLUMN IF NOT EXISTS formula TEXT;

COMMENT ON COLUMN public.medicines.dar IS 'Drug interaction / auxiliary detail text (legacy label DAR)';
COMMENT ON COLUMN public.medicines.other_attributes IS 'JSON array of {name, value} custom attributes';
