-- Extend medicines table with additional fields for medicine item setup
ALTER TABLE public.medicines
  ADD COLUMN IF NOT EXISTS pack_type TEXT,
  ADD COLUMN IF NOT EXISTS item_code TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS department TEXT,
  ADD COLUMN IF NOT EXISTS uom_name TEXT,
  ADD COLUMN IF NOT EXISTS generic TEXT, -- Alternative name for generic_name
  ADD COLUMN IF NOT EXISTS unit_price DECIMAL(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS re_order_qty INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS supplier_id UUID REFERENCES public.suppliers(id),
  ADD COLUMN IF NOT EXISTS foreign_flag BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS single_flag BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS demand_flag BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS edsims_flag BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS expirable BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS exclude_in_adjustment BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS approved BOOLEAN DEFAULT false;

-- Create index on item_code for faster lookups
CREATE INDEX IF NOT EXISTS idx_medicines_item_code ON public.medicines(item_code);

-- Create index on pack_type for filtering
CREATE INDEX IF NOT EXISTS idx_medicines_pack_type ON public.medicines(pack_type);

-- Create index on approved status
CREATE INDEX IF NOT EXISTS idx_medicines_approved ON public.medicines(approved);

-- Update existing records: set item_code from barcode if item_code is null
UPDATE public.medicines SET item_code = barcode WHERE item_code IS NULL AND barcode IS NOT NULL;

-- Update existing records: set generic from generic_name if generic is null
UPDATE public.medicines SET generic = generic_name WHERE generic IS NULL AND generic_name IS NOT NULL;

-- Update existing records: set uom_name from unit if uom_name is null
UPDATE public.medicines SET uom_name = unit WHERE uom_name IS NULL AND unit IS NOT NULL;

-- Update existing records: set re_order_qty from reorder_level if re_order_qty is null or 0
UPDATE public.medicines SET re_order_qty = reorder_level WHERE (re_order_qty IS NULL OR re_order_qty = 0) AND reorder_level IS NOT NULL;
