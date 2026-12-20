-- One-shot alignment for POST/GET/PATCH /inventory/medicines on legacy databases.
-- Covers: dosage_form (014 rename), 047 extended master fields, 048 rack/VAT FKs.

-- --- Lookup tables required for FK columns (idempotent; full seed in 048) ---
CREATE TABLE IF NOT EXISTS public.racks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_racks_name_lower ON public.racks (lower(trim(name)));

CREATE TABLE IF NOT EXISTS public.pharma_manufacturers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pharma_manufacturers_name_lower ON public.pharma_manufacturers (lower(trim(name)));

-- --- dosage_form: 014 renames pack_type → dosage_form; minimal DBs may have neither ---
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS dosage_form TEXT;
UPDATE public.medicines SET dosage_form = pack_type WHERE dosage_form IS NULL AND pack_type IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_medicines_dosage_form ON public.medicines(dosage_form);

-- --- 047_medicine_master_extended_fields.sql ---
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

-- --- 048 medicine FK / VAT (vat_percent optional legacy column) ---
ALTER TABLE public.medicines
  ADD COLUMN IF NOT EXISTS rack_id UUID REFERENCES public.racks(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS manufacturer_id UUID REFERENCES public.pharma_manufacturers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS vat_type TEXT,
  ADD COLUMN IF NOT EXISTS vat_value DECIMAL(16,4);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'medicines' AND column_name = 'vat_percent'
  ) THEN
    UPDATE public.medicines
    SET vat_type = 'percentage', vat_value = vat_percent::decimal
    WHERE vat_percent IS NOT NULL AND (vat_type IS NULL OR vat_value IS NULL);
    ALTER TABLE public.medicines DROP COLUMN vat_percent;
  END IF;
END $$;

UPDATE public.medicines SET vat_type = NULL, vat_value = NULL
WHERE vat_type IS NOT NULL AND vat_type NOT IN ('percentage', 'fixed');

DO $$
BEGIN
  ALTER TABLE public.medicines ADD CONSTRAINT medicines_vat_type_check
    CHECK (vat_type IS NULL OR vat_type IN ('percentage', 'fixed'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
