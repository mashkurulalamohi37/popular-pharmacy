-- Create locations/branches table
CREATE TABLE public.locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create suppliers table
CREATE TABLE public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  gst_number TEXT,
  payment_terms TEXT,
  lead_time_days INTEGER DEFAULT 7,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create medicines/products table
CREATE TABLE public.medicines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barcode TEXT UNIQUE,
  name TEXT NOT NULL,
  generic_name TEXT,
  manufacturer TEXT,
  category TEXT,
  unit TEXT DEFAULT 'tablet',
  schedule_type TEXT, -- H, H1, X, G, etc.
  requires_prescription BOOLEAN DEFAULT false,
  reorder_level INTEGER DEFAULT 50,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create batches table (batch-level inventory tracking)
CREATE TABLE public.batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  medicine_id UUID REFERENCES public.medicines(id) ON DELETE CASCADE NOT NULL,
  location_id UUID REFERENCES public.locations(id) ON DELETE CASCADE NOT NULL,
  batch_number TEXT NOT NULL,
  expiry_date DATE NOT NULL,
  mrp DECIMAL(10,2) NOT NULL,
  cost_price DECIMAL(10,2) NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0,
  supplier_id UUID REFERENCES public.suppliers(id),
  grn_number TEXT,
  received_date DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(medicine_id, location_id, batch_number)
);

-- Create stock movement types enum
CREATE TYPE public.movement_type AS ENUM (
  'purchase_in',
  'dispense_out',
  'adjustment_positive',
  'adjustment_negative',
  'transfer_in',
  'transfer_out',
  'return_to_supplier',
  'damage_wastage',
  'opening_stock'
);

-- Create stock movements table (audit trail)
CREATE TABLE public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID REFERENCES public.batches(id) ON DELETE CASCADE NOT NULL,
  location_id UUID REFERENCES public.locations(id) NOT NULL,
  movement_type movement_type NOT NULL,
  quantity INTEGER NOT NULL,
  reference_number TEXT,
  notes TEXT,
  transfer_to_location_id UUID REFERENCES public.locations(id),
  transfer_batch_id UUID REFERENCES public.batches(id),
  user_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Create patients table
CREATE TABLE public.patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  date_of_birth DATE,
  gender TEXT,
  address TEXT,
  allergies TEXT[],
  medical_conditions TEXT[],
  loyalty_points INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create prescriptions table
CREATE TABLE public.prescriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_number TEXT UNIQUE,
  patient_id UUID REFERENCES public.patients(id),
  doctor_name TEXT,
  doctor_phone TEXT,
  prescription_date DATE,
  image_url TEXT,
  ocr_raw_text TEXT,
  status TEXT DEFAULT 'pending', -- pending, partial, dispensed, cancelled
  location_id UUID REFERENCES public.locations(id),
  user_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create prescription items table
CREATE TABLE public.prescription_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id UUID REFERENCES public.prescriptions(id) ON DELETE CASCADE NOT NULL,
  medicine_id UUID REFERENCES public.medicines(id),
  medicine_name TEXT NOT NULL,
  dosage TEXT,
  frequency TEXT,
  duration TEXT,
  prescribed_quantity INTEGER NOT NULL,
  delivered_quantity INTEGER DEFAULT 0,
  pending_quantity INTEGER GENERATED ALWAYS AS (prescribed_quantity - delivered_quantity) STORED,
  status_flags TEXT[], -- LP, Mg, Pending, Continue, etc.
  refill_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create dispensing records table
CREATE TABLE public.dispensing_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_item_id UUID REFERENCES public.prescription_items(id),
  batch_id UUID REFERENCES public.batches(id) NOT NULL,
  quantity INTEGER NOT NULL,
  dispensed_at TIMESTAMPTZ DEFAULT now(),
  user_id UUID REFERENCES auth.users(id)
);

-- Create purchase orders table
CREATE TABLE public.purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number TEXT UNIQUE,
  supplier_id UUID REFERENCES public.suppliers(id) NOT NULL,
  location_id UUID REFERENCES public.locations(id) NOT NULL,
  status TEXT DEFAULT 'draft', -- draft, sent, partial, received, cancelled
  total_amount DECIMAL(12,2),
  notes TEXT,
  expected_date DATE,
  user_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create purchase order items table
CREATE TABLE public.purchase_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id UUID REFERENCES public.purchase_orders(id) ON DELETE CASCADE NOT NULL,
  medicine_id UUID REFERENCES public.medicines(id) NOT NULL,
  quantity_ordered INTEGER NOT NULL,
  quantity_received INTEGER DEFAULT 0,
  unit_price DECIMAL(10,2),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Create Goods Receipt Notes (GRN) table
CREATE TABLE public.goods_receipt_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_number TEXT UNIQUE NOT NULL,
  purchase_order_id UUID REFERENCES public.purchase_orders(id),
  supplier_id UUID REFERENCES public.suppliers(id) NOT NULL,
  location_id UUID REFERENCES public.locations(id) NOT NULL,
  invoice_number TEXT,
  invoice_date DATE,
  total_amount DECIMAL(12,2),
  notes TEXT,
  user_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Create batch transfers table
CREATE TABLE public.batch_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_number TEXT UNIQUE,
  from_location_id UUID REFERENCES public.locations(id) NOT NULL,
  to_location_id UUID REFERENCES public.locations(id) NOT NULL,
  status TEXT DEFAULT 'pending', -- pending, in_transit, received, cancelled
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  received_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  received_at TIMESTAMPTZ
);

-- Create batch transfer items table
CREATE TABLE public.batch_transfer_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id UUID REFERENCES public.batch_transfers(id) ON DELETE CASCADE NOT NULL,
  source_batch_id UUID REFERENCES public.batches(id) NOT NULL,
  destination_batch_id UUID REFERENCES public.batches(id),
  quantity INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Enable RLS on all tables
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescription_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispensing_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goods_receipt_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batch_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batch_transfer_items ENABLE ROW LEVEL SECURITY;

-- Create RLS policies (authenticated users can access all data for now)
CREATE POLICY "Authenticated users can read locations" ON public.locations FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert locations" ON public.locations FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update locations" ON public.locations FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users can read suppliers" ON public.suppliers FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert suppliers" ON public.suppliers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update suppliers" ON public.suppliers FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users can read medicines" ON public.medicines FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert medicines" ON public.medicines FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update medicines" ON public.medicines FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users can read batches" ON public.batches FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert batches" ON public.batches FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update batches" ON public.batches FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users can read stock_movements" ON public.stock_movements FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert stock_movements" ON public.stock_movements FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Authenticated users can read patients" ON public.patients FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert patients" ON public.patients FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update patients" ON public.patients FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users can read prescriptions" ON public.prescriptions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert prescriptions" ON public.prescriptions FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update prescriptions" ON public.prescriptions FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users can read prescription_items" ON public.prescription_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert prescription_items" ON public.prescription_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update prescription_items" ON public.prescription_items FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users can read dispensing_records" ON public.dispensing_records FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert dispensing_records" ON public.dispensing_records FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Authenticated users can read purchase_orders" ON public.purchase_orders FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert purchase_orders" ON public.purchase_orders FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update purchase_orders" ON public.purchase_orders FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users can read purchase_order_items" ON public.purchase_order_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert purchase_order_items" ON public.purchase_order_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update purchase_order_items" ON public.purchase_order_items FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users can read goods_receipt_notes" ON public.goods_receipt_notes FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert goods_receipt_notes" ON public.goods_receipt_notes FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Authenticated users can read batch_transfers" ON public.batch_transfers FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert batch_transfers" ON public.batch_transfers FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update batch_transfers" ON public.batch_transfers FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users can read batch_transfer_items" ON public.batch_transfer_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert batch_transfer_items" ON public.batch_transfer_items FOR INSERT TO authenticated WITH CHECK (true);

-- Create indexes for performance
CREATE INDEX idx_batches_medicine ON public.batches(medicine_id);
CREATE INDEX idx_batches_location ON public.batches(location_id);
CREATE INDEX idx_batches_expiry ON public.batches(expiry_date);
CREATE INDEX idx_stock_movements_batch ON public.stock_movements(batch_id);
CREATE INDEX idx_stock_movements_location ON public.stock_movements(location_id);
CREATE INDEX idx_prescription_items_prescription ON public.prescription_items(prescription_id);
CREATE INDEX idx_prescriptions_patient ON public.prescriptions(patient_id);

-- Create function to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create triggers for updated_at
CREATE TRIGGER update_locations_updated_at BEFORE UPDATE ON public.locations FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_suppliers_updated_at BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_medicines_updated_at BEFORE UPDATE ON public.medicines FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_batches_updated_at BEFORE UPDATE ON public.batches FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_patients_updated_at BEFORE UPDATE ON public.patients FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_prescriptions_updated_at BEFORE UPDATE ON public.prescriptions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_prescription_items_updated_at BEFORE UPDATE ON public.prescription_items FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_purchase_orders_updated_at BEFORE UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Generate sequence for various document numbers
CREATE SEQUENCE IF NOT EXISTS grn_number_seq START 1001;
CREATE SEQUENCE IF NOT EXISTS prescription_number_seq START 1001;
CREATE SEQUENCE IF NOT EXISTS po_number_seq START 1001;
CREATE SEQUENCE IF NOT EXISTS transfer_number_seq START 1001;

-- Function to generate GRN number
CREATE OR REPLACE FUNCTION public.generate_grn_number()
RETURNS TEXT AS $$
BEGIN
  RETURN 'GRN-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' || LPAD(nextval('grn_number_seq')::TEXT, 4, '0');
END;
$$ LANGUAGE plpgsql;

-- Function to generate prescription number
CREATE OR REPLACE FUNCTION public.generate_prescription_number()
RETURNS TEXT AS $$
BEGIN
  RETURN 'RX-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' || LPAD(nextval('prescription_number_seq')::TEXT, 4, '0');
END;
$$ LANGUAGE plpgsql;

-- Function to generate PO number
CREATE OR REPLACE FUNCTION public.generate_po_number()
RETURNS TEXT AS $$
BEGIN
  RETURN 'PO-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' || LPAD(nextval('po_number_seq')::TEXT, 4, '0');
END;
$$ LANGUAGE plpgsql;

-- Function to generate transfer number
CREATE OR REPLACE FUNCTION public.generate_transfer_number()
RETURNS TEXT AS $$
BEGIN
  RETURN 'TR-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' || LPAD(nextval('transfer_number_seq')::TEXT, 4, '0');
END;
$$ LANGUAGE plpgsql;