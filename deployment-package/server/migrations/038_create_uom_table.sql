-- Migration: Create uom (Unit of Measure) table for managing measurement units
-- This table stores all available units of measure (Pcs, Box, Bottle, etc.)

CREATE TABLE IF NOT EXISTS public.uom (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL UNIQUE,
  abbreviation VARCHAR(20) NULL, -- Optional abbreviation (e.g., "Pcs" for Pieces)
  description TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  status INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by UUID NULL,
  updated_by UUID NULL
);

-- Create index for faster lookups
CREATE INDEX IF NOT EXISTS idx_uom_name ON public.uom(name);
CREATE INDEX IF NOT EXISTS idx_uom_is_active ON public.uom(is_active);
CREATE INDEX IF NOT EXISTS idx_uom_status ON public.uom(status);

-- Insert default UOM values if they don't exist
INSERT INTO public.uom (name, abbreviation, description, is_active, status)
VALUES
  ('Pcs', 'Pcs', 'Pieces', true, 1),
  ('Box', 'Box', 'Box', true, 1),
  ('Bottle', 'Btl', 'Bottle', true, 1),
  ('Strip', 'Stp', 'Strip', true, 1),
  ('Vial', 'Vial', 'Vial', true, 1),
  ('Amp', 'Amp', 'Ampoule', true, 1),
  ('Tube', 'Tube', 'Tube', true, 1),
  ('Sachet', 'Sch', 'Sachet', true, 1),
  ('Pack', 'Pck', 'Pack', true, 1),
  ('Nos', 'Nos', 'Numbers', true, 1),
  ('Other', 'Oth', 'Other', true, 1)
ON CONFLICT (name) DO NOTHING;

COMMENT ON TABLE public.uom IS 'Stores all available units of measure';
COMMENT ON COLUMN public.uom.abbreviation IS 'Optional abbreviation for display purposes';

