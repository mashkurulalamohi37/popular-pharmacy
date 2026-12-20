-- Fix: Ensure customer_id and customer_phone columns exist in sales table
-- This migration is idempotent and can be run multiple times safely

-- Ensure customers table exists first (should already exist from 015_customers.sql)
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  email TEXT,
  address TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Add customer_id column if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 
    FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'sales' 
    AND column_name = 'customer_id'
  ) THEN
    ALTER TABLE public.sales 
    ADD COLUMN customer_id UUID REFERENCES public.customers(id);
  END IF;
END $$;

-- Add customer_phone column if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 
    FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'sales' 
    AND column_name = 'customer_phone'
  ) THEN
    ALTER TABLE public.sales 
    ADD COLUMN customer_phone TEXT;
  END IF;
END $$;

-- Create index if it doesn't exist
CREATE INDEX IF NOT EXISTS idx_sales_customer ON public.sales(customer_id);
