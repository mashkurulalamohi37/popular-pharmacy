-- Unified receive tables for opening stock, adjustments, and transfers
-- This creates a unified structure that combines all receive types

-- Create edi_stock_receive master table (unified for opening stock, adjustments, transfers)
CREATE TABLE IF NOT EXISTS public.edi_stock_receive (
  stockreceive_pk_no UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chalan_no TEXT,
  chalan_date DATE NOT NULL DEFAULT CURRENT_DATE,
  recieve_date DATE NOT NULL DEFAULT CURRENT_DATE,
  receive_type TEXT NOT NULL, -- 'opening', 'adj', 'transfer'
  su_pk_no UUID NOT NULL REFERENCES public.locations(id),
  supplier_pk_no UUID REFERENCES public.suppliers(id),
  hospital_pk_no UUID,
  received_from_su_pk_no UUID REFERENCES public.locations(id),
  submit_by UUID REFERENCES auth.users(id),
  submit_ind INTEGER DEFAULT 0, -- 0 = draft, 1 = submitted
  received_ind INTEGER DEFAULT 0,
  received_by UUID REFERENCES auth.users(id),
  received_date TIMESTAMPTZ,
  approved_ind INTEGER DEFAULT 0, -- 0 = not approved, 1 = approved
  approved_by UUID REFERENCES auth.users(id),
  approved_date TIMESTAMPTZ,
  notes TEXT,
  au_entry_hospital_pk_no UUID,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_edi_stock_receive_type ON public.edi_stock_receive(receive_type);
CREATE INDEX IF NOT EXISTS idx_edi_stock_receive_su ON public.edi_stock_receive(su_pk_no);
CREATE INDEX IF NOT EXISTS idx_edi_stock_receive_status ON public.edi_stock_receive(submit_ind, approved_ind);

-- Create edi_stock_receive_dtl detail table
CREATE TABLE IF NOT EXISTS public.edi_stock_receive_dtl (
  stockreceive_dtl_pk_no UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stockreceive_pk_no UUID NOT NULL REFERENCES public.edi_stock_receive(stockreceive_pk_no) ON DELETE CASCADE,
  item_pk_no UUID NOT NULL REFERENCES public.medicines(id),
  item_barcode TEXT,
  batch_no TEXT,
  expiry_date DATE,
  manufacturing_date DATE,
  item_rate DECIMAL(10,2) DEFAULT 0,
  item_qty INTEGER NOT NULL,
  status TEXT DEFAULT 'active',
  remarks TEXT,
  approve_ind INTEGER DEFAULT 0,
  adj_reason TEXT, -- for adjustments
  adj_type TEXT, -- 'positive' or 'negative' for adjustments
  balance_qty INTEGER DEFAULT 0, -- current stock at time of entry
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_edi_stock_receive_dtl_receive ON public.edi_stock_receive_dtl(stockreceive_pk_no);
CREATE INDEX IF NOT EXISTS idx_edi_stock_receive_dtl_item ON public.edi_stock_receive_dtl(item_pk_no);

-- Migrate existing opening stock entries to unified table
INSERT INTO public.edi_stock_receive (
  stockreceive_pk_no,
  chalan_no,
  chalan_date,
  recieve_date,
  receive_type,
  su_pk_no,
  submit_by,
  submit_ind,
  approved_ind,
  approved_by,
  approved_date,
  notes,
  created_at
)
SELECT 
  e.id,
  e.chalan_no,
  e.entry_date,
  e.entry_date,
  'opening',
  e.store_id,
  e.created_by,
  CASE WHEN e.status IN ('submitted', 'approved') THEN 1 ELSE 0 END,
  CASE WHEN e.status = 'approved' THEN 1 ELSE 0 END,
  e.approved_by,
  e.approved_at,
  e.notes,
  e.created_at
FROM public.opening_stock_entries e
ON CONFLICT (stockreceive_pk_no) DO NOTHING;

-- Migrate existing opening stock items to unified detail table
INSERT INTO public.edi_stock_receive_dtl (
  stockreceive_dtl_pk_no,
  stockreceive_pk_no,
  item_pk_no,
  item_barcode,
  batch_no,
  expiry_date,
  item_rate,
  item_qty,
  status,
  balance_qty
)
SELECT 
  i.id,
  i.entry_id,
  i.medicine_id,
  m.barcode,
  i.batch_number,
  i.expiry_date,
  i.cost_price,
  i.quantity,
  'active',
  i.current_stock
FROM public.opening_stock_items i
LEFT JOIN public.medicines m ON i.medicine_id = m.id
ON CONFLICT (stockreceive_dtl_pk_no) DO NOTHING;

-- Migrate existing adjustment entries to unified table
INSERT INTO public.edi_stock_receive (
  stockreceive_pk_no,
  chalan_no,
  chalan_date,
  recieve_date,
  receive_type,
  su_pk_no,
  submit_by,
  submit_ind,
  approved_ind,
  approved_by,
  approved_date,
  notes,
  created_at
)
SELECT 
  e.id,
  e.chalan_no,
  e.entry_date,
  e.entry_date,
  'adj',
  e.store_id,
  e.created_by,
  CASE WHEN e.status IN ('submitted', 'approved') THEN 1 ELSE 0 END,
  CASE WHEN e.status = 'approved' THEN 1 ELSE 0 END,
  e.approved_by,
  e.approved_at,
  e.notes,
  e.created_at
FROM public.adjustment_entries e
ON CONFLICT (stockreceive_pk_no) DO NOTHING;

-- Migrate existing adjustment items to unified detail table
INSERT INTO public.edi_stock_receive_dtl (
  stockreceive_dtl_pk_no,
  stockreceive_pk_no,
  item_pk_no,
  item_barcode,
  batch_no,
  expiry_date,
  item_rate,
  item_qty,
  status,
  balance_qty,
  adj_reason,
  adj_type
)
SELECT 
  i.id,
  i.entry_id,
  i.medicine_id,
  m.barcode,
  i.lot_number,
  i.expiry_date,
  0, -- adjustments don't have rate
  i.adjusted_qty,
  'active',
  i.current_stock,
  i.adjust_reason,
  i.adjust_type
FROM public.adjustment_items i
LEFT JOIN public.medicines m ON i.medicine_id = m.id
ON CONFLICT (stockreceive_dtl_pk_no) DO NOTHING;

