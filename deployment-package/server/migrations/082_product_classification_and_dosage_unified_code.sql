-- Product classification hierarchy (class → family → segment) + medicines FKs.
-- Dosage forms: unified numeric code for reporting / encoding (e.g. Tab=9, Cap=10).

-- ---------------------------------------------------------------------------
-- 1) Classification tables
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.product_classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) NOT NULL,
  name VARCHAR(200) NOT NULL,
  description TEXT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  requires_dosage_form BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT product_classes_code_key UNIQUE (code)
);

CREATE INDEX IF NOT EXISTS idx_product_classes_active ON public.product_classes (is_active) WHERE is_active = true;

CREATE TABLE IF NOT EXISTS public.product_families (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_class_id UUID NOT NULL REFERENCES public.product_classes (id) ON DELETE CASCADE,
  code VARCHAR(32) NOT NULL,
  name VARCHAR(200) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT product_families_class_code_unique UNIQUE (product_class_id, code)
);

CREATE INDEX IF NOT EXISTS idx_product_families_class ON public.product_families (product_class_id);

CREATE TABLE IF NOT EXISTS public.product_segments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_family_id UUID NOT NULL REFERENCES public.product_families (id) ON DELETE CASCADE,
  code VARCHAR(32) NOT NULL,
  name VARCHAR(200) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT product_segments_family_code_unique UNIQUE (product_family_id, code)
);

CREATE INDEX IF NOT EXISTS idx_product_segments_family ON public.product_segments (product_family_id);

COMMENT ON TABLE public.product_classes IS 'Top-level product / material type (e.g. human medicine, veterinary, beauty).';
COMMENT ON TABLE public.product_families IS 'Second-level grouping under a product class.';
COMMENT ON TABLE public.product_segments IS 'Optional third level (e.g. gender segment, therapeutic sub-split).';

-- ---------------------------------------------------------------------------
-- 2) Medicines: optional FKs to classification
-- ---------------------------------------------------------------------------

ALTER TABLE public.medicines
  ADD COLUMN IF NOT EXISTS product_class_id UUID NULL REFERENCES public.product_classes (id) ON DELETE SET NULL;

ALTER TABLE public.medicines
  ADD COLUMN IF NOT EXISTS product_family_id UUID NULL REFERENCES public.product_families (id) ON DELETE SET NULL;

ALTER TABLE public.medicines
  ADD COLUMN IF NOT EXISTS product_segment_id UUID NULL REFERENCES public.product_segments (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_medicines_product_class ON public.medicines (product_class_id);
CREATE INDEX IF NOT EXISTS idx_medicines_product_family ON public.medicines (product_family_id);
CREATE INDEX IF NOT EXISTS idx_medicines_product_segment ON public.medicines (product_segment_id);

-- ---------------------------------------------------------------------------
-- 3) Dosage forms: unified numeric code
-- ---------------------------------------------------------------------------

ALTER TABLE public.dosage_forms
  ADD COLUMN IF NOT EXISTS unified_numeric_code SMALLINT NULL;

COMMENT ON COLUMN public.dosage_forms.unified_numeric_code IS 'Stable numeric code for pack/dosage type (e.g. 9=Tab, 10=Cap) for barcodes and reporting.';

UPDATE public.dosage_forms d
SET unified_numeric_code = m.code
FROM (
  VALUES
    ('Tab', 9::smallint),
    ('Cap', 10::smallint),
    ('Inj', 11::smallint),
    ('Syr', 12::smallint),
    ('Drops', 13::smallint),
    ('Oint', 14::smallint),
    ('Cream', 15::smallint),
    ('Gel', 16::smallint),
    ('Lotion', 17::smallint),
    ('Powder', 18::smallint),
    ('Other', 99::smallint)
) AS m(name, code)
WHERE trim(d.name) = m.name;

-- Custom / unknown names: unique codes from 120 upward (avoids 9–99 reserved band)
WITH numbered AS (
  SELECT id, (119 + ROW_NUMBER() OVER (ORDER BY name))::smallint AS n
  FROM public.dosage_forms
  WHERE unified_numeric_code IS NULL
)
UPDATE public.dosage_forms d
SET unified_numeric_code = numbered.n
FROM numbered
WHERE d.id = numbered.id;

ALTER TABLE public.dosage_forms
  ALTER COLUMN unified_numeric_code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_dosage_forms_unified_numeric_active
  ON public.dosage_forms (unified_numeric_code)
  WHERE COALESCE(status, 1) = 1;

-- ---------------------------------------------------------------------------
-- 4) Seed classification (idempotent)
-- ---------------------------------------------------------------------------

INSERT INTO public.product_classes (code, name, description, sort_order, requires_dosage_form, is_active)
SELECT v.code, v.name, v.description, v.sort_order, v.requires_dosage_form, true
FROM (
  VALUES
    ('H101', 'Human medicine', 'Medicines and pharmaceutical products for human use', 1, true),
    ('H102', 'Veterinary', 'Animal health and veterinary products', 2, true),
    ('H103', 'Beauty care', 'Cosmetics, skincare, haircare, fragrance', 3, false),
    ('H104', 'Beauty care (herbal)', 'Herbal / natural beauty and wellness', 4, false),
    ('H105', 'Non-medicine stock', 'Devices, supplies, equipment, and general merchandise', 5, false)
) AS v(code, name, description, sort_order, requires_dosage_form)
WHERE NOT EXISTS (SELECT 1 FROM public.product_classes pc WHERE pc.code = v.code);

INSERT INTO public.product_families (product_class_id, code, name, sort_order, is_active)
SELECT c.id, x.fcode, x.fname, x.ord, true
FROM public.product_classes c
INNER JOIN (
  VALUES
    ('H101', '01', 'Allopathic', 1),
    ('H101', '02', 'Ayurvedic', 2),
    ('H101', '03', 'Unani', 3),
    ('H101', '04', 'Herbal', 4),
    ('H101', '05', 'Homeopathic', 5),
    ('H102', '01', 'Anti-infective', 1),
    ('H102', '02', 'Nutritional', 2),
    ('H102', '03', 'Anti-inflammatory', 3),
    ('H103', '01', 'Skincare', 1),
    ('H103', '02', 'Haircare', 2),
    ('H103', '03', 'Personal care', 3),
    ('H103', '04', 'Fragrance & perfume', 4),
    ('H103', '05', 'Makeup', 5),
    ('H104', '01', 'Natural care & wellness', 1),
    ('H105', '01', 'Miscellaneous', 1),
    ('H105', '02', 'Equipment', 2),
    ('H105', '03', 'Device', 3),
    ('H105', '04', 'Instrument', 4),
    ('H105', '05', 'Supply', 5),
    ('H105', '06', 'Other', 6)
) AS x(class_code, fcode, fname, ord) ON c.code = x.class_code
WHERE NOT EXISTS (
  SELECT 1 FROM public.product_families f
  WHERE f.product_class_id = c.id AND f.code = x.fcode
);

-- Segments: veterinary anti-infective sub-types
INSERT INTO public.product_segments (product_family_id, code, name, sort_order, is_active)
SELECT f.id, s.scode, s.sname, s.ord, true
FROM public.product_families f
JOIN public.product_classes c ON c.id = f.product_class_id
INNER JOIN (
  VALUES
    ('H102', '01', '01', 'Anti-infective', 1),
    ('H102', '01', '02', 'Nutritional', 2)
) AS s(class_code, fam_code, scode, sname, ord) ON c.code = s.class_code AND f.code = s.fam_code
WHERE NOT EXISTS (
  SELECT 1 FROM public.product_segments ps
  WHERE ps.product_family_id = f.id AND ps.code = s.scode
);

-- Segments: beauty — Men / Women under families 01–04 (not makeup)
INSERT INTO public.product_segments (product_family_id, code, name, sort_order, is_active)
SELECT f.id, s.scode, s.sname, s.ord, true
FROM public.product_families f
JOIN public.product_classes c ON c.id = f.product_class_id
INNER JOIN (
  VALUES
    ('H103', '01', '01', 'Men', 1),
    ('H103', '01', '02', 'Women', 2),
    ('H103', '02', '01', 'Men', 1),
    ('H103', '02', '02', 'Women', 2),
    ('H103', '03', '01', 'Men', 1),
    ('H103', '03', '02', 'Women', 2),
    ('H103', '04', '01', 'Men', 1),
    ('H103', '04', '02', 'Women', 2)
) AS s(class_code, fam_code, scode, sname, ord) ON c.code = s.class_code AND f.code = s.fam_code
WHERE NOT EXISTS (
  SELECT 1 FROM public.product_segments ps
  WHERE ps.product_family_id = f.id AND ps.code = s.scode
);
