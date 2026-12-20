-- Add batch_id and grn_number to purchase_return_items for batch-level tracking
ALTER TABLE purchase_return_items 
ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES public.batches(id),
ADD COLUMN IF NOT EXISTS batch_number VARCHAR(100),
ADD COLUMN IF NOT EXISTS grn_number VARCHAR(100);

-- Add supplier_invoice_no and supplier_invoice_date to purchase_return_orders
ALTER TABLE purchase_return_orders
ADD COLUMN IF NOT EXISTS supplier_invoice_no VARCHAR(100),
ADD COLUMN IF NOT EXISTS supplier_invoice_date DATE,
ADD COLUMN IF NOT EXISTS grn_number VARCHAR(100);

-- Create index for batch_id
CREATE INDEX IF NOT EXISTS idx_purchase_return_items_batch ON purchase_return_items(batch_id);
CREATE INDEX IF NOT EXISTS idx_purchase_return_items_grn ON purchase_return_items(grn_number);
CREATE INDEX IF NOT EXISTS idx_purchase_return_orders_grn ON purchase_return_orders(grn_number);

