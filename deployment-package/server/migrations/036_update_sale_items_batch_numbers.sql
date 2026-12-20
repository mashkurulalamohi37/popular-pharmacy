-- Migration: Update batch numbers in sale_items table to match batches table
-- This ensures historical sales records show correct batch numbers

-- Update sale_items batch_number from batches table
UPDATE public.sale_items si
SET batch_number = b.batch_number
FROM public.batches b
WHERE si.batch_id = b.id
  AND si.batch_number != b.batch_number
  AND b.batch_number ~ '^B[0-9]{8}[0-9]{4}$';

-- For sale_items that don't have a matching batch_id but have old batch_number format,
-- try to find matching batch by batch_number pattern and update
UPDATE public.sale_items si
SET batch_number = b.batch_number
FROM public.batches b
WHERE si.batch_id IS NULL
  AND si.batch_number IS NOT NULL
  AND si.batch_number !~ '^B[0-9]{8}[0-9]{4}$'
  AND EXISTS (
    SELECT 1 FROM public.sale_items si2
    JOIN public.batches b2 ON si2.batch_id = b2.id
    WHERE si2.medicine_id = si.medicine_id
      AND b2.batch_number ~ '^B[0-9]{8}[0-9]{4}$'
    LIMIT 1
  )
  AND b.batch_number ~ '^B[0-9]{8}[0-9]{4}$';

-- Log the update
DO $$
DECLARE
    updated_count INTEGER;
    total_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO total_count FROM public.sale_items WHERE batch_number IS NOT NULL;
    SELECT COUNT(*) INTO updated_count
    FROM public.sale_items
    WHERE batch_number ~ '^B[0-9]{8}[0-9]{4}$';
    
    RAISE NOTICE 'Sale items batch numbers. Total: %, With correct format: %', total_count, updated_count;
END $$;

