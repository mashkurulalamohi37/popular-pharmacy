-- Update existing batch stock to set opening_qty for batches that were created as opening stock
-- This migration identifies opening stock batches and sets opening_qty = balance_qty

-- For batches that exist and have balance but no transactions yet, set as opening stock
UPDATE public.edi_itemstock_dtl
SET 
  opening_qty = balance_qty,
  opening_date = CURRENT_DATE
WHERE opening_qty = 0 
AND recieve_qty = 0 
AND issue_qty = 0 
AND write_on_qty = 0 
AND write_off_qty = 0
AND balance_qty > 0;

-- Recalculate balance to ensure it's correct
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

-- Update item stock aggregates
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

