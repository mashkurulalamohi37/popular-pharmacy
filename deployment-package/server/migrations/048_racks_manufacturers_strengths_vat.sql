-- Racks, pharma manufacturers, strength options; VAT type/value; medicine FKs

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

CREATE TABLE IF NOT EXISTS public.medicine_strengths (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_medicine_strengths_label_lower ON public.medicine_strengths (lower(trim(label)));

INSERT INTO public.medicine_strengths (label, sort_order)
SELECT v.label, v.ord FROM (VALUES
  ('125 mg', 5), ('250 mg', 10), ('500 mg', 20), ('750 mg', 25), ('1 g', 30),
  ('2 mg', 40), ('2.5 mg', 45), ('5 mg', 50), ('10 mg', 60), ('20 mg', 70), ('40 mg', 80),
  ('50 mg', 90), ('100 mg', 100), ('200 mg', 110),
  ('2.5 ml', 120), ('5 ml', 130), ('10 ml', 140), ('15 ml', 150),
  ('0.5%', 160), ('1%', 170), ('2%', 180)
) AS v(label, ord)
WHERE NOT EXISTS (SELECT 1 FROM public.medicine_strengths s WHERE lower(trim(s.label)) = lower(trim(v.label)));

INSERT INTO public.pharma_manufacturers (name)
SELECT v.name FROM (VALUES
  ('Sun Pharma'), ('Cipla'), ('Dr. Reddy''s'), ('Lupin'), ('Mankind'),
  ('Alkem'), ('Cadila'), ('Abbott'), ('Pfizer'), ('GSK')
) AS v(name)
WHERE NOT EXISTS (SELECT 1 FROM public.pharma_manufacturers p WHERE lower(trim(p.name)) = lower(trim(v.name)));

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
    SET vat_type = 'percentage', vat_value = vat_percent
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
