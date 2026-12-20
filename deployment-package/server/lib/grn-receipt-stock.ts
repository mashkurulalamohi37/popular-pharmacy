import type { PoolClient } from 'pg';
import { syncStockToEdiItemstock } from './edi-stock-sync.js';

/**
 * Post GRN receipt into public.batches, stock_movements, optional PO received qty, and EDI sync.
 * Call only from GRN approve (or legacy repair); not on draft create.
 */
export async function applyGrnReceiptStock(
  client: PoolClient,
  params: {
    grnNumber: string;
    supplierId: string;
    locationId: string;
    purchaseOrderId: string | null;
    items: any[];
    userId: string;
  }
): Promise<void> {
  const { grnNumber, supplierId, locationId, purchaseOrderId, items, userId } = params;
  const numericUserId = 1;

  for (const item of items) {
    const medicineId = item.medicine_id;
    if (!medicineId) continue;

    const medicineResult = await client.query('SELECT id, name FROM public.medicines WHERE id = $1', [medicineId]);
    if (medicineResult.rows.length === 0) continue;

    const medicine = medicineResult.rows[0] as { id: string; name: string };

    for (const batch of item.batches || []) {
      if (!batch.batch_no || !batch.expire_date || batch.receive_qty == null || batch.rate == null) {
        continue;
      }

      const receiveQty = parseInt(String(batch.receive_qty), 10) || 0;
      const freeQty = parseInt(String(batch.free_qty || batch.bonus_qty || '0'), 10) || 0;
      const totalQty = receiveQty + freeQty;
      if (totalQty <= 0) continue;

      const tradePrice = parseFloat(String(batch.rate)) || 0;
      const mrp = parseFloat(String(batch.mrp || batch.rate)) || tradePrice;

      // Post-migration-080: public.batches is a VIEW; stock lives in
      // edi_itemstock_dtl. We update an active row if it already matches
      // (medicine_id, location_id, batch_no), otherwise insert a fresh row.
      const itemPkResult = await client.query(
        `SELECT item_pk_no, name, category, barcode FROM public.medicines WHERE id = $1`,
        [medicineId]
      );
      const itemPkNo = itemPkResult.rows[0]?.item_pk_no ?? null;
      const itemName = itemPkResult.rows[0]?.name ?? null;
      const itemCategory = itemPkResult.rows[0]?.category ?? null;
      const itemBarcode = itemPkResult.rows[0]?.barcode ?? null;

      const existingBatchResult = await client.query(
        `SELECT id FROM public.edi_itemstock_dtl
          WHERE medicine_id = $1
            AND (location_id = $2 OR ($2 IS NULL AND location_id IS NULL))
            AND batch_no = $3
            AND status = 1
          LIMIT 1`,
        [medicineId, locationId, batch.batch_no]
      );

      let batchId: string;
      if (existingBatchResult.rows.length > 0) {
        batchId = existingBatchResult.rows[0].id;
        await client.query(
          `UPDATE public.edi_itemstock_dtl
              SET balance_qty = balance_qty + $1,
                  recieve_qty = recieve_qty + $1,
                  trade_price  = $2::numeric,
                  item_rate   = $2::double precision,
                  mrp         = $3::numeric,
                  supplier_id = $4,
                  grn_number  = $5,
                  received_date = CURRENT_DATE,
                  updated_at  = NOW(),
                  au_update_at = CURRENT_TIMESTAMP
            WHERE id = $6`,
          [totalQty, tradePrice, mrp, supplierId, grnNumber, batchId]
        );
      } else {
        const stockdtlUid = `DTL-${itemPkNo ?? '0'}-${batch.batch_no}`.slice(0, 50);
        const newBatchResult = await client.query(
          `INSERT INTO public.edi_itemstock_dtl (
            medicine_id, location_id, batch_no, expiry_date,
            mrp, trade_price, item_rate,
            balance_qty, recieve_qty,
            supplier_id, grn_number, received_date,
            item_pk_no, item_name, item_category, item_barcode,
            stockdtl_uid, status, au_entry_by, au_entry_at, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4,
            $5::numeric, $6::numeric, $6::double precision,
            $7, $7,
            $8, $9, CURRENT_DATE,
            $10, $11, $12, $13,
            $14,
            1, 1, CURRENT_TIMESTAMP, NOW(), NOW()
          ) RETURNING id`,
          [
            medicineId, locationId, batch.batch_no, batch.expire_date,
            mrp, tradePrice,
            totalQty,
            supplierId, grnNumber,
            itemPkNo, itemName, itemCategory, itemBarcode,
            stockdtlUid,
          ]
        );
        batchId = newBatchResult.rows[0].id;
      }

      await client.query(
        `INSERT INTO public.stock_movements (
          batch_id, location_id, movement_type, quantity, reference_number, notes, user_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          batchId,
          locationId,
          'purchase_in',
          totalQty,
          grnNumber,
          `GRN: ${grnNumber} - ${medicine.name}`,
          userId,
        ]
      );

      try {
        await syncStockToEdiItemstock(String(batchId), 'receive', totalQty, numericUserId);
      } catch (e) {
        console.warn('GRN EDI sync (non-fatal):', e);
      }
    }

    if (purchaseOrderId && item.po_item_id) {
      const totalReceived = (item.batches || []).reduce((sum: number, b: any) => {
        return (
          sum +
          (parseInt(String(b.receive_qty || 0), 10) || 0) +
          (parseInt(String(b.free_qty || b.bonus_qty || 0), 10) || 0)
        );
      }, 0);

      await client.query(
        `UPDATE public.purchase_order_items 
         SET quantity_received = COALESCE(quantity_received, 0) + $1
         WHERE id = $2`,
        [totalReceived, item.po_item_id]
      );
    }
  }

  if (purchaseOrderId) {
    const poItemsResult = await client.query(
      `SELECT 
        SUM(quantity_ordered) as total_ordered,
        SUM(quantity_received) as total_received
      FROM public.purchase_order_items
      WHERE purchase_order_id = $1`,
      [purchaseOrderId]
    );

    if (poItemsResult.rows.length > 0) {
      const row = poItemsResult.rows[0] as { total_ordered: string | null; total_received: string | null };
      const total_ordered = Number(row.total_ordered ?? 0);
      const total_received = Number(row.total_received ?? 0);
      const allReceived = total_received >= total_ordered && total_ordered > 0;
      const partialReceived = total_received > 0 && total_received < total_ordered;

      await client.query(
        `UPDATE public.purchase_orders 
         SET status = $1, updated_at = now()
         WHERE id = $2`,
        [allReceived ? 'received' : partialReceived ? 'partial' : 'sent', purchaseOrderId]
      );
    }
  }
}
