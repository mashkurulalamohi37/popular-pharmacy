-- Migration: Set default status = 1 for all tables and update existing data
-- This ensures all records have status = 1 by default and filters out status = 0 or NULL

-- ============================================
-- EDI Stock Tables (INTEGER status)
-- ============================================

-- Update edi_itemstock: First update existing NULL/0 values, then set default and NOT NULL
UPDATE public.edi_itemstock 
SET status = 1 
WHERE status IS NULL OR status = 0;

ALTER TABLE public.edi_itemstock 
  ALTER COLUMN status SET DEFAULT 1,
  ALTER COLUMN status SET NOT NULL;

-- Update edi_itemstock_dtl: First update existing NULL/0 values, then set default and NOT NULL
UPDATE public.edi_itemstock_dtl 
SET status = 1 
WHERE status IS NULL OR status = 0;

ALTER TABLE public.edi_itemstock_dtl 
  ALTER COLUMN status SET DEFAULT 1,
  ALTER COLUMN status SET NOT NULL;

-- ============================================
-- Other tables with INTEGER status (if any)
-- ============================================

-- Check and update any other tables with integer status columns
-- For now, we'll focus on the EDI stock tables as they are the primary ones

-- ============================================
-- Create indexes on status columns for better query performance
-- ============================================

CREATE INDEX IF NOT EXISTS idx_edi_itemstock_status ON public.edi_itemstock(status);
CREATE INDEX IF NOT EXISTS idx_edi_itemstock_dtl_status ON public.edi_itemstock_dtl(status);

-- ============================================
-- Update trigger functions to set status = 1 by default
-- ============================================

-- Update the trigger function that creates new stock records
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
    WHERE item_pk_no = NEW.item_pk_no 
    AND (su_pk_no = NEW.su_pk_no OR (su_pk_no IS NULL AND NEW.su_pk_no IS NULL))
    AND status = 1; -- Only consider active records
    
    -- If stock record doesn't exist, create it
    IF v_stock_pk_no IS NULL THEN
        INSERT INTO public.edi_itemstock (
            stock_uid, item_barcode, item_pk_no, item_name, item_rate, 
            su_pk_no, item_category, balance_qty, au_entry_by, au_entry_at, status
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
            CURRENT_TIMESTAMP,
            1 -- Default status = 1
        RETURNING stock_pk_no INTO v_stock_pk_no;
    END IF;
    
    -- Update stock_pk_no in detail record
    NEW.stock_pk_no := v_stock_pk_no;
    
    -- Ensure status is set
    IF NEW.status IS NULL THEN
        NEW.status := 1;
    END IF;
    
    -- Calculate total balance for this item from all active batches
    SELECT COALESCE(SUM(balance_qty), 0), COALESCE(AVG(item_rate), 0)
    INTO v_total_balance, v_item_rate
    FROM public.edi_itemstock_dtl
    WHERE item_pk_no = NEW.item_pk_no 
    AND (su_pk_no = NEW.su_pk_no OR (su_pk_no IS NULL AND NEW.su_pk_no IS NULL))
    AND status = 1; -- Only consider active records
    
    -- Update item stock balance
    UPDATE public.edi_itemstock
    SET 
        balance_qty = v_total_balance,
        item_rate = v_item_rate,
        au_update_at = CURRENT_TIMESTAMP
    WHERE stock_pk_no = v_stock_pk_no
    AND status = 1; -- Only update active records
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Update the delete trigger function
CREATE OR REPLACE FUNCTION update_item_stock_balance_on_delete()
RETURNS TRIGGER AS $$
DECLARE
    v_total_balance FLOAT8;
    v_item_rate FLOAT8;
BEGIN
    -- Recalculate total balance for this item from remaining active batches
    SELECT COALESCE(SUM(balance_qty), 0), COALESCE(AVG(item_rate), 0)
    INTO v_total_balance, v_item_rate
    FROM public.edi_itemstock_dtl
    WHERE item_pk_no = OLD.item_pk_no 
    AND (su_pk_no = OLD.su_pk_no OR (su_pk_no IS NULL AND OLD.su_pk_no IS NULL))
    AND status = 1; -- Only consider active records
    
    -- Update item stock balance
    UPDATE public.edi_itemstock
    SET 
        balance_qty = v_total_balance,
        item_rate = v_item_rate,
        au_update_at = CURRENT_TIMESTAMP
    WHERE item_pk_no = OLD.item_pk_no 
    AND (su_pk_no = OLD.su_pk_no OR (su_pk_no IS NULL AND OLD.su_pk_no IS NULL))
    AND status = 1; -- Only update active records
    
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

