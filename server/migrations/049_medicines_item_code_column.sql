-- Ensure item_code exists on medicines (POST /inventory/medicines expects it; older DBs may lack migration 012)

ALTER TABLE public.medicines
  ADD COLUMN IF NOT EXISTS item_code TEXT;

UPDATE public.medicines
SET item_code = barcode
WHERE item_code IS NULL AND barcode IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_medicines_item_code ON public.medicines(item_code);
