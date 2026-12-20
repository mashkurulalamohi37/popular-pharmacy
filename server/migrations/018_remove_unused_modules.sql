-- Migration: Remove unused module tables
-- This migration drops tables related to removed modules:
-- - Stock Movements (view only, table kept as it's used by other features)
-- - Batch Transfers
-- - Cycle Counting
-- - Prescriptions
-- - Patients
-- - Goods Receipt Notes
-- - Purchase Orders (kept as referenced by accounts module)
-- - Supplier Returns (kept as part of Stock Operations module)

-- Drop batch transfer tables (if they exist)
DROP TABLE IF EXISTS public.batch_transfer_items CASCADE;
DROP TABLE IF EXISTS public.batch_transfers CASCADE;

-- Drop cycle counting tables (if they exist)
DROP TABLE IF EXISTS public.cycle_count_items CASCADE;
DROP TABLE IF EXISTS public.cycle_counts CASCADE;

-- Drop prescription tables (if they exist)
DROP TABLE IF EXISTS public.prescription_items CASCADE;
DROP TABLE IF EXISTS public.prescriptions CASCADE;

-- Drop patient table (if it exists)
DROP TABLE IF EXISTS public.patients CASCADE;

-- Drop goods receipt notes table (if it exists)
-- Note: This table might be referenced elsewhere, drop with caution
DROP TABLE IF EXISTS public.goods_receipt_notes CASCADE;

-- Note: The following tables are kept as they are referenced by other modules:
-- - stock_movements (used by sales, adjustments, etc.) - DO NOT DROP
-- - purchase_orders, purchase_order_items (referenced by accounts module) - DO NOT DROP
-- - supplier_return_orders, supplier_return_items (part of Stock Operations module) - DO NOT DROP
-- - suppliers (used by other modules) - DO NOT DROP
