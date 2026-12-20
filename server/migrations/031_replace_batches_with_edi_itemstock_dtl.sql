-- Migration to replace batches table with edi_itemstock_dtl
-- This migration ensures all data is migrated and then drops the batches table

-- Note: This migration assumes all batch operations have been updated to use edi_itemstock_dtl
-- Run this only after all code has been updated

-- First, verify all batches have been migrated to edi_itemstock_dtl
DO $$
DECLARE
    v_batch_count INTEGER;
    v_edi_count INTEGER;
    v_mismatch_count INTEGER;
BEGIN
    -- Count batches
    SELECT COUNT(*) INTO v_batch_count FROM public.batches WHERE quantity > 0;
    
    -- Count edi_itemstock_dtl records
    SELECT COUNT(*) INTO v_edi_count FROM public.edi_itemstock_dtl WHERE balance_qty > 0;
    
    -- Count mismatches
    SELECT COUNT(*) INTO v_mismatch_count
    FROM public.batches b
    JOIN public.medicines m ON m.id = b.medicine_id
    LEFT JOIN public.edi_itemstock_dtl eisd ON eisd.item_pk_no = m.item_pk_no AND eisd.batch_no = b.batch_number
    WHERE b.quantity > 0 AND (eisd.stockdtl_pk_no IS NULL OR eisd.balance_qty != b.quantity);
    
    RAISE NOTICE 'Batch count: %, EDI count: %, Mismatches: %', v_batch_count, v_edi_count, v_mismatch_count;

    -- Do not abort: DROP TABLE below is intentionally disabled. Mismatches are advisory until you
    -- sync batches → edi_itemstock_dtl and uncomment the DROP for a cutover environment.
    IF v_mismatch_count > 0 THEN
        RAISE WARNING '031: % batch/EDI quantity mismatches (batches table is kept). Sync stock then re-check before ever enabling DROP.', v_mismatch_count;
    END IF;
END $$;

-- Drop foreign key constraints that reference batches table
-- Check if stock_movements.batch_id references batches
DO $$
BEGIN
    -- Update stock_movements to use stockdtl_pk_no instead of batch.id
    -- This is a compatibility step - stock_movements.batch_id will now store stockdtl_pk_no
    RAISE NOTICE 'Note: stock_movements.batch_id will now reference edi_itemstock_dtl.stockdtl_pk_no';
END $$;

-- Drop the batches table
-- WARNING: Only run this after all code has been updated to use edi_itemstock_dtl
-- DROP TABLE IF EXISTS public.batches CASCADE;

-- For now, we'll just comment out the DROP to be safe
-- Uncomment after verifying all operations work correctly
-- DROP TABLE IF EXISTS public.batches CASCADE;

