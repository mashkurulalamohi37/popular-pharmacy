-- Function to sync stock from batches table to edi_itemstock tables
-- This initializes the tables with existing batch data

CREATE OR REPLACE FUNCTION sync_stock_from_batch(
    p_batch_id UUID,
    p_movement_type TEXT,
    p_quantity FLOAT8,
    p_user_id INTEGER DEFAULT 1
)
RETURNS VOID AS $$
DECLARE
    v_medicine RECORD;
    v_stock_pk_no BIGINT;
    v_stockdtl_pk_no BIGINT;
    v_item_pk_no BIGINT;
    v_su_pk_no BIGINT;
    v_location_id UUID;
    v_existing_dtl RECORD;
BEGIN
    -- Get medicine and batch information
    SELECT 
        m.id as medicine_id,
        m.item_pk_no,
        m.name,
        m.barcode,
        m.category,
        b.location_id,
        b.batch_number,
        b.expiry_date,
        b.cost_price,
        b.quantity,
        b.mrp
    INTO v_medicine
    FROM public.batches b
    JOIN public.medicines m ON m.id = b.medicine_id
    WHERE b.id = p_batch_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Batch not found: %', p_batch_id;
    END IF;
    
    -- Get item_pk_no from medicine
    v_item_pk_no := v_medicine.item_pk_no;
    IF v_item_pk_no IS NULL THEN
        -- Generate item_pk_no if not exists
        SELECT COALESCE(MAX(item_pk_no), 0) + 1 INTO v_item_pk_no FROM public.medicines;
        UPDATE public.medicines SET item_pk_no = v_item_pk_no WHERE id = v_medicine.medicine_id;
    END IF;
    
    -- For now, su_pk_no is NULL (can be mapped to location_id later if needed)
    v_su_pk_no := NULL;
    v_location_id := v_medicine.location_id;
    
    -- Get or create item stock record
    SELECT stock_pk_no INTO v_stock_pk_no
    FROM public.edi_itemstock
    WHERE item_pk_no = v_item_pk_no 
    AND (su_pk_no = v_su_pk_no OR (su_pk_no IS NULL AND v_su_pk_no IS NULL));
    
    IF v_stock_pk_no IS NULL THEN
        INSERT INTO public.edi_itemstock (
            stock_uid, item_barcode, item_pk_no, item_name, item_rate,
            su_pk_no, item_category, balance_qty, au_entry_by, au_entry_at
        )
        VALUES (
            'STK-' || v_item_pk_no || '-' || COALESCE(v_su_pk_no::text, '0'),
            v_medicine.barcode,
            v_item_pk_no,
            v_medicine.name,
            v_medicine.cost_price,
            v_su_pk_no,
            v_medicine.category,
            0,
            p_user_id,
            CURRENT_TIMESTAMP
        )
        RETURNING stock_pk_no INTO v_stock_pk_no;
    END IF;
    
    -- Check if batch detail record exists
    SELECT stockdtl_pk_no INTO v_existing_dtl
    FROM public.edi_itemstock_dtl
    WHERE item_pk_no = v_item_pk_no 
    AND batch_no = v_medicine.batch_number
    AND (su_pk_no = v_su_pk_no OR (su_pk_no IS NULL AND v_su_pk_no IS NULL));
    
    IF v_existing_dtl.stockdtl_pk_no IS NULL THEN
        -- Create new batch detail record
        INSERT INTO public.edi_itemstock_dtl (
            stock_pk_no, stockdtl_uid, item_barcode, item_pk_no, item_name,
            batch_no, expiry_date, item_rate, balance_qty, su_pk_no,
            item_category, au_entry_by, au_entry_at
        )
        VALUES (
            v_stock_pk_no,
            'DTL-' || v_item_pk_no || '-' || v_medicine.batch_number || '-' || COALESCE(v_su_pk_no::text, '0'),
            v_medicine.barcode,
            v_item_pk_no,
            v_medicine.name,
            v_medicine.batch_number,
            v_medicine.expiry_date,
            v_medicine.cost_price,
            v_medicine.quantity,
            v_su_pk_no,
            v_medicine.category,
            p_user_id,
            CURRENT_TIMESTAMP
        )
        RETURNING stockdtl_pk_no INTO v_stockdtl_pk_no;
    ELSE
        v_stockdtl_pk_no := v_existing_dtl.stockdtl_pk_no;
        
        -- Update existing record based on movement type
        CASE p_movement_type
            WHEN 'opening_stock', 'receive', 'transfer_in' THEN
                UPDATE public.edi_itemstock_dtl
                SET 
                    recieve_qty = recieve_qty + p_quantity,
                    balance_qty = balance_qty + p_quantity,
                    au_update_by = p_user_id,
                    au_update_at = CURRENT_TIMESTAMP
                WHERE stockdtl_pk_no = v_stockdtl_pk_no;
            WHEN 'issue', 'transfer_out', 'damage_wastage' THEN
                UPDATE public.edi_itemstock_dtl
                SET 
                    issue_qty = issue_qty + p_quantity,
                    balance_qty = balance_qty - p_quantity,
                    au_update_by = p_user_id,
                    au_update_at = CURRENT_TIMESTAMP
                WHERE stockdtl_pk_no = v_stockdtl_pk_no;
            WHEN 'adjustment_positive' THEN
                UPDATE public.edi_itemstock_dtl
                SET 
                    write_on_qty = write_on_qty + p_quantity,
                    balance_qty = balance_qty + p_quantity,
                    au_update_by = p_user_id,
                    au_update_at = CURRENT_TIMESTAMP
                WHERE stockdtl_pk_no = v_stockdtl_pk_no;
            WHEN 'adjustment_negative' THEN
                UPDATE public.edi_itemstock_dtl
                SET 
                    write_off_qty = write_off_qty + p_quantity,
                    balance_qty = balance_qty - p_quantity,
                    au_update_by = p_user_id,
                    au_update_at = CURRENT_TIMESTAMP
                WHERE stockdtl_pk_no = v_stockdtl_pk_no;
        END CASE;
    END IF;
    
    -- Update item stock balance (trigger should handle this, but ensure it's updated)
    UPDATE public.edi_itemstock
    SET 
        balance_qty = (
            SELECT COALESCE(SUM(balance_qty), 0)
            FROM public.edi_itemstock_dtl
            WHERE stock_pk_no = v_stock_pk_no
        ),
        au_update_at = CURRENT_TIMESTAMP
    WHERE stock_pk_no = v_stock_pk_no;
END;
$$ LANGUAGE plpgsql;

-- Initialize existing batches data
DO $$
DECLARE
    v_batch RECORD;
    v_count INTEGER := 0;
BEGIN
    FOR v_batch IN 
        SELECT b.id, b.medicine_id, b.quantity, b.location_id
        FROM public.batches b
        WHERE b.quantity > 0
    LOOP
        BEGIN
            PERFORM sync_stock_from_batch(v_batch.id, 'opening_stock', v_batch.quantity, 1);
            v_count := v_count + 1;
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'Error syncing batch %: %', v_batch.id, SQLERRM;
        END;
    END LOOP;
    
    RAISE NOTICE 'Initialized % batches into edi_itemstock tables', v_count;
END $$;

