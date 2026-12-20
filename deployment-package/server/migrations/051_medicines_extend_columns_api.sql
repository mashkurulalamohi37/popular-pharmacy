-- Columns from 012_extend_medicines_table.sql needed by POST/GET /inventory/medicines.
-- Safe when some columns already exist (049 item_code, 050 generic, partial 012 runs).

ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS item_code TEXT;

ALTER TABLE public.medicines
  ADD COLUMN IF NOT EXISTS pack_type TEXT,
  ADD COLUMN IF NOT EXISTS department TEXT,
  ADD COLUMN IF NOT EXISTS uom_name TEXT,
  ADD COLUMN IF NOT EXISTS generic TEXT,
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

CREATE INDEX IF NOT EXISTS idx_medicines_pack_type ON public.medicines(pack_type);
CREATE INDEX IF NOT EXISTS idx_medicines_approved ON public.medicines(approved);

UPDATE public.medicines SET item_code = barcode WHERE item_code IS NULL AND barcode IS NOT NULL;
UPDATE public.medicines SET generic = generic_name WHERE generic IS NULL AND generic_name IS NOT NULL;
UPDATE public.medicines SET uom_name = unit WHERE uom_name IS NULL AND unit IS NOT NULL;
UPDATE public.medicines SET re_order_qty = reorder_level WHERE (re_order_qty IS NULL OR re_order_qty = 0) AND reorder_level IS NOT NULL;
