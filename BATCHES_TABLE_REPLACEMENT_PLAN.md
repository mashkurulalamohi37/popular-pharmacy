# Batches Table Replacement Plan

## Overview
Replacing `batches` table with `edi_itemstock_dtl` table throughout the application.

## Mapping
- `batches.id` → `edi_itemstock_dtl.stockdtl_pk_no`
- `batches.medicine_id` → `edi_itemstock_dtl.item_pk_no` (via medicines table)
- `batches.location_id` → `edi_itemstock_dtl.su_pk_no` (currently NULL, can be mapped)
- `batches.batch_number` → `edi_itemstock_dtl.batch_no`
- `batches.quantity` → `edi_itemstock_dtl.balance_qty`
- `batches.cost_price` → `edi_itemstock_dtl.item_rate`
- `batches.mrp` → Get from `medicines.unit_price` or add to edi_itemstock_dtl
- `batches.expiry_date` → `edi_itemstock_dtl.expiry_date`

## Status

### ✅ Completed
1. Created `edi-batch-operations.ts` helper functions
2. Updated opening stock approval route
3. Updated sales route
4. Updated transfer out route
5. Updated inventory batches endpoint
6. Updated batch-stock-report endpoint

### ⚠️ Remaining
1. Update all other stock operations (adjustments, misc receive, transfer in, etc.)
2. Update stock movements queries
3. Update any other routes using batches table
4. Create migration to drop batches table
5. Update frontend if needed

## Helper Functions Available
- `getOrCreateBatch()` - Get or create batch in edi_itemstock_dtl
- `updateBatchQuantity()` - Update batch quantity with movement type
- `findBatchesByMedicine()` - Find batches by medicine (FIFO)
- `getBatchById()` - Get batch by stockdtl_pk_no

