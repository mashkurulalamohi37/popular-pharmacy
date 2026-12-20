-- Direct purchase orders: no formal PO; approval posts stock to batches.

CREATE SEQUENCE IF NOT EXISTS public.dpo_number_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS public.direct_purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dpo_number TEXT NOT NULL UNIQUE,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id),
  location_id UUID NOT NULL REFERENCES public.locations(id),
  document_date DATE NOT NULL DEFAULT CURRENT_DATE,
  delivery_date DATE,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'submitted', 'approved', 'cancelled')),
  total_amount DECIMAL(18,4) NOT NULL DEFAULT 0,
  au_entry_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  au_update_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  au_entry_at TIMESTAMPTZ,
  au_update_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Legacy / re-run: table may exist without document_date, or 056 may have renamed it to invoice_date.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'direct_purchase_orders'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'direct_purchase_orders'
      AND column_name IN ('document_date', 'invoice_date')
  ) THEN
    ALTER TABLE public.direct_purchase_orders
      ADD COLUMN document_date DATE NOT NULL DEFAULT CURRENT_DATE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_direct_purchase_orders_status ON public.direct_purchase_orders(status);
CREATE INDEX IF NOT EXISTS idx_direct_purchase_orders_supplier ON public.direct_purchase_orders(supplier_id);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'direct_purchase_orders'
      AND column_name = 'document_date'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_direct_purchase_orders_document_date
      ON public.direct_purchase_orders(document_date);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.direct_purchase_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  header_id UUID NOT NULL REFERENCES public.direct_purchase_orders(id) ON DELETE CASCADE,
  line_no INT NOT NULL,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id),
  quantity NUMERIC(18,4) NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(18,4) NOT NULL DEFAULT 0,
  vat_amount NUMERIC(18,4) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(18,4) NOT NULL DEFAULT 0,
  line_amount NUMERIC(18,4) NOT NULL DEFAULT 0,
  mrp NUMERIC(18,4),
  expiry_date DATE NOT NULL,
  batch_number TEXT,
  au_entry_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  au_update_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  au_entry_at TIMESTAMPTZ,
  au_update_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(header_id, line_no)
);

CREATE INDEX IF NOT EXISTS idx_direct_purchase_order_items_header ON public.direct_purchase_order_items(header_id);
CREATE INDEX IF NOT EXISTS idx_direct_purchase_order_items_medicine ON public.direct_purchase_order_items(medicine_id);
