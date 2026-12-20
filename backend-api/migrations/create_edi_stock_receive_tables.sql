-- Migration: Create EDI Stock Receive Tables for PostgreSQL
-- Unified tables for opening stock, adjustments, and transfers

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
  submit_by UUID REFERENCES users(id),
  submit_ind INTEGER DEFAULT 0, -- 0 = draft, 1 = submitted
  received_ind INTEGER DEFAULT 0,
  received_by UUID REFERENCES users(id),
  received_date TIMESTAMPTZ,
  approved_ind INTEGER DEFAULT 0, -- 0 = not approved, 1 = approved
  approved_by UUID REFERENCES users(id),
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
