-- Sales, Sale Items, and Stock Movements tables

-- Stock Movements table (if it doesn't exist)
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES public.batches(id),
  location_id UUID REFERENCES public.locations(id),
  movement_type TEXT NOT NULL, -- 'dispense_out', 'receive_in', 'transfer_in', 'transfer_out', etc.
  quantity INTEGER NOT NULL, -- positive for in, negative for out
  reference_number TEXT,
  user_id UUID REFERENCES auth.users(id),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_batch ON public.stock_movements(batch_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_location ON public.stock_movements(location_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_created_at ON public.stock_movements(created_at);

-- Create sequence for invoice numbers if it doesn't exist
CREATE SEQUENCE IF NOT EXISTS invoice_sequence START 1;

-- Create a function to generate invoice numbers
CREATE OR REPLACE FUNCTION generate_invoice_number()
RETURNS TEXT AS $$
DECLARE
  invoice_num TEXT;
BEGIN
  invoice_num := 'INV-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(nextval('invoice_sequence')::text, 6, '0');
  RETURN invoice_num;
END;
$$ LANGUAGE plpgsql;

-- Sales table
CREATE TABLE IF NOT EXISTS public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT UNIQUE NOT NULL DEFAULT generate_invoice_number(),
  customer_name TEXT,
  patient_id UUID, -- Reference to patients table if it exists
  location_id UUID REFERENCES public.locations(id),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  subtotal DECIMAL(10,2) NOT NULL DEFAULT 0,
  discount_type TEXT, -- 'percentage' or 'amount'
  discount_value DECIMAL(10,2) DEFAULT 0,
  discount_amount DECIMAL(10,2) DEFAULT 0,
  tax_amount DECIMAL(10,2) DEFAULT 0,
  grand_total DECIMAL(10,2) NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL, -- 'cash', 'card', 'mobile', etc.
  amount_received DECIMAL(10,2) NOT NULL DEFAULT 0,
  change_amount DECIMAL(10,2) DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed', -- 'completed', 'cancelled', 'refunded'
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Sale Items table
CREATE TABLE IF NOT EXISTS public.sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  medicine_id UUID REFERENCES public.medicines(id),
  batch_id UUID REFERENCES public.batches(id),
  medicine_name TEXT NOT NULL,
  batch_number TEXT,
  expiry_date DATE,
  quantity INTEGER NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  discount_percent DECIMAL(5,2) DEFAULT 0,
  line_total DECIMAL(10,2) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_sales_user ON public.sales(user_id);
CREATE INDEX IF NOT EXISTS idx_sales_location ON public.sales(location_id);
CREATE INDEX IF NOT EXISTS idx_sales_patient ON public.sales(patient_id);
CREATE INDEX IF NOT EXISTS idx_sales_created_at ON public.sales(created_at);
CREATE INDEX IF NOT EXISTS idx_sales_invoice_number ON public.sales(invoice_number);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON public.sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_medicine ON public.sale_items(medicine_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_batch ON public.sale_items(batch_id);


