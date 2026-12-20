-- Legacy Requisition Tables (edih_requisition_master and edih_requisition_details)
-- Drop existing tables if they exist (be careful in production)
-- DROP TABLE IF EXISTS public.edih_requisition_details;
-- DROP TABLE IF EXISTS public.edih_requisition_master;

-- Create edih_requisition_master table
CREATE TABLE IF NOT EXISTS public.edih_requisition_master (
	requisition_pk_no bigserial NOT NULL,
	au_entry_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	au_entry_by int4 NOT NULL DEFAULT 1,
	au_entry_hospital_pk_no int8 NOT NULL DEFAULT 1,
	au_entry_session varchar(200) NOT NULL DEFAULT '',
	au_sync_at timestamp NULL,
	au_sync_hospital_pk_no int8 NULL,
	au_update_at timestamp NULL,
	au_update_by int4 NULL,
	au_update_hospital_pk_no int8 NULL,
	au_update_session varchar(200) NULL,
	approved_at timestamp NULL,
	approved_by int8 NULL,
	approved_ind int4 NULL DEFAULT 0,
	category varchar NULL,
	department_pk_no int8 NULL,
	fiscal_year varchar(20) NULL,
	requisition_date timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	requisition_uid varchar(100) NOT NULL,
	status int4 NULL DEFAULT 1,
	store_pk_no int8 NULL,
	submit_at timestamp NULL,
	submit_by int8 NULL,
	submit_ind int4 NULL DEFAULT 0,
	requisition_status int4 NULL DEFAULT 0,
	notes text NULL,
	-- UUID references for joining with locations (stores) table
	requisition_from_store_uuid uuid NULL REFERENCES public.locations(id),
	requisition_to_store_uuid uuid NULL REFERENCES public.locations(id),
	CONSTRAINT edi_requisition_unit_pk PRIMARY KEY (requisition_pk_no),
	CONSTRAINT edi_requisition_unit_un UNIQUE (requisition_uid)
);

-- Create edih_requisition_details table
CREATE TABLE IF NOT EXISTS public.edih_requisition_details (
	requisitiondtl_pk_no bigserial NOT NULL,
	au_entry_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	au_entry_by int4 NOT NULL DEFAULT 1,
	au_entry_hospital_pk_no int8 NOT NULL DEFAULT 1,
	au_entry_session varchar(200) NOT NULL DEFAULT '',
	au_sync_at timestamp NULL,
	au_sync_hospital_pk_no int8 NULL,
	au_update_at timestamp NULL,
	au_update_by int4 NULL,
	au_update_hospital_pk_no int8 NULL,
	au_update_session varchar(200) NULL,
	item_barcode varchar(200) NULL,
	item_pk_no int8 NOT NULL,
	item_name varchar(200) NULL,
	quantity float8 NOT NULL DEFAULT 0,
	requisition_pk_no int8 NULL,
	status int4 NULL DEFAULT 1,
	pack_type varchar NULL,
	au varchar NULL,
	category varchar NULL,
	current_stock float8 NULL DEFAULT 0,
	-- UUID reference for joining with medicines table
	medicine_id_uuid uuid NULL REFERENCES public.medicines(id),
	CONSTRAINT requisitiondtl_pk_no_pk PRIMARY KEY (requisitiondtl_pk_no),
	CONSTRAINT edih_requisition_details_fk FOREIGN KEY (requisition_pk_no) REFERENCES public.edih_requisition_master(requisition_pk_no) ON DELETE CASCADE
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_edih_requisition_master_date ON public.edih_requisition_master(requisition_date);
CREATE INDEX IF NOT EXISTS idx_edih_requisition_master_store ON public.edih_requisition_master(store_pk_no);
CREATE INDEX IF NOT EXISTS idx_edih_requisition_master_status ON public.edih_requisition_master(requisition_status);
CREATE INDEX IF NOT EXISTS idx_edih_requisition_details_requisition ON public.edih_requisition_details(requisition_pk_no);
CREATE INDEX IF NOT EXISTS idx_edih_requisition_details_item ON public.edih_requisition_details(item_pk_no);
