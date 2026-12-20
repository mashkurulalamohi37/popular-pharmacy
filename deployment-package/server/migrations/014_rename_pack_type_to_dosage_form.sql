-- Rename pack_type to dosage_form across all tables (idempotent: safe if dosage_form already exists).

-- sgc_service_item_data
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'sgc_service_item_data'
      AND column_name = 'pack_type'
  )
  AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'sgc_service_item_data'
      AND column_name = 'dosage_form'
  ) THEN
    ALTER TABLE public.sgc_service_item_data RENAME COLUMN pack_type TO dosage_form;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'sgc_service_item_data'
      AND column_name = 'dosage_form'
  ) THEN
    DROP INDEX IF EXISTS idx_sgc_service_item_data_pack_type;
    CREATE INDEX IF NOT EXISTS idx_sgc_service_item_data_dosage_form ON public.sgc_service_item_data(dosage_form);
  END IF;
END $$;

-- medicines
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'medicines'
      AND column_name = 'pack_type'
  )
  AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'medicines'
      AND column_name = 'dosage_form'
  ) THEN
    ALTER TABLE public.medicines RENAME COLUMN pack_type TO dosage_form;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'medicines'
      AND column_name = 'dosage_form'
  ) THEN
    DROP INDEX IF EXISTS idx_medicines_pack_type;
    CREATE INDEX IF NOT EXISTS idx_medicines_dosage_form ON public.medicines(dosage_form);
  END IF;
END $$;

-- edih_requisition_details
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'edih_requisition_details'
      AND column_name = 'pack_type'
  )
  AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'edih_requisition_details'
      AND column_name = 'dosage_form'
  ) THEN
    ALTER TABLE public.edih_requisition_details RENAME COLUMN pack_type TO dosage_form;
  END IF;
END $$;

-- requisition_items
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'requisition_items'
      AND column_name = 'pack_type'
  )
  AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'requisition_items'
      AND column_name = 'dosage_form'
  ) THEN
    ALTER TABLE public.requisition_items RENAME COLUMN pack_type TO dosage_form;
  END IF;
END $$;

-- adjustment_items
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'adjustment_items'
      AND column_name = 'pack_type'
  )
  AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'adjustment_items'
      AND column_name = 'dosage_form'
  ) THEN
    ALTER TABLE public.adjustment_items RENAME COLUMN pack_type TO dosage_form;
  END IF;
END $$;
