-- Safe no-op on databases that already ran 016 / 017; fixes environments missing accounts + sales return tables.

CREATE TABLE IF NOT EXISTS initial_capital (
    id VARCHAR PRIMARY KEY,
    amount FLOAT NOT NULL,
    description VARCHAR,
    set_by VARCHAR NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS account_transactions (
    id VARCHAR PRIMARY KEY,
    date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    description VARCHAR NOT NULL,
    transaction_type VARCHAR NOT NULL,
    amount FLOAT NOT NULL,
    balance_after FLOAT NOT NULL,
    reference_id VARCHAR,
    reference_type VARCHAR,
    customer_id VARCHAR,
    supplier_id VARCHAR,
    created_by VARCHAR,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_account_transactions_date ON account_transactions(date);
CREATE INDEX IF NOT EXISTS idx_account_transactions_type ON account_transactions(transaction_type);
CREATE INDEX IF NOT EXISTS idx_account_transactions_customer ON account_transactions(customer_id);
CREATE INDEX IF NOT EXISTS idx_account_transactions_supplier ON account_transactions(supplier_id);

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

CREATE INDEX IF NOT EXISTS idx_sales_return_orders_store ON sales_return_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_sales_return_orders_status ON sales_return_orders(status);
CREATE INDEX IF NOT EXISTS idx_sales_return_items_order ON sales_return_items(sales_return_order_id);
