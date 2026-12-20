-- Re-sync all existing batches to edi_itemstock tables
-- This will set opening_qty = quantity for existing batches

DO $$
DECLARE
    v_batch RECORD;
    v_count INTEGER := 0;
BEGIN
    -- Loop through all batches and sync them
    FOR v_batch IN 
        SELECT b.id, b.medicine_id, b.quantity, b.batch_number, b.expiry_date, b.cost_price, b.mrp, b.location_id
        FROM public.batches b
        WHERE b.quantity > 0
    LOOP
        BEGIN
            -- Get medicine info
            DECLARE
                v_medicine RECORD;
                v_item_pk_no BIGINT;
                v_stock_pk_no BIGINT;
                v_stockdtl_pk_no BIGINT;
                v_su_pk_no BIGINT := NULL;
            BEGIN
                -- Get medicine
                SELECT m.id, m.item_pk_no, m.name, m.barcode, m.category
                INTO v_medicine
                FROM public.medicines m
                WHERE m.id = v_batch.medicine_id;
                
                IF v_medicine.id IS NULL THEN
                    CONTINUE;
                END IF;
                
                -- Ensure item_pk_no exists
                v_item_pk_no := v_medicine.item_pk_no;
                IF v_item_pk_no IS NULL THEN
                    SELECT COALESCE(MAX(item_pk_no), 0) + 1 INTO v_item_pk_no FROM public.medicines;
                    UPDATE public.medicines SET item_pk_no = v_item_pk_no WHERE id = v_medicine.id;
                END IF;
                
                -- Get or create item stock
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
                        v_batch.cost_price,
                        v_su_pk_no,
                        v_medicine.category,
                        0,
                        1,
                        CURRENT_TIMESTAMP
                    )
                    RETURNING stock_pk_no INTO v_stock_pk_no;
                END IF;
                
                -- Check if batch detail exists
                SELECT stockdtl_pk_no INTO v_stockdtl_pk_no
                FROM public.edi_itemstock_dtl
                WHERE item_pk_no = v_item_pk_no 
                AND batch_no = v_batch.batch_number
                AND (su_pk_no = v_su_pk_no OR (su_pk_no IS NULL AND v_su_pk_no IS NULL));
                
                IF v_stockdtl_pk_no IS NULL THEN
                    -- Create new batch detail with opening_qty
                    INSERT INTO public.edi_itemstock_dtl (
                        stock_pk_no, stockdtl_uid, item_barcode, item_pk_no, item_name,
                        batch_no, expiry_date, item_rate, opening_qty, balance_qty,
                        su_pk_no, item_category, au_entry_by, au_entry_at, opening_date
                    )
                    VALUES (
                        v_stock_pk_no,
                        'DTL-' || v_item_pk_no || '-' || v_batch.batch_number || '-' || COALESCE(v_su_pk_no::text, '0'),
                        v_medicine.barcode,
                        v_item_pk_no,
                        v_medicine.name,
                        v_batch.batch_number,
                        v_batch.expiry_date,
                        v_batch.cost_price,
                        v_batch.quantity, -- Set as opening_qty
                        v_batch.quantity, -- Set as balance_qty
                        v_su_pk_no,
                        v_medicine.category,
                        1,
                        CURRENT_TIMESTAMP,
                        CURRENT_DATE
                    );
                ELSE
                    -- Update existing batch detail - set opening_qty if it's 0 and balance matches quantity
                    UPDATE public.edi_itemstock_dtl
                    SET 
                        opening_qty = CASE 
                            WHEN opening_qty = 0 AND balance_qty = v_batch.quantity THEN v_batch.quantity
                            ELSE opening_qty
                        END,
                        balance_qty = v_batch.quantity,
                        opening_date = COALESCE(opening_date, CURRENT_DATE)
                    WHERE stockdtl_pk_no = v_stockdtl_pk_no;
                END IF;
                
                -- Update item stock balance
                UPDATE public.edi_itemstock
                SET 
                    balance_qty = (
                        SELECT COALESCE(SUM(balance_qty), 0)
                        FROM public.edi_itemstock_dtl
                        WHERE stock_pk_no = v_stock_pk_no
                    ),
                    opening_qty = (
                        SELECT COALESCE(SUM(opening_qty), 0)
                        FROM public.edi_itemstock_dtl
                        WHERE stock_pk_no = v_stock_pk_no
                    ),
                    au_update_at = CURRENT_TIMESTAMP
                WHERE stock_pk_no = v_stock_pk_no;
                
                v_count := v_count + 1;
            END;
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'Error syncing batch %: %', v_batch.id, SQLERRM;
        END;
    END LOOP;
    
    RAISE NOTICE 'Re-synced % batches to edi_itemstock tables', v_count;
END $$;

