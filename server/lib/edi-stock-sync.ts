import { query } from '../config/database.js';

/**
 * Sync stock to edi_itemstock tables when batch operations occur
 */
export async function syncStockToEdiItemstock(
  batchId: string,
  movementType: string,
  quantity: number,
  userId: number = 1
): Promise<void> {
  try {
    // Get medicine and batch information
    const batchResult = await query(
      `SELECT 
        m.id as medicine_id,
        m.item_pk_no,
        m.name,
        m.barcode,
        m.category,
        b.location_id,
        b.batch_number,
        b.expiry_date,
        b.trade_price,
        b.quantity,
        b.mrp
      FROM public.batches b
      JOIN public.medicines m ON m.id = b.medicine_id
      WHERE b.id = $1`,
      [batchId]
    );

    if (batchResult.rows.length === 0) {
      throw new Error(`Batch not found: ${batchId}`);
    }

    const medicine = batchResult.rows[0];
    let itemPkNo = medicine.item_pk_no;

    // Ensure item_pk_no exists
    if (!itemPkNo) {
      const maxResult = await query(
        'SELECT COALESCE(MAX(item_pk_no), 0) + 1 as next_pk FROM public.medicines'
      );
      itemPkNo = maxResult.rows[0].next_pk;
      await query(
        'UPDATE public.medicines SET item_pk_no = $1 WHERE id = $2',
        [itemPkNo, medicine.medicine_id]
      );
    }

    const suPkNo = null; // Can be mapped to location_id later if needed

    // Get or create item stock record
    let stockResult = await query(
      `SELECT stock_pk_no FROM public.edi_itemstock
       WHERE item_pk_no = $1 AND (su_pk_no = $2 OR (su_pk_no IS NULL AND $2 IS NULL))`,
      [itemPkNo, suPkNo]
    );

    let stockPkNo: number;
    if (stockResult.rows.length === 0) {
      const insertResult = await query(
        `INSERT INTO public.edi_itemstock (
          stock_uid, item_barcode, item_pk_no, item_name, item_rate,
          su_pk_no, item_category, balance_qty, status, au_entry_by, au_entry_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, 0, 1, $8, CURRENT_TIMESTAMP
        ) RETURNING stock_pk_no`,
        [
          `STK-${itemPkNo}-${suPkNo || '0'}`,
          medicine.barcode || null, // Use medicine barcode
          itemPkNo,
          medicine.name,
          medicine.trade_price,
          suPkNo,
          medicine.category,
          userId
        ]
      );
      stockPkNo = insertResult.rows[0].stock_pk_no;
    } else {
      stockPkNo = stockResult.rows[0].stock_pk_no;
      // Update barcode if it's different
      if (medicine.barcode) {
        await query(
          `UPDATE public.edi_itemstock 
           SET item_barcode = $1 
           WHERE stock_pk_no = $2 
           AND (item_barcode IS NULL OR item_barcode != $1)`,
          [medicine.barcode, stockPkNo]
        );
      }
    }

    // Check if batch detail record exists
    const detailResult = await query(
      `SELECT stockdtl_pk_no, balance_qty FROM public.edi_itemstock_dtl
       WHERE item_pk_no = $1 AND batch_no = $2 
       AND (su_pk_no = $3 OR (su_pk_no IS NULL AND $3 IS NULL))`,
      [itemPkNo, medicine.batch_number, suPkNo]
    );

    if (detailResult.rows.length === 0) {
      // Create new batch detail record
      // For opening stock, set opening_qty; for others, set recieve_qty
      const openingQty = movementType === 'opening_stock' ? quantity : 0;
      const recieveQty = movementType === 'receive' || movementType === 'misc_receive' ? quantity : 0;
      const transferInQty = movementType === 'transfer_in' ? quantity : 0;
      
      await query(
        `INSERT INTO public.edi_itemstock_dtl (
          stock_pk_no, stockdtl_uid, item_barcode, item_pk_no, item_name,
          batch_no, expiry_date, item_rate, opening_qty, recieve_qty, transfer_in_qty, balance_qty, 
          status, su_pk_no, item_category, au_entry_by, au_entry_at, opening_date
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 1, $13, $14, $15, CURRENT_TIMESTAMP, $16
        )`,
        [
          stockPkNo,
          `DTL-${itemPkNo}-${medicine.batch_number}-${suPkNo || '0'}`,
          medicine.barcode || null, // Use medicine barcode
          itemPkNo,
          medicine.name,
          medicine.batch_number, // Use batch_number from batches table (should be B########MMYY format)
          medicine.expiry_date,
          medicine.trade_price,
          openingQty,
          recieveQty,
          transferInQty,
          quantity, // Initial balance
          suPkNo,
          medicine.category,
          userId,
          movementType === 'opening_stock' ? new Date().toISOString().split('T')[0] : null
        ]
      );
    } else {
      const existingDtl = detailResult.rows[0];

      // Update based on movement type - update the specific quantity field
      switch (movementType) {
        case 'opening_stock':
          await query(
            `UPDATE public.edi_itemstock_dtl
             SET opening_qty = opening_qty + $1,
                 balance_qty = balance_qty + $1,
                 opening_date = COALESCE(opening_date, CURRENT_DATE),
                 au_update_by = $2,
                 au_update_at = CURRENT_TIMESTAMP
             WHERE stockdtl_pk_no = $3`,
            [quantity, userId, existingDtl.stockdtl_pk_no]
          );
          break;
        case 'receive':
        case 'misc_receive':
          await query(
            `UPDATE public.edi_itemstock_dtl
             SET recieve_qty = recieve_qty + $1,
                 balance_qty = balance_qty + $1,
                 au_update_by = $2,
                 au_update_at = CURRENT_TIMESTAMP
             WHERE stockdtl_pk_no = $3`,
            [quantity, userId, existingDtl.stockdtl_pk_no]
          );
          break;
        case 'transfer_in':
          await query(
            `UPDATE public.edi_itemstock_dtl
             SET transfer_in_qty = transfer_in_qty + $1,
                 balance_qty = balance_qty + $1,
                 au_update_by = $2,
                 au_update_at = CURRENT_TIMESTAMP
             WHERE stockdtl_pk_no = $3`,
            [quantity, userId, existingDtl.stockdtl_pk_no]
          );
          break;
        case 'issue':
        case 'dispense_out':
          await query(
            `UPDATE public.edi_itemstock_dtl
             SET issue_qty = issue_qty + $1,
                 balance_qty = balance_qty - $1,
                 au_update_by = $2,
                 au_update_at = CURRENT_TIMESTAMP
             WHERE stockdtl_pk_no = $3`,
            [quantity, userId, existingDtl.stockdtl_pk_no]
          );
          break;
        case 'transfer_out':
          await query(
            `UPDATE public.edi_itemstock_dtl
             SET transfer_out_qty = transfer_out_qty + $1,
                 balance_qty = balance_qty - $1,
                 au_update_by = $2,
                 au_update_at = CURRENT_TIMESTAMP
             WHERE stockdtl_pk_no = $3`,
            [quantity, userId, existingDtl.stockdtl_pk_no]
          );
          break;
        case 'damage_wastage':
          await query(
            `UPDATE public.edi_itemstock_dtl
             SET damage_qty = damage_qty + $1,
                 balance_qty = balance_qty - $1,
                 au_update_by = $2,
                 au_update_at = CURRENT_TIMESTAMP
             WHERE stockdtl_pk_no = $3`,
            [quantity, userId, existingDtl.stockdtl_pk_no]
          );
          break;
        case 'adjustment_positive':
        case 'write_on':
          await query(
            `UPDATE public.edi_itemstock_dtl
             SET write_on_qty = write_on_qty + $1,
                 balance_qty = balance_qty + $1,
                 au_update_by = $2,
                 au_update_at = CURRENT_TIMESTAMP
             WHERE stockdtl_pk_no = $3`,
            [quantity, userId, existingDtl.stockdtl_pk_no]
          );
          break;
        case 'adjustment_negative':
        case 'write_off':
          await query(
            `UPDATE public.edi_itemstock_dtl
             SET write_off_qty = write_off_qty + $1,
                 balance_qty = balance_qty - $1,
                 au_update_by = $2,
                 au_update_at = CURRENT_TIMESTAMP
             WHERE stockdtl_pk_no = $3`,
            [quantity, userId, existingDtl.stockdtl_pk_no]
          );
          break;
        case 'issue_return_qty':
        case 'sales_return':
          await query(
            `UPDATE public.edi_itemstock_dtl
             SET issue_return_qty = issue_return_qty + $1,
                 balance_qty = balance_qty + $1,
                 au_update_by = $2,
                 au_update_at = CURRENT_TIMESTAMP
             WHERE stockdtl_pk_no = $3`,
            [quantity, userId, existingDtl.stockdtl_pk_no]
          );
          break;
        case 'recieve_return_qty':
        case 'purchase_return':
        case 'supplier_return':
          await query(
            `UPDATE public.edi_itemstock_dtl
             SET recieve_return_qty = recieve_return_qty + $1,
                 balance_qty = balance_qty - $1,
                 au_update_by = $2,
                 au_update_at = CURRENT_TIMESTAMP
             WHERE stockdtl_pk_no = $3`,
            [quantity, userId, existingDtl.stockdtl_pk_no]
          );
          break;
        case 'purchase_return_reversal':
        case 'supplier_return_reversal':
          await query(
            `UPDATE public.edi_itemstock_dtl
             SET recieve_return_qty = GREATEST(0, recieve_return_qty - $1),
                 balance_qty = balance_qty + $1,
                 au_update_by = $2,
                 au_update_at = CURRENT_TIMESTAMP
             WHERE stockdtl_pk_no = $3`,
            [quantity, userId, existingDtl.stockdtl_pk_no]
          );
          break;
      }
      
      // Update barcode if it's different
      if (medicine.barcode) {
        await query(
          `UPDATE public.edi_itemstock_dtl 
           SET item_barcode = $1 
           WHERE stockdtl_pk_no = $2 
           AND (item_barcode IS NULL OR item_barcode != $1)`,
          [medicine.barcode, existingDtl.stockdtl_pk_no]
        );
      }
      
      // Recalculate balance from all quantity fields to ensure accuracy
      await query(
        `UPDATE public.edi_itemstock_dtl
         SET balance_qty = GREATEST(0, 
           opening_qty + 
           recieve_qty - 
           issue_qty + 
           recieve_return_qty - 
           issue_return_qty - 
           damage_qty + 
           write_on_qty - 
           write_off_qty + 
           transfer_in_qty - 
           transfer_out_qty
         ),
         au_update_at = CURRENT_TIMESTAMP
         WHERE stockdtl_pk_no = $1`,
        [existingDtl.stockdtl_pk_no]
      );
    }

    // Update item stock - aggregate all quantities from batch details (only active records)
    await query(
      `UPDATE public.edi_itemstock
       SET 
         opening_qty = (
           SELECT COALESCE(SUM(opening_qty), 0)
           FROM public.edi_itemstock_dtl
           WHERE stock_pk_no = $1 AND status = 1
         ),
         recieve_qty = (
           SELECT COALESCE(SUM(recieve_qty), 0)
           FROM public.edi_itemstock_dtl
           WHERE stock_pk_no = $1 AND status = 1
         ),
         issue_qty = (
           SELECT COALESCE(SUM(issue_qty), 0)
           FROM public.edi_itemstock_dtl
           WHERE stock_pk_no = $1 AND status = 1
         ),
         recieve_return_qty = (
           SELECT COALESCE(SUM(recieve_return_qty), 0)
           FROM public.edi_itemstock_dtl
           WHERE stock_pk_no = $1 AND status = 1
         ),
         issue_return_qty = (
           SELECT COALESCE(SUM(issue_return_qty), 0)
           FROM public.edi_itemstock_dtl
           WHERE stock_pk_no = $1 AND status = 1
         ),
         damage_qty = (
           SELECT COALESCE(SUM(damage_qty), 0)
           FROM public.edi_itemstock_dtl
           WHERE stock_pk_no = $1 AND status = 1
         ),
         write_on_qty = (
           SELECT COALESCE(SUM(write_on_qty), 0)
           FROM public.edi_itemstock_dtl
           WHERE stock_pk_no = $1 AND status = 1
         ),
         write_off_qty = (
           SELECT COALESCE(SUM(write_off_qty), 0)
           FROM public.edi_itemstock_dtl
           WHERE stock_pk_no = $1 AND status = 1
         ),
         transfer_in_qty = (
           SELECT COALESCE(SUM(transfer_in_qty), 0)
           FROM public.edi_itemstock_dtl
           WHERE stock_pk_no = $1 AND status = 1
         ),
         transfer_out_qty = (
           SELECT COALESCE(SUM(transfer_out_qty), 0)
           FROM public.edi_itemstock_dtl
           WHERE stock_pk_no = $1 AND status = 1
         ),
         balance_qty = (
           SELECT COALESCE(SUM(balance_qty), 0)
           FROM public.edi_itemstock_dtl
           WHERE stock_pk_no = $1 AND status = 1
         ),
         item_rate = (
           SELECT COALESCE(AVG(item_rate), 0)
           FROM public.edi_itemstock_dtl
           WHERE stock_pk_no = $1 AND status = 1
         ),
         au_update_at = CURRENT_TIMESTAMP
       WHERE stock_pk_no = $1`,
      [stockPkNo]
    );
  } catch (error) {
    console.error('Error syncing stock to edi_itemstock:', error);
    throw error;
  }
}

