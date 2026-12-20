-- Ensure stock_movements.id gets a value when INSERT omits it (matches 009_sales_tables intent).
ALTER TABLE public.stock_movements
  ALTER COLUMN id SET DEFAULT gen_random_uuid();
