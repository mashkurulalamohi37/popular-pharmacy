-- Add legacy medicine columns if they don't exist
-- This migration adds columns from the legacy sgl_serviceitem table structure
-- Only adds columns that don't already exist

-- Create sequence for item_pk_no if it doesn't exist
CREATE SEQUENCE IF NOT EXISTS sgl_serviceitem_item_pk_no_seq;

-- Add item_pk_no if it doesn't exist (as additional column, not replacing UUID id)
DO $$ 
DECLARE
  max_pk BIGINT;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'medicines' 
    AND column_name = 'item_pk_no'
  ) THEN
    ALTER TABLE public.medicines ADD COLUMN item_pk_no BIGINT;
    -- Populate existing rows with sequence values
    UPDATE public.medicines SET item_pk_no = nextval('sgl_serviceitem_item_pk_no_seq'::regclass) WHERE item_pk_no IS NULL;
    -- Set default for future inserts
    ALTER TABLE public.medicines ALTER COLUMN item_pk_no SET DEFAULT nextval('sgl_serviceitem_item_pk_no_seq'::regclass);
    -- Make it NOT NULL after populating
    ALTER TABLE public.medicines ALTER COLUMN item_pk_no SET NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_medicines_item_pk_no ON public.medicines(item_pk_no);
    -- Set sequence to max value + 1
    SELECT COALESCE(MAX(item_pk_no), 0) INTO max_pk FROM public.medicines;
    PERFORM setval('sgl_serviceitem_item_pk_no_seq', max_pk + 1, false);
  END IF;
END $$;

-- Add item_uid if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'medicines' 
    AND column_name = 'item_uid'
  ) THEN
    ALTER TABLE public.medicines ADD COLUMN item_uid VARCHAR(50);
    CREATE INDEX IF NOT EXISTS idx_medicines_item_uid ON public.medicines(item_uid);
  END IF;
END $$;

-- Add generic_barcode if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'medicines' 
    AND column_name = 'generic_barcode'
  ) THEN
    ALTER TABLE public.medicines ADD COLUMN generic_barcode VARCHAR(200);
    CREATE INDEX IF NOT EXISTS idx_medicines_generic_barcode ON public.medicines(generic_barcode);
  END IF;
END $$;

-- Add foreign_ind if it doesn't exist (integer version, separate from foreign_flag boolean)
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'medicines' 
    AND column_name = 'foreign_ind'
  ) THEN
    ALTER TABLE public.medicines ADD COLUMN foreign_ind INTEGER DEFAULT 0;
    -- Sync with existing foreign_flag if it exists
    IF EXISTS (
      SELECT 1 FROM information_schema.columns 
      WHERE table_schema = 'public' 
      AND table_name = 'medicines' 
      AND column_name = 'foreign_flag'
    ) THEN
      UPDATE public.medicines SET foreign_ind = CASE WHEN foreign_flag = true THEN 1 ELSE 0 END 
      WHERE foreign_ind IS NULL AND foreign_flag IS NOT NULL;
    END IF;
  END IF;
END $$;

-- Add single_ind if it doesn't exist (integer version, separate from single_flag boolean)
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'medicines' 
    AND column_name = 'single_ind'
  ) THEN
    ALTER TABLE public.medicines ADD COLUMN single_ind INTEGER DEFAULT 0;
    -- Sync with existing single_flag if it exists
    IF EXISTS (
      SELECT 1 FROM information_schema.columns 
      WHERE table_schema = 'public' 
      AND table_name = 'medicines' 
      AND column_name = 'single_flag'
    ) THEN
      UPDATE public.medicines SET single_ind = CASE WHEN single_flag = true THEN 1 ELSE 0 END 
      WHERE single_ind IS NULL AND single_flag IS NOT NULL;
    END IF;
  END IF;
END $$;

-- Add demand_ind if it doesn't exist (integer version, separate from demand_flag boolean)
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'medicines' 
    AND column_name = 'demand_ind'
  ) THEN
    ALTER TABLE public.medicines ADD COLUMN demand_ind INTEGER DEFAULT 1;
    -- Sync with existing demand_flag if it exists
    IF EXISTS (
      SELECT 1 FROM information_schema.columns 
      WHERE table_schema = 'public' 
      AND table_name = 'medicines' 
      AND column_name = 'demand_flag'
    ) THEN
      UPDATE public.medicines SET demand_ind = CASE WHEN demand_flag = true THEN 1 ELSE 0 END 
      WHERE demand_ind IS NULL AND demand_flag IS NOT NULL;
    END IF;
  END IF;
END $$;

-- Add expirable_ind if it doesn't exist (integer version, separate from expirable boolean)
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'medicines' 
    AND column_name = 'expirable_ind'
  ) THEN
    ALTER TABLE public.medicines ADD COLUMN expirable_ind INTEGER DEFAULT 1;
    -- Sync with existing expirable if it exists
    IF EXISTS (
      SELECT 1 FROM information_schema.columns 
      WHERE table_schema = 'public' 
      AND table_name = 'medicines' 
      AND column_name = 'expirable'
    ) THEN
      UPDATE public.medicines SET expirable_ind = CASE WHEN expirable = true THEN 1 ELSE 0 END 
      WHERE expirable_ind IS NULL AND expirable IS NOT NULL;
    END IF;
  END IF;
END $$;

-- Note: The following columns already exist or have equivalents:
-- item_pk_no -> ADDED above (as additional column alongside UUID id primary key)
-- item_code -> EXISTS (from migration 012)
-- item_name -> name (TEXT) - EXISTS
-- dosage_form -> EXISTS (renamed from pack_type in migration 014)
-- department -> EXISTS (from migration 012)
-- uom_name -> EXISTS (from migration 012)
-- generic -> EXISTS (from migration 012)
-- unit_price -> EXISTS (from migration 012)
-- re_order_qty -> EXISTS (from migration 012)
-- supplier_pk_no -> supplier_id (UUID) - EXISTS (from migration 012)
-- manufacturer -> EXISTS (from original table)
-- foreign_ind -> foreign_flag (BOOLEAN) - EXISTS (from migration 012)
-- single_ind -> single_flag (BOOLEAN) - EXISTS (from migration 012)
-- demand_ind -> demand_flag (BOOLEAN) - EXISTS (from migration 012)
-- expirable_ind -> expirable (BOOLEAN) - EXISTS (from migration 012)

