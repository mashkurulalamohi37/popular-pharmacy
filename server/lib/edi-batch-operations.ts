import type { PoolClient } from 'pg';
import { query } from '../config/database.js';

/** Run SQL on a transaction client when provided, otherwise the shared pool. */
type DbQuery = (text: string, params?: unknown[]) => ReturnType<typeof query>;

/**
 * Get or create batch in edi_itemstock_dtl
 * Returns stockdtl_pk_no (equivalent to batch.id)
 *
 * @param txClient When provided (e.g. requisition receive), all reads/writes use this
 *   connection so the row is visible in the same transaction as {@link updateBatchQuantity}.
 *   Lookup is scoped by medicine_id, batch_no, expiry_date, and location_id so transfers
 *   credit the correct store (migration 080 unique key semantics).
 */
export async function getOrCreateBatch(
  medicineId: string,
  batchNumber: string,
  expiryDate: string,
  tradePrice: number,
  mrp: number,
  quantity: number,
  locationId: string,
  userId: number = 1,
  txClient?: PoolClient
): Promise<string> {
  const run: DbQuery = (text, params) =>
    (txClient ? txClient.query(text, params as []) : query(text, params as [])) as ReturnType<
      typeof query
    >;

  const medicineResult = await run(
    `SELECT id, item_pk_no, name, barcode, category FROM public.medicines WHERE id = $1`,
    [medicineId]
  );

  if (medicineResult.rows.length === 0) {
    throw new Error(`Medicine not found: ${medicineId}`);
  }

  const medicine = medicineResult.rows[0];
  let itemPkNo = medicine.item_pk_no;

  if (!itemPkNo) {
    const maxResult = await run('SELECT COALESCE(MAX(item_pk_no), 0) + 1 as next_pk FROM public.medicines');
    itemPkNo = maxResult.rows[0].next_pk;
    await run('UPDATE public.medicines SET item_pk_no = $1 WHERE id = $2', [itemPkNo, medicine.id]);
  }

  const suPkNo = null;

  let stockResult = await run(
    `SELECT stock_pk_no FROM public.edi_itemstock
     WHERE item_pk_no = $1 AND (su_pk_no = $2 OR (su_pk_no IS NULL AND $2 IS NULL)) AND status = 1`,
    [itemPkNo, suPkNo]
  );

  let stockPkNo: number;
  if (stockResult.rows.length === 0) {
    const insertResult = await run(
      `INSERT INTO public.edi_itemstock (
        stock_uid, item_barcode, item_pk_no, item_name, item_rate,
        su_pk_no, item_category, balance_qty, status, au_entry_by, au_entry_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, 0, 1, $8, CURRENT_TIMESTAMP
      ) RETURNING stock_pk_no`,
      [
        `STK-${itemPkNo}-${suPkNo || '0'}`,
        medicine.barcode || null,
        itemPkNo,
        medicine.name,
        tradePrice,
        suPkNo,
        medicine.category,
        userId,
      ]
    );
    stockPkNo = insertResult.rows[0].stock_pk_no;
  } else {
    stockPkNo = stockResult.rows[0].stock_pk_no;
    if (medicine.barcode) {
      await run(
        `UPDATE public.edi_itemstock
         SET item_barcode = $1
         WHERE stock_pk_no = $2
         AND (item_barcode IS NULL OR item_barcode != $1)`,
        [medicine.barcode, stockPkNo]
      );
    }
  }

  const detailResult = await run(
    `SELECT stockdtl_pk_no, balance_qty FROM public.edi_itemstock_dtl
     WHERE item_pk_no = $1
       AND batch_no = $2
       AND expiry_date IS NOT DISTINCT FROM ($3::date)
       AND location_id IS NOT DISTINCT FROM ($4::uuid)
       AND medicine_id = $5::uuid
       AND status = 1
     LIMIT 1`,
    [itemPkNo, batchNumber, expiryDate, locationId, medicineId]
  );

  if (detailResult.rows.length === 0) {
    const uid = `DTL-${itemPkNo}-${batchNumber}-${locationId?.slice(0, 8) || '0'}`;
    const insertResult = await run(
      `INSERT INTO public.edi_itemstock_dtl (
        stock_pk_no, stockdtl_uid, item_barcode, item_pk_no, item_name,
        batch_no, expiry_date, item_rate, trade_price, mrp,
        balance_qty, status, su_pk_no,
        item_category, medicine_id, location_id,
        au_entry_by, au_entry_at, created_at, updated_at
      ) VALUES (
        $1, LEFT($2, 50), $3, $4, $5,
        $6, $7::date, $8::double precision, $8::double precision, $9::double precision,
        $10::double precision, 1, $11::integer,
        $12, $13::uuid, $14::uuid,
        $15::integer, CURRENT_TIMESTAMP, NOW(), NOW()
      ) RETURNING stockdtl_pk_no`,
      [
        stockPkNo,
        uid,
        medicine.barcode || null,
        itemPkNo,
        medicine.name,
        batchNumber,
        expiryDate,
        tradePrice,
        mrp,
        quantity,
        suPkNo,
        medicine.category,
        medicineId,
        locationId,
        userId,
      ]
    );

    await updateItemStockBalance(stockPkNo, run);

    return insertResult.rows[0].stockdtl_pk_no.toString();
  }

  return detailResult.rows[0].stockdtl_pk_no.toString();
}

/**
 * Resolve a batch identifier into the matching edi_itemstock_dtl primary key
 * (stockdtl_pk_no). After migration 080, public.batches is a VIEW over
 * edi_itemstock_dtl and the only canonical id is edi_itemstock_dtl.id (UUID).
 * Callers may still pass a numeric stockdtl_pk_no for legacy stock_movements
 * rows, so the lookup falls back to that.
 *
 * Returns null if neither lookup succeeds.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(s: unknown): boolean {
  return typeof s === 'string' && UUID_RE.test(s);
}

async function resolveStockdtlPkNo(
  batchOrStockdtlId: string,
  run: DbQuery
): Promise<string | null> {
  if (isUuid(batchOrStockdtlId)) {
    const r = await run(
      `SELECT stockdtl_pk_no FROM public.edi_itemstock_dtl
        WHERE id = $1 AND status = 1
        LIMIT 1`,
      [batchOrStockdtlId],
    );
    return r.rows[0]?.stockdtl_pk_no?.toString() ?? null;
  }
  const r = await run(
    `SELECT stockdtl_pk_no FROM public.edi_itemstock_dtl
      WHERE stockdtl_pk_no = $1 AND status = 1
      LIMIT 1`,
    [batchOrStockdtlId],
  );
  return r.rows[0]?.stockdtl_pk_no?.toString() ?? null;
}

/**
 * Update batch quantity. Single source of truth: public.edi_itemstock_dtl.
 * Accepts either a UUID (the canonical id) or a numeric stockdtl_pk_no for
 * backwards compatibility.
 *
 * @param client Optional transaction client so stock updates participate in the same
 *   BEGIN/COMMIT as the caller (e.g. requisition issue/receive).
 */
export async function updateBatchQuantity(
  batchOrStockdtlId: string,
  quantityChange: number,
  movementType: string,
  userId: number = 1,
  client?: PoolClient
): Promise<void> {
  const run: DbQuery = (text, params) =>
    (client ? client.query(text, params as []) : query(text, params as [])) as ReturnType<typeof query>;

  const stockdtlPkNo = await resolveStockdtlPkNo(batchOrStockdtlId, run);
  if (!stockdtlPkNo) {
    throw new Error(`Cannot resolve stock batch id for quantity update: ${batchOrStockdtlId}`);
  }
  switch (movementType) {
    case 'opening_stock':
      await run(
        `UPDATE public.edi_itemstock_dtl
         SET opening_qty = opening_qty + $1,
             balance_qty = balance_qty + $1,
             opening_date = COALESCE(opening_date, CURRENT_DATE),
             au_update_by = $2,
             au_update_at = CURRENT_TIMESTAMP
         WHERE stockdtl_pk_no = $3`,
        [quantityChange, userId, stockdtlPkNo]
      );
      break;
    case 'receive':
    case 'misc_receive':
    case 'stock_return_receive': {
      const addQty = quantityChange < 0 ? -quantityChange : quantityChange;
      if (addQty <= 0) break;
      await run(
        `UPDATE public.edi_itemstock_dtl
         SET recieve_qty = recieve_qty + $1,
             balance_qty = balance_qty + $1,
             au_update_by = $2,
             au_update_at = CURRENT_TIMESTAMP
         WHERE stockdtl_pk_no = $3`,
        [addQty, userId, stockdtlPkNo]
      );
      break;
    }
    case 'transfer_in':
      await run(
        `UPDATE public.edi_itemstock_dtl
         SET transfer_in_qty = transfer_in_qty + $1,
             balance_qty = balance_qty + $1,
             au_update_by = $2,
             au_update_at = CURRENT_TIMESTAMP
         WHERE stockdtl_pk_no = $3`,
        [quantityChange, userId, stockdtlPkNo]
      );
      break;
    case 'issue':
    case 'dispense_out':
      await run(
        `UPDATE public.edi_itemstock_dtl
         SET issue_qty = issue_qty + $1,
             balance_qty = balance_qty - $1,
             au_update_by = $2,
             au_update_at = CURRENT_TIMESTAMP
         WHERE stockdtl_pk_no = $3`,
        [quantityChange, userId, stockdtlPkNo]
      );
      break;
    case 'transfer_out':
      await run(
        `UPDATE public.edi_itemstock_dtl
         SET transfer_out_qty = transfer_out_qty + $1,
             balance_qty = balance_qty - $1,
             au_update_by = $2,
             au_update_at = CURRENT_TIMESTAMP
         WHERE stockdtl_pk_no = $3`,
        [quantityChange, userId, stockdtlPkNo]
      );
      break;
    case 'damage_wastage':
      await run(
        `UPDATE public.edi_itemstock_dtl
         SET damage_qty = damage_qty + $1,
             balance_qty = balance_qty - $1,
             au_update_by = $2,
             au_update_at = CURRENT_TIMESTAMP
         WHERE stockdtl_pk_no = $3`,
        [quantityChange, userId, stockdtlPkNo]
      );
      break;
    case 'adjustment_positive':
    case 'write_on':
      await run(
        `UPDATE public.edi_itemstock_dtl
         SET write_on_qty = write_on_qty + $1,
             balance_qty = balance_qty + $1,
             au_update_by = $2,
             au_update_at = CURRENT_TIMESTAMP
         WHERE stockdtl_pk_no = $3`,
        [quantityChange, userId, stockdtlPkNo]
      );
      break;
    case 'adjustment_negative':
    case 'write_off':
      await run(
        `UPDATE public.edi_itemstock_dtl
         SET write_off_qty = write_off_qty + $1,
             balance_qty = balance_qty - $1,
             au_update_by = $2,
             au_update_at = CURRENT_TIMESTAMP
         WHERE stockdtl_pk_no = $3`,
        [quantityChange, userId, stockdtlPkNo]
      );
      break;
    case 'purchase_return':
    case 'supplier_return': {
      const absQty = quantityChange < 0 ? -quantityChange : quantityChange;
      if (absQty <= 0) break;
      // Stock leaving the store (return to supplier). Use issue_qty — NOT recieve_return_qty,
      // because balance_qty is recalculated as (+ recieve_return_qty) which would increase stock.
      if (quantityChange < 0) {
        await run(
          `UPDATE public.edi_itemstock_dtl
           SET issue_qty = issue_qty + $1,
               balance_qty = balance_qty - $1,
               au_update_by = $2,
               au_update_at = CURRENT_TIMESTAMP
           WHERE stockdtl_pk_no = $3`,
          [absQty, userId, stockdtlPkNo]
        );
      } else {
        await run(
          `UPDATE public.edi_itemstock_dtl
           SET issue_qty = GREATEST(0, issue_qty - $1),
               balance_qty = balance_qty + $1,
               au_update_by = $2,
               au_update_at = CURRENT_TIMESTAMP
           WHERE stockdtl_pk_no = $3`,
          [absQty, userId, stockdtlPkNo]
        );
      }
      break;
    }
  }

  // Recalculate balance
  await run(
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
     )
     WHERE stockdtl_pk_no = $1`,
    [stockdtlPkNo]
  );

  // Get stock_pk_no and update item stock
  const stockResult = await run(
    `SELECT stock_pk_no FROM public.edi_itemstock_dtl WHERE stockdtl_pk_no = $1`,
    [stockdtlPkNo]
  );

  if (stockResult.rows.length > 0) {
    await updateItemStockBalance(stockResult.rows[0].stock_pk_no, run);
  }
}

/**
 * Update item stock balance from batch details
 */
async function updateItemStockBalance(stockPkNo: number, run: DbQuery): Promise<void> {
  await run(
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
}

/**
 * Get a batch row by id. Single source of truth: public.edi_itemstock_dtl.
 * Accepts either a UUID (canonical edi_itemstock_dtl.id) or a numeric
 * stockdtl_pk_no for backwards compatibility. Returns null if not found.
 *
 * The returned shape mirrors the legacy contract so callers don't have to
 * care that batches is now a view.
 */
export async function getBatchById(batchOrStockdtlId: string) {
  const isUuidId = isUuid(batchOrStockdtlId);
  const result = await query(
    `SELECT
      eisd.id::text         AS id,
      eisd.batch_no         AS batch_number,
      eisd.expiry_date,
      eisd.trade_price       AS trade_price,
      eisd.balance_qty      AS quantity,
      eisd.item_pk_no,
      eisd.medicine_id      AS medicine_id,
      eisd.location_id      AS location_id,
      eisd.mrp              AS mrp,
      eisd.supplier_id      AS supplier_id,
      eisd.status
    FROM public.edi_itemstock_dtl eisd
    WHERE ${isUuidId ? 'eisd.id = $1' : 'eisd.stockdtl_pk_no = $1'}
      AND eisd.status = 1`,
    [batchOrStockdtlId]
  );
  return result.rows[0] || null;
}

/**
 * Find batches for a medicine + location, sorted FIFO (earliest expiry first).
 * Returns canonical UUID ids (post-migration-080).
 */
export async function findBatchesByMedicine(
  medicineId: string,
  locationId: string,
  minQuantity: number = 0
) {
  const result = await query(
    `SELECT
      eisd.id::text       AS id,
      eisd.batch_no       AS batch_number,
      eisd.expiry_date,
      eisd.trade_price     AS trade_price,
      eisd.mrp            AS mrp,
      eisd.balance_qty    AS quantity,
      eisd.item_pk_no,
      eisd.medicine_id    AS medicine_id,
      eisd.location_id    AS location_id
    FROM public.edi_itemstock_dtl eisd
    WHERE eisd.medicine_id = $1
      AND (eisd.location_id = $2 OR ($2 IS NULL))
      AND eisd.balance_qty > $3
      AND eisd.status = 1
    ORDER BY eisd.expiry_date ASC NULLS LAST, eisd.au_entry_at ASC`,
    [medicineId, locationId || null, minQuantity]
  );
  return result.rows;
}

