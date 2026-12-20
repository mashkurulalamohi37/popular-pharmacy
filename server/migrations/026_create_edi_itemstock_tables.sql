-- Replace 004 compatibility views with real tables.
-- DROP VIEW IF EXISTS still errors when the name is a table ("is not a view"). Try DROP VIEW and ignore.
DO $$
BEGIN
  BEGIN
    EXECUTE 'DROP VIEW public.edi_itemstock CASCADE';
  EXCEPTION
    WHEN undefined_table THEN NULL;
    WHEN SQLSTATE '42809' THEN NULL;
  END;
  BEGIN
    EXECUTE 'DROP VIEW public.edi_itemstock_dtl CASCADE';
  EXCEPTION
    WHEN undefined_table THEN NULL;
    WHEN SQLSTATE '42809' THEN NULL;
  END;
END $$;

-- Create sequences for edi_itemstock tables
CREATE SEQUENCE IF NOT EXISTS edm_itemstock_stock_pk_no_seq;
CREATE SEQUENCE IF NOT EXISTS edm_itemstock_dtl_stockdtl_pk_no_seq;

-- Create edi_itemstock table (item-level stock tracking)
CREATE TABLE IF NOT EXISTS public.edi_itemstock (
	stock_pk_no BIGINT NOT NULL DEFAULT nextval('edm_itemstock_stock_pk_no_seq'::regclass),
	stock_uid VARCHAR(50) NULL,
	item_barcode VARCHAR(200) NULL,
	item_pk_no BIGINT NOT NULL,
	item_name VARCHAR(200) NOT NULL,
	item_rate FLOAT8 NOT NULL DEFAULT 0,
	opening_date DATE NULL,
	opening_qty FLOAT8 NOT NULL DEFAULT 0,
	recieve_qty FLOAT8 NOT NULL DEFAULT 0,
	issue_qty FLOAT8 NOT NULL DEFAULT 0,
	recieve_return_qty FLOAT8 NOT NULL DEFAULT 0,
	issue_return_qty FLOAT8 NOT NULL DEFAULT 0,
	damage_qty FLOAT8 NOT NULL DEFAULT 0,
	write_on_qty FLOAT8 NOT NULL DEFAULT 0,
	write_off_qty FLOAT8 NOT NULL DEFAULT 0,
	transfer_in_qty FLOAT8 NOT NULL DEFAULT 0,
	transfer_out_qty FLOAT8 NOT NULL DEFAULT 0,
	balance_qty FLOAT8 NOT NULL DEFAULT 0,
	status INTEGER NULL,
	au_entry_by INTEGER NOT NULL,
	au_entry_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
	au_update_by INTEGER NULL,
	au_update_at TIMESTAMP NULL,
	au_sync_at TIMESTAMP NULL,
	su_pk_no BIGINT NULL,
	item_category VARCHAR(50) NULL,
	demand_item_rate FLOAT8 NULL,
	manual_issue_qty FLOAT8 NULL,
	CONSTRAINT balance_qty_check CHECK (balance_qty >= 0::double precision),
	CONSTRAINT edi_itemstock_item_pk_no_un UNIQUE (item_pk_no, su_pk_no),
	CONSTRAINT edi_itemstock_uid_un UNIQUE (stock_uid),
	CONSTRAINT edm_itemstock_pkey PRIMARY KEY (stock_pk_no)
);

-- Create edi_itemstock_dtl table (batch-level stock tracking)
CREATE TABLE IF NOT EXISTS public.edi_itemstock_dtl (
	stockdtl_pk_no BIGINT NOT NULL DEFAULT nextval('edm_itemstock_dtl_stockdtl_pk_no_seq'::regclass),
	stock_pk_no BIGINT NULL,
	stockdtl_uid VARCHAR(50) NULL,
	item_barcode VARCHAR(200) NULL,
	item_pk_no BIGINT NOT NULL,
	item_name VARCHAR(200) NOT NULL,
	batch_no VARCHAR(100) NULL,
	expiry_date DATE NULL,
	manufacturing_date DATE NULL,
	item_rate FLOAT8 NOT NULL DEFAULT 0,
	opening_date DATE NULL,
	opening_qty FLOAT8 NOT NULL DEFAULT 0,
	recieve_qty FLOAT8 NOT NULL DEFAULT 0,
	issue_qty FLOAT8 NOT NULL DEFAULT 0,
	recieve_return_qty FLOAT8 NOT NULL DEFAULT 0,
	issue_return_qty FLOAT8 NOT NULL DEFAULT 0,
	damage_qty FLOAT8 NOT NULL DEFAULT 0,
	write_on_qty FLOAT8 NOT NULL DEFAULT 0,
	write_off_qty FLOAT8 NOT NULL DEFAULT 0,
	transfer_in_qty FLOAT8 NOT NULL DEFAULT 0,
	transfer_out_qty FLOAT8 NOT NULL DEFAULT 0,
	balance_qty FLOAT8 NOT NULL DEFAULT 0,
	status INTEGER NULL,
	au_entry_by INTEGER NOT NULL,
	au_entry_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
	au_update_by INTEGER NULL,
	au_update_at TIMESTAMP NULL,
	su_pk_no BIGINT NULL,
	item_category VARCHAR(50) NULL,
	master_barcode VARCHAR(200) NULL,
	manual_issue_qty FLOAT8 NULL,
	CONSTRAINT balance_qty_check CHECK (balance_qty >= 0::double precision),
	CONSTRAINT edi_itemstock_item_batchdtl_un UNIQUE (item_pk_no, batch_no, su_pk_no),
	CONSTRAINT edm_itemstock_dtl_pkey PRIMARY KEY (stockdtl_pk_no),
	CONSTRAINT edm_itemstock_dtl_fk FOREIGN KEY (stock_pk_no) REFERENCES public.edi_itemstock(stock_pk_no) ON DELETE CASCADE
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_edi_itemstock_item_pk_no ON public.edi_itemstock(item_pk_no);
CREATE INDEX IF NOT EXISTS idx_edi_itemstock_su_pk_no ON public.edi_itemstock(su_pk_no);
CREATE INDEX IF NOT EXISTS idx_edi_itemstock_item_barcode ON public.edi_itemstock(item_barcode);
CREATE INDEX IF NOT EXISTS idx_edi_itemstock_dtl_item_pk_no ON public.edi_itemstock_dtl(item_pk_no);
CREATE INDEX IF NOT EXISTS idx_edi_itemstock_dtl_batch_no ON public.edi_itemstock_dtl(batch_no);
CREATE INDEX IF NOT EXISTS idx_edi_itemstock_dtl_stock_pk_no ON public.edi_itemstock_dtl(stock_pk_no);
CREATE INDEX IF NOT EXISTS idx_edi_itemstock_dtl_su_pk_no ON public.edi_itemstock_dtl(su_pk_no);

-- Function to update item stock balance from batch stock details
CREATE OR REPLACE FUNCTION update_item_stock_balance()
RETURNS TRIGGER AS $$
DECLARE
    v_stock_pk_no BIGINT;
    v_total_balance FLOAT8;
    v_item_rate FLOAT8;
BEGIN
    -- Get or create stock_pk_no for this item
    SELECT stock_pk_no INTO v_stock_pk_no
    FROM public.edi_itemstock
    WHERE item_pk_no = NEW.item_pk_no AND (su_pk_no = NEW.su_pk_no OR (su_pk_no IS NULL AND NEW.su_pk_no IS NULL));
    
    -- If stock record doesn't exist, create it
    IF v_stock_pk_no IS NULL THEN
        INSERT INTO public.edi_itemstock (
            stock_uid, item_barcode, item_pk_no, item_name, item_rate, 
            su_pk_no, item_category, balance_qty, au_entry_by, au_entry_at
        )
        SELECT 
            'STK-' || NEW.item_pk_no || '-' || COALESCE(NEW.su_pk_no::text, '0'),
            NEW.item_barcode,
            NEW.item_pk_no,
            NEW.item_name,
            NEW.item_rate,
            NEW.su_pk_no,
            NEW.item_category,
            0,
            1,
            CURRENT_TIMESTAMP
        RETURNING stock_pk_no INTO v_stock_pk_no;
    END IF;
    
    -- Update stock_pk_no in detail record
    NEW.stock_pk_no := v_stock_pk_no;
    
    -- Calculate total balance for this item from all batches
    SELECT COALESCE(SUM(balance_qty), 0), COALESCE(AVG(item_rate), 0)
    INTO v_total_balance, v_item_rate
    FROM public.edi_itemstock_dtl
    WHERE item_pk_no = NEW.item_pk_no 
    AND (su_pk_no = NEW.su_pk_no OR (su_pk_no IS NULL AND NEW.su_pk_no IS NULL));
    
    -- Update item stock balance
    UPDATE public.edi_itemstock
    SET 
        balance_qty = v_total_balance,
        item_rate = v_item_rate,
        au_update_at = CURRENT_TIMESTAMP
    WHERE stock_pk_no = v_stock_pk_no;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update item stock when batch stock changes
DROP TRIGGER IF EXISTS trigger_update_item_stock_balance ON public.edi_itemstock_dtl;
CREATE TRIGGER trigger_update_item_stock_balance
    AFTER INSERT OR UPDATE OR DELETE ON public.edi_itemstock_dtl
    FOR EACH ROW
    EXECUTE FUNCTION update_item_stock_balance();

-- Function to handle DELETE operations
CREATE OR REPLACE FUNCTION update_item_stock_balance_on_delete()
RETURNS TRIGGER AS $$
DECLARE
    v_total_balance FLOAT8;
    v_item_rate FLOAT8;
BEGIN
    -- Recalculate total balance for this item from remaining batches
    SELECT COALESCE(SUM(balance_qty), 0), COALESCE(AVG(item_rate), 0)
    INTO v_total_balance, v_item_rate
    FROM public.edi_itemstock_dtl
    WHERE item_pk_no = OLD.item_pk_no 
    AND (su_pk_no = OLD.su_pk_no OR (su_pk_no IS NULL AND OLD.su_pk_no IS NULL));
    
    -- Update item stock balance
    UPDATE public.edi_itemstock
    SET 
        balance_qty = v_total_balance,
        item_rate = v_item_rate,
        au_update_at = CURRENT_TIMESTAMP
    WHERE item_pk_no = OLD.item_pk_no 
    AND (su_pk_no = OLD.su_pk_no OR (su_pk_no IS NULL AND OLD.su_pk_no IS NULL));
    
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

-- Trigger for DELETE operations
DROP TRIGGER IF EXISTS trigger_update_item_stock_balance_delete ON public.edi_itemstock_dtl;
CREATE TRIGGER trigger_update_item_stock_balance_delete
    AFTER DELETE ON public.edi_itemstock_dtl
    FOR EACH ROW
    EXECUTE FUNCTION update_item_stock_balance_on_delete();

