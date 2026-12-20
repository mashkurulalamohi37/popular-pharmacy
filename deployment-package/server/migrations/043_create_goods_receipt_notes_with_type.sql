-- Create goods_receipt_notes table if it doesn't exist (with grn_type column)
CREATE TABLE IF NOT EXISTS public.goods_receipt_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_number TEXT UNIQUE NOT NULL,
  purchase_order_id UUID REFERENCES public.purchase_orders(id),
  supplier_id UUID REFERENCES public.suppliers(id) NOT NULL,
  location_id UUID REFERENCES public.locations(id) NOT NULL,
  invoice_number TEXT,
  invoice_date DATE,
  total_amount DECIMAL(12,2),
  notes TEXT,
  grn_type TEXT DEFAULT 'General Purchase',
  user_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Add index for grn_type
CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_grn_type 
ON public.goods_receipt_notes(grn_type);

-- Add index for grn_number
CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_grn_number 
ON public.goods_receipt_notes(grn_number);

-- Add index for supplier_id
CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_supplier 
ON public.goods_receipt_notes(supplier_id);

-- Add index for location_id
CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_location 
ON public.goods_receipt_notes(location_id);

-- Add index for created_at
CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_created_at 
ON public.goods_receipt_notes(created_at);

-- Add comment
COMMENT ON COLUMN public.goods_receipt_notes.grn_type IS 'Type of GRN: General Purchase or Emergency';

