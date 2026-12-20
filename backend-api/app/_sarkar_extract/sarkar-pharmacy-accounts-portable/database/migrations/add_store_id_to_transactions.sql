-- Migration: Add store_id to all transaction tables
-- This migration adds store_id column to all transaction tables
-- and updates existing records to use "Sarkar Pharmacy" as default store

-- Step 1: Add store_id column to all transaction tables (nullable initially)
-- Note: companies.id is VARCHAR/String, so store_id should be VARCHAR as well
ALTER TABLE stock_transactions 
ADD COLUMN IF NOT EXISTS store_id VARCHAR REFERENCES companies(id);

ALTER TABLE sales 
ADD COLUMN IF NOT EXISTS store_id VARCHAR REFERENCES companies(id);

ALTER TABLE purchase_orders 
ADD COLUMN IF NOT EXISTS store_id VARCHAR REFERENCES companies(id);

ALTER TABLE sales_return_orders 
ADD COLUMN IF NOT EXISTS store_id VARCHAR REFERENCES companies(id);

ALTER TABLE opening_stock_orders 
ADD COLUMN IF NOT EXISTS store_id VARCHAR REFERENCES companies(id);

ALTER TABLE transfer_in_orders 
ADD COLUMN IF NOT EXISTS store_id VARCHAR REFERENCES companies(id);

ALTER TABLE stock_adjustment_orders 
ADD COLUMN IF NOT EXISTS store_id VARCHAR REFERENCES companies(id);

ALTER TABLE misc_receive_orders 
ADD COLUMN IF NOT EXISTS store_id VARCHAR REFERENCES companies(id);

-- Step 2: Create or get "Sarkar Pharmacy" company
-- If it doesn't exist, create it
-- Note: Using uuid_generate_v4() for UUID generation
INSERT INTO companies (id, name, created_at, updated_at)
SELECT 
    uuid_generate_v4()::text,
    'Sarkar Pharmacy',
    NOW(),
    NOW()
WHERE NOT EXISTS (
    SELECT 1 FROM companies WHERE LOWER(name) = LOWER('Sarkar Pharmacy')
);

-- Step 3: Get the store_id of "Sarkar Pharmacy"
-- This will be used in the UPDATE statements
DO $$
DECLARE
    sarkar_pharmacy_id VARCHAR;
BEGIN
    -- Get the ID of "Sarkar Pharmacy"
    SELECT id INTO sarkar_pharmacy_id 
    FROM companies 
    WHERE LOWER(name) = LOWER('Sarkar Pharmacy')
    LIMIT 1;
    
    -- Update existing records to use "Sarkar Pharmacy" store_id
    -- Only update records where store_id is NULL
    IF sarkar_pharmacy_id IS NOT NULL THEN
        UPDATE stock_transactions 
        SET store_id = sarkar_pharmacy_id 
        WHERE store_id IS NULL;
        
        UPDATE sales 
        SET store_id = sarkar_pharmacy_id 
        WHERE store_id IS NULL;
        
        UPDATE purchase_orders 
        SET store_id = sarkar_pharmacy_id 
        WHERE store_id IS NULL;
        
        UPDATE sales_return_orders 
        SET store_id = sarkar_pharmacy_id 
        WHERE store_id IS NULL;
        
        UPDATE opening_stock_orders 
        SET store_id = sarkar_pharmacy_id 
        WHERE store_id IS NULL;
        
        UPDATE transfer_in_orders 
        SET store_id = sarkar_pharmacy_id 
        WHERE store_id IS NULL;
        
        UPDATE stock_adjustment_orders 
        SET store_id = sarkar_pharmacy_id 
        WHERE store_id IS NULL;
        
        UPDATE misc_receive_orders 
        SET store_id = sarkar_pharmacy_id 
        WHERE store_id IS NULL;
    END IF;
END $$;

-- Step 4: Create index on store_id for better query performance
CREATE INDEX IF NOT EXISTS idx_stock_transactions_store_id ON stock_transactions(store_id);
CREATE INDEX IF NOT EXISTS idx_sales_store_id ON sales(store_id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_store_id ON purchase_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_sales_return_orders_store_id ON sales_return_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_opening_stock_orders_store_id ON opening_stock_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_transfer_in_orders_store_id ON transfer_in_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustment_orders_store_id ON stock_adjustment_orders(store_id);
CREATE INDEX IF NOT EXISTS idx_misc_receive_orders_store_id ON misc_receive_orders(store_id);

