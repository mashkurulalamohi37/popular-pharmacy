-- Update existing batch numbers in edi_itemstock_dtl to correct format B########MMYY
-- This migration converts existing batch numbers to the standard format

DO $$
DECLARE
    rec RECORD;
    new_batch_no VARCHAR(100);
    sequence_num INTEGER := 1;
    expiry_suffix VARCHAR(4);
    month_str VARCHAR(2);
    year_str VARCHAR(2);
BEGIN
    -- First, get all unique expiry dates and generate batch numbers for them
    FOR rec IN 
        SELECT 
            eisd.stockdtl_pk_no,
            eisd.batch_no,
            eisd.expiry_date,
            eisd.item_pk_no
        FROM public.edi_itemstock_dtl eisd
        WHERE eisd.batch_no IS NOT NULL
        ORDER BY eisd.expiry_date, eisd.au_entry_at
    LOOP
        -- Skip if already in correct format
        IF rec.batch_no ~ '^B\d{8}\d{4}$' THEN
            CONTINUE;
        END IF;
        
        -- Generate expiry suffix from expiry_date
        IF rec.expiry_date IS NOT NULL THEN
            month_str := LPAD(EXTRACT(MONTH FROM rec.expiry_date)::TEXT, 2, '0');
            year_str := RIGHT(EXTRACT(YEAR FROM rec.expiry_date)::TEXT, 2);
            expiry_suffix := month_str || year_str;
        ELSE
            -- Use current date if expiry is null
            month_str := LPAD(EXTRACT(MONTH FROM CURRENT_DATE)::TEXT, 2, '0');
            year_str := RIGHT(EXTRACT(YEAR FROM CURRENT_DATE)::TEXT, 2);
            expiry_suffix := month_str || year_str;
        END IF;
        
        -- Find the next available sequence for this expiry
        SELECT COALESCE(MAX(CAST(SUBSTRING(batch_no FROM 2 FOR 8) AS INTEGER)), 0) + 1
        INTO sequence_num
        FROM public.edi_itemstock_dtl
        WHERE batch_no ~ ('^B\d{8}' || expiry_suffix || '$')
        AND (expiry_date = rec.expiry_date OR (expiry_date IS NULL AND rec.expiry_date IS NULL));
        
        -- Generate new batch number
        new_batch_no := 'B' || LPAD(sequence_num::TEXT, 8, '0') || expiry_suffix;
        
        -- Update the batch number
        UPDATE public.edi_itemstock_dtl
        SET batch_no = new_batch_no
        WHERE stockdtl_pk_no = rec.stockdtl_pk_no;
        
        RAISE NOTICE 'Updated batch % to %', rec.batch_no, new_batch_no;
    END LOOP;
END $$;

-- Verify all batch numbers are in correct format
DO $$
DECLARE
    invalid_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO invalid_count
    FROM public.edi_itemstock_dtl
    WHERE batch_no IS NOT NULL
    AND batch_no !~ '^B\d{8}\d{4}$';
    
    IF invalid_count > 0 THEN
        RAISE WARNING 'Found % batch numbers not in correct format B########MMYY', invalid_count;
    ELSE
        RAISE NOTICE 'All batch numbers are in correct format';
    END IF;
END $$;

