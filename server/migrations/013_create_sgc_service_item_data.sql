-- Create sgc_service_item_data table for medicine/item master data
CREATE TABLE IF NOT EXISTS public.sgc_service_item_data (
  item_pk_no BIGSERIAL PRIMARY KEY,
  item_uid VARCHAR(50) UNIQUE,
  item_code VARCHAR(100) UNIQUE,
  item_name VARCHAR(500) NOT NULL,
  pack_type VARCHAR(50),
  department VARCHAR(100),
  uom_name VARCHAR(50),
  generic VARCHAR(500),
  unit_price DECIMAL(10,2) DEFAULT 0,
  re_order_qty INTEGER DEFAULT 0,
  supplier_pk_no BIGINT,
  manufacturer VARCHAR(200),
  foreign_flag INTEGER DEFAULT 0,
  single_flag INTEGER DEFAULT 0,
  demand_flag INTEGER DEFAULT 1,
  edsims_flag INTEGER DEFAULT 1,
  expirable INTEGER DEFAULT 1,
  exclude_in_adjustment INTEGER DEFAULT 0,
  approved INTEGER DEFAULT 0,
  active_stat INTEGER DEFAULT 1,
  barcode VARCHAR(100),
  generic_name VARCHAR(500),
  category VARCHAR(100),
  unit VARCHAR(50) DEFAULT 'tablet',
  schedule_type VARCHAR(10),
  requires_prescription INTEGER DEFAULT 0,
  reorder_level INTEGER DEFAULT 50,
  
  -- Audit fields
  status INTEGER DEFAULT 1,
  au_entry_by INTEGER,
  au_entry_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  au_entry_session VARCHAR(200),
  au_entry_hospital_pk_no BIGINT,
  au_update_by INTEGER,
  au_update_at TIMESTAMP,
  au_update_session VARCHAR(200),
  au_update_hospital_pk_no BIGINT,
  au_sync_hospital_pk_no BIGINT,
  au_sync_at TIMESTAMP,
  
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create indexes (table may already exist with dosage_form instead of pack_type — e.g. re-run after 014)
CREATE INDEX IF NOT EXISTS idx_sgc_service_item_data_item_code ON public.sgc_service_item_data(item_code);
CREATE INDEX IF NOT EXISTS idx_sgc_service_item_data_item_uid ON public.sgc_service_item_data(item_uid);
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sgc_service_item_data' AND column_name = 'pack_type'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_sgc_service_item_data_pack_type ON public.sgc_service_item_data(pack_type);
  ELSIF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sgc_service_item_data' AND column_name = 'dosage_form'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_sgc_service_item_data_dosage_form ON public.sgc_service_item_data(dosage_form);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_sgc_service_item_data_approved ON public.sgc_service_item_data(approved);
CREATE INDEX IF NOT EXISTS idx_sgc_service_item_data_active_stat ON public.sgc_service_item_data(active_stat);

-- Add UUID reference column for backward compatibility (to link with existing medicines table if needed)
ALTER TABLE public.sgc_service_item_data ADD COLUMN IF NOT EXISTS medicine_id_uuid UUID;
