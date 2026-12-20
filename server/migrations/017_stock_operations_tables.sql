-- Migration: Create Stock Operations Tables
-- Transfer In/Out, Misc Receive/Issue, Production Out, Returns

-- Transfer In Orders
CREATE TABLE IF NOT EXISTS transfer_in_orders (
    id VARCHAR PRIMARY KEY,
    ti_number VARCHAR UNIQUE NOT NULL,
    from_store VARCHAR NOT NULL,
    status VARCHAR DEFAULT 'pending',
    notes TEXT,
    total_amount FLOAT DEFAULT 0,
    store_id UUID REFERENCES public.locations(id),
    created_by UUID REFERENCES auth.users(id),
    approved_by UUID REFERENCES auth.users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transfer_in_items (
    id VARCHAR PRIMARY KEY,
    transfer_in_order_id VARCHAR NOT NULL REFERENCES transfer_in_orders(id) ON DELETE CASCADE,
    medicine_id UUID NOT NULL REFERENCES public.medicines(id),
    quantity INTEGER NOT NULL,
    unit_price FLOAT NOT NULL,
    total_price FLOAT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Transfer Out Orders
CREATE TABLE IF NOT EXISTS transfer_out_orders (
    id VARCHAR PRIMARY KEY,
    to_number VARCHAR UNIQUE NOT NULL,
    to_store VARCHAR NOT NULL,
    status VARCHAR DEFAULT 'pending',
    notes TEXT,
    total_amount FLOAT DEFAULT 0,
    store_id UUID REFERENCES public.locations(id),
    created_by UUID REFERENCES auth.users(id),
    approved_by UUID REFERENCES auth.users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transfer_out_items (
    id VARCHAR PRIMARY KEY,
    transfer_out_order_id VARCHAR NOT NULL REFERENCES transfer_out_orders(id) ON DELETE CASCADE,
    medicine_id UUID NOT NULL REFERENCES public.medicines(id),
    quantity INTEGER NOT NULL,
    unit_price FLOAT NOT NULL,
    total_price FLOAT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Misc Receive Orders
CREATE TABLE IF NOT EXISTS misc_receive_orders (
    id VARCHAR PRIMARY KEY,
    mr_number VARCHAR UNIQUE NOT NULL,
    source VARCHAR,
    status VARCHAR DEFAULT 'pending',
    notes TEXT,
    total_amount FLOAT DEFAULT 0,
    store_id UUID REFERENCES public.locations(id),
    created_by UUID REFERENCES auth.users(id),
    approved_by UUID REFERENCES auth.users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS misc_receive_items (
    id VARCHAR PRIMARY KEY,
    misc_receive_order_id VARCHAR NOT NULL REFERENCES misc_receive_orders(id) ON DELETE CASCADE,
    medicine_id UUID NOT NULL REFERENCES public.medicines(id),
    quantity INTEGER NOT NULL,
    unit_price FLOAT NOT NULL,
    total_price FLOAT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Misc Issue Orders
CREATE TABLE IF NOT EXISTS misc_issue_orders (
    id VARCHAR PRIMARY KEY,
    mi_number VARCHAR UNIQUE NOT NULL,
    issue_type VARCHAR,
    status VARCHAR DEFAULT 'pending',
    notes TEXT,
    total_amount FLOAT DEFAULT 0,
    store_id UUID REFERENCES public.locations(id),
    created_by UUID REFERENCES auth.users(id),
    approved_by UUID REFERENCES auth.users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS misc_issue_items (
    id VARCHAR PRIMARY KEY,
    misc_issue_order_id VARCHAR NOT NULL REFERENCES misc_issue_orders(id) ON DELETE CASCADE,
    medicine_id UUID NOT NULL REFERENCES public.medicines(id),
    quantity INTEGER NOT NULL,
    unit_price FLOAT NOT NULL,
    total_price FLOAT NOT NULL,
    issue_type VARCHAR,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Production Out Orders
CREATE TABLE IF NOT EXISTS production_out_orders (
    id VARCHAR PRIMARY KEY,
    po_number VARCHAR UNIQUE NOT NULL,
    production_order VARCHAR,
    status VARCHAR DEFAULT 'pending',
    notes TEXT,
    total_amount FLOAT DEFAULT 0,
    store_id UUID REFERENCES public.locations(id),
    created_by UUID REFERENCES auth.users(id),
    approved_by UUID REFERENCES auth.users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS production_out_items (
    id VARCHAR PRIMARY KEY,
    production_out_order_id VARCHAR NOT NULL REFERENCES production_out_orders(id) ON DELETE CASCADE,
    medicine_id UUID NOT NULL REFERENCES public.medicines(id),
    quantity INTEGER NOT NULL,
    unit_price FLOAT NOT NULL,
    total_price FLOAT NOT NULL,
    production_order VARCHAR,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Sales Return Orders
CREATE TABLE IF NOT EXISTS sales_return_orders (
    id VARCHAR PRIMARY KEY,
    sr_number VARCHAR UNIQUE NOT NULL,
    customer_id UUID,
    customer_name VARCHAR,
    sale_id UUID,
    status VARCHAR DEFAULT 'pending',
    notes TEXT,
    total_amount FLOAT DEFAULT 0,
    store_id UUID REFERENCES public.locations(id),
    created_by UUID REFERENCES auth.users(id),
    approved_by UUID REFERENCES auth.users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sales_return_items (
    id VARCHAR PRIMARY KEY,
    sales_return_order_id VARCHAR NOT NULL REFERENCES sales_return_orders(id) ON DELETE CASCADE,
    medicine_id UUID NOT NULL REFERENCES public.medicines(id),
    quantity INTEGER NOT NULL,
    unit_price FLOAT NOT NULL,
    total_price FLOAT NOT NULL,
    reason TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Purchase Return Orders
CREATE TABLE IF NOT EXISTS purchase_return_orders (
    id VARCHAR PRIMARY KEY,
    pr_number VARCHAR UNIQUE NOT NULL,
    supplier_id UUID REFERENCES public.suppliers(id),
    status VARCHAR DEFAULT 'pending',
    notes TEXT,
    total_amount FLOAT DEFAULT 0,
    store_id UUID REFERENCES public.locations(id),
    created_by UUID REFERENCES auth.users(id),
    approved_by UUID REFERENCES auth.users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_return_items (
    id VARCHAR PRIMARY KEY,
    purchase_return_order_id VARCHAR NOT NULL REFERENCES purchase_return_orders(id) ON DELETE CASCADE,
    medicine_id UUID NOT NULL REFERENCES public.medicines(id),
    quantity INTEGER NOT NULL,
    unit_price FLOAT NOT NULL,
    total_price FLOAT NOT NULL,
    reason TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Supplier Return Orders
CREATE TABLE IF NOT EXISTS supplier_return_orders (
    id VARCHAR PRIMARY KEY,
    return_number VARCHAR UNIQUE NOT NULL,
    supplier_id UUID NOT NULL REFERENCES public.suppliers(id),
    status VARCHAR DEFAULT 'pending',
    notes TEXT,
    total_amount FLOAT DEFAULT 0,
    store_id UUID REFERENCES public.locations(id),
    created_by UUID REFERENCES auth.users(id),
    approved_by UUID REFERENCES auth.users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS supplier_return_items (
    id VARCHAR PRIMARY KEY,
    supplier_return_order_id VARCHAR NOT NULL REFERENCES supplier_return_orders(id) ON DELETE CASCADE,
    medicine_id UUID NOT NULL REFERENCES public.medicines(id),
    quantity INTEGER NOT NULL,
    unit_price FLOAT NOT NULL,
    reason TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Existing installs may have these tables without store_id; IF NOT EXISTS skips CREATE TABLE body
ALTER TABLE transfer_in_orders ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.locations(id);
ALTER TABLE transfer_out_orders ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.locations(id);
ALTER TABLE misc_receive_orders ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.locations(id);
ALTER TABLE misc_issue_orders ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.locations(id);
ALTER TABLE production_out_orders ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.locations(id);
ALTER TABLE sales_return_orders ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.locations(id);
ALTER TABLE purchase_return_orders ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.locations(id);
ALTER TABLE supplier_return_orders ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.locations(id);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_transfer_in_orders_store ON transfer_in_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_transfer_in_orders_status ON transfer_in_orders(status);
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'transfer_in_items' AND column_name = 'transfer_in_order_id'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_transfer_in_items_order ON transfer_in_items(transfer_in_order_id);
  ELSIF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'transfer_in_items' AND column_name = 'transfer_in_id'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_transfer_in_items_order ON transfer_in_items(transfer_in_id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_transfer_out_orders_store ON transfer_out_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_transfer_out_orders_status ON transfer_out_orders(status);
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'transfer_out_items' AND column_name = 'transfer_out_order_id'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_transfer_out_items_order ON transfer_out_items(transfer_out_order_id);
  ELSIF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'transfer_out_items' AND column_name = 'transfer_out_id'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_transfer_out_items_order ON transfer_out_items(transfer_out_id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_misc_receive_orders_store ON misc_receive_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_misc_receive_orders_status ON misc_receive_orders(status);
CREATE INDEX IF NOT EXISTS idx_misc_receive_items_order ON misc_receive_items(misc_receive_order_id);
CREATE INDEX IF NOT EXISTS idx_misc_issue_orders_store ON misc_issue_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_misc_issue_orders_status ON misc_issue_orders(status);
CREATE INDEX IF NOT EXISTS idx_misc_issue_items_order ON misc_issue_items(misc_issue_order_id);
CREATE INDEX IF NOT EXISTS idx_production_out_orders_store ON production_out_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_production_out_orders_status ON production_out_orders(status);
CREATE INDEX IF NOT EXISTS idx_production_out_items_order ON production_out_items(production_out_order_id);
CREATE INDEX IF NOT EXISTS idx_sales_return_orders_store ON sales_return_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_sales_return_orders_status ON sales_return_orders(status);
CREATE INDEX IF NOT EXISTS idx_sales_return_items_order ON sales_return_items(sales_return_order_id);
CREATE INDEX IF NOT EXISTS idx_purchase_return_orders_store ON purchase_return_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_purchase_return_orders_status ON purchase_return_orders(status);
CREATE INDEX IF NOT EXISTS idx_purchase_return_items_order ON purchase_return_items(purchase_return_order_id);
CREATE INDEX IF NOT EXISTS idx_supplier_return_orders_store ON supplier_return_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_supplier_return_orders_status ON supplier_return_orders(status);
CREATE INDEX IF NOT EXISTS idx_supplier_return_items_order ON supplier_return_items(supplier_return_order_id);
