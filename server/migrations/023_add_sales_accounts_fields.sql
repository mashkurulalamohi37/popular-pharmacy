-- Add amount_due and net_amount columns to sales table for accounts integration

-- Add amount_due column if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 
    FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'sales' 
    AND column_name = 'amount_due'
  ) THEN
    ALTER TABLE public.sales 
    ADD COLUMN amount_due DECIMAL(10,2) DEFAULT 0;
  END IF;
END $$;

-- Add net_amount column if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 
    FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'sales' 
    AND column_name = 'net_amount'
  ) THEN
    ALTER TABLE public.sales 
    ADD COLUMN net_amount DECIMAL(10,2) DEFAULT 0;
  END IF;
END $$;

-- Update existing sales to set net_amount = grand_total and amount_due = grand_total - amount_received
UPDATE public.sales
SET 
  net_amount = COALESCE(grand_total, 0),
  amount_due = GREATEST(0, COALESCE(grand_total, 0) - COALESCE(amount_received, 0))
WHERE net_amount IS NULL OR net_amount = 0;

-- Create index for amount_due for faster queries
CREATE INDEX IF NOT EXISTS idx_sales_amount_due ON public.sales(amount_due) WHERE amount_due > 0;
