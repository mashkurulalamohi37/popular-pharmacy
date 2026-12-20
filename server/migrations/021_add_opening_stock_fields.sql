-- Add missing fields to opening_stock_items table
-- Batch number already exists, but ensure it's required at application level
-- Add pack_quantity, pack_size, supplier_id columns

DO $$ 
BEGIN
    -- Add pack_quantity column if it doesn't exist
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'opening_stock_items' 
        AND column_name = 'pack_quantity'
    ) THEN
        ALTER TABLE public.opening_stock_items 
        ADD COLUMN pack_quantity INTEGER;
    END IF;

    -- Add pack_size column if it doesn't exist
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'opening_stock_items' 
        AND column_name = 'pack_size'
    ) THEN
        ALTER TABLE public.opening_stock_items 
        ADD COLUMN pack_size TEXT;
    END IF;

    -- Add supplier_id column if it doesn't exist (link to suppliers table)
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'opening_stock_items' 
        AND column_name = 'supplier_id'
    ) THEN
        ALTER TABLE public.opening_stock_items 
        ADD COLUMN supplier_id UUID REFERENCES public.suppliers(id);
        
        CREATE INDEX IF NOT EXISTS idx_opening_stock_items_supplier 
        ON public.opening_stock_items(supplier_id);
    END IF;

    -- Ensure batch_number can be set (it already exists, but we're noting it here)
    -- cost_price already exists as DECIMAL(10,2), which is what we need for Purchase Rate
END $$;
