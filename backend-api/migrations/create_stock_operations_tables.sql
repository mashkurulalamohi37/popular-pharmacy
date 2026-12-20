-- Migration: Create Stock Operations Tables
-- Creates tables for adjustments, transfer ins, and transfer outs

-- Stock Adjustments Table
CREATE TABLE IF NOT EXISTS public.stock_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chalan_no TEXT,
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  store_id UUID NOT NULL REFERENCES public.locations(id),
  status TEXT NOT NULL DEFAULT 'draft', -- draft, submitted, approved
  notes TEXT,
  created_by UUID REFERENCES users(id),
  submitted_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  approved_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_adjustments_store ON public.stock_adjustments(store_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_status ON public.stock_adjustments(status);

-- Stock Adjustment Items Table
CREATE TABLE IF NOT EXISTS public.stock_adjustment_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  adjustment_id UUID NOT NULL REFERENCES public.stock_adjustments(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id),
  batch_id UUID REFERENCES public.batches(id),
  adjusted_qty INTEGER NOT NULL,
  adjust_type TEXT NOT NULL, -- positive, negative
  adjust_reason TEXT,
  remarks TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_adjustment_items_adjustment ON public.stock_adjustment_items(adjustment_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustment_items_medicine ON public.stock_adjustment_items(medicine_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustment_items_batch ON public.stock_adjustment_items(batch_id);

-- Transfer In Orders Table
CREATE TABLE IF NOT EXISTS public.transfer_in_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ti_number TEXT,
  from_store UUID NOT NULL REFERENCES public.locations(id),
  to_store UUID NOT NULL REFERENCES public.locations(id),
  status TEXT NOT NULL DEFAULT 'draft', -- draft, submitted, approved
  notes TEXT,
  created_by UUID REFERENCES users(id),
  submitted_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  approved_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transfer_in_orders_from_store ON public.transfer_in_orders(from_store);
CREATE INDEX IF NOT EXISTS idx_transfer_in_orders_to_store ON public.transfer_in_orders(to_store);
CREATE INDEX IF NOT EXISTS idx_transfer_in_orders_status ON public.transfer_in_orders(status);

-- Transfer In Items Table
CREATE TABLE IF NOT EXISTS public.transfer_in_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_in_id UUID NOT NULL REFERENCES public.transfer_in_orders(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id),
  batch_id UUID REFERENCES public.batches(id),
  quantity INTEGER NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transfer_in_items_transfer ON public.transfer_in_items(transfer_in_id);
CREATE INDEX IF NOT EXISTS idx_transfer_in_items_medicine ON public.transfer_in_items(medicine_id);

-- Transfer Out Orders Table
CREATE TABLE IF NOT EXISTS public.transfer_out_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  to_number TEXT,
  from_store UUID NOT NULL REFERENCES public.locations(id),
  to_store UUID NOT NULL REFERENCES public.locations(id),
  status TEXT NOT NULL DEFAULT 'draft', -- draft, submitted, approved
  notes TEXT,
  created_by UUID REFERENCES users(id),
  submitted_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  approved_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transfer_out_orders_from_store ON public.transfer_out_orders(from_store);
CREATE INDEX IF NOT EXISTS idx_transfer_out_orders_to_store ON public.transfer_out_orders(to_store);
CREATE INDEX IF NOT EXISTS idx_transfer_out_orders_status ON public.transfer_out_orders(status);

-- Transfer Out Items Table
CREATE TABLE IF NOT EXISTS public.transfer_out_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_out_id UUID NOT NULL REFERENCES public.transfer_out_orders(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id),
  batch_id UUID REFERENCES public.batches(id),
  quantity INTEGER NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transfer_out_items_transfer ON public.transfer_out_items(transfer_out_id);
CREATE INDEX IF NOT EXISTS idx_transfer_out_items_medicine ON public.transfer_out_items(medicine_id);

-- Create sequence for transfer numbers if not exists
CREATE SEQUENCE IF NOT EXISTS transfer_in_seq START 1;
CREATE SEQUENCE IF NOT EXISTS transfer_out_seq START 1;
