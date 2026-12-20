-- Migration: Create dosage_forms table for managing medicine dosage forms
-- This table stores all available dosage forms (Tab, Cap, Inj, etc.)

CREATE TABLE IF NOT EXISTS public.dosage_forms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL UNIQUE,
  code VARCHAR(10) NULL, -- Optional code (e.g., "01" for Tab)
  description TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  status INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by UUID NULL,
  updated_by UUID NULL
);

-- Create index for faster lookups
CREATE INDEX IF NOT EXISTS idx_dosage_forms_name ON public.dosage_forms(name);
CREATE INDEX IF NOT EXISTS idx_dosage_forms_is_active ON public.dosage_forms(is_active);
CREATE INDEX IF NOT EXISTS idx_dosage_forms_status ON public.dosage_forms(status);

-- Insert default dosage forms if they don't exist
INSERT INTO public.dosage_forms (name, code, description, is_active, status)
VALUES
  ('Tab', '01', 'Tablet', true, 1),
  ('Cap', '02', 'Capsule', true, 1),
  ('Inj', '03', 'Injection', true, 1),
  ('Syr', '04', 'Syrup', true, 1),
  ('Drops', '05', 'Drops', true, 1),
  ('Oint', '06', 'Ointment', true, 1),
  ('Cream', '07', 'Cream', true, 1),
  ('Gel', '08', 'Gel', true, 1),
  ('Lotion', '09', 'Lotion', true, 1),
  ('Powder', '10', 'Powder', true, 1),
  ('Other', '99', 'Other', true, 1)
ON CONFLICT (name) DO NOTHING;

COMMENT ON TABLE public.dosage_forms IS 'Stores all available medicine dosage forms';
COMMENT ON COLUMN public.dosage_forms.code IS 'Optional code for barcode generation (e.g., "01" for Tab)';

