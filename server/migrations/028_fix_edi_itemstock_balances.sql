-- Fix edi_itemstock balances and update batch numbers
-- This migration recalculates all balances from transaction history

-- First, update batch numbers in edi_itemstock_dtl to match batches table
UPDATE public.edi_itemstock_dtl eisd
SET batch_no = b.batch_number
FROM public.batches b
JOIN public.medicines m ON m.id = b.medicine_id
WHERE eisd.item_pk_no = m.item_pk_no
AND eisd.batch_no != b.batch_number
AND EXISTS (
  SELECT 1 FROM public.batches b2
  WHERE b2.medicine_id = b.medicine_id
  AND b2.batch_number = eisd.batch_no
);

-- Recalculate balance_qty for all batch details based on all quantity fields
UPDATE public.edi_itemstock_dtl
SET balance_qty = GREATEST(0,
  opening_qty + 
  recieve_qty - 
  issue_qty + 
  recieve_return_qty - 
  issue_return_qty - 
  damage_qty + 
  write_on_qty - 
  write_off_qty + 
  transfer_in_qty - 
  transfer_out_qty
);

-- Recalculate item stock balances and aggregate quantities
UPDATE public.edi_itemstock eis
SET 
  opening_qty = (
    SELECT COALESCE(SUM(opening_qty), 0)
    FROM public.edi_itemstock_dtl
    WHERE stock_pk_no = eis.stock_pk_no
  ),
  recieve_qty = (
    SELECT COALESCE(SUM(recieve_qty), 0)
    FROM public.edi_itemstock_dtl
    WHERE stock_pk_no = eis.stock_pk_no
  ),
  issue_qty = (
    SELECT COALESCE(SUM(issue_qty), 0)
    FROM public.edi_itemstock_dtl
    WHERE stock_pk_no = eis.stock_pk_no
  ),
  recieve_return_qty = (
    SELECT COALESCE(SUM(recieve_return_qty), 0)
    FROM public.edi_itemstock_dtl
    WHERE stock_pk_no = eis.stock_pk_no
  ),
  issue_return_qty = (
    SELECT COALESCE(SUM(issue_return_qty), 0)
    FROM public.edi_itemstock_dtl
    WHERE stock_pk_no = eis.stock_pk_no
  ),
  damage_qty = (
    SELECT COALESCE(SUM(damage_qty), 0)
    FROM public.edi_itemstock_dtl
    WHERE stock_pk_no = eis.stock_pk_no
  ),
  write_on_qty = (
    SELECT COALESCE(SUM(write_on_qty), 0)
    FROM public.edi_itemstock_dtl
    WHERE stock_pk_no = eis.stock_pk_no
  ),
  write_off_qty = (
    SELECT COALESCE(SUM(write_off_qty), 0)
    FROM public.edi_itemstock_dtl
    WHERE stock_pk_no = eis.stock_pk_no
  ),
  transfer_in_qty = (
    SELECT COALESCE(SUM(transfer_in_qty), 0)
    FROM public.edi_itemstock_dtl
    WHERE stock_pk_no = eis.stock_pk_no
  ),
  transfer_out_qty = (
    SELECT COALESCE(SUM(transfer_out_qty), 0)
    FROM public.edi_itemstock_dtl
    WHERE stock_pk_no = eis.stock_pk_no
  ),
  balance_qty = (
    SELECT COALESCE(SUM(balance_qty), 0)
    FROM public.edi_itemstock_dtl
    WHERE stock_pk_no = eis.stock_pk_no
  );

