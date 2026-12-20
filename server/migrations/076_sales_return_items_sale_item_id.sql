-- Link each return line to the POS sale line so approval restores the same batch / EDI stock.

ALTER TABLE public.sales_return_items
  ADD COLUMN IF NOT EXISTS sale_item_id UUID REFERENCES public.sale_items(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sales_return_items_sale_item ON public.sales_return_items(sale_item_id);
