-- Drop sgc_service_item_data table
-- This table was a legacy compatibility table and is no longer needed
-- All data should be in the medicines table

-- Drop any views that depend on this table first
DROP VIEW IF EXISTS public.sgc_serviceitem CASCADE;

-- Drop indexes
DROP INDEX IF EXISTS public.idx_sgc_service_item_data_item_code;
DROP INDEX IF EXISTS public.idx_sgc_service_item_data_item_uid;
DROP INDEX IF EXISTS public.idx_sgc_service_item_data_dosage_form;
DROP INDEX IF EXISTS public.idx_sgc_service_item_data_approved;
DROP INDEX IF EXISTS public.idx_sgc_service_item_data_active_stat;

-- Drop the table
DROP TABLE IF EXISTS public.sgc_service_item_data CASCADE;

