-- Migration: Sync batch numbers from edi_itemstock_dtl to batches table
-- This ensures that if the batches table is still being used anywhere, it has the correct batch numbers

-- Update batches table with correct batch numbers from edi_itemstock_dtl
-- Match by medicine_id and location_id
UPDATE public.batches b
SET batch_number = eisd.batch_no
FROM public.edi_itemstock_dtl eisd
JOIN public.medicines m ON m.item_pk_no = eisd.item_pk_no
WHERE b.medicine_id = m.id
  AND (b.location_id::text = COALESCE(eisd.su_pk_no::text, '') OR (b.location_id IS NULL AND eisd.su_pk_no IS NULL))
  AND eisd.status = 1
  AND b.batch_number != eisd.batch_no
  AND eisd.batch_no ~ '^B[0-9]{8}[0-9]{4}$'; -- Only update with correct format

-- For batches that don't have a match in edi_itemstock_dtl, 
-- generate new batch numbers based on expiry_date using a function
DO $$
DECLARE
    batch_rec RECORD;
    seq_num INTEGER := 1000000;
    new_batch_no TEXT;
BEGIN
    FOR batch_rec IN 
        SELECT b.id, b.expiry_date, b.created_at
        FROM public.batches b
        WHERE b.batch_number !~ '^B[0-9]{8}[0-9]{4}$'
          AND b.expiry_date IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM public.edi_itemstock_dtl eisd
            JOIN public.medicines m ON m.item_pk_no = eisd.item_pk_no
            WHERE b.medicine_id = m.id
              AND (b.location_id::text = COALESCE(eisd.su_pk_no::text, '') OR (b.location_id IS NULL AND eisd.su_pk_no IS NULL))
              AND eisd.status = 1
          )
        ORDER BY b.created_at
    LOOP
        seq_num := seq_num + 1;
        new_batch_no := 'B' || LPAD(seq_num::text, 8, '0') || TO_CHAR(batch_rec.expiry_date, 'MMYY');
        
        UPDATE public.batches
        SET batch_number = new_batch_no
        WHERE id = batch_rec.id;
    END LOOP;
END $$;

-- Log the update
DO $$
DECLARE
    updated_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO updated_count
    FROM public.batches
    WHERE batch_number ~ '^B[0-9]{8}[0-9]{4}$';
    
    RAISE NOTICE 'Updated batch numbers. Total batches with correct format: %', updated_count;
END $$;

