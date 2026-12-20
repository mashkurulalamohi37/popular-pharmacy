-- Migration 106: MedEx Master Catalog Table
CREATE TABLE IF NOT EXISTS public.medex_master_catalog (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    medex_id VARCHAR(64) UNIQUE,
    brand_name TEXT NOT NULL,
    generic_name TEXT,
    strength TEXT,
    dosage_form TEXT,
    manufacturer TEXT,
    unit_price NUMERIC(12, 2) DEFAULT 0.00,
    strip_price NUMERIC(12, 2) DEFAULT 0.00,
    trade_price NUMERIC(12, 2) DEFAULT 0.00,
    pack_size TEXT,
    category TEXT DEFAULT 'Allopathic',
    medex_url TEXT,
    image_url TEXT,
    item_code VARCHAR(64),
    is_verified BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_medex_brand_name ON public.medex_master_catalog (brand_name);
CREATE INDEX IF NOT EXISTS idx_medex_generic_name ON public.medex_master_catalog (generic_name);
CREATE INDEX IF NOT EXISTS idx_medex_manufacturer ON public.medex_master_catalog (manufacturer);
CREATE INDEX IF NOT EXISTS idx_medex_dosage_form ON public.medex_master_catalog (dosage_form);
CREATE INDEX IF NOT EXISTS idx_medex_item_code ON public.medex_master_catalog (item_code);
