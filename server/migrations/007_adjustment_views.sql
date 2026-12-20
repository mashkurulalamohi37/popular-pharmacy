-- Adjustment views based on unified receive table structure
-- These views match the provided SQL structure

-- Master view for adjustments (and transfers)
CREATE OR REPLACE VIEW public.edi_stock_adjustment_master_vw AS
SELECT 
  row_number() OVER (ORDER BY r.chalan_no) AS sl,
  r.chalan_no AS vouchar_no,
  r.chalan_date AS vouchar_date,
  r.approved_ind,
  COALESCE(u.email, '') AS user_name,
  COALESCE(au.email, '') AS approve_by,
  r.receive_type,
  COALESCE(r.submit_ind, 0) AS submit_ind,
  COUNT(d.item_pk_no) AS no_of_item,
  COALESCE(SUM(d.item_qty * d.item_rate), 0) AS total_amt,
  COALESCE(l.name, '') AS su_name,
  r.su_pk_no
FROM public.edi_stock_receive r
JOIN public.edi_stock_receive_dtl d ON d.stockreceive_pk_no = r.stockreceive_pk_no
LEFT JOIN auth.users u ON u.id = r.submit_by
LEFT JOIN auth.users au ON au.id = r.approved_by
LEFT JOIN public.locations l ON l.id = r.su_pk_no
WHERE LOWER(r.receive_type) = ANY (ARRAY['adj', 'transfer'])
GROUP BY r.chalan_no, r.chalan_date, r.approved_ind, u.email, au.email, r.receive_type, COALESCE(r.submit_ind, 0), l.name, r.su_pk_no;

-- Detail view for adjustments (and transfers)
CREATE OR REPLACE VIEW public.edi_stock_adjustment_dtl_vw AS
SELECT 
  sr.stockreceive_dtl_pk_no,
  sr.stockreceive_pk_no,
  sr.item_barcode,
  CASE
    WHEN m.category IS NOT NULL THEN sr.batch_no
    ELSE NULL
  END AS item_batch_no,
  sr.batch_no,
  sr.expiry_date,
  sr.manufacturing_date,
  sr.item_pk_no,
  m.name AS item_name,
  sr.item_rate,
  sr.item_qty,
  sr.status,
  esr.chalan_no,
  esr.chalan_date,
  esr.recieve_date,
  esr.receive_type,
  esr.received_ind,
  esr.received_by,
  esr.received_date,
  esr.supplier_pk_no,
  esr.hospital_pk_no,
  esr.received_from_su_pk_no,
  COALESCE(esr.approved_ind, 0) AS approved_ind,
  esr.approved_by,
  esr.approved_date,
  sr.remarks,
  NULL::UUID AS itemtype_pk_no,
  NULL::TEXT AS item_type_name,
  l.name AS su_name,
  'Tab'::TEXT AS pack_type, -- Default pack type
  m.unit AS item_uom_name,
  CASE WHEN m.category IS NOT NULL THEN 1 ELSE 0 END AS expireable,
  COALESCE(sr.approve_ind, 0) AS approve_ind,
  sr.adj_reason,
  esr.submit_ind,
  sr.adj_type,
  COALESCE(b_st.quantity, 0) AS balance_qty,
  m.category AS item_category,
  COALESCE(u.email, '') AS user_name,
  u.id AS user_pk_no,
  esr.su_pk_no,
  COALESCE(au.email, '') AS approve_by,
  0 AS dispensary_flag, -- Default value
  l.name AS unit_name
FROM public.edi_stock_receive esr
JOIN public.edi_stock_receive_dtl sr ON esr.stockreceive_pk_no = sr.stockreceive_pk_no
JOIN public.medicines m ON sr.item_pk_no = m.id
LEFT JOIN public.locations l ON esr.su_pk_no = l.id
LEFT JOIN public.batches b_st ON b_st.batch_number = sr.batch_no AND b_st.medicine_id = sr.item_pk_no AND b_st.location_id = esr.su_pk_no
LEFT JOIN auth.users u ON u.id = esr.submit_by
LEFT JOIN auth.users au ON au.id = esr.approved_by
WHERE LOWER(esr.receive_type) = ANY (ARRAY['adj', 'transfer']);

-- Also create a view for opening stock in the same structure (for consistency)
CREATE OR REPLACE VIEW public.edi_stock_receive_master_vw AS
SELECT 
  row_number() OVER (ORDER BY r.chalan_no) AS sl,
  r.chalan_no AS vouchar_no,
  r.chalan_date AS vouchar_date,
  r.approved_ind,
  COALESCE(u.email, '') AS user_name,
  COALESCE(au.email, '') AS approve_by,
  r.receive_type,
  COALESCE(r.submit_ind, 0) AS submit_ind,
  COUNT(d.item_pk_no) AS no_of_item,
  COALESCE(SUM(d.item_qty * d.item_rate), 0) AS total_amt,
  COALESCE(l.name, '') AS su_name,
  r.su_pk_no
FROM public.edi_stock_receive r
JOIN public.edi_stock_receive_dtl d ON d.stockreceive_pk_no = r.stockreceive_pk_no
LEFT JOIN auth.users u ON u.id = r.submit_by
LEFT JOIN auth.users au ON au.id = r.approved_by
LEFT JOIN public.locations l ON l.id = r.su_pk_no
GROUP BY r.chalan_no, r.chalan_date, r.approved_ind, u.email, au.email, r.receive_type, COALESCE(r.submit_ind, 0), l.name, r.su_pk_no;

-- Detail view for all receive types
CREATE OR REPLACE VIEW public.edi_stock_receive_dtl_vw AS
SELECT 
  sr.stockreceive_dtl_pk_no,
  sr.stockreceive_pk_no,
  sr.item_barcode,
  CASE
    WHEN m.category IS NOT NULL THEN sr.batch_no
    ELSE NULL
  END AS item_batch_no,
  sr.batch_no,
  sr.expiry_date,
  sr.manufacturing_date,
  sr.item_pk_no,
  m.name AS item_name,
  sr.item_rate,
  sr.item_qty,
  sr.status,
  esr.chalan_no,
  esr.chalan_date,
  esr.recieve_date,
  esr.receive_type,
  esr.received_ind,
  esr.received_by,
  esr.received_date,
  esr.supplier_pk_no,
  esr.hospital_pk_no,
  esr.received_from_su_pk_no,
  COALESCE(esr.approved_ind, 0) AS approved_ind,
  esr.approved_by,
  esr.approved_date,
  sr.remarks,
  NULL::UUID AS itemtype_pk_no,
  NULL::TEXT AS item_type_name,
  l.name AS su_name,
  'Tab'::TEXT AS pack_type,
  m.unit AS item_uom_name,
  CASE WHEN m.category IS NOT NULL THEN 1 ELSE 0 END AS expireable,
  COALESCE(sr.approve_ind, 0) AS approve_ind,
  sr.adj_reason,
  esr.submit_ind,
  sr.adj_type,
  COALESCE(b_st.quantity, 0) AS balance_qty,
  m.category AS item_category,
  COALESCE(u.email, '') AS user_name,
  u.id AS user_pk_no,
  esr.su_pk_no,
  COALESCE(au.email, '') AS approve_by,
  0 AS dispensary_flag,
  l.name AS unit_name
FROM public.edi_stock_receive esr
JOIN public.edi_stock_receive_dtl sr ON esr.stockreceive_pk_no = sr.stockreceive_pk_no
JOIN public.medicines m ON sr.item_pk_no = m.id
LEFT JOIN public.locations l ON esr.su_pk_no = l.id
LEFT JOIN public.batches b_st ON b_st.batch_number = sr.batch_no AND b_st.medicine_id = sr.item_pk_no AND b_st.location_id = esr.su_pk_no
LEFT JOIN auth.users u ON u.id = esr.submit_by
LEFT JOIN auth.users au ON au.id = esr.approved_by;

