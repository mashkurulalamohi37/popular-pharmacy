-- Master-like view (no fiscal year)
CREATE OR REPLACE VIEW public.opening_stock_master_vw AS
SELECT 
  row_number() OVER (ORDER BY e.chalan_no, e.entry_date) AS sl,
  e.chalan_no,
  e.entry_date AS chalan_date,
  e.status,
  COALESCE(CASE WHEN e.status IN ('submitted','approved') THEN 1 ELSE 0 END,0) AS submit_ind,
  COALESCE(CASE WHEN e.status = 'approved' THEN 1 ELSE 0 END,0) AS approved_ind,
  u.email AS user_name,
  l.name AS store_name,
  COUNT(i.id) AS no_of_item,
  COALESCE(SUM(i.quantity * COALESCE(i.cost_price,0)),0) AS total_amt
FROM public.opening_stock_entries e
LEFT JOIN public.opening_stock_items i ON e.id = i.entry_id
LEFT JOIN public.locations l ON e.store_id = l.id
LEFT JOIN auth.users u ON e.created_by = u.id
GROUP BY e.chalan_no, e.entry_date, e.status, u.email, l.name, e.id;

-- Detail-like view (no fiscal year)
CREATE OR REPLACE VIEW public.opening_stock_dtl_vw AS
SELECT
  i.id AS stockreceive_dtl_pk_no,
  e.chalan_no,
  e.entry_date AS chalan_date,
  e.entry_date AS recieve_date,
  e.id AS stockreceive_pk_no,
  i.medicine_id AS item_pk_no,
  m.name AS item_name,
  i.batch_number AS batch_no,
  i.expiry_date,
  i.cost_price AS item_rate,
  i.quantity AS item_qty,
  i.category AS item_category,
  i.au AS item_uom_name,
  e.store_id,
  l.name AS store_name,
  u.email AS user_name,
  e.status,
  COALESCE(CASE WHEN e.status = 'approved' THEN 1 ELSE 0 END,0) AS approved_ind,
  e.approved_at AS approved_date
FROM public.opening_stock_items i
JOIN public.opening_stock_entries e ON i.entry_id = e.id
LEFT JOIN public.medicines m ON i.medicine_id = m.id
LEFT JOIN public.locations l ON e.store_id = l.id
LEFT JOIN auth.users u ON e.created_by = u.id;

