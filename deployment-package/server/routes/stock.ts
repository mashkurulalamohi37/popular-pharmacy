import express from 'express';
import type { PoolClient } from 'pg';
import { query, getClient } from '../config/database.js';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import { getReqTenantId, assertLocationInTenant, assertSupplierInTenant } from '../lib/tenant-scope.js';
import {
  assertStoreScopedStockEntry,
  assertGrnInTenant,
  assertStockOperationOrderInTenant,
  sqlStoreEntryTenantJoin,
} from '../lib/stock-tenant-scope.js';
import { getSafeErrorMessage } from '../lib/errors.js';
import { v4 as uuidv4 } from 'uuid';
import { getOrCreateBatch, updateBatchQuantity, findBatchesByMedicine, getBatchById } from '../lib/edi-batch-operations.js';
import { syncStockToEdiItemstock } from '../lib/edi-stock-sync.js';
import { applyGrnReceiptStock } from '../lib/grn-receipt-stock.js';
import { generateBatchNumber } from '../lib/batch-number-generator.js';
import {
  recordPurchaseReturnApprovalAccounts,
  recordPurchaseReturnReversalAccounts,
  recordStockReturnReceiveApprovalAccounts,
  recordSupplierReturnApprovalAccounts,
} from '../lib/account-ledger.js';

const router = express.Router();
router.use(...authenticateWithTenant);

/** List stock movements for current tenant (via location or batch medicine). */
router.get('/movements', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { movement_type, location_id, limit } = req.query;
    const max = Math.min(500, Math.max(1, parseInt(String(limit || '100'), 10) || 100));

    const params: unknown[] = [tenantId];
    const where: string[] = [
      `(l.id IS NOT NULL OR m.id IS NOT NULL)`,
    ];
    let n = 2;

    if (movement_type && String(movement_type) !== 'all') {
      where.push(`sm.movement_type = $${n}`);
      params.push(String(movement_type));
      n++;
    }
    if (location_id && String(location_id) !== 'all') {
      if (!(await assertLocationInTenant(String(location_id), tenantId))) {
        return res.status(403).json({ error: 'Invalid store for this organization' });
      }
      where.push(`sm.location_id = $${n}::uuid`);
      params.push(String(location_id));
      n++;
    }

    params.push(max);

    const result = await query(
      `SELECT
         sm.id,
         sm.batch_id,
         sm.location_id,
         sm.movement_type,
         sm.quantity,
         sm.reference_number,
         sm.notes,
         sm.created_at,
         l.name AS location_name,
         eisd.batch_no AS batch_number,
         m.name AS medicine_name
       FROM public.stock_movements sm
       LEFT JOIN public.locations l ON l.id = sm.location_id AND l.tenant_id = $1
       LEFT JOIN public.edi_itemstock_dtl eisd ON (
         eisd.id::text = sm.batch_id OR eisd.stockdtl_pk_no::text = sm.batch_id
       )
       LEFT JOIN public.medicines m ON m.id = eisd.medicine_id AND m.tenant_id = $1
       WHERE ${where.join(' AND ')}
       ORDER BY sm.created_at DESC
       LIMIT $${n}`,
      params
    );

    res.json(result.rows);
  } catch (error) {
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('List stock movements error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

/** Detect `public.batches.id` (UUID) stored as text in stock_movements.batch_id vs EDI stockdtl_pk_no. */
function looksLikePublicBatchUuid(batchKey: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    String(batchKey ?? '').trim()
  );
}

/** stock_movements.user_id FK → auth.users(id); always use a row from DB or NULL — never a stray JWT string. */
async function resolveAuthUserIdForStockFk(
  client: PoolClient,
  jwtUserId: string
): Promise<string | null> {
  const j = String(jwtUserId ?? '').trim();
  if (j) {
    const hit = await client.query<{ id: string }>('SELECT id FROM auth.users WHERE id = $1', [j]);
    if (hit.rows.length > 0) return hit.rows[0].id;
  }
  const fb = await client.query<{ id: string }>(
    'SELECT id FROM auth.users ORDER BY created_at ASC NULLS LAST LIMIT 1'
  );
  return fb.rows[0]?.id ?? null;
}

const openingStockUserColumnFkAuthCache: Partial<Record<'created_by' | 'approved_by', boolean>> = {};

/**
 * True if `opening_stock_entries` column has no FK or FK targets `auth.users` (JWT ids).
 * False when legacy DBs use e.g. `REFERENCES users(id)` → `public.users` (JWT id would violate FK).
 */
async function openingStockUserColumnFkIsAuthUsers(
  client: PoolClient,
  column: 'created_by' | 'approved_by'
): Promise<boolean> {
  const cached = openingStockUserColumnFkAuthCache[column];
  if (cached !== undefined) return cached;

  const r = await client.query<{ fs: string; ft: string }>(
    `SELECT ccu.table_schema AS fs, ccu.table_name AS ft
     FROM information_schema.table_constraints AS tc
     JOIN information_schema.key_column_usage AS kcu
       ON tc.constraint_schema = kcu.constraint_schema
      AND tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
     JOIN information_schema.constraint_column_usage AS ccu
       ON ccu.constraint_schema = tc.constraint_schema
      AND ccu.constraint_name = tc.constraint_name
     WHERE tc.constraint_type = 'FOREIGN KEY'
       AND tc.table_schema = 'public'
       AND tc.table_name = 'opening_stock_entries'
       AND kcu.column_name = $1
     LIMIT 1`,
    [column]
  );

  const ok =
    r.rows.length === 0 || (r.rows[0].fs === 'auth' && r.rows[0].ft === 'users');
  openingStockUserColumnFkAuthCache[column] = ok;
  return ok;
}

async function resolveJwtAuthUserIdForOpeningStock(
  client: PoolClient,
  req: { user?: unknown }
): Promise<string | null> {
  const u = req.user as Record<string, unknown> | undefined;
  if (!u || typeof u !== 'object') return null;
  const raw = u.userId ?? u.sub ?? u.id;
  if (raw == null) return null;
  const j = String(raw).trim();
  if (!j) return null;
  const hit = await client.query<{ id: string }>('SELECT id FROM auth.users WHERE id = $1', [j]);
  return hit.rows[0]?.id ?? null;
}

/** `created_by`: only set when DB FK allows `auth.users` ids (see migration 078). */
async function resolveOpeningEntryCreatedBy(
  client: PoolClient,
  req: { user?: unknown }
): Promise<string | null> {
  const jwtId = await resolveJwtAuthUserIdForOpeningStock(client, req);
  if (!jwtId) return null;
  if (!(await openingStockUserColumnFkIsAuthUsers(client, 'created_by'))) return null;
  return jwtId;
}

/** `approved_by`: same FK rules as `created_by`. */
async function resolveOpeningEntryApprovedBy(
  client: PoolClient,
  req: { user?: unknown }
): Promise<string | null> {
  const jwtId = await resolveJwtAuthUserIdForOpeningStock(client, req);
  if (!jwtId) return null;
  if (!(await openingStockUserColumnFkIsAuthUsers(client, 'approved_by'))) return null;
  return jwtId;
}

function isOpeningStockCreatedByFkViolation(e: unknown): boolean {
  const err = e as { code?: string; constraint?: string; message?: string };
  if (err?.code !== '23503') return false;
  if (err.constraint === 'opening_stock_entries_created_by_fkey') return true;
  return String(err.message ?? '').includes('opening_stock_entries_created_by_fkey');
}

const stockAdjustmentUserColumnFkAuthCache: Partial<Record<'created_by' | 'approved_by', boolean>> = {};

/** Same FK semantics as opening_stock_entries: JWT id must exist in auth.users when FK targets auth.users. */
async function stockAdjustmentUserColumnFkIsAuthUsers(
  client: PoolClient,
  column: 'created_by' | 'approved_by'
): Promise<boolean> {
  const cached = stockAdjustmentUserColumnFkAuthCache[column];
  if (cached !== undefined) return cached;

  const r = await client.query<{ fs: string; ft: string }>(
    `SELECT ccu.table_schema AS fs, ccu.table_name AS ft
     FROM information_schema.table_constraints AS tc
     JOIN information_schema.key_column_usage AS kcu
       ON tc.constraint_schema = kcu.constraint_schema
      AND tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
     JOIN information_schema.constraint_column_usage AS ccu
       ON ccu.constraint_schema = tc.constraint_schema
      AND ccu.constraint_name = tc.constraint_name
     WHERE tc.constraint_type = 'FOREIGN KEY'
       AND tc.table_schema = 'public'
       AND tc.table_name = 'stock_adjustments'
       AND kcu.column_name = $1
     LIMIT 1`,
    [column]
  );

  const ok =
    r.rows.length === 0 || (r.rows[0].fs === 'auth' && r.rows[0].ft === 'users');
  stockAdjustmentUserColumnFkAuthCache[column] = ok;
  return ok;
}

async function resolveStockAdjustmentCreatedBy(
  client: PoolClient,
  req: { user?: unknown }
): Promise<string | null> {
  const jwtId = await resolveJwtAuthUserIdForOpeningStock(client, req);
  if (!jwtId) return null;
  if (!(await stockAdjustmentUserColumnFkIsAuthUsers(client, 'created_by'))) return null;
  return jwtId;
}

async function resolveStockAdjustmentApprovedBy(
  client: PoolClient,
  req: { user?: unknown }
): Promise<string | null> {
  const jwtId = await resolveJwtAuthUserIdForOpeningStock(client, req);
  if (!jwtId) return null;
  if (!(await stockAdjustmentUserColumnFkIsAuthUsers(client, 'approved_by'))) return null;
  return jwtId;
}

function isStockAdjustmentCreatedByFkViolation(e: unknown): boolean {
  const err = e as { code?: string; constraint?: string; message?: string };
  if (err?.code !== '23503') return false;
  if (err.constraint === 'stock_adjustments_created_by_fkey') return true;
  return String(err.message ?? '').includes('stock_adjustments_created_by_fkey');
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Other sales returns (pending + approved) for this invoice line; pass exclude order id when validating approval. */
async function sumQtyReturnedForSaleLine(
  client: PoolClient,
  saleItemId: string,
  saleId: string,
  excludeSalesReturnOrderId: string | null
): Promise<number> {
  const ex = excludeSalesReturnOrderId?.trim();
  if (ex) {
    const r = await client.query<{ s: string }>(
      `SELECT COALESCE(SUM(sri.quantity), 0)::text AS s
       FROM public.sales_return_items sri
       INNER JOIN public.sales_return_orders sro ON sro.id = sri.sales_return_order_id
       WHERE sri.sale_item_id = $1::uuid
         AND sro.sale_id = $2::uuid
         AND sro.status IN ('pending', 'approved')
         AND sro.id <> $3`,
      [saleItemId, saleId, ex]
    );
    return Math.floor(Number(r.rows[0]?.s) || 0);
  }
  const r = await client.query<{ s: string }>(
    `SELECT COALESCE(SUM(sri.quantity), 0)::text AS s
     FROM public.sales_return_items sri
     INNER JOIN public.sales_return_orders sro ON sro.id = sri.sales_return_order_id
     WHERE sri.sale_item_id = $1::uuid
       AND sro.sale_id = $2::uuid
       AND sro.status IN ('pending', 'approved')`,
    [saleItemId, saleId]
  );
  return Math.floor(Number(r.rows[0]?.s) || 0);
}

const GRN_SCHEMA_HINT =
  'Goods receipt (GRN) tables are not installed. For plain Postgres run server/migrations/065_goods_receipt_notes_plain_postgres.sql, then 066_grn_foreign_keys_if_parents_exist.sql (npm run setup:grn). Supabase-style: 043 (and 040/042/044 as needed).';

let goodsReceiptNotesTableExists: boolean | null = null;
let stockReturnReceivesTableExists: boolean | null = null;

async function hasStockReturnReceivesTable(): Promise<boolean> {
  if (stockReturnReceivesTableExists !== null) return stockReturnReceivesTableExists;
  try {
    const r = await query(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'stock_return_receives'
      ) AS ok`
    );
    stockReturnReceivesTableExists = Boolean(r.rows[0]?.ok);
  } catch {
    stockReturnReceivesTableExists = false;
  }
  return stockReturnReceivesTableExists;
}

/** Normalize goods_receipt_notes.draft_lines (jsonb array or legacy JSON string). */
function parseGrnDraftLines(raw: unknown): any[] {
  if (raw == null) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** Preview batches for GET /grn/:id when stock is not posted yet (draft/submitted). */
function draftLinesToPreviewBatches(
  draftLines: unknown,
  grn: { grn_number: string; location_id: string }
): any[] {
  const lines = parseGrnDraftLines(draftLines);
  if (lines.length === 0) return [];
  const rows: any[] = [];
  for (const item of lines) {
    const medicineId = item.medicine_id;
    if (!medicineId) continue;
    for (const batch of item.batches || []) {
      if (!batch.batch_no || !batch.expire_date) continue;
      const receiveQty = parseInt(String(batch.receive_qty || 0), 10) || 0;
      const freeQty = parseInt(String(batch.free_qty || batch.bonus_qty || 0), 10) || 0;
      const totalQty = receiveQty + freeQty;
      const cost = parseFloat(String(batch.rate || 0)) || 0;
      const mrp = parseFloat(String(batch.mrp || batch.rate || 0)) || cost;
      rows.push({
        id: null,
        medicine_id: medicineId,
        location_id: grn.location_id,
        batch_number: batch.batch_no,
        expiry_date: batch.expire_date,
        quantity: totalQty,
        trade_price: cost,
        mrp,
        grn_number: grn.grn_number,
        grn_received_qty: totalQty,
        medicine_name: null,
        medicine_barcode: null,
        medicine_unit: null,
      });
    }
  }
  return rows;
}

async function hasGoodsReceiptNotesTable(): Promise<boolean> {
  if (goodsReceiptNotesTableExists === true) return true;
  try {
    const r = await query(
      `SELECT to_regclass('public.goods_receipt_notes') IS NOT NULL AS ok`
    );
    const ok = Boolean(r.rows[0]?.ok);
    goodsReceiptNotesTableExists = ok ? true : null;
    return ok;
  } catch (err) {
    console.error('hasGoodsReceiptNotesTable check failed:', err);
    goodsReceiptNotesTableExists = null;
    return false;
  }
}

// --- Opening Stock ---
router.post('/opening', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    const { chalanNo, entryDate, storeId, notes, items } = req.body || {};
    // Auto-generate chalan number if not provided by client
    const finalChalanNo =
      chalanNo ||
      `OS${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}`;

    if (!storeId) {
      return res.status(400).json({ error: 'storeId is required' });
    }
    if (!(await assertLocationInTenant(String(storeId), tenantId))) {
      return res.status(403).json({ error: 'Invalid store for this organization' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one item is required' });
    }

    await client.query('BEGIN');

    let createdByUserId = await resolveOpeningEntryCreatedBy(client, req);
    const insertEntrySql = `INSERT INTO public.opening_stock_entries (chalan_no, entry_date, store_id, status, notes, created_by, tenant_id)
       VALUES ($1, $2, $3, 'draft', $4, $5, $6)
       RETURNING *`;

    let entry: { id: string } | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const entryResult = await client.query(insertEntrySql, [
          finalChalanNo,
          entryDate || new Date(),
          storeId,
          notes || null,
          createdByUserId,
          tenantId,
        ]);
        entry = entryResult.rows[0];
        break;
      } catch (insertErr: unknown) {
        if (
          attempt === 0 &&
          createdByUserId != null &&
          isOpeningStockCreatedByFkViolation(insertErr)
        ) {
          await client.query('ROLLBACK');
          await client.query('BEGIN');
          openingStockUserColumnFkAuthCache.created_by = false;
          createdByUserId = null;
          continue;
        }
        throw insertErr;
      }
    }
    if (!entry) {
      await client.query('ROLLBACK');
      return res.status(500).json({ error: 'Failed to create opening stock entry' });
    }

    const insertItemText = `
      INSERT INTO public.opening_stock_items
        (entry_id, medicine_id, batch_number, expiry_date, mrp, trade_price, current_stock, quantity, au, category, pack_quantity, pack_size, supplier_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
    `;

    for (const item of items) {
      if (!item.medicineId || !item.quantity) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Each item needs medicineId and quantity' });
      }
      const batchTrim =
        item.batchNumber != null && String(item.batchNumber).trim() !== ''
          ? String(item.batchNumber).trim()
          : '';
      if (!batchTrim) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: 'Each item must include a non-empty batchNumber',
        });
      }
      await client.query(insertItemText, [
        entry.id,
        item.medicineId,
        batchTrim,
        item.expiryDate || null,
        item.mrp ?? 0,
        item.tradePrice ?? 0,
        item.currentStock ?? 0,
        item.quantity,
        item.au || null,
        item.category || null,
        item.packQuantity || null,
        item.packSize || null,
        item.supplierId || null,
      ]);
    }

    await client.query('COMMIT');
    res.json({ entryId: entry.id });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create opening stock error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'Failed to create opening stock entry' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

router.get('/opening', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { status, storeId, chalanNo, dateFrom, dateTo } = req.query;

    const filters: string[] = [];
    const params: unknown[] = [tenantId];

    if (status) {
      params.push(status);
      filters.push(`e.status = $${params.length}`);
    }
    if (storeId) {
      params.push(storeId);
      filters.push(`e.store_id = $${params.length}`);
    }
    if (chalanNo) {
      params.push(`%${chalanNo}%`);
      filters.push(`e.chalan_no ILIKE $${params.length}`);
    }
    if (dateFrom) {
      params.push(dateFrom);
      filters.push(`e.entry_date >= $${params.length}`);
    }
    if (dateTo) {
      params.push(dateTo);
      filters.push(`e.entry_date <= $${params.length}`);
    }

    const whereClause = filters.length ? `WHERE ${filters.join(' AND ')}` : 'WHERE TRUE';

    const result = await query(
      `
      SELECT 
        e.id,
        e.chalan_no,
        e.entry_date,
        e.status,
        e.notes,
        e.created_at,
        e.submitted_at,
        e.approved_at,
        e.approved_by,
        l.name AS store_name,
        u.email AS created_by_email,
        COUNT(i.id) AS no_of_item,
        COALESCE(SUM(i.quantity * COALESCE(i.cost_price,0)),0) AS total_amt,
        CASE WHEN e.status IN ('submitted','approved') THEN 1 ELSE 0 END AS submit_ind,
        CASE WHEN e.status = 'approved' THEN 1 ELSE 0 END AS approved_ind,
        COALESCE(json_agg(
          json_build_object(
            'id', i.id,
            'medicine_id', i.medicine_id,
            'batch_number', i.batch_number,
            'quantity', i.quantity,
            'au', i.au,
            'category', i.category,
            'mrp', i.mrp,
            'trade_price', i.cost_price,
            'current_stock', i.current_stock,
            'expiry_date', i.expiry_date,
            'medicine_name', m.name,
            'supplier_name', s.company_name
          )
        ) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
      FROM public.opening_stock_entries e
      ${sqlStoreEntryTenantJoin('e', 'l', 1)}
      LEFT JOIN auth.users u ON e.created_by = u.id
      LEFT JOIN public.opening_stock_items i ON e.id = i.entry_id
      LEFT JOIN public.medicines m ON i.medicine_id = m.id AND m.tenant_id = $1
      LEFT JOIN public.suppliers s ON i.supplier_id = s.id AND s.tenant_id = $1
      ${whereClause}
      GROUP BY e.id, l.name, u.email
      ORDER BY e.entry_date DESC, e.created_at DESC
      `,
      params
    );

    res.json(result.rows);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === '42P01' || code === '42703') {
      return res.json([]);
    }
    console.error('List opening stock error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

// Get single opening stock entry by id (for printing)
router.get('/opening/:id', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    if (!(await assertStoreScopedStockEntry('opening_stock_entries', id, tenantId))) {
      return res.status(404).json({ error: 'Entry not found' });
    }
    const result = await query(
      `
      SELECT 
        e.id,
        e.store_id,
        e.chalan_no,
        e.entry_date,
        e.status,
        e.notes,
        e.created_at,
        e.submitted_at,
        e.approved_at,
        e.approved_by,
        l.name AS store_name,
        u.email AS created_by_email,
        COALESCE(json_agg(
          json_build_object(
            'id', i.id,
            'medicine_id', i.medicine_id,
            'batch_number', i.batch_number,
            'quantity', i.quantity,
            'au', i.au,
            'category', i.category,
            'mrp', i.mrp,
            'trade_price', i.cost_price,
            'current_stock', i.current_stock,
            'expiry_date', i.expiry_date,
            'pack_quantity', i.pack_quantity,
            'pack_size', i.pack_size,
            'supplier_id', i.supplier_id,
            'medicine_name', m.name,
            'barcode', m.barcode,
            'supplier_name', s.company_name
          )
        ) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
      FROM public.opening_stock_entries e
      ${sqlStoreEntryTenantJoin('e', 'l', 2)}
      LEFT JOIN auth.users u ON e.created_by = u.id
      LEFT JOIN public.opening_stock_items i ON e.id = i.entry_id
      LEFT JOIN public.medicines m ON i.medicine_id = m.id AND m.tenant_id = $2
      LEFT JOIN public.suppliers s ON i.supplier_id = s.id AND s.tenant_id = $2
      WHERE e.id = $1
      GROUP BY e.id, e.store_id, l.name, u.email
      `,
      [id, tenantId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Entry not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get opening stock by id error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/opening/:id/submit', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    if (!(await assertStoreScopedStockEntry('opening_stock_entries', id, tenantId))) {
      return res.status(404).json({ error: 'Entry not found' });
    }
    const result = await query(
      `UPDATE public.opening_stock_entries e
       SET status = 'submitted', submitted_at = NOW()
       FROM public.locations l
       WHERE e.id = $1 AND e.store_id = l.id AND l.tenant_id = $2 AND e.status = 'draft'
       RETURNING e.*`,
      [id, tenantId]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({
        error:
          'Entry not found or not in pending (draft) status. Only draft chalans can be submitted.',
      });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Submit opening stock error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/opening/:id/approve', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;

    if (!(await assertStoreScopedStockEntry('opening_stock_entries', id, tenantId))) {
      return res.status(404).json({ error: 'Entry not found' });
    }

    const userId = await resolveOpeningEntryApprovedBy(client, req);

    await client.query('BEGIN');

    const entryResult = await client.query(
      `SELECT e.* FROM public.opening_stock_entries e
       INNER JOIN public.locations l ON e.store_id = l.id AND l.tenant_id = $2
       WHERE e.id = $1 FOR UPDATE`,
      [id, tenantId]
    );
    if (entryResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Entry not found' });
    }
    const entry = entryResult.rows[0];

    // Check if entry is in submitted status
    if (entry.status !== 'submitted') {
      await client.query('ROLLBACK');
      console.error(`Cannot approve entry ${id}: status is '${entry.status}', expected 'submitted'`);
      return res.status(400).json({ 
        error: `Cannot approve entry with status: ${entry.status}. Entry must be in 'submitted' status.` 
      });
    }

    const itemsResult = await client.query(
      `SELECT * FROM public.opening_stock_items WHERE entry_id = $1`,
      [id]
    );

    console.log(`Approving opening stock entry ${id}: found ${itemsResult.rows.length} items`);

    if (itemsResult.rows.length === 0) {
      await client.query('ROLLBACK');
      console.error(`No items found for opening stock entry ${id}`);
      return res.status(400).json({ error: 'No items to approve' });
    }

    for (const [index, item] of itemsResult.rows.entries()) {
      // Check if medicine is expirable
      const medicineResult = await client.query(
        `SELECT expirable FROM public.medicines WHERE id = $1`,
        [item.medicine_id]
      );
      
      // Default to true (expirable) if medicine not found or expirable is null
      const isExpirable = medicineResult.rows.length === 0 || 
        medicineResult.rows[0].expirable === true || 
        medicineResult.rows[0].expirable === null;
      
      const toYmd = (d: unknown): string => {
        if (d == null || d === '') return '';
        if (d instanceof Date) return d.toISOString().split('T')[0];
        return String(d).split('T')[0].split(' ')[0] || '';
      };

      let batchNumber = item.batch_number != null ? String(item.batch_number).trim() : '';
      let expiryYmd = toYmd(item.expiry_date);
      
      // Validate batch number and expiry date for expirable medicines
      if (isExpirable) {
        // Expiry date is REQUIRED for expirable medicines
        if (!expiryYmd) {
          await client.query('ROLLBACK');
          return res.status(400).json({ 
            error: `Item at row ${index + 1}: Expiry date is required for expirable medicines` 
          });
        }
        // Batch must be supplied by the user at entry time (no server-side auto for expirable)
        if (!batchNumber) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            error: `Item at row ${index + 1}: Batch number is required for expirable medicines`,
          });
        }
      } else {
        // Non-expirable: batch is still required (user-entered); expiry defaults if omitted
        if (!expiryYmd) {
          const d = new Date();
          d.setTime(d.getTime() + 365 * 24 * 60 * 60 * 1000);
          expiryYmd = d.toISOString().split('T')[0];
        }
        if (!batchNumber) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            error: `Item at row ${index + 1}: Batch number is required`,
          });
        }
      }

      // Get or create batch in edi_itemstock_dtl
      const stockdtlPkNo = await getOrCreateBatch(
        item.medicine_id,
        batchNumber,
        expiryYmd,
        item.trade_price ?? 0,
        item.mrp ?? 0,
        0, // Initial quantity (will be updated)
        entry.store_id,
        1 // Use default numeric userId since au_entry_by expects integer
      );

      // Update batch quantity with opening stock
      // Ensure userId is a number (default to 1 if not available)
      // userId from JWT might be a UUID string, but au_entry_by expects integer
      const numericUserId = 1; // Use default since au_entry_by expects integer
      await updateBatchQuantity(stockdtlPkNo, item.quantity, 'opening_stock', numericUserId);

      await client.query(
        `UPDATE public.opening_stock_items SET batch_number = $1, expiry_date = $2::date WHERE id = $3`,
        [batchNumber, expiryYmd, item.id]
      );

      // Skip stock_movements insert for opening stock since:
      // 1. batch_id is NOT NULL and references batches table (which we're replacing)
      // 2. We're tracking stock in edi_itemstock_dtl via updateBatchQuantity
      // 3. Stock is already properly tracked in edi_itemstock_dtl and edi_itemstock
    }

    const updateEntry = await client.query(
      `UPDATE public.opening_stock_entries
       SET status = 'approved', approved_at = NOW(), approved_by = $2
       WHERE id = $1
       RETURNING *`,
      [id, userId]
    );

    await client.query('COMMIT');
    res.json(updateEntry.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Approve opening stock error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Reject opening stock back to draft
router.post('/opening/:id/reject', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await query(
      `UPDATE public.opening_stock_entries 
       SET status = 'draft', submitted_at = NULL
       WHERE id = $1 AND status = 'submitted'
       RETURNING *`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({
        error:
          'Entry not found or not awaiting approval. Only submitted chalans can be disapproved.',
      });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Reject opening stock error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

// Update opening stock (draft or submitted — not approved)
router.put('/opening/:id', async (req, res) => {
  const client = await getClient();
  try {
    const { id } = req.params;
    const { chalanNo, entryDate, storeId, notes, items } = req.body || {};

    if (!storeId) {
      return res.status(400).json({ error: 'storeId is required' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one item is required' });
    }

    await client.query('BEGIN');

    const entryResult = await client.query(
      `SELECT * FROM public.opening_stock_entries WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (entryResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Entry not found' });
    }
    const existing = entryResult.rows[0];
    if (existing.status === 'approved') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Cannot edit an approved opening stock chalan' });
    }

    const finalChalanNo =
      chalanNo != null && String(chalanNo).trim() !== ''
        ? String(chalanNo).trim()
        : existing.chalan_no;

    await client.query(
      `UPDATE public.opening_stock_entries
       SET chalan_no = $1,
           entry_date = COALESCE($2::date, entry_date),
           store_id = $3,
           notes = $4
       WHERE id = $5`,
      [finalChalanNo, entryDate || existing.entry_date, storeId, notes ?? existing.notes ?? null, id]
    );

    await client.query(`DELETE FROM public.opening_stock_items WHERE entry_id = $1`, [id]);

    const insertItemText = `
      INSERT INTO public.opening_stock_items
        (entry_id, medicine_id, batch_number, expiry_date, mrp, trade_price, current_stock, quantity, au, category, pack_quantity, pack_size, supplier_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
    `;

    for (const item of items) {
      if (!item.medicineId || !item.quantity) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Each item needs medicineId and quantity' });
      }
      const batchTrim =
        item.batchNumber != null && String(item.batchNumber).trim() !== ''
          ? String(item.batchNumber).trim()
          : '';
      if (!batchTrim) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: 'Each item must include a non-empty batchNumber',
        });
      }
      await client.query(insertItemText, [
        id,
        item.medicineId,
        batchTrim,
        item.expiryDate || null,
        item.mrp ?? 0,
        item.tradePrice ?? 0,
        item.currentStock ?? 0,
        item.quantity,
        item.au || null,
        item.category || null,
        item.packQuantity ?? null,
        item.packSize || null,
        item.supplierId || null,
      ]);
    }

    await client.query('COMMIT');
    res.json({ entryId: id });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Update opening stock error:', error);
    const errorMessage =
      process.env.NODE_ENV === 'production'
        ? 'Failed to update opening stock entry'
        : error instanceof Error
          ? error.message
          : 'Unknown error';
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Delete opening stock chalan (pending / draft only)
router.delete('/opening/:id', async (req, res) => {
  const client = await getClient();
  try {
    const { id } = req.params;
    await client.query('BEGIN');
    const r = await client.query(
      `SELECT id, status FROM public.opening_stock_entries WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (r.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Entry not found' });
    }
    if (r.rows[0].status !== 'draft') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: 'Only pending (draft) chalans can be deleted. Submit or disapprove first if needed.',
      });
    }
    await client.query(`DELETE FROM public.opening_stock_entries WHERE id = $1`, [id]);
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete opening stock error:', error);
    const errorMessage =
      process.env.NODE_ENV === 'production'
        ? 'Failed to delete opening stock entry'
        : error instanceof Error
          ? error.message
          : 'Unknown error';
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// --- Stock Adjustment ---
router.post('/adjustment', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    const { chalanNo, entryDate, storeId, notes, items } = req.body || {};
    const finalChalanNo =
      chalanNo ||
      `ADJ${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}`;

    if (!storeId) {
      return res.status(400).json({ error: 'storeId is required' });
    }
    if (!(await assertLocationInTenant(String(storeId), tenantId))) {
      return res.status(403).json({ error: 'Invalid store for this organization' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one item is required' });
    }

    await client.query('BEGIN');

    let createdByUserId = await resolveStockAdjustmentCreatedBy(client, req);
    const insertEntrySql = `INSERT INTO public.stock_adjustments (chalan_no, entry_date, store_id, status, notes, created_by, tenant_id)
       VALUES ($1, $2, $3, 'draft', $4, $5, $6)
       RETURNING *`;

    let entry: { id: string } | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const entryResult = await client.query(insertEntrySql, [
          finalChalanNo,
          entryDate || new Date(),
          storeId,
          notes || null,
          createdByUserId,
          tenantId,
        ]);
        entry = entryResult.rows[0];
        break;
      } catch (insertErr: unknown) {
        if (
          attempt === 0 &&
          createdByUserId != null &&
          isStockAdjustmentCreatedByFkViolation(insertErr)
        ) {
          await client.query('ROLLBACK');
          await client.query('BEGIN');
          stockAdjustmentUserColumnFkAuthCache.created_by = false;
          createdByUserId = null;
          continue;
        }
        throw insertErr;
      }
    }
    if (!entry) {
      await client.query('ROLLBACK');
      return res.status(500).json({ error: 'Failed to create stock adjustment entry' });
    }

    for (const item of items) {
      if (!item.batchId || !item.adjustedQty || !item.adjustType) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: 'Each item needs batchId, adjustedQty, and adjustType',
        });
      }
      // Resolve medicineId from the batch when the caller did not supply one.
      // Every edi_itemstock_dtl row knows its medicine via medicine_id, so
      // pages like CycleCounting / SupplierReturns / DamageWastage that only
      // carry a batchId can still go through this endpoint cleanly.
      const batch = await getBatchById(item.batchId);
      if (!batch) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `Batch ${item.batchId} not found` });
      }
      const resolvedMedicineId = item.medicineId || batch.medicine_id;
      if (!resolvedMedicineId) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: `Could not resolve medicine for batch ${item.batchId}`,
        });
      }
      await client.query(
        `INSERT INTO public.stock_adjustment_items
            (adjustment_id, medicine_id, batch_id, adjusted_qty, adjust_type, adjust_reason, remarks)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          entry.id,
          resolvedMedicineId,
          item.batchId,
          item.adjustedQty,
          item.adjustType,
          item.adjustReason || null,
          item.remarks || null,
        ]
      );
    }

    await client.query('COMMIT');
    res.json({ entryId: entry.id });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create adjustment error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

router.get('/adjustment', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { status, storeId, chalanNo, dateFrom, dateTo } = req.query;

    const filters: string[] = [];
    const params: unknown[] = [tenantId];

    if (status) {
      params.push(status);
      filters.push(`e.status = $${params.length}`);
    }
    if (storeId) {
      params.push(storeId);
      filters.push(`e.store_id = $${params.length}`);
    }
    if (chalanNo) {
      params.push(`%${chalanNo}%`);
      filters.push(`e.chalan_no ILIKE $${params.length}`);
    }
    if (dateFrom) {
      params.push(dateFrom);
      filters.push(`e.entry_date >= $${params.length}`);
    }
    if (dateTo) {
      params.push(dateTo);
      filters.push(`e.entry_date <= $${params.length}`);
    }

    const whereClause = filters.length ? `WHERE ${filters.join(' AND ')}` : 'WHERE TRUE';

    const result = await query(
      `
      SELECT 
        e.id,
        e.chalan_no,
        e.entry_date,
        e.status,
        e.notes,
        e.created_at,
        e.submitted_at,
        e.approved_at,
        e.approved_by,
        l.name AS store_name,
        u.email AS created_by_email,
        COUNT(i.id) AS no_of_item,
        0 AS total_amt,
        COALESCE(json_agg(
          json_build_object(
            'id', i.id,
            'medicine_id', i.medicine_id,
            'batch_id', i.batch_id,
            'adjusted_qty', i.adjusted_qty,
            'adjust_type', i.adjust_type,
            'adjust_reason', i.adjust_reason,
            'remarks', i.remarks,
            'medicine_name', m.name,
            'barcode', m.barcode,
            'lot_number', eisd.batch_no,
            'expiry_date', eisd.expiry_date,
            'batch_balance', eisd.balance_qty
          )
        ) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
      FROM public.stock_adjustments e
      ${sqlStoreEntryTenantJoin('e', 'l', 1)}
      LEFT JOIN auth.users u ON e.created_by = u.id
      LEFT JOIN public.stock_adjustment_items i ON e.id = i.adjustment_id
      LEFT JOIN public.medicines m ON i.medicine_id = m.id AND m.tenant_id = $1
      LEFT JOIN public.edi_itemstock_dtl eisd ON i.batch_id = eisd.id
      ${whereClause}
      GROUP BY e.id, l.name, u.email
      ORDER BY e.entry_date DESC, e.created_at DESC
      `,
      params
    );

    res.json(result.rows);
  } catch (error) {
    console.error('List adjustment error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.get('/adjustment/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await query(
      `
      SELECT 
        e.id,
        e.store_id,
        e.chalan_no,
        e.entry_date,
        e.status,
        e.notes,
        e.created_at,
        e.submitted_at,
        e.approved_at,
        e.approved_by,
        l.name AS store_name,
        u.email AS created_by_email,
        COALESCE(json_agg(
          json_build_object(
            'id', i.id,
            'medicine_id', i.medicine_id,
            'batch_id', i.batch_id,
            'adjusted_qty', i.adjusted_qty,
            'adjust_type', i.adjust_type,
            'adjust_reason', i.adjust_reason,
            'remarks', i.remarks,
            'medicine_name', m.name,
            'barcode', m.barcode,
            'lot_number', eisd.batch_no,
            'expiry_date', eisd.expiry_date,
            'batch_balance', eisd.balance_qty
          )
        ) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
      FROM public.stock_adjustments e
      LEFT JOIN public.locations l ON e.store_id = l.id
      LEFT JOIN auth.users u ON e.created_by = u.id
      LEFT JOIN public.stock_adjustment_items i ON e.id = i.adjustment_id
      LEFT JOIN public.medicines m ON i.medicine_id = m.id
      LEFT JOIN public.edi_itemstock_dtl eisd ON i.batch_id = eisd.id
      WHERE e.id = $1
      GROUP BY e.id, e.store_id, l.name, u.email
      `,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Entry not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get adjustment error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/adjustment/:id/submit', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await query(
      `UPDATE public.stock_adjustments 
       SET status = 'submitted', submitted_at = NOW()
       WHERE id = $1 AND status = 'draft'
       RETURNING *`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({
        error:
          'Entry not found or not in pending (draft) status. Only draft chalans can be submitted.',
      });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Submit adjustment error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/adjustment/:id/approve', async (req, res) => {
  const client = await getClient();
  try {
    const { id } = req.params;
    const rawJwt = String((req.user as { userId?: string } | undefined)?.userId ?? '').trim();
    const approvedBy = await resolveStockAdjustmentApprovedBy(client, req);
    const movementUserId = await resolveAuthUserIdForStockFk(client, rawJwt);

    await client.query('BEGIN');

    const entryResult = await client.query(
      `SELECT e.* FROM public.stock_adjustments e
       WHERE e.id = $1 AND e.status = 'submitted'`,
      [id]
    );

    if (entryResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Entry not found or not submitted' });
    }

    const entry = entryResult.rows[0];

    const itemsResult = await client.query(
      `SELECT * FROM public.stock_adjustment_items WHERE adjustment_id = $1`,
      [id]
    );
    const items = itemsResult.rows || [];

    for (const item of items) {
      if (!item.medicine_id || !item.batch_id) continue;

      const batchId = item.batch_id;

      // Get batch info
      const batch = await getBatchById(batchId);
      if (!batch) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `Batch ${batchId} not found` });
      }

      // Update batch quantity using helper function
      // userId from JWT is UUID, but au_entry_by expects integer, so use default
      const numericUserId = 1;
      await updateBatchQuantity(
        batchId,
        item.adjusted_qty,
        item.adjust_type === 'positive' ? 'adjustment_positive' : 'adjustment_negative',
        numericUserId
      );

      // Record stock movement
      await client.query(
        `INSERT INTO public.stock_movements 
          (batch_id, location_id, movement_type, quantity, reference_number, notes, user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          batchId,
          entry.store_id,
          item.adjust_type === 'positive' ? 'adjustment_positive' : 'adjustment_negative',
          item.adjusted_qty,
          entry.chalan_no || entry.id,
          item.adjust_reason || 'Stock adjustment',
          movementUserId,
        ]
      );
    }

    await client.query(
      `UPDATE public.stock_adjustments
       SET status = 'approved', approved_at = NOW(), approved_by = $2
       WHERE id = $1
       RETURNING *`,
      [id, approvedBy]
    );

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Approve adjustment error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

router.post('/adjustment/:id/reject', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await query(
      `UPDATE public.stock_adjustments 
       SET status = 'draft', submitted_at = NULL
       WHERE id = $1 AND status = 'submitted'
       RETURNING *`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({
        error:
          'Entry not found or not awaiting approval. Only submitted chalans can be disapproved.',
      });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Reject adjustment error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

// Update stock adjustment (draft or submitted — not approved)
router.put('/adjustment/:id', async (req, res) => {
  const client = await getClient();
  try {
    const { id } = req.params;
    const { chalanNo, entryDate, storeId, notes, items } = req.body || {};

    if (!storeId) {
      return res.status(400).json({ error: 'storeId is required' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one item is required' });
    }

    await client.query('BEGIN');

    const entryResult = await client.query(
      `SELECT * FROM public.stock_adjustments WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (entryResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Entry not found' });
    }
    const existing = entryResult.rows[0];
    if (existing.status === 'approved') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Cannot edit an approved adjustment chalan' });
    }

    const finalChalanNo =
      chalanNo != null && String(chalanNo).trim() !== ''
        ? String(chalanNo).trim()
        : existing.chalan_no;

    await client.query(
      `UPDATE public.stock_adjustments
       SET chalan_no = $1,
           entry_date = COALESCE($2::date, entry_date),
           store_id = $3,
           notes = $4
       WHERE id = $5`,
      [finalChalanNo, entryDate || existing.entry_date, storeId, notes ?? existing.notes ?? null, id]
    );

    await client.query(`DELETE FROM public.stock_adjustment_items WHERE adjustment_id = $1`, [id]);

    for (const item of items) {
      if (!item.batchId || !item.adjustedQty || !item.adjustType) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: 'Each item needs batchId, adjustedQty, and adjustType',
        });
      }
      const batch = await getBatchById(item.batchId);
      if (!batch) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `Batch ${item.batchId} not found` });
      }
      const resolvedMedicineId = item.medicineId || batch.medicine_id;
      if (!resolvedMedicineId) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: `Could not resolve medicine for batch ${item.batchId}`,
        });
      }
      await client.query(
        `INSERT INTO public.stock_adjustment_items
            (adjustment_id, medicine_id, batch_id, adjusted_qty, adjust_type, adjust_reason, remarks)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          id,
          resolvedMedicineId,
          item.batchId,
          item.adjustedQty,
          item.adjustType,
          item.adjustReason || null,
          item.remarks || null,
        ]
      );
    }

    await client.query('COMMIT');
    res.json({ entryId: id });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Update adjustment error:', error);
    const errorMessage =
      process.env.NODE_ENV === 'production'
        ? 'Failed to update adjustment entry'
        : error instanceof Error
          ? error.message
          : 'Unknown error';
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Delete adjustment chalan (pending / draft only)
router.delete('/adjustment/:id', async (req, res) => {
  const client = await getClient();
  try {
    const { id } = req.params;
    await client.query('BEGIN');
    const r = await client.query(
      `SELECT id, status FROM public.stock_adjustments WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (r.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Entry not found' });
    }
    if (r.rows[0].status !== 'draft') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: 'Only pending (draft) chalans can be deleted. Submit or disapprove first if needed.',
      });
    }
    await client.query(`DELETE FROM public.stock_adjustments WHERE id = $1`, [id]);
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete adjustment error:', error);
    const errorMessage =
      process.env.NODE_ENV === 'production'
        ? 'Failed to delete adjustment entry'
        : error instanceof Error
          ? error.message
          : 'Unknown error';
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Helper function to generate order numbers
async function generateOrderNumber(prefix, tableName, numberField) {
  try {
    const result = await query(
      `SELECT COALESCE(MAX(CAST(SUBSTRING(${numberField} FROM '${prefix}(\\d+)') AS INTEGER)), 0) + 1 as next_num
       FROM ${tableName}
       WHERE ${numberField} LIKE '${prefix}%'`
    );
    const nextNum = result.rows[0]?.next_num || 1;
    return `${prefix}${String(nextNum).padStart(6, '0')}`;
  } catch (error) {
    // Fallback if table doesn't exist or no records
    return `${prefix}000001`;
  }
}

// Transfer In Operations
router.get('/transfer-ins/next-number', async (req, res) => {
  try {
    const tiNumber = await generateOrderNumber('TI', 'transfer_in_orders', 'ti_number');
    res.json({ ti_number: tiNumber });
  } catch (error) {
    console.error('Get next TI number error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/transfer-ins', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { from_store, store_id, notes, items } = req.body;
    const userId = req.user!.userId;

    if (!Array.isArray(items) || items.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'At least one item is required' });
    }
    if (store_id && !(await assertLocationInTenant(String(store_id), tenantId))) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Invalid store for this organization' });
    }

    const tiNumber = await generateOrderNumber('TI', 'transfer_in_orders', 'ti_number');
    const orderId = uuidv4();

    const totalAmount = items.reduce((sum, item) =>
      sum + (parseFloat(item.quantity || 0) * parseFloat(item.unit_price || 0)), 0);

    await client.query(`
      INSERT INTO transfer_in_orders (id, ti_number, from_store, status, notes, total_amount, store_id, created_by, tenant_id)
      VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, $8)
    `, [orderId, tiNumber, from_store, notes || null, totalAmount, store_id || null, userId, tenantId]);

    for (const item of items) {
      const itemId = uuidv4();
      await client.query(`
        INSERT INTO transfer_in_items (id, transfer_in_order_id, medicine_id, quantity, unit_price, total_price)
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [
        itemId, orderId, item.medicine_id || item.product_id,
        parseInt(item.quantity), parseFloat(item.unit_price),
        parseFloat(item.quantity) * parseFloat(item.unit_price)
      ]);
    }

    await client.query('COMMIT');
    res.json({ id: orderId, ti_number: tiNumber });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create transfer in error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

router.get('/transfer-ins', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const result = await query(`
      SELECT 
        tio.*,
        json_agg(
          json_build_object(
            'id', tii.id,
            'medicine_id', tii.medicine_id,
            'quantity', tii.quantity,
            'unit_price', tii.unit_price,
            'total_price', tii.total_price
          )
        ) FILTER (WHERE tii.id IS NOT NULL) as items
      FROM transfer_in_orders tio
      LEFT JOIN transfer_in_items tii ON tio.id = tii.transfer_in_order_id
      WHERE tio.tenant_id = $1
      GROUP BY tio.id
      ORDER BY tio.created_at DESC
    `, [tenantId]);
    res.json(result.rows);
  } catch (error) {
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Get transfer ins error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.get('/transfer-ins/:id', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    const result = await query(`
      SELECT 
        tio.*,
        json_agg(
          json_build_object(
            'id', tii.id,
            'medicine_id', tii.medicine_id,
            'medicine_name', m.name,
            'quantity', tii.quantity,
            'unit_price', tii.unit_price,
            'total_price', tii.total_price
          )
        ) FILTER (WHERE tii.id IS NOT NULL) as items
      FROM transfer_in_orders tio
      LEFT JOIN transfer_in_items tii ON tio.id = tii.transfer_in_order_id
      LEFT JOIN public.medicines m ON tii.medicine_id = m.id AND m.tenant_id = $2
      WHERE tio.id = $1 AND tio.tenant_id = $2
      GROUP BY tio.id
    `, [id, tenantId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Transfer in order not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get transfer in by id error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/transfer-ins/:id/approve', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    const userId = req.user!.userId;

    const orderResult = await client.query(
      'SELECT * FROM transfer_in_orders WHERE id = $1 AND tenant_id = $2',
      [id, tenantId]
    );
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Transfer in order not found' });
    }

    const order = orderResult.rows[0];
    if (order.status === 'approved') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Order already approved' });
    }

    const itemsResult = await client.query(
      'SELECT * FROM transfer_in_items WHERE transfer_in_order_id = $1',
      [id]
    );

    for (const item of itemsResult.rows) {
      if (!item.medicine_id || !item.quantity) continue;

      // Find existing batch with same medicine and location, or create new one
      // Get or create batch using helper function
      // Get MRP from medicine or use default
      const medicineResult = await client.query(
        `SELECT unit_price FROM public.medicines WHERE id = $1`,
        [item.medicine_id]
      );
      const mrp = medicineResult.rows[0]?.unit_price || item.unit_price || 0;
      const tradePrice = item.unit_price || 0;

      // Get expiry_date from existing batch if available, otherwise use far future date
      const existingBatchForExpiry = await client.query(`
        SELECT expiry_date FROM public.edi_itemstock_dtl eisd
        JOIN public.medicines m ON m.item_pk_no = eisd.item_pk_no
        WHERE m.id = $1 AND eisd.expiry_date IS NOT NULL AND eisd.status = 1
        ORDER BY eisd.au_entry_at DESC 
        LIMIT 1
      `, [item.medicine_id]);
      
      let expiryDate = existingBatchForExpiry.rows[0]?.expiry_date;
      if (!expiryDate) {
        const defaultExpiry = new Date();
        defaultExpiry.setFullYear(defaultExpiry.getFullYear() + 10);
        expiryDate = defaultExpiry.toISOString().split('T')[0];
      }

      const batchNumber = `TI-${Date.now()}-${item.medicine_id.substring(0, 8)}`;
      
      // Get or create batch
      const stockdtlPkNo = await getOrCreateBatch(
        item.medicine_id,
        batchNumber,
        expiryDate,
        tradePrice,
        mrp,
        0, // Initial quantity (will be updated)
        order.store_id,
        1 // Use default numeric userId since au_entry_by expects integer
      );

      // Update batch quantity with transfer in
      // userId from JWT is UUID, but au_entry_by expects integer, so use default
      const numericUserId = 1;
      await updateBatchQuantity(stockdtlPkNo, item.quantity, 'transfer_in', numericUserId);

      // Create stock movement record
      await client.query(`
        INSERT INTO public.stock_movements 
        (batch_id, location_id, movement_type, quantity, reference_number, notes, user_id)
        VALUES ($1, $2, 'transfer_in', $3, $4, $5, $6)
      `, [
        stockdtlPkNo,
        order.store_id,
        item.quantity,
        order.ti_number || order.id,
        `Transfer In from ${order.from_store || 'Unknown'}`,
        userId
      ]);
    }

    await client.query(`
      UPDATE transfer_in_orders
      SET status = 'approved', approved_by = $1, approved_at = NOW()
      WHERE id = $2
    `, [userId, id]);

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Approve transfer in error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Delete/disapprove transfer in (reverses stock changes and deletes)
router.delete('/transfer-ins/:id', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { id } = req.params;

    const orderResult = await client.query('SELECT * FROM transfer_in_orders WHERE id = $1', [id]);
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Transfer in order not found' });
    }

    const order = orderResult.rows[0];
    
    // If approved, reverse stock changes first
    if (order.status === 'approved') {
      // Reverse stock movements
      const movementsResult = await client.query(`
        SELECT batch_id, quantity 
        FROM public.stock_movements 
        WHERE reference_number = $1 AND movement_type = 'transfer_in' AND quantity > 0
        ORDER BY created_at DESC
      `, [order.ti_number || order.id]);

      for (const movement of movementsResult.rows) {
        // Reverse the quantity that was added (transfer in adds, so reverse subtracts)
        await updateBatchQuantity(movement.batch_id, -movement.quantity, 'transfer_in', 1);
      }

      // Delete the stock movements
      await client.query(`
        DELETE FROM public.stock_movements 
        WHERE reference_number = $1 AND movement_type = 'transfer_in'
      `, [order.ti_number || order.id]);
    }

    // Delete the order (CASCADE will delete items)
    await client.query('DELETE FROM transfer_in_orders WHERE id = $1', [id]);

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete transfer in error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Transfer Out Operations
router.get('/transfer-outs/next-number', async (req, res) => {
  try {
    const toNumber = await generateOrderNumber('TO', 'transfer_out_orders', 'to_number');
    res.json({ to_number: toNumber });
  } catch (error) {
    console.error('Get next TO number error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/transfer-outs', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { to_store, store_id, notes, items } = req.body;
    const userId = req.user!.userId;

    if (!Array.isArray(items) || items.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'At least one item is required' });
    }
    if (store_id && !(await assertLocationInTenant(String(store_id), tenantId))) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Invalid store for this organization' });
    }

    const toNumber = await generateOrderNumber('TO', 'transfer_out_orders', 'to_number');
    const orderId = uuidv4();

    const totalAmount = items.reduce((sum, item) =>
      sum + (parseFloat(item.quantity || 0) * parseFloat(item.unit_price || 0)), 0);

    await client.query(`
      INSERT INTO transfer_out_orders (id, to_number, to_store, status, notes, total_amount, store_id, created_by, tenant_id)
      VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, $8)
    `, [orderId, toNumber, to_store, notes || null, totalAmount, store_id || null, userId, tenantId]);

    for (const item of items) {
      const itemId = uuidv4();
      await client.query(`
        INSERT INTO transfer_out_items (id, transfer_out_order_id, medicine_id, quantity, unit_price, total_price)
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [
        itemId, orderId, item.medicine_id || item.product_id,
        parseInt(item.quantity), parseFloat(item.unit_price),
        parseFloat(item.quantity) * parseFloat(item.unit_price)
      ]);
    }

    await client.query('COMMIT');
    res.json({ id: orderId, to_number: toNumber });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create transfer out error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Delete/disapprove transfer out (reverses stock changes and deletes)
router.delete('/transfer-outs/:id', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { id } = req.params;

    const orderResult = await client.query(
      'SELECT * FROM transfer_out_orders WHERE id = $1 AND tenant_id = $2',
      [id, tenantId]
    );
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Transfer out order not found' });
    }

    const order = orderResult.rows[0];
    
    // If approved, reverse stock changes first
    if (order.status === 'approved') {
      // Reverse stock movements
      const movementsResult = await client.query(`
        SELECT batch_id, quantity 
        FROM public.stock_movements 
        WHERE reference_number = $1 AND movement_type = 'transfer_out' AND quantity < 0
        ORDER BY created_at DESC
      `, [order.to_number || order.id]);

      for (const movement of movementsResult.rows) {
        // Reverse the quantity that was deducted (transfer out deducts, so reverse adds)
        const qtyToAdd = Math.abs(movement.quantity);
        await updateBatchQuantity(movement.batch_id, qtyToAdd, 'transfer_out', 1);
      }

      // Delete the stock movements
      await client.query(`
        DELETE FROM public.stock_movements 
        WHERE reference_number = $1 AND movement_type = 'transfer_out'
      `, [order.to_number || order.id]);
    }

    // Delete the order (CASCADE will delete items)
    await client.query('DELETE FROM transfer_out_orders WHERE id = $1 AND tenant_id = $2', [id, tenantId]);

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete transfer out error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

router.get('/transfer-outs', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const result = await query(`
      SELECT 
        too.*,
        json_agg(
          json_build_object(
            'id', toi.id,
            'medicine_id', toi.medicine_id,
            'quantity', toi.quantity,
            'unit_price', toi.unit_price,
            'total_price', toi.total_price
          )
        ) FILTER (WHERE toi.id IS NOT NULL) as items
      FROM transfer_out_orders too
      LEFT JOIN transfer_out_items toi ON too.id = toi.transfer_out_order_id
      WHERE too.tenant_id = $1
      GROUP BY too.id
      ORDER BY too.created_at DESC
    `, [tenantId]);
    res.json(result.rows);
  } catch (error) {
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Get transfer outs error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.get('/transfer-outs/:id', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    const result = await query(`
      SELECT
        too.*,
        json_agg(
          json_build_object(
            'id', toi.id,
            'medicine_id', toi.medicine_id,
            'medicine_name', m.name,
            'quantity', toi.quantity,
            'unit_price', toi.unit_price,
            'total_price', toi.total_price
          )
        ) FILTER (WHERE toi.id IS NOT NULL) as items
      FROM transfer_out_orders too
      LEFT JOIN transfer_out_items toi ON too.id = toi.transfer_out_order_id
      LEFT JOIN public.medicines m ON toi.medicine_id = m.id AND m.tenant_id = $2
      WHERE too.id = $1 AND too.tenant_id = $2
      GROUP BY too.id
    `, [id, tenantId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Transfer out order not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get transfer out by id error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/transfer-outs/:id/approve', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    const userId = req.user!.userId;

    const orderResult = await client.query(
      'SELECT * FROM transfer_out_orders WHERE id = $1 AND tenant_id = $2',
      [id, tenantId]
    );
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Transfer out order not found' });
    }

    const order = orderResult.rows[0];
    if (order.status === 'approved') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Order already approved' });
    }

    const itemsResult = await client.query(
      'SELECT * FROM transfer_out_items WHERE transfer_out_order_id = $1',
      [id]
    );

    for (const item of itemsResult.rows) {
      if (!item.medicine_id || !item.quantity) continue;

      // Find batches for this medicine (FIFO - earliest expiry first)
      const batches = await findBatchesByMedicine(item.medicine_id, order.store_id, 0);

      let remainingQty = item.quantity;

      for (const batch of batches) {
        if (remainingQty <= 0) break;

        const qtyToDeduct = Math.min(remainingQty, batch.quantity);
        
        // Update batch quantity using helper function
        // userId from JWT is UUID, but au_entry_by expects integer, so use default
        const numericUserId = 1;
        await updateBatchQuantity(batch.id.toString(), qtyToDeduct, 'transfer_out', numericUserId);

        // Create stock movement record
        await client.query(`
          INSERT INTO public.stock_movements 
          (batch_id, location_id, movement_type, quantity, reference_number, notes, user_id)
          VALUES ($1, $2, 'transfer_out', -$3, $4, $5, $6)
        `, [
          batch.id,
          order.store_id,
          qtyToDeduct,
          order.to_number || order.id,
          `Transfer Out to ${order.to_store || 'Unknown'}`,
          userId
        ]);

        // Stock is already tracked via updateBatchQuantity above

        remainingQty -= qtyToDeduct;
      }

      if (remainingQty > 0) {
        console.warn(`Transfer out ${id}: Could not fulfill full quantity for medicine ${item.medicine_id}. Remaining: ${remainingQty}`);
      }
    }

    await client.query(`
      UPDATE transfer_out_orders
      SET status = 'approved', approved_by = $1, approved_at = NOW()
      WHERE id = $2
    `, [userId, id]);

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Approve transfer out error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Delete/disapprove transfer out (reverses stock changes and deletes)
router.delete('/transfer-outs/:id', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { id } = req.params;

    const orderResult = await client.query(
      'SELECT * FROM transfer_out_orders WHERE id = $1 AND tenant_id = $2',
      [id, tenantId]
    );
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Transfer out order not found' });
    }

    const order = orderResult.rows[0];
    
    // If approved, reverse stock changes first
    if (order.status === 'approved') {
      const itemsResult = await client.query('SELECT * FROM transfer_out_items WHERE transfer_out_order_id = $1', [id]);
      
      for (const item of itemsResult.rows) {
        if (!item.medicine_id) continue;

        // Reverse stock movements - find the movements and reverse them
        const movementsResult = await client.query(`
          SELECT batch_id, quantity 
          FROM public.stock_movements 
          WHERE reference_number = $1 AND movement_type = 'transfer_out' AND quantity < 0
          ORDER BY created_at DESC
        `, [order.to_number || order.id]);

        for (const movement of movementsResult.rows) {
          // Reverse the quantity that was deducted (transfer out deducts, so reverse adds)
          const qtyToAdd = Math.abs(movement.quantity);
          await updateBatchQuantity(movement.batch_id, qtyToAdd, 'transfer_out', 1);
        }

        // Delete the stock movements
        await client.query(`
          DELETE FROM public.stock_movements 
          WHERE reference_number = $1 AND movement_type = 'transfer_out'
        `, [order.to_number || order.id]);
      }
    }

    // Delete the order (CASCADE will delete items)
    await client.query('DELETE FROM transfer_out_orders WHERE id = $1 AND tenant_id = $2', [id, tenantId]);

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete transfer out error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Misc Receive Operations
router.get('/misc-receives/next-number', async (req, res) => {
  try {
    const mrNumber = await generateOrderNumber('MR', 'misc_receive_orders', 'mr_number');
    res.json({ mr_number: mrNumber });
  } catch (error) {
    console.error('Get next MR number error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/misc-receives', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { source, store_id, notes, items } = req.body;
    const userId = req.user!.userId;

    if (!Array.isArray(items) || items.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'At least one item is required' });
    }
    if (store_id && !(await assertLocationInTenant(String(store_id), tenantId))) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Invalid store for this organization' });
    }

    const mrNumber = await generateOrderNumber('MR', 'misc_receive_orders', 'mr_number');
    const orderId = uuidv4();

    const totalAmount = items.reduce((sum, item) =>
      sum + (parseFloat(item.quantity || 0) * parseFloat(item.unit_price || 0)), 0);

    await client.query(`
      INSERT INTO misc_receive_orders (id, mr_number, source, status, notes, total_amount, store_id, created_by, tenant_id)
      VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, $8)
    `, [orderId, mrNumber, source || null, notes || null, totalAmount, store_id || null, userId, tenantId]);

    for (const item of items) {
      const itemId = uuidv4();
      await client.query(`
        INSERT INTO misc_receive_items (id, misc_receive_order_id, medicine_id, quantity, unit_price, total_price)
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [
        itemId, orderId, item.medicine_id || item.product_id,
        parseInt(item.quantity), parseFloat(item.unit_price),
        parseFloat(item.quantity) * parseFloat(item.unit_price)
      ]);
    }

    await client.query('COMMIT');
    res.json({ id: orderId, mr_number: mrNumber });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create misc receive error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

router.get('/misc-receives', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const result = await query(`
      SELECT 
        mro.*,
        json_agg(
          json_build_object(
            'id', mri.id,
            'medicine_id', mri.medicine_id,
            'quantity', mri.quantity,
            'unit_price', mri.unit_price,
            'total_price', mri.total_price
          )
        ) FILTER (WHERE mri.id IS NOT NULL) as items
      FROM misc_receive_orders mro
      LEFT JOIN misc_receive_items mri ON mro.id = mri.misc_receive_order_id
      WHERE mro.tenant_id = $1
      GROUP BY mro.id
      ORDER BY mro.created_at DESC
    `, [tenantId]);
    res.json(result.rows);
  } catch (error) {
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Get misc receives error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.get('/misc-receives/:id', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    const result = await query(`
      SELECT
        mro.*,
        json_agg(
          json_build_object(
            'id', mri.id,
            'medicine_id', mri.medicine_id,
            'medicine_name', m.name,
            'quantity', mri.quantity,
            'unit_price', mri.unit_price,
            'total_price', mri.total_price
          )
        ) FILTER (WHERE mri.id IS NOT NULL) as items
      FROM misc_receive_orders mro
      LEFT JOIN misc_receive_items mri ON mro.id = mri.misc_receive_order_id
      LEFT JOIN public.medicines m ON mri.medicine_id = m.id AND m.tenant_id = $2
      WHERE mro.id = $1 AND mro.tenant_id = $2
      GROUP BY mro.id
    `, [id, tenantId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Misc receive order not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get misc receive by id error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/misc-receives/:id/approve', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    const userId = req.user!.userId;

    const orderResult = await client.query(
      'SELECT * FROM misc_receive_orders WHERE id = $1 AND tenant_id = $2',
      [id, tenantId]
    );
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Misc receive order not found' });
    }

    const order = orderResult.rows[0];
    if (order.status === 'approved') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Order already approved' });
    }

    const itemsResult = await client.query(
      'SELECT * FROM misc_receive_items WHERE misc_receive_order_id = $1',
      [id]
    );

    for (const item of itemsResult.rows) {
      if (!item.medicine_id || !item.quantity) continue;

      // Find existing batch or create new one for misc receive (ADD stock)
      const existingBatches = await findBatchesByMedicine(item.medicine_id, order.store_id, 0);
      const existingBatch = existingBatches.length > 0 ? { rows: [{ id: existingBatches[0].id.toString() }] } : { rows: [] };

      let batchId;
      if (existingBatch.rows.length > 0) {
        // Add to existing batch
        batchId = existingBatch.rows[0].id;
        // Update existing batch quantity
        // userId from JWT is UUID, but au_entry_by expects integer, so use default
        const numericUserId = 1;
        await updateBatchQuantity(batchId, item.quantity, 'misc_receive', numericUserId);
      } else {
        // Create new batch for misc receive
        // Get MRP from medicine
        const medicineResult = await client.query(
          `SELECT unit_price FROM public.medicines WHERE id = $1`,
          [item.medicine_id]
        );
        const mrp = medicineResult.rows[0]?.unit_price || item.unit_price || 0;
        const tradePrice = item.unit_price || 0;

        // Get expiry_date from existing batch if available
        const existingBatchForExpiry = await client.query(`
          SELECT expiry_date FROM public.edi_itemstock_dtl eisd
          JOIN public.medicines m ON m.item_pk_no = eisd.item_pk_no
          WHERE m.id = $1 AND eisd.expiry_date IS NOT NULL 
          ORDER BY eisd.au_entry_at DESC 
          LIMIT 1
        `, [item.medicine_id]);
        
        let expiryDate = existingBatchForExpiry.rows[0]?.expiry_date;
        if (!expiryDate) {
          const defaultExpiry = new Date();
          defaultExpiry.setFullYear(defaultExpiry.getFullYear() + 10);
          expiryDate = defaultExpiry.toISOString().split('T')[0];
        }

        // Generate batch number in format B########MMYY
        const batchNumber = await generateBatchNumber(expiryDate);
        
        // Get or create batch
        batchId = await getOrCreateBatch(
          item.medicine_id,
          batchNumber,
          expiryDate,
          tradePrice,
          mrp,
          0, // Initial quantity (will be updated)
          order.store_id,
          1 // Use default numeric userId since au_entry_by expects integer
        );

        // Update batch quantity
        // userId from JWT is UUID, but au_entry_by expects integer, so use default
        const numericUserId = 1;
        await updateBatchQuantity(batchId, item.quantity, 'misc_receive', numericUserId);
      }

      // Create stock movement record
      await client.query(`
        INSERT INTO public.stock_movements 
        (batch_id, location_id, movement_type, quantity, reference_number, notes, user_id)
        VALUES ($1, $2, 'misc_receive', $3, $4, $5, $6)
      `, [
        batchId,
        order.store_id,
        item.quantity,
        order.mr_number || order.id,
        `Misc Receive: ${order.source || 'N/A'}`,
        userId
      ]);
    }

    await client.query(`
      UPDATE misc_receive_orders
      SET status = 'approved', approved_by = $1, approved_at = NOW()
      WHERE id = $2
    `, [userId, id]);

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Approve misc receive error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Delete/disapprove misc receive (reverses stock changes and deletes)
router.delete('/misc-receives/:id', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { id } = req.params;

    const orderResult = await client.query(
      'SELECT * FROM misc_receive_orders WHERE id = $1 AND tenant_id = $2',
      [id, tenantId]
    );
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Misc receive order not found' });
    }

    const order = orderResult.rows[0];
    
    // If approved, reverse stock changes first
    if (order.status === 'approved') {
      // Reverse stock movements
      const movementsResult = await client.query(`
        SELECT batch_id, quantity 
        FROM public.stock_movements 
        WHERE reference_number = $1 AND movement_type = 'misc_receive' AND quantity > 0
        ORDER BY created_at DESC
      `, [order.mr_number || order.id]);

      for (const movement of movementsResult.rows) {
        // Reverse the quantity that was added (misc receive adds, so reverse subtracts)
        await updateBatchQuantity(movement.batch_id, -movement.quantity, 'misc_receive', 1);
      }

      // Delete the stock movements
      await client.query(`
        DELETE FROM public.stock_movements 
        WHERE reference_number = $1 AND movement_type = 'misc_receive'
      `, [order.mr_number || order.id]);
    }

    // Delete the order (CASCADE will delete items)
    await client.query('DELETE FROM misc_receive_orders WHERE id = $1 AND tenant_id = $2', [id, tenantId]);

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete misc receive error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Misc Issue Operations
router.get('/misc-issues/next-number', async (req, res) => {
  try {
    const miNumber = await generateOrderNumber('MI', 'misc_issue_orders', 'mi_number');
    res.json({ mi_number: miNumber });
  } catch (error) {
    console.error('Get next MI number error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/misc-issues', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { issue_type, store_id, notes, items } = req.body;
    const userId = req.user!.userId;

    if (!Array.isArray(items) || items.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'At least one item is required' });
    }
    if (store_id && !(await assertLocationInTenant(String(store_id), tenantId))) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Invalid store for this organization' });
    }

    const miNumber = await generateOrderNumber('MI', 'misc_issue_orders', 'mi_number');
    const orderId = uuidv4();

    const totalAmount = items.reduce((sum, item) =>
      sum + (parseFloat(item.quantity || 0) * parseFloat(item.unit_price || 0)), 0);

    await client.query(`
      INSERT INTO misc_issue_orders (id, mi_number, issue_type, status, notes, total_amount, store_id, created_by, tenant_id)
      VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, $8)
    `, [orderId, miNumber, issue_type || null, notes || null, totalAmount, store_id || null, userId, tenantId]);

    for (const item of items) {
      const itemId = uuidv4();
      await client.query(`
        INSERT INTO misc_issue_items (id, misc_issue_order_id, medicine_id, quantity, unit_price, total_price, issue_type, notes)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [
        itemId, orderId, item.medicine_id || item.product_id,
        parseInt(item.quantity), parseFloat(item.unit_price),
        parseFloat(item.quantity) * parseFloat(item.unit_price),
        item.issue_type || null, item.notes || null
      ]);
    }

    await client.query('COMMIT');
    res.json({ id: orderId, mi_number: miNumber });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create misc issue error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

router.get('/misc-issues', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const result = await query(`
      SELECT 
        mio.*,
        json_agg(
          json_build_object(
            'id', mii.id,
            'medicine_id', mii.medicine_id,
            'quantity', mii.quantity,
            'unit_price', mii.unit_price,
            'total_price', mii.total_price,
            'issue_type', mii.issue_type,
            'notes', mii.notes
          )
        ) FILTER (WHERE mii.id IS NOT NULL) as items
      FROM misc_issue_orders mio
      LEFT JOIN misc_issue_items mii ON mio.id = mii.misc_issue_order_id
      WHERE mio.tenant_id = $1
      GROUP BY mio.id
      ORDER BY mio.created_at DESC
    `, [tenantId]);
    res.json(result.rows);
  } catch (error) {
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Get misc issues error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.get('/misc-issues/:id', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    const result = await query(`
      SELECT
        mio.*,
        json_agg(
          json_build_object(
            'id', mii.id,
            'medicine_id', mii.medicine_id,
            'medicine_name', m.name,
            'quantity', mii.quantity,
            'unit_price', mii.unit_price,
            'total_price', mii.total_price,
            'issue_type', mii.issue_type,
            'notes', mii.notes
          )
        ) FILTER (WHERE mii.id IS NOT NULL) as items
      FROM misc_issue_orders mio
      LEFT JOIN misc_issue_items mii ON mio.id = mii.misc_issue_order_id
      LEFT JOIN public.medicines m ON mii.medicine_id = m.id AND m.tenant_id = $2
      WHERE mio.id = $1 AND mio.tenant_id = $2
      GROUP BY mio.id
    `, [id, tenantId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Misc issue order not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get misc issue by id error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/misc-issues/:id/approve', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    const userId = req.user!.userId;

    const orderResult = await client.query(
      'SELECT * FROM misc_issue_orders WHERE id = $1 AND tenant_id = $2',
      [id, tenantId]
    );
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Misc issue order not found' });
    }

    const order = orderResult.rows[0];
    if (order.status === 'approved') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Order already approved' });
    }

    const itemsResult = await client.query(
      'SELECT * FROM misc_issue_items WHERE misc_issue_order_id = $1',
      [id]
    );

    for (const item of itemsResult.rows) {
      if (!item.medicine_id || !item.quantity) continue;

      // Find batches for this medicine (FIFO - earliest expiry first)
      const batches = await findBatchesByMedicine(item.medicine_id, order.store_id, 0);

      let remainingQty = item.quantity;

      for (const batch of batches) {
        if (remainingQty <= 0) break;

        const qtyToDeduct = Math.min(remainingQty, batch.quantity);
        
        // Update batch quantity using helper function
        // userId from JWT is UUID, but au_entry_by expects integer, so use default
        const numericUserId = 1;
        await updateBatchQuantity(batch.id.toString(), qtyToDeduct, 'misc_issue', numericUserId);

        // Create stock movement record
        await client.query(`
          INSERT INTO public.stock_movements 
          (batch_id, location_id, movement_type, quantity, reference_number, notes, user_id)
          VALUES ($1, $2, 'misc_issue', -$3, $4, $5, $6)
        `, [
          batch.id,
          order.store_id,
          qtyToDeduct,
          order.mi_number || order.id,
          `Misc Issue: ${order.issue_type || 'N/A'}`,
          userId
        ]);

        remainingQty -= qtyToDeduct;
      }

      if (remainingQty > 0) {
        console.warn(`Misc issue ${id}: Could not fulfill full quantity for medicine ${item.medicine_id}. Remaining: ${remainingQty}`);
      }
    }

    await client.query(`
      UPDATE misc_issue_orders
      SET status = 'approved', approved_by = $1, approved_at = NOW()
      WHERE id = $2
    `, [userId, id]);

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Approve misc issue error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Delete/disapprove misc issue (reverses stock changes and deletes)
router.delete('/misc-issues/:id', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { id } = req.params;

    const orderResult = await client.query(
      'SELECT * FROM misc_issue_orders WHERE id = $1 AND tenant_id = $2',
      [id, tenantId]
    );
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Misc issue order not found' });
    }

    const order = orderResult.rows[0];
    
    // If approved, reverse stock changes first
    if (order.status === 'approved') {
      // Reverse stock movements
      const movementsResult = await client.query(`
        SELECT batch_id, quantity 
        FROM public.stock_movements 
        WHERE reference_number = $1 AND movement_type = 'misc_issue' AND quantity < 0
        ORDER BY created_at DESC
      `, [order.mi_number || order.id]);

      for (const movement of movementsResult.rows) {
        // Reverse the quantity that was deducted (misc issue deducts, so reverse adds)
        const qtyToAdd = Math.abs(movement.quantity);
        await updateBatchQuantity(movement.batch_id, qtyToAdd, 'misc_issue', 1);
      }

      // Delete the stock movements
      await client.query(`
        DELETE FROM public.stock_movements 
        WHERE reference_number = $1 AND movement_type = 'misc_issue'
      `, [order.mi_number || order.id]);
    }

    // Delete the order (CASCADE will delete items)
    await client.query('DELETE FROM misc_issue_orders WHERE id = $1 AND tenant_id = $2', [id, tenantId]);

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete misc issue error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Production Out Operations
router.get('/production-outs/next-number', async (req, res) => {
  try {
    const poNumber = await generateOrderNumber('PO', 'production_out_orders', 'po_number');
    res.json({ po_number: poNumber });
  } catch (error) {
    console.error('Get next PO number error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/production-outs', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { production_order, store_id, notes, items } = req.body;
    const userId = req.user!.userId;

    if (!Array.isArray(items) || items.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'At least one item is required' });
    }
    if (store_id && !(await assertLocationInTenant(String(store_id), tenantId))) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Invalid store for this organization' });
    }

    const poNumber = await generateOrderNumber('PO', 'production_out_orders', 'po_number');
    const orderId = uuidv4();

    const totalAmount = items.reduce((sum, item) =>
      sum + (parseFloat(item.quantity || 0) * parseFloat(item.unit_price || 0)), 0);

    await client.query(`
      INSERT INTO production_out_orders (id, po_number, production_order, status, notes, total_amount, store_id, created_by, tenant_id)
      VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, $8)
    `, [orderId, poNumber, production_order || null, notes || null, totalAmount, store_id || null, userId, tenantId]);

    for (const item of items) {
      const itemId = uuidv4();
      await client.query(`
        INSERT INTO production_out_items (id, production_out_order_id, medicine_id, quantity, unit_price, total_price, production_order, notes)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [
        itemId, orderId, item.medicine_id || item.product_id,
        parseInt(item.quantity), parseFloat(item.unit_price),
        parseFloat(item.quantity) * parseFloat(item.unit_price),
        item.production_order || null, item.notes || null
      ]);
    }

    await client.query('COMMIT');
    res.json({ id: orderId, po_number: poNumber });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create production out error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

router.get('/production-outs', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const result = await query(`
      SELECT 
        poo.*,
        json_agg(
          json_build_object(
            'id', poi.id,
            'medicine_id', poi.medicine_id,
            'quantity', poi.quantity,
            'unit_price', poi.unit_price,
            'total_price', poi.total_price,
            'production_order', poi.production_order,
            'notes', poi.notes
          )
        ) FILTER (WHERE poi.id IS NOT NULL) as items
      FROM production_out_orders poo
      LEFT JOIN production_out_items poi ON poo.id = poi.production_out_order_id
      WHERE poo.tenant_id = $1
      GROUP BY poo.id
      ORDER BY poo.created_at DESC
    `, [tenantId]);
    res.json(result.rows);
  } catch (error) {
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Get production outs error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.get('/production-outs/:id', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    const result = await query(`
      SELECT
        poo.*,
        json_agg(
          json_build_object(
            'id', poi.id,
            'medicine_id', poi.medicine_id,
            'medicine_name', m.name,
            'quantity', poi.quantity,
            'unit_price', poi.unit_price,
            'total_price', poi.total_price,
            'production_order', poi.production_order,
            'notes', poi.notes
          )
        ) FILTER (WHERE poi.id IS NOT NULL) as items
      FROM production_out_orders poo
      LEFT JOIN production_out_items poi ON poo.id = poi.production_out_order_id
      LEFT JOIN public.medicines m ON poi.medicine_id = m.id AND m.tenant_id = $2
      WHERE poo.id = $1 AND poo.tenant_id = $2
      GROUP BY poo.id
    `, [id, tenantId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Production out order not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get production out by id error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/production-outs/:id/approve', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    const userId = req.user!.userId;

    const orderResult = await client.query(
      'SELECT * FROM production_out_orders WHERE id = $1 AND tenant_id = $2',
      [id, tenantId]
    );
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Production out order not found' });
    }

    const order = orderResult.rows[0];
    if (order.status === 'approved') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Order already approved' });
    }

    const itemsResult = await client.query(
      'SELECT * FROM production_out_items WHERE production_out_order_id = $1',
      [id]
    );

    for (const item of itemsResult.rows) {
      if (!item.medicine_id || !item.quantity) continue;

      // Find batches for this medicine in the store (FIFO - earliest expiry first)
      const batches = await findBatchesByMedicine(item.medicine_id, order.store_id, 0);

      let remainingQty = item.quantity;

      for (const batch of batches) {
        if (remainingQty <= 0) break;

        const qtyToDeduct = Math.min(remainingQty, batch.quantity);
        
        // Update batch quantity using helper function
        // userId from JWT is UUID, but au_entry_by expects integer, so use default
        const numericUserId = 1;
        await updateBatchQuantity(batch.id.toString(), qtyToDeduct, 'production_out', numericUserId);

        // Create stock movement record
        await client.query(`
          INSERT INTO public.stock_movements 
          (batch_id, location_id, movement_type, quantity, reference_number, notes, user_id)
          VALUES ($1, $2, 'production_out', -$3, $4, $5, $6)
        `, [
          batch.id,
          order.store_id,
          qtyToDeduct,
          order.po_number || order.id,
          `Production Out: ${order.production_order || 'N/A'}`,
          userId
        ]);

        remainingQty -= qtyToDeduct;
      }

      // If we couldn't fulfill the full quantity, log a warning
      if (remainingQty > 0) {
        console.warn(`Production out ${id}: Could not fulfill full quantity for medicine ${item.medicine_id}. Remaining: ${remainingQty}`);
      }
    }

    await client.query(`
      UPDATE production_out_orders
      SET status = 'approved', approved_by = $1, approved_at = NOW()
      WHERE id = $2
    `, [userId, id]);

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Approve production out error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Delete/disapprove production out (reverses stock changes and deletes)
router.delete('/production-outs/:id', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { id } = req.params;

    const orderResult = await client.query(
      'SELECT * FROM production_out_orders WHERE id = $1 AND tenant_id = $2',
      [id, tenantId]
    );
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Production out order not found' });
    }

    const order = orderResult.rows[0];
    
    // If approved, reverse stock changes first
    if (order.status === 'approved') {
      // Reverse stock movements
      const movementsResult = await client.query(`
        SELECT batch_id, quantity 
        FROM public.stock_movements 
        WHERE reference_number = $1 AND movement_type = 'production_out' AND quantity < 0
        ORDER BY created_at DESC
      `, [order.po_number || order.id]);

      for (const movement of movementsResult.rows) {
        // Reverse the quantity that was deducted (production out deducts, so reverse adds)
        const qtyToAdd = Math.abs(movement.quantity);
        await updateBatchQuantity(movement.batch_id, qtyToAdd, 'production_out', 1);
      }

      // Delete the stock movements
      await client.query(`
        DELETE FROM public.stock_movements 
        WHERE reference_number = $1 AND movement_type = 'production_out'
      `, [order.po_number || order.id]);
    }

    // Delete the order (CASCADE will delete items)
    await client.query('DELETE FROM production_out_orders WHERE id = $1 AND tenant_id = $2', [id, tenantId]);

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete production out error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Sales Returns
router.get('/sales-returns/next-number', async (req, res) => {
  try {
    const srNumber = await generateOrderNumber('SR', 'sales_return_orders', 'sr_number');
    res.json({ sr_number: srNumber });
  } catch (error) {
    console.error('Get next SR number error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/sales-returns', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { customer_id, customer_name, sale_id, store_id, notes, items } = req.body;
    const userId = req.user!.userId;

    if (!Array.isArray(items) || items.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'At least one item is required' });
    }

    const srNumber = await generateOrderNumber('SR', 'sales_return_orders', 'sr_number');
    const orderId = uuidv4();

    type PreparedLine = {
      itemId: string;
      medicineId: string;
      retQty: number;
      unitPrice: number;
      totalPrice: number;
      reason: string | null;
      saleItemId: string | null;
    };
    const prepared: PreparedLine[] = [];
    let totalAmount = 0;
    /** Same payload can list one sale line twice; cap must include prior DB returns + prior rows in this request */
    const inFlightQtyBySaleLine = new Map<string, number>();

    for (const item of items) {
      const retQty = Math.floor(Math.max(0, Number(item.quantity)));
      if (retQty <= 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Each item must have a return quantity greater than zero' });
      }

      const saleItemIdRaw = (item.sale_item_id ?? item.saleItemId) as string | undefined;
      let medicineId = (item.medicine_id || item.product_id) as string | undefined;
      let unitPrice = parseFloat(String(item.unit_price ?? 0)) || 0;
      let totalPrice = 0;

      if (sale_id && saleItemIdRaw) {
        const siRes = await client.query<{
          medicine_id: string;
          quantity: unknown;
          line_total: unknown;
          unit_price: unknown;
        }>(
          `SELECT medicine_id, quantity, line_total, unit_price
           FROM public.sale_items WHERE id = $1::uuid AND sale_id = $2::uuid`,
          [saleItemIdRaw, sale_id]
        );
        if (siRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'One or more lines do not match this invoice' });
        }
        const si = siRes.rows[0];
        const soldQty = Math.floor(Number(si.quantity)) || 0;
        const lineTotal = parseFloat(String(si.line_total ?? 0)) || 0;
        if (medicineId && String(si.medicine_id) !== String(medicineId)) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Product does not match the invoice line' });
        }
        medicineId = String(si.medicine_id);
        const prior = await sumQtyReturnedForSaleLine(client, String(saleItemIdRaw), String(sale_id), null);
        const lineKey = String(saleItemIdRaw);
        const alreadyInThisRequest = inFlightQtyBySaleLine.get(lineKey) || 0;
        if (prior + alreadyInThisRequest + retQty > soldQty) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            error: `Return quantity exceeds what is left on an invoice line (${soldQty} sold; ${prior} in other returns${alreadyInThisRequest ? `; ${alreadyInThisRequest} earlier in this request` : ''}).`,
          });
        }
        inFlightQtyBySaleLine.set(lineKey, alreadyInThisRequest + retQty);
        totalPrice = soldQty > 0 ? roundMoney((lineTotal / soldQty) * retQty) : 0;
        unitPrice = retQty > 0 ? roundMoney(totalPrice / retQty) : parseFloat(String(si.unit_price ?? 0)) || 0;
      } else {
        if (!medicineId) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'medicine_id is required when not linked to an invoice line' });
        }
        totalPrice = roundMoney(retQty * unitPrice);
      }

      totalAmount += totalPrice;
      prepared.push({
        itemId: uuidv4(),
        medicineId: String(medicineId),
        retQty,
        unitPrice,
        totalPrice,
        reason: (item.reason && String(item.reason).trim()) || null,
        saleItemId: saleItemIdRaw ? String(saleItemIdRaw) : null,
      });
    }

    totalAmount = roundMoney(totalAmount);

    await client.query(
      `
      INSERT INTO sales_return_orders (id, sr_number, customer_id, customer_name, sale_id, status, notes, total_amount, store_id, created_by)
      VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7, $8, $9)
    `,
      [orderId, srNumber, customer_id || null, customer_name || null, sale_id || null, notes || null, totalAmount, store_id || null, userId]
    );

    for (const p of prepared) {
      await client.query(
        `
        INSERT INTO sales_return_items (id, sales_return_order_id, medicine_id, quantity, unit_price, total_price, reason, sale_item_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `,
        [p.itemId, orderId, p.medicineId, p.retQty, p.unitPrice, p.totalPrice, p.reason, p.saleItemId]
      );
    }

    await client.query('COMMIT');
    res.json({ id: orderId, sr_number: srNumber });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create sales return error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

router.get('/sales-returns', async (req, res) => {
  try {
    const result = await query(`
      SELECT 
        sro.*,
        s.invoice_number AS sale_invoice_number,
        cu.phone AS customer_phone,
        json_agg(
          json_build_object(
            'id', sri.id,
            'medicine_id', sri.medicine_id,
            'quantity', sri.quantity,
            'unit_price', sri.unit_price,
            'total_price', sri.total_price,
            'reason', sri.reason,
            'sale_item_id', sri.sale_item_id
          )
        ) FILTER (WHERE sri.id IS NOT NULL) as items
      FROM sales_return_orders sro
      LEFT JOIN public.sales s ON s.id = sro.sale_id
      LEFT JOIN public.customers cu ON cu.id = sro.customer_id
      LEFT JOIN sales_return_items sri ON sro.id = sri.sales_return_order_id
      GROUP BY sro.id, s.invoice_number, cu.phone
      ORDER BY sro.created_at DESC
    `);
    res.json(result.rows);
  } catch (error) {
    console.error('Get sales returns error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.get('/sales-returns/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await query(`
      SELECT
        sro.*,
        s.invoice_number AS sale_invoice_number,
        cu.phone AS customer_phone,
        json_agg(
          json_build_object(
            'id', sri.id,
            'medicine_id', sri.medicine_id,
            'medicine_name', m.name,
            'quantity', sri.quantity,
            'unit_price', sri.unit_price,
            'total_price', sri.total_price,
            'reason', sri.reason,
            'sale_item_id', sri.sale_item_id
          )
        ) FILTER (WHERE sri.id IS NOT NULL) as items
      FROM sales_return_orders sro
      LEFT JOIN public.sales s ON s.id = sro.sale_id
      LEFT JOIN public.customers cu ON cu.id = sro.customer_id
      LEFT JOIN sales_return_items sri ON sro.id = sri.sales_return_order_id
      LEFT JOIN public.medicines m ON sri.medicine_id = m.id
      WHERE sro.id = $1
      GROUP BY sro.id, s.invoice_number, cu.phone
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Sales return order not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get sales return by id error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/sales-returns/:id/submit', async (req, res) => {
  try {
    const { id } = req.params;
    const r = await query(
      `UPDATE sales_return_orders
       SET status = 'submitted', updated_at = NOW()
       WHERE id = $1 AND status = 'pending'
       RETURNING id, sr_number, status`,
      [id]
    );
    if (r.rows.length === 0) {
      return res.status(404).json({
        error: 'Sales return not found or not in pending status',
      });
    }
    res.json(r.rows[0]);
  } catch (error) {
    console.error('Submit sales return error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/sales-returns/:id/approve', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { id } = req.params;
    const jwtUserId = String(req.user!.userId ?? '').trim();
    let fkUserId: string | null = null;
    try {
      fkUserId = await resolveAuthUserIdForStockFk(client, jwtUserId);
    } catch (resolveErr) {
      console.warn('resolveAuthUserIdForStockFk:', resolveErr);
      fkUserId = null;
    }

    const orderResult = await client.query(
      'SELECT * FROM sales_return_orders WHERE id = $1',
      [id]
    );
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Sales return order not found' });
    }

    const order = orderResult.rows[0];
    const orderStatus = String(order.status || '').toLowerCase();
    if (orderStatus === 'approved') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Order already approved' });
    }
    if (orderStatus !== 'submitted') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Only submitted returns can be approved' });
    }

    const itemsResult = await client.query(
      'SELECT * FROM sales_return_items WHERE sales_return_order_id = $1',
      [id]
    );

    for (const item of itemsResult.rows) {
      if (!item.medicine_id || !item.quantity) continue;

      const qty = Math.floor(Number(item.quantity)) || 0;
      if (qty <= 0) continue;

      const saleItemId = item.sale_item_id as string | undefined | null;
      if (saleItemId && order.sale_id) {
        const capRes = await client.query<{ quantity: string }>(
          `SELECT quantity::text FROM public.sale_items WHERE id = $1::uuid AND sale_id = $2::uuid`,
          [saleItemId, order.sale_id]
        );
        if (capRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Invoice line not found for this return' });
        }
        const soldQtyCap = Math.floor(Number(capRes.rows[0].quantity)) || 0;
        const othersReturned = await sumQtyReturnedForSaleLine(
          client,
          String(saleItemId),
          String(order.sale_id),
          id
        );
        if (othersReturned + qty > soldQtyCap) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            error: `Cannot approve: return quantity exceeds what was sold on a line (sold ${soldQtyCap}, other returns ${othersReturned}, this return ${qty}).`,
          });
        }
      }

      let batchId: string | undefined;
      let stockApplied = false;

      if (saleItemId && order.sale_id) {
        const siRes = await client.query(
          `SELECT batch_id, medicine_id, batch_number, expiry_date
           FROM public.sale_items
           WHERE id = $1 AND sale_id = $2`,
          [saleItemId, order.sale_id]
        );
        if (siRes.rows.length > 0) {
          const si = siRes.rows[0] as {
            batch_id: string | null;
            medicine_id: string;
            batch_number: string | null;
            expiry_date: string | null;
          };
          if (si.batch_id) {
            await client.query(
              `UPDATE public.batches
               SET quantity = COALESCE(quantity, 0) + $1::numeric, updated_at = NOW()
               WHERE id = $2`,
              [qty, si.batch_id]
            );
            batchId = String(si.batch_id);
            stockApplied = true;
          } else {
            let ediPk: string | null = null;
            const bn = si.batch_number != null ? String(si.batch_number).trim() : '';
            if (bn !== '') {
              const er = await client.query(
                `SELECT eisd.stockdtl_pk_no::text AS pk
                 FROM public.edi_itemstock_dtl eisd
                 INNER JOIN public.medicines m ON m.item_pk_no = eisd.item_pk_no
                 WHERE m.id = $1 AND eisd.batch_no = $2 AND eisd.status = 1
                   AND (eisd.expiry_date IS NOT DISTINCT FROM $3::date)
                 ORDER BY eisd.au_entry_at DESC
                 LIMIT 1`,
                [si.medicine_id, bn, si.expiry_date]
              );
              if (er.rows.length > 0) ediPk = (er.rows[0] as { pk: string }).pk;
            }
            if (!ediPk) {
              const er2 = await client.query(
                `SELECT eisd.stockdtl_pk_no::text AS pk
                 FROM public.edi_itemstock_dtl eisd
                 INNER JOIN public.medicines m ON m.item_pk_no = eisd.item_pk_no
                 WHERE m.id = $1 AND eisd.status = 1
                 ORDER BY eisd.expiry_date ASC NULLS LAST, eisd.au_entry_at ASC
                 LIMIT 1`,
                [si.medicine_id]
              );
              if (er2.rows.length > 0) ediPk = (er2.rows[0] as { pk: string }).pk;
            }
            if (ediPk) {
              await updateBatchQuantity(ediPk, -qty, 'issue', 1);
              batchId = ediPk;
              stockApplied = true;
            }
          }
        }
      }

      if (!stockApplied) {
        const batches = await findBatchesByMedicine(item.medicine_id, order.store_id, 0);
        const numericUserId = 1;
        if (batches.length > 0) {
          const bid = batches[0].id.toString();
          batchId = bid;
          await updateBatchQuantity(bid, -qty, 'issue', numericUserId);
        } else {
          const medicineResult = await client.query(
            `SELECT unit_price FROM public.medicines WHERE id = $1`,
            [item.medicine_id]
          );
          const mrp = medicineResult.rows[0]?.unit_price || item.unit_price || 0;
          const tradePrice = item.unit_price || 0;

          const existingBatchForExpiry = await client.query(`
            SELECT expiry_date FROM public.edi_itemstock_dtl eisd
            JOIN public.medicines m ON m.item_pk_no = eisd.item_pk_no
            WHERE m.id = $1 AND eisd.expiry_date IS NOT NULL 
            ORDER BY eisd.au_entry_at DESC 
            LIMIT 1
          `, [item.medicine_id]);

          let expiryDate = existingBatchForExpiry.rows[0]?.expiry_date;
          if (!expiryDate) {
            const defaultExpiry = new Date();
            defaultExpiry.setFullYear(defaultExpiry.getFullYear() + 10);
            expiryDate = defaultExpiry.toISOString().split('T')[0];
          }

          const batchNumber = await generateBatchNumber(expiryDate);

          const newBid = await getOrCreateBatch(
            item.medicine_id,
            batchNumber,
            expiryDate,
            tradePrice,
            mrp,
            0,
            order.store_id,
            1
          );
          batchId = newBid;
          await updateBatchQuantity(newBid, -qty, 'issue', numericUserId);
        }
      }

      if (batchId === undefined) {
        await client.query('ROLLBACK');
        return res.status(500).json({
          error: 'Could not resolve a batch for this return line (stock movement).',
        });
      }

      await client.query(
        `
        INSERT INTO public.stock_movements 
        (id, batch_id, location_id, movement_type, quantity, reference_number, notes, user_id)
        VALUES ($1, $2, $3, 'sales_return', $4, $5, $6, $7)
      `,
        [
          uuidv4(),
          batchId,
          order.store_id,
          qty,
          order.sr_number || order.id,
          `Sales Return: ${item.reason || 'N/A'}`,
          fkUserId,
        ]
      );

      if (order.sale_id) {
        await client.query(`
          UPDATE public.sales
          SET amount_due = GREATEST(0, COALESCE(amount_due, 0) - $1),
              net_amount = GREATEST(0, COALESCE(net_amount, 0) - $1)
          WHERE id = $2
        `, [item.total_price, order.sale_id]);
      }
    }

    const totalRefund = itemsResult.rows.reduce(
      (sum, row) => sum + (parseFloat(String(row.total_price ?? 0)) || 0),
      0
    );

    await client.query(
      `
      UPDATE sales_return_orders
      SET status = 'approved', approved_by = COALESCE($1, approved_by), approved_at = NOW()
      WHERE id = $2
    `,
      [fkUserId, id]
    );

    await client.query('COMMIT');

    // Ledger after COMMIT: a failed SELECT/INSERT on account_transactions must not roll back stock/sale updates (25P02).
    if (totalRefund > 0) {
      try {
        const balResult = await query(
          `SELECT COALESCE(SUM(amount), 0) AS balance FROM account_transactions`
        );
        const currentBalance = parseFloat(balResult.rows[0]?.balance || 0);
        const balanceAfter = currentBalance - totalRefund;
        const tid = uuidv4();
        await query(
          `INSERT INTO account_transactions (
            id, date, description, transaction_type, amount, balance_after,
            reference_id, reference_type, customer_id, created_by
          ) VALUES ($1, NOW(), $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            tid,
            `Sales return refund: ${order.sr_number}`,
            'SALES_RETURN_REFUND',
            -totalRefund,
            balanceAfter,
            id,
            'sales_return',
            order.customer_id || null,
            fkUserId ?? jwtUserId,
          ]
        );
      } catch (acctErr) {
        console.error(
          'Sales return account transaction (approval saved; ledger skipped):',
          acctErr
        );
      }
    }

    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Approve sales return error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Delete/disapprove sales return (reverses stock changes and deletes)
router.delete('/sales-returns/:id', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { id } = req.params;

    const orderResult = await client.query('SELECT * FROM sales_return_orders WHERE id = $1', [id]);
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Sales return order not found' });
    }

    const order = orderResult.rows[0];

    /** Ledger reversal runs after COMMIT so account DB errors cannot abort stock reversal + delete. */
    let ledgerDeleteReversal: {
      total: number;
      srNumber: string;
      customerId: string | null;
      orderId: string;
      userId: string;
    } | null = null;

    // If approved, reverse stock, sale totals (ledger after COMMIT)
    if (order.status === 'approved') {
      const itemsResult = await client.query(
        'SELECT total_price FROM sales_return_items WHERE sales_return_order_id = $1',
        [id]
      );
      const totalReturnAmount = itemsResult.rows.reduce(
        (sum, item) => sum + (parseFloat(String(item.total_price ?? 0)) || 0),
        0
      );

      if (totalReturnAmount > 0) {
        ledgerDeleteReversal = {
          total: totalReturnAmount,
          srNumber: String(order.sr_number || ''),
          customerId: order.customer_id || null,
          orderId: id,
          userId: req.user!.userId,
        };
      }

      // Reverse stock movements
      const movementsResult = await client.query(`
        SELECT batch_id, quantity 
        FROM public.stock_movements 
        WHERE reference_number = $1 AND movement_type = 'sales_return' AND quantity > 0
        ORDER BY created_at DESC
      `, [order.sr_number || order.id]);

      for (const movement of movementsResult.rows) {
        const bid = String(movement.batch_id ?? '');
        const mq = Math.floor(Number(movement.quantity)) || 0;
        if (mq <= 0 || !bid) continue;
        if (looksLikePublicBatchUuid(bid)) {
          await client.query(
            `UPDATE public.batches
             SET quantity = GREATEST(0, COALESCE(quantity, 0) - $1::numeric), updated_at = NOW()
             WHERE id = $2::uuid`,
            [mq, bid]
          );
        } else {
          await updateBatchQuantity(bid, mq, 'issue', 1);
        }
      }

      // Delete the stock movements
      await client.query(`
        DELETE FROM public.stock_movements 
        WHERE reference_number = $1 AND movement_type = 'sales_return'
      `, [order.sr_number || order.id]);

      if (order.sale_id) {
        await client.query(`
          UPDATE public.sales
          SET amount_due = COALESCE(amount_due, 0) + $1,
              net_amount = COALESCE(net_amount, 0) + $1
          WHERE id = $2
        `, [totalReturnAmount, order.sale_id]);
      }
    }

    // Delete the order (CASCADE will delete items)
    await client.query('DELETE FROM sales_return_orders WHERE id = $1', [id]);

    await client.query('COMMIT');

    if (ledgerDeleteReversal) {
      try {
        const balResult = await query(
          `SELECT COALESCE(SUM(amount), 0) AS balance FROM account_transactions`
        );
        const currentBalance = parseFloat(balResult.rows[0]?.balance || 0);
        const balanceAfter = currentBalance + ledgerDeleteReversal.total;
        await query(
          `INSERT INTO account_transactions (
              id, date, description, transaction_type, amount, balance_after,
              reference_id, reference_type, customer_id, created_by
            ) VALUES ($1, NOW(), $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            uuidv4(),
            `Reversal: removed sales return ${ledgerDeleteReversal.srNumber}`,
            'SALES_RETURN_REFUND_REVERSAL',
            ledgerDeleteReversal.total,
            balanceAfter,
            ledgerDeleteReversal.orderId,
            'sales_return',
            ledgerDeleteReversal.customerId,
            ledgerDeleteReversal.userId,
          ]
        );
      } catch (acctErr) {
        console.error(
          'Sales return delete — ledger reversal skipped (stock delete committed):',
          acctErr
        );
      }
    }

    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete sales return error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

type PurchaseReturnTier = 'none' | 'fixed' | 'percentage';

function normalizePurchaseReturnTier(raw: unknown): PurchaseReturnTier {
  const s = String(raw ?? '').toLowerCase();
  if (s === 'fixed' || s === 'percentage' || s === 'none') return s;
  return 'none';
}

function toPositiveNum(raw: unknown): number {
  const n = parseFloat(String(raw ?? ''));
  return Number.isFinite(n) ? n : 0;
}

/** Gross − discount; tax on amount after discount; VAT % on (after discount + tax); fixed tax/VAT added; payable = afterDisc + tax + vat. */
function computePurchaseReturnLineAmounts(input: {
  quantity: number;
  unitPrice: number;
  discountType: PurchaseReturnTier;
  discountValue: number;
  taxType: PurchaseReturnTier;
  taxValue: number;
  vatType: PurchaseReturnTier;
  vatValue: number;
}): {
  discountAmount: number;
  taxAmount: number;
  vatAmount: number;
  payableAmount: number;
} {
  const q = Math.max(0, Number(input.quantity) || 0);
  const up = Math.max(0, Number(input.unitPrice) || 0);
  const gross = Number((q * up).toFixed(4));

  let discountAmount = 0;
  if (input.discountType === 'percentage') {
    const p = Math.max(0, Math.min(100, Number(input.discountValue) || 0));
    discountAmount = Number(((gross * p) / 100).toFixed(4));
  } else if (input.discountType === 'fixed') {
    discountAmount = Math.min(
      Number((Math.max(0, Number(input.discountValue) || 0)).toFixed(4)),
      gross
    );
  }

  const afterDisc = Number(Math.max(0, gross - discountAmount).toFixed(4));

  let taxAmount = 0;
  if (input.taxType === 'percentage') {
    const p = Math.max(0, Math.min(100, Number(input.taxValue) || 0));
    taxAmount = Number(((afterDisc * p) / 100).toFixed(4));
  } else if (input.taxType === 'fixed') {
    taxAmount = Number((Math.max(0, Number(input.taxValue) || 0)).toFixed(4));
  }

  const afterTax = Number((afterDisc + taxAmount).toFixed(4));

  let vatAmount = 0;
  if (input.vatType === 'percentage') {
    const p = Math.max(0, Math.min(100, Number(input.vatValue) || 0));
    vatAmount = Number(((afterTax * p) / 100).toFixed(4));
  } else if (input.vatType === 'fixed') {
    vatAmount = Number((Math.max(0, Number(input.vatValue) || 0)).toFixed(4));
  }

  const payableAmount = Number(Math.max(0, afterDisc + taxAmount + vatAmount).toFixed(4));

  return { discountAmount, taxAmount, vatAmount, payableAmount };
}

// Purchase Returns
router.get('/purchase-returns/next-number', async (req, res) => {
  try {
    const prNumber = await generateOrderNumber('PR', 'purchase_return_orders', 'pr_number');
    res.json({ pr_number: prNumber });
  } catch (error) {
    console.error('Get next PR number error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/purchase-returns', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { 
      supplier_id, 
      store_id, 
      notes, 
      items,
      grn_number,
      supplier_invoice_no,
      supplier_invoice_date,
      return_reason
    } = req.body;
    const userId = req.user!.userId;

    if (!Array.isArray(items) || items.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'At least one item is required' });
    }

    const prNumber = await generateOrderNumber('PR', 'purchase_return_orders', 'pr_number');
    const orderId = uuidv4();

    const headerNotes = return_reason != null && String(return_reason).trim() !== ''
      ? String(return_reason).trim()
      : (notes != null ? String(notes) : null);

    const computedItems = items.map((item: Record<string, unknown>) => {
      const qty = parseInt(String(item.quantity), 10);
      const unitPrice = parseFloat(String(item.unit_price));
      const discountType = normalizePurchaseReturnTier(item.discount_type);
      const taxType = normalizePurchaseReturnTier(item.tax_type);
      const vatType = normalizePurchaseReturnTier(item.vat_type);
      const discountValue = toPositiveNum(item.discount_value);
      const taxValue = toPositiveNum(item.tax_value);
      const vatValue = toPositiveNum(item.vat_value);
      const fin = computePurchaseReturnLineAmounts({
        quantity: Number.isFinite(qty) ? qty : 0,
        unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
        discountType,
        discountValue,
        taxType,
        taxValue,
        vatType,
        vatValue,
      });
      return { raw: item, fin, discountType, taxType, vatType, discountValue, taxValue, vatValue, qty, unitPrice };
    });

    const totalAmount = computedItems.reduce((sum, row) => sum + row.fin.payableAmount, 0);

    await client.query(`
      INSERT INTO purchase_return_orders (
        id, pr_number, supplier_id, status, notes, total_amount, store_id, created_by,
        grn_number, supplier_invoice_no, supplier_invoice_date
      )
      VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, $8, $9, $10)
    `, [
      orderId, prNumber, supplier_id || null, headerNotes, totalAmount, 
      store_id || null, userId, grn_number || null, supplier_invoice_no || null,
      supplier_invoice_date || null
    ]);

    for (const row of computedItems) {
      const item = row.raw;
      const itemId = uuidv4();
      const qty = row.qty;
      const unitPrice = row.unitPrice;
      const { discountAmount, taxAmount, vatAmount, payableAmount } = row.fin;

      await client.query(`
        INSERT INTO purchase_return_items (
          id, purchase_return_order_id, medicine_id, quantity, unit_price, total_price, 
          reason, notes, batch_id, batch_number, grn_number,
          free_qty, trade_price, mrp,
          discount_type, discount_value, tax_type, tax_value, vat_type, vat_value,
          discount_amount, tax_amount, vat_amount, payable_amount, receive_qty
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25)
      `, [
        itemId, orderId, item.medicine_id || item.product_id,
        qty, unitPrice,
        payableAmount,
        item.reason || null, item.notes || null,
        item.batch_id || null, item.batch_number || null, grn_number || null,
        item.free_qty != null ? parseFloat(String(item.free_qty)) : 0,
        item.trade_price != null ? parseFloat(String(item.trade_price)) : null,
        item.mrp != null ? parseFloat(String(item.mrp)) : null,
        row.discountType,
        row.discountType === 'none' ? null : row.discountValue,
        row.taxType,
        row.taxType === 'none' ? null : row.taxValue,
        row.vatType,
        row.vatType === 'none' ? null : row.vatValue,
        discountAmount,
        taxAmount,
        vatAmount,
        payableAmount,
        item.receive_qty != null ? parseInt(String(item.receive_qty), 10) : null
      ]);
    }

    await client.query('COMMIT');
    res.json({ id: orderId, pr_number: prNumber });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create purchase return error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

router.get('/purchase-returns', async (req, res) => {
  try {
    const result = await query(`
      SELECT 
        pro.*,
        MAX(s.company_name) AS supplier_name,
        json_agg(
          json_build_object(
            'id', pri.id,
            'medicine_id', pri.medicine_id,
            'quantity', pri.quantity,
            'unit_price', pri.unit_price,
            'batch_id', pri.batch_id,
            'batch_number', pri.batch_number,
            'grn_number', pri.grn_number,
            'total_price', pri.total_price,
            'reason', pri.reason,
            'notes', pri.notes,
            'free_qty', pri.free_qty,
            'trade_price', pri.trade_price,
            'mrp', pri.mrp,
            'discount_type', pri.discount_type,
            'discount_value', pri.discount_value,
            'tax_type', pri.tax_type,
            'tax_value', pri.tax_value,
            'vat_type', pri.vat_type,
            'vat_value', pri.vat_value,
            'discount_amount', pri.discount_amount,
            'tax_amount', pri.tax_amount,
            'vat_amount', pri.vat_amount,
            'payable_amount', pri.payable_amount,
            'receive_qty', pri.receive_qty
          )
        ) FILTER (WHERE pri.id IS NOT NULL) as items
      FROM purchase_return_orders pro
      LEFT JOIN public.suppliers s ON s.id = pro.supplier_id
      LEFT JOIN purchase_return_items pri ON pro.id = pri.purchase_return_order_id
      GROUP BY pro.id
      ORDER BY pro.created_at DESC
    `);
    res.json(result.rows);
  } catch (error) {
    console.error('Get purchase returns error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.get('/purchase-returns/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await query(`
      SELECT
        pro.*,
        s.company_name AS supplier_name,
        json_agg(
          json_build_object(
            'id', pri.id,
            'medicine_id', pri.medicine_id,
            'medicine_name', m.name,
            'quantity', pri.quantity,
            'unit_price', pri.unit_price,
            'total_price', pri.total_price,
            'batch_id', pri.batch_id,
            'batch_number', pri.batch_number,
            'grn_number', pri.grn_number,
            'reason', pri.reason,
            'notes', pri.notes,
            'free_qty', pri.free_qty,
            'trade_price', pri.trade_price,
            'mrp', pri.mrp,
            'discount_type', pri.discount_type,
            'discount_value', pri.discount_value,
            'tax_type', pri.tax_type,
            'tax_value', pri.tax_value,
            'vat_type', pri.vat_type,
            'vat_value', pri.vat_value,
            'discount_amount', pri.discount_amount,
            'tax_amount', pri.tax_amount,
            'vat_amount', pri.vat_amount,
            'payable_amount', pri.payable_amount,
            'receive_qty', pri.receive_qty
          )
        ) FILTER (WHERE pri.id IS NOT NULL) as items
      FROM purchase_return_orders pro
      LEFT JOIN public.suppliers s ON s.id = pro.supplier_id
      LEFT JOIN purchase_return_items pri ON pro.id = pri.purchase_return_order_id
      LEFT JOIN public.medicines m ON pri.medicine_id = m.id
      WHERE pro.id = $1
      GROUP BY pro.id, s.company_name
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Purchase return order not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get purchase return by id error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/purchase-returns/:id/submit', async (req, res) => {
  try {
    const { id } = req.params;
    const r = await query(
      `UPDATE purchase_return_orders
       SET status = 'submitted', updated_at = NOW()
       WHERE id = $1 AND status = 'pending'
       RETURNING id, pr_number, status`,
      [id]
    );
    if (r.rows.length === 0) {
      return res.status(404).json({
        error: 'Purchase return not found or not in pending status',
      });
    }
    res.json(r.rows[0]);
  } catch (error) {
    console.error('Submit purchase return error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/purchase-returns/:id/approve', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { id } = req.params;
    const jwtUserId = String(req.user!.userId ?? '').trim();
    let fkUserId: string | null = null;
    try {
      fkUserId = await resolveAuthUserIdForStockFk(client, jwtUserId);
    } catch (resolveErr) {
      console.warn('resolveAuthUserIdForStockFk (purchase return):', resolveErr);
      fkUserId = null;
    }

    const orderResult = await client.query(
      'SELECT * FROM purchase_return_orders WHERE id = $1',
      [id]
    );
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Purchase return order not found' });
    }

    const order = orderResult.rows[0];
    const orderStatus = String(order.status || '').toLowerCase();
    if (orderStatus === 'approved') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Order already approved' });
    }
    if (orderStatus !== 'submitted') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: 'Only submitted returns can be approved. Submit the return from the Pending tab first.',
      });
    }

    const itemsResult = await client.query(
      'SELECT * FROM purchase_return_items WHERE purchase_return_order_id = $1',
      [id]
    );

    const numericUserId = 1;
    const refNumber = order.pr_number || order.id;

    for (const item of itemsResult.rows) {
      if (!item.medicine_id || !item.quantity) continue;

      let remainingQty = Math.floor(Number(item.quantity)) || 0;
      if (remainingQty <= 0) continue;

      if (item.batch_id) {
        const qtyToDeduct = remainingQty;
        const batchKey = String(item.batch_id);

        try {
          await updateBatchQuantity(
            batchKey,
            -qtyToDeduct,
            'purchase_return',
            numericUserId,
            client
          );
        } catch (batchErr) {
          await client.query('ROLLBACK');
          const msg =
            batchErr instanceof Error ? batchErr.message : 'Batch stock update failed';
          return res.status(400).json({ error: msg });
        }

        await client.query(
          `
          INSERT INTO public.stock_movements 
          (batch_id, location_id, movement_type, quantity, reference_number, notes, user_id)
          VALUES ($1, $2, 'purchase_return', $3::numeric, $4, $5, $6)
        `,
          [
            batchKey,
            order.store_id,
            -qtyToDeduct,
            refNumber,
            `Purchase Return: ${item.reason || 'N/A'}`,
            fkUserId,
          ]
        );
        remainingQty -= qtyToDeduct;
      } else {
        const batches = await findBatchesByMedicine(item.medicine_id, order.store_id, 0);

        for (const batch of batches) {
          if (remainingQty <= 0) break;

          const qtyToDeduct = Math.min(remainingQty, batch.quantity);
          const batchKey = batch.id.toString();

          try {
            await updateBatchQuantity(
              batchKey,
              -qtyToDeduct,
              'purchase_return',
              numericUserId,
              client
            );
          } catch (batchErr) {
            console.warn('Purchase return FIFO batch skip:', batchErr);
            continue;
          }

          await client.query(
            `
            INSERT INTO public.stock_movements 
            (batch_id, location_id, movement_type, quantity, reference_number, notes, user_id)
            VALUES ($1, $2, 'purchase_return', $3::numeric, $4, $5, $6)
          `,
            [
              batchKey,
              order.store_id,
              -qtyToDeduct,
              refNumber,
              `Purchase Return: ${item.reason || 'N/A'}`,
              fkUserId,
            ]
          );

          remainingQty -= qtyToDeduct;
        }

        if (remainingQty > 0) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            error: `Insufficient stock to approve purchase return for medicine ${item.medicine_id}. Short by ${remainingQty} unit(s).`,
          });
        }
      }
    }

    await client.query(
      `
      UPDATE purchase_return_orders
      SET status = 'approved', approved_by = COALESCE($1, approved_by), approved_at = NOW(), updated_at = NOW()
      WHERE id = $2
    `,
      [fkUserId, id]
    );

    await client.query('COMMIT');

    const totalAmount = parseFloat(String(order.total_amount ?? 0)) || 0;
    const prNumber = String(order.pr_number || order.id);
    const supplierId = order.supplier_id ? String(order.supplier_id) : null;

    if (totalAmount > 0) {
      const ledgerClient = await getClient();
      try {
        await recordPurchaseReturnApprovalAccounts(ledgerClient, {
          orderId: id,
          prNumber,
          supplierId,
          totalAmount,
          createdBy: fkUserId ?? jwtUserId ?? null,
        });
      } catch (acctErr) {
        console.error(
          'Purchase return account posting (approval saved; ledger skipped):',
          acctErr
        );
      } finally {
        ledgerClient.release();
      }
    }

    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Approve purchase return error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Delete/disapprove purchase return (reverses stock changes and deletes)
router.delete('/purchase-returns/:id', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { id } = req.params;

    const orderResult = await client.query('SELECT * FROM purchase_return_orders WHERE id = $1', [id]);
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Purchase return order not found' });
    }

    const order = orderResult.rows[0];
    
    // If approved, reverse stock changes first
    if (order.status === 'approved') {
      // Reverse stock movements
      const movementsResult = await client.query(`
        SELECT batch_id, quantity 
        FROM public.stock_movements 
        WHERE reference_number = $1 AND movement_type = 'purchase_return' AND quantity < 0
        ORDER BY created_at DESC
      `, [order.pr_number || order.id]);

      for (const movement of movementsResult.rows) {
        const qtyToAdd = Math.abs(movement.quantity);
        await client.query(
          `UPDATE public.batches
           SET quantity = quantity + $1::numeric, updated_at = NOW()
           WHERE id = $2`,
          [qtyToAdd, movement.batch_id]
        );
        try {
          await syncStockToEdiItemstock(String(movement.batch_id), 'purchase_return_reversal', qtyToAdd, 1);
        } catch (syncErr) {
          console.warn('Purchase return delete EDI reversal (non-fatal):', syncErr);
        }
      }

      // Delete the stock movements
      await client.query(`
        DELETE FROM public.stock_movements 
        WHERE reference_number = $1 AND movement_type = 'purchase_return'
      `, [order.pr_number || order.id]);
    }

    const wasApproved = String(order.status || '').toLowerCase() === 'approved';
    const ledgerReversal =
      wasApproved && parseFloat(String(order.total_amount ?? 0)) > 0
        ? {
            orderId: id,
            prNumber: String(order.pr_number || order.id),
            supplierId: order.supplier_id ? String(order.supplier_id) : null,
            total: parseFloat(String(order.total_amount ?? 0)) || 0,
            userId: req.user!.userId ?? null,
          }
        : null;

    // Delete the order (CASCADE will delete items)
    await client.query('DELETE FROM purchase_return_orders WHERE id = $1', [id]);

    await client.query('COMMIT');

    if (ledgerReversal) {
      const ledgerClient = await getClient();
      try {
        await recordPurchaseReturnReversalAccounts(ledgerClient, {
          orderId: ledgerReversal.orderId,
          prNumber: ledgerReversal.prNumber,
          supplierId: ledgerReversal.supplierId,
          totalAmount: ledgerReversal.total,
          createdBy: ledgerReversal.userId,
        });
      } catch (acctErr) {
        console.error('Purchase return delete — ledger reversal skipped:', acctErr);
      } finally {
        ledgerClient.release();
      }
    }

    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete purchase return error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// Supplier Returns
router.get('/supplier-returns/next-number', async (req, res) => {
  try {
    const returnNumber = await generateOrderNumber('SR', 'supplier_return_orders', 'return_number');
    res.json({ return_number: returnNumber });
  } catch (error) {
    console.error('Get next supplier return number error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.post('/supplier-returns', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const {
      supplier_id,
      store_id,
      notes,
      items,
      grn_reference,
      grn_number,
      supplier_invoice_no,
      supplier_invoice_date,
      return_reason,
    } = req.body;
    const userId = req.user!.userId;

    if (!supplier_id) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'supplier_id is required' });
    }

    if (!store_id) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'store_id is required' });
    }

    if (!Array.isArray(items) || items.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'At least one item is required' });
    }

    const returnNumber = await generateOrderNumber('SR', 'supplier_return_orders', 'return_number');
    const orderId = uuidv4();

    const headerNotes =
      return_reason != null && String(return_reason).trim() !== ''
        ? String(return_reason).trim()
        : notes != null
          ? String(notes)
          : null;

    const grnRef =
      grn_reference != null && String(grn_reference).trim() !== ''
        ? String(grn_reference).trim()
        : grn_number != null && String(grn_number).trim() !== ''
          ? String(grn_number).trim()
          : null;

    const computedItems = (items as Record<string, unknown>[]).map((item) => {
      const qty = parseInt(String(item.quantity), 10);
      const unitPrice = parseFloat(String(item.unit_price));
      const costForLine = item.trade_price != null ? parseFloat(String(item.trade_price)) : unitPrice;
      const rate = Number.isFinite(costForLine) ? costForLine : (Number.isFinite(unitPrice) ? unitPrice : 0);
      const discountType = normalizePurchaseReturnTier(item.discount_type);
      const taxType = normalizePurchaseReturnTier(item.tax_type);
      const vatType = normalizePurchaseReturnTier(item.vat_type);
      const discountValue = toPositiveNum(item.discount_value);
      const taxValue = toPositiveNum(item.tax_value);
      const vatValue = toPositiveNum(item.vat_value);
      const fin = computePurchaseReturnLineAmounts({
        quantity: Number.isFinite(qty) ? qty : 0,
        unitPrice: rate,
        discountType,
        discountValue,
        taxType,
        taxValue,
        vatType,
        vatValue,
      });
      return {
        raw: item,
        fin,
        discountType,
        taxType,
        vatType,
        discountValue,
        taxValue,
        vatValue,
        qty,
        unitPrice: rate,
      };
    });

    const totalAmount = computedItems.reduce((sum, row) => sum + row.fin.payableAmount, 0);

    await client.query(
      `
      INSERT INTO supplier_return_orders (
        id, return_number, supplier_id, status, notes, total_amount, store_id, created_by,
        grn_reference, supplier_invoice_no, supplier_invoice_date
      )
      VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, $8, $9, $10)
    `,
      [
        orderId,
        returnNumber,
        supplier_id,
        headerNotes,
        totalAmount,
        store_id,
        userId,
        grnRef,
        supplier_invoice_no != null ? String(supplier_invoice_no) : null,
        supplier_invoice_date != null && String(supplier_invoice_date).trim() !== ''
          ? String(supplier_invoice_date).trim().slice(0, 10)
          : null,
      ]
    );

    for (const row of computedItems) {
      const item = row.raw;
      const itemId = uuidv4();
      const qty = row.qty;
      const unitPrice = row.unitPrice;
      const { discountAmount, taxAmount, vatAmount, payableAmount } = row.fin;

      await client.query(
        `
        INSERT INTO supplier_return_items (
          id, supplier_return_order_id, medicine_id, quantity, unit_price, total_price, reason, notes,
          batch_id, batch_number, free_qty, trade_price, mrp,
          discount_type, discount_value, tax_type, tax_value, vat_type, vat_value,
          discount_amount, tax_amount, vat_amount, payable_amount, receive_qty
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)
      `,
        [
          itemId,
          orderId,
          item.medicine_id || item.product_id,
          qty,
          unitPrice,
          payableAmount,
          item.reason || null,
          item.notes || null,
          item.batch_id || null,
          item.batch_number != null ? String(item.batch_number) : null,
          item.free_qty != null ? parseFloat(String(item.free_qty)) : 0,
          item.trade_price != null ? parseFloat(String(item.trade_price)) : unitPrice,
          item.mrp != null ? parseFloat(String(item.mrp)) : null,
          row.discountType,
          row.discountType === 'none' ? null : row.discountValue,
          row.taxType,
          row.taxType === 'none' ? null : row.taxValue,
          row.vatType,
          row.vatType === 'none' ? null : row.vatValue,
          discountAmount,
          taxAmount,
          vatAmount,
          payableAmount,
          item.receive_qty != null ? parseInt(String(item.receive_qty), 10) : null,
        ]
      );
    }

    await client.query('COMMIT');
    res.json({ id: orderId, return_number: returnNumber });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create supplier return error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

router.get('/supplier-returns', async (req, res) => {
  try {
    const { order, orderDir, status } = req.query;
    let orderBy = 'created_at DESC';
    if (order) {
      orderBy = `${order} ${orderDir === 'desc' ? 'DESC' : 'ASC'}`;
    }

    const params: string[] = [];
    let whereClause = '';
    const statusParam = status != null ? String(status).toLowerCase() : '';
    if (statusParam && statusParam !== 'all') {
      // List UI "Pending" tab sends draft; DB stores pending. Submitted tab sends submitted.
      const dbStatus = statusParam === 'draft' ? 'pending' : statusParam;
      params.push(dbStatus);
      whereClause = `WHERE sro.status = $${params.length}`;
    }

    const result = await query(
      `
      SELECT 
        sro.*,
        s.company_name AS supplier_name,
        l.name AS location_name,
        json_build_object('name', s.company_name) as supplier,
        json_build_object('name', l.name) as location,
        json_agg(
          json_build_object(
            'id', sri.id,
            'medicine_id', sri.medicine_id,
            'medicine_name', m.name,
            'item_code', COALESCE(m.item_code, m.barcode),
            'generic_name', m.generic_name,
            'uom', COALESCE(m.uom_name, m.unit),
            'quantity', sri.quantity,
            'unit_price', sri.unit_price,
            'total_price', COALESCE(sri.payable_amount, sri.total_price, sri.quantity::numeric * sri.unit_price::numeric),
            'batch_id', sri.batch_id,
            'batch_number', sri.batch_number,
            'free_qty', sri.free_qty,
            'trade_price', sri.trade_price,
            'mrp', sri.mrp,
            'discount_type', sri.discount_type,
            'discount_value', sri.discount_value,
            'tax_type', sri.tax_type,
            'tax_value', sri.tax_value,
            'vat_type', sri.vat_type,
            'vat_value', sri.vat_value,
            'discount_amount', sri.discount_amount,
            'tax_amount', sri.tax_amount,
            'vat_amount', sri.vat_amount,
            'payable_amount', sri.payable_amount,
            'receive_qty', sri.receive_qty,
            'reason', sri.reason,
            'notes', sri.notes
          )
        ) FILTER (WHERE sri.id IS NOT NULL) as items
      FROM supplier_return_orders sro
      LEFT JOIN suppliers s ON sro.supplier_id = s.id
      LEFT JOIN locations l ON sro.store_id = l.id
      LEFT JOIN supplier_return_items sri ON sro.id = sri.supplier_return_order_id
      LEFT JOIN public.medicines m ON sri.medicine_id = m.id
      ${whereClause}
      GROUP BY sro.id, s.id, s.company_name, l.id, l.name
      ORDER BY ${orderBy}
    `,
      params
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Get supplier returns error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.get('/supplier-returns/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await query(`
      SELECT 
        sro.*,
        s.company_name AS supplier_name,
        l.name AS location_name,
        json_build_object('name', s.company_name) as supplier,
        json_build_object('name', l.name) as location,
        json_agg(
          json_build_object(
            'id', sri.id,
            'medicine_id', sri.medicine_id,
            'medicine_name', m.name,
            'item_code', COALESCE(m.item_code, m.barcode),
            'generic_name', m.generic_name,
            'uom', COALESCE(m.uom_name, m.unit),
            'quantity', sri.quantity,
            'unit_price', sri.unit_price,
            'total_price', COALESCE(sri.payable_amount, sri.total_price, sri.quantity::numeric * sri.unit_price::numeric),
            'batch_id', sri.batch_id,
            'batch_number', sri.batch_number,
            'free_qty', sri.free_qty,
            'trade_price', sri.trade_price,
            'mrp', sri.mrp,
            'discount_type', sri.discount_type,
            'discount_value', sri.discount_value,
            'tax_type', sri.tax_type,
            'tax_value', sri.tax_value,
            'vat_type', sri.vat_type,
            'vat_value', sri.vat_value,
            'discount_amount', sri.discount_amount,
            'tax_amount', sri.tax_amount,
            'vat_amount', sri.vat_amount,
            'payable_amount', sri.payable_amount,
            'receive_qty', sri.receive_qty,
            'reason', sri.reason,
            'notes', sri.notes
          )
        ) FILTER (WHERE sri.id IS NOT NULL) as items
      FROM supplier_return_orders sro
      LEFT JOIN suppliers s ON sro.supplier_id = s.id
      LEFT JOIN locations l ON sro.store_id = l.id
      LEFT JOIN supplier_return_items sri ON sro.id = sri.supplier_return_order_id
      LEFT JOIN public.medicines m ON sri.medicine_id = m.id
      WHERE sro.id = $1
      GROUP BY sro.id, s.id, s.company_name, l.id, l.name
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Supplier return order not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get supplier return by id error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

router.delete('/supplier-returns/:id', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { id } = req.params;
    const orderResult = await client.query(
      'SELECT id, status FROM supplier_return_orders WHERE id = $1',
      [id]
    );
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Supplier return order not found' });
    }
    const orderStatus = String(orderResult.rows[0].status || '').toLowerCase();
    if (orderStatus === 'approved') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Approved returns cannot be deleted' });
    }
    if (orderStatus !== 'pending') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Only pending returns can be deleted' });
    }
    await client.query('DELETE FROM supplier_return_items WHERE supplier_return_order_id = $1', [id]);
    await client.query('DELETE FROM supplier_return_orders WHERE id = $1', [id]);
    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete supplier return error:', error);
    const errorMessage =
      process.env.NODE_ENV === 'production'
        ? 'An error occurred'
        : error instanceof Error
          ? error.message
          : 'Unknown error';
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

router.post('/supplier-returns/:id/submit', async (req, res) => {
  try {
    const { id } = req.params;
    const r = await query(
      `UPDATE supplier_return_orders
       SET status = 'submitted', updated_at = NOW()
       WHERE id = $1 AND status = 'pending'
       RETURNING id, return_number, status`,
      [id]
    );
    if (r.rows.length === 0) {
      return res.status(404).json({
        error: 'Supplier return not found or not in pending status',
      });
    }
    res.json(r.rows[0]);
  } catch (error) {
    console.error('Submit supplier return error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/supplier-returns/:id/approve', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { id } = req.params;
    const userId = req.user!.userId;

    const orderResult = await client.query(
      'SELECT * FROM supplier_return_orders WHERE id = $1',
      [id]
    );
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Supplier return order not found' });
    }

    const order = orderResult.rows[0];
    const orderStatus = String(order.status || '').toLowerCase();
    if (orderStatus === 'approved') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Order already approved' });
    }
    if (orderStatus !== 'submitted') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Only submitted returns can be approved' });
    }

    const itemsResult = await client.query(
      'SELECT * FROM supplier_return_items WHERE supplier_return_order_id = $1',
      [id]
    );

    for (const item of itemsResult.rows) {
      if (!item.medicine_id || !item.quantity) continue;

      const numericUserId = 1;
      let remainingQty = item.quantity;

      if (item.batch_id) {
        const qtyToDeduct = Math.min(remainingQty, item.quantity);
        const batchKey = String(item.batch_id);

        try {
          await updateBatchQuantity(
            batchKey,
            -qtyToDeduct,
            'supplier_return',
            numericUserId,
            client
          );
        } catch (batchErr) {
          await client.query('ROLLBACK');
          const msg =
            batchErr instanceof Error ? batchErr.message : 'Batch stock update failed';
          return res.status(400).json({ error: msg });
        }

        await client.query(
          `
          INSERT INTO public.stock_movements 
          (batch_id, location_id, movement_type, quantity, reference_number, notes, user_id)
          VALUES ($1, $2, 'supplier_return', $3::numeric, $4, $5, $6)
        `,
          [
            batchKey,
            order.store_id,
            -qtyToDeduct,
            order.return_number || order.id,
            `Supplier Return: ${item.reason || 'N/A'}`,
            userId || null,
          ]
        );
        remainingQty -= qtyToDeduct;
      } else {
        const batches = await findBatchesByMedicine(item.medicine_id, order.store_id, 0);
        for (const batch of batches) {
          if (remainingQty <= 0) break;
          const qtyToDeduct = Math.min(remainingQty, batch.quantity);
          const batchKey = batch.id.toString();

          try {
            await updateBatchQuantity(
              batchKey,
              -qtyToDeduct,
              'supplier_return',
              numericUserId,
              client
            );
          } catch (batchErr) {
            console.warn('Supplier return FIFO batch skip:', batchErr);
            continue;
          }

          await client.query(
            `
            INSERT INTO public.stock_movements 
            (batch_id, location_id, movement_type, quantity, reference_number, notes, user_id)
            VALUES ($1, $2, 'supplier_return', $3::numeric, $4, $5, $6)
          `,
            [
              batchKey,
              order.store_id,
              -qtyToDeduct,
              order.return_number || order.id,
              `Supplier Return: ${item.reason || 'N/A'}`,
              userId || null,
            ]
          );
          remainingQty -= qtyToDeduct;
        }
        if (remainingQty > 0) {
          console.warn(
            `Supplier return ${id}: Could not fulfill full quantity for medicine ${item.medicine_id}. Remaining: ${remainingQty}`
          );
        }
      }
    }

    await client.query(`
      UPDATE supplier_return_orders
      SET status = 'approved', approved_by = $1, approved_at = NOW()
      WHERE id = $2
    `, [userId, id]);

    const totalAmount = parseFloat(String(order.total_amount ?? 0)) || 0;
    const returnNumber = String(order.return_number || order.id);
    const supplierId = order.supplier_id ? String(order.supplier_id) : null;

    await client.query('COMMIT');

    if (totalAmount > 0) {
      const ledgerClient = await getClient();
      try {
        await recordSupplierReturnApprovalAccounts(ledgerClient, {
          orderId: id,
          returnNumber,
          supplierId,
          totalAmount,
          createdBy: userId || null,
        });
      } catch (acctErr) {
        console.error(
          'Supplier return account posting (approval saved; ledger skipped):',
          acctErr
        );
      } finally {
        ledgerClient.release();
      }
    }

    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Approve supplier return error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  } finally {
    client.release();
  }
});

// --- Stock return receive (aligned with frontend + Python; requires migration 062) ---

router.get('/stock-return-receives/next-number', async (req, res) => {
  try {
    if (!(await hasStockReturnReceivesTable())) {
      return res.status(503).json({ error: 'stock_return_receives table missing. Run migration 062.' });
    }
    const r = await query(
      `SELECT 'SRR' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(
        (COALESCE(MAX(CAST(SUBSTRING(receive_number FROM 10) AS INTEGER)), 0) + 1)::text,
        3, '0'
      ) AS receive_number
      FROM public.stock_return_receives
      WHERE receive_number LIKE 'SRR' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || '%'`
    );
    const receive_number =
      r.rows[0]?.receive_number || `SRR${new Date().toISOString().slice(2, 10).replace(/-/g, '')}001`;
    res.json({ receive_number });
  } catch (error) {
    console.error('SRR next number error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/stock-return-receives', async (req, res) => {
  const client = await getClient();
  try {
    if (!(await hasStockReturnReceivesTable())) {
      return res.status(503).json({ error: 'stock_return_receives table missing. Run migration 062.' });
    }
    await client.query('BEGIN');
    const userId = req.user!.userId;
    const {
      return_number,
      grn_number,
      supplier_id,
      store_id,
      supplier_invoice_no,
      supplier_invoice_date,
      notes,
      items,
    } = req.body;

    if (!store_id || !Array.isArray(items) || items.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'store_id and items are required' });
    }

    const nRes = await client.query(
      `SELECT 'SRR' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(
        (COALESCE(MAX(CAST(SUBSTRING(receive_number FROM 10) AS INTEGER)), 0) + 1)::text,
        3, '0'
      ) AS receive_number
      FROM public.stock_return_receives
      WHERE receive_number LIKE 'SRR' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || '%'`
    );
    const generated = nRes.rows[0]?.receive_number;
    const receiveNumber =
      typeof return_number === 'string' && return_number.trim() ? return_number.trim() : generated;

    let totalAmount = 0;
    for (const it of items) {
      const ta = parseFloat(String(it.total_amount ?? 0)) || 0;
      totalAmount += ta;
    }

    const ins = await client.query(
      `INSERT INTO public.stock_return_receives (
        receive_number, grn_number, supplier_invoice_no, supplier_id, location_id,
        supplier_invoice_date, receive_date, status, notes, total_amount, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6::date, CURRENT_DATE, 'draft', $7, $8, $9)
      RETURNING *`,
      [
        receiveNumber,
        grn_number?.trim() || null,
        supplier_invoice_no?.trim() || null,
        supplier_id || null,
        store_id,
        supplier_invoice_date || null,
        notes?.trim() || '',
        totalAmount,
        userId,
      ]
    );
    const header = ins.rows[0];
    const receiveId = header.id;

    for (const it of items) {
      const itemId = uuidv4();
      const medicineId = it.medicine_id;
      const receiveQty = parseInt(String(it.receive_qty), 10) || 0;
      const rate = parseFloat(String(it.rate)) || 0;
      const lineTotal = parseFloat(String(it.total_amount ?? receiveQty * rate)) || 0;
      if (!medicineId || receiveQty <= 0) continue;

      // Draft only — stock is posted on approve (not on save).
      let batchId: string | null = it.batch_id || null;
      if (!batchId && it.batch_number && it.expiry_date) {
        const nb = await client.query(
          `INSERT INTO public.batches (
            medicine_id, location_id, batch_number, expiry_date, quantity, trade_price, mrp
          ) VALUES ($1, $2, $3, $4::date, 0, $5, $6)
          RETURNING id`,
          [
            medicineId,
            store_id,
            String(it.batch_number),
            it.expiry_date,
            rate,
            rate * 1.2,
          ]
        );
        batchId = nb.rows[0].id;
      }

      await client.query(
        `INSERT INTO public.stock_return_receive_items (
          id, receive_id, medicine_id, batch_id, batch_number, item_code, item_name, generic, uom,
          receive_qty, rate, expiry_date, total_amount
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::date, $13)`,
        [
          itemId,
          receiveId,
          medicineId,
          batchId,
          it.batch_number || null,
          it.item_code || null,
          it.item_name || '',
          it.generic || null,
          it.uom || null,
          receiveQty,
          rate,
          it.expiry_date || null,
          lineTotal,
        ]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({
      id: receiveId,
      receive_number: receiveNumber,
      status: 'draft',
      total_amount: totalAmount,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create stock return receive error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

router.get('/stock-return-receives', async (req, res) => {
  try {
    if (!(await hasStockReturnReceivesTable())) {
      return res.json([]);
    }
    const { status, grn_number, receive_date_from, receive_date_to, supplier_id, store_id } = req.query;
    const params: any[] = [];
    let n = 1;
    let sql = `
      SELECT 
        srr.id,
        srr.receive_number,
        srr.grn_number,
        srr.supplier_invoice_no,
        srr.supplier_id,
        srr.location_id,
        srr.receive_date,
        srr.status,
        srr.total_amount,
        srr.created_at,
        srr.submitted_at,
        srr.approved_at,
        s.company_name AS supplier_name,
        l.name AS location_name
      FROM public.stock_return_receives srr
      LEFT JOIN public.suppliers s ON s.id = srr.supplier_id
      INNER JOIN public.locations l ON l.id = srr.location_id
      WHERE 1=1
    `;
    if (status && String(status).toLowerCase() !== 'all') {
      sql += ` AND srr.status = $${n}`;
      params.push(String(status).toLowerCase());
      n++;
    }
    if (grn_number) {
      sql += ` AND srr.grn_number ILIKE $${n}`;
      params.push(`%${String(grn_number)}%`);
      n++;
    }
    if (receive_date_from) {
      sql += ` AND srr.receive_date >= $${n}::date`;
      params.push(String(receive_date_from));
      n++;
    }
    if (receive_date_to) {
      sql += ` AND srr.receive_date <= $${n}::date`;
      params.push(String(receive_date_to));
      n++;
    }
    if (supplier_id) {
      sql += ` AND srr.supplier_id = $${n}`;
      params.push(supplier_id);
      n++;
    }
    if (store_id) {
      sql += ` AND srr.location_id = $${n}`;
      params.push(store_id);
      n++;
    }
    sql += ' ORDER BY srr.created_at DESC';
    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error('List stock return receives error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.get('/stock-return-receives/:id', async (req, res) => {
  try {
    if (!(await hasStockReturnReceivesTable())) {
      return res.status(503).json({ error: 'stock_return_receives table missing.' });
    }
    const { id } = req.params;
    const h = await query(`SELECT * FROM public.stock_return_receives WHERE id = $1`, [id]);
    if (h.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    const items = await query(`SELECT * FROM public.stock_return_receive_items WHERE receive_id = $1`, [id]);
    res.json({ ...h.rows[0], items: items.rows });
  } catch (error) {
    console.error('Get stock return receive error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/stock-return-receives/:id/submit', async (req, res) => {
  try {
    if (!(await hasStockReturnReceivesTable())) {
      return res.status(503).json({ error: 'stock_return_receives table missing.' });
    }
    const { id } = req.params;
    const r = await query(
      `UPDATE public.stock_return_receives SET status = 'submitted', submitted_at = NOW()
       WHERE id = $1 AND status = 'draft' RETURNING *`,
      [id]
    );
    if (r.rows.length === 0) return res.status(404).json({ error: 'Not found or not draft' });
    res.json(r.rows[0]);
  } catch (error) {
    console.error('Submit SRR error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/stock-return-receives/:id/approve', async (req, res) => {
  const client = await getClient();
  try {
    if (!(await hasStockReturnReceivesTable())) {
      return res.status(503).json({ error: 'stock_return_receives table missing.' });
    }
    await client.query('BEGIN');
    const { id } = req.params;
    const userId = req.user!.userId;
    const numericUserId = 1;

    const headerRes = await client.query(
      `SELECT * FROM public.stock_return_receives WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (headerRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Stock return receive not found' });
    }
    const header = headerRes.rows[0];
    if (header.status === 'approved') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Already approved' });
    }
    if (header.status !== 'submitted') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Only submitted documents can be approved' });
    }

    const itemsRes = await client.query(
      `SELECT * FROM public.stock_return_receive_items WHERE receive_id = $1`,
      [id]
    );
    const storeId = header.location_id;
    const receiveNumber = header.receive_number;

    for (const it of itemsRes.rows) {
      const medicineId = it.medicine_id;
      const receiveQty = parseInt(String(it.receive_qty), 10) || 0;
      if (!medicineId || receiveQty <= 0) continue;

      const rate = parseFloat(String(it.rate)) || 0;
      let batchId: string | null = it.batch_id ? String(it.batch_id) : null;

      if (!batchId && it.batch_number && it.expiry_date) {
        batchId = await getOrCreateBatch(
          medicineId,
          String(it.batch_number),
          String(it.expiry_date).slice(0, 10),
          rate,
          rate * 1.2,
          0,
          storeId,
          numericUserId,
          client
        );
        await client.query(
          `UPDATE public.stock_return_receive_items SET batch_id = $1 WHERE id = $2`,
          [batchId, it.id]
        );
      }

      if (!batchId) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: `Line ${it.item_name || it.id}: batch is required to receive stock`,
        });
      }

      try {
        await updateBatchQuantity(
          batchId,
          receiveQty,
          'stock_return_receive',
          numericUserId,
          client
        );
      } catch (batchErr) {
        await client.query('ROLLBACK');
        const msg = batchErr instanceof Error ? batchErr.message : 'Batch stock update failed';
        return res.status(400).json({ error: msg });
      }

      await client.query(
        `INSERT INTO public.stock_movements (
          batch_id, location_id, movement_type, quantity, reference_number, notes, user_id
        ) VALUES ($1, $2, 'stock_return_receive', $3::numeric, $4, $5, $6)`,
        [
          batchId,
          storeId,
          receiveQty,
          receiveNumber,
          `Stock return receive ${receiveNumber}`,
          userId || null,
        ]
      );
    }

    const approved = await client.query(
      `UPDATE public.stock_return_receives
       SET status = 'approved', approved_at = NOW(), approved_by = $1
       WHERE id = $2
       RETURNING *`,
      [userId, id]
    );

    const approvedHeader = approved.rows[0];
    const totalAmount = parseFloat(String(approvedHeader?.total_amount ?? 0)) || 0;
    const supplierId = approvedHeader?.supplier_id ? String(approvedHeader.supplier_id) : null;

    await client.query('COMMIT');

    if (totalAmount > 0 && supplierId) {
      const ledgerClient = await getClient();
      try {
        await recordStockReturnReceiveApprovalAccounts(ledgerClient, {
          receiveId: id,
          receiveNumber: String(receiveNumber || approvedHeader?.receive_number || id),
          supplierId,
          totalAmount,
          createdBy: userId || null,
        });
      } catch (acctErr) {
        console.error(
          'Stock return receive account posting (approval saved; ledger skipped):',
          acctErr
        );
      } finally {
        ledgerClient.release();
      }
    }

    res.json(approvedHeader);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Approve SRR error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

router.delete('/stock-return-receives/:id', async (req, res) => {
  const client = await getClient();
  try {
    if (!(await hasStockReturnReceivesTable())) {
      return res.status(503).json({ error: 'stock_return_receives table missing.' });
    }
    await client.query('BEGIN');
    const { id } = req.params;
    const h = await client.query(`SELECT id, status, receive_number FROM public.stock_return_receives WHERE id = $1`, [
      id,
    ]);
    if (h.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Not found' });
    }
    if (h.rows[0].status !== 'draft') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Only draft documents can be deleted' });
    }
    const ref = h.rows[0].receive_number;
    // Draft: stock is posted only on approve — no quantity reversal on delete.
    await client.query(
      `DELETE FROM public.stock_movements WHERE reference_number = $1 AND movement_type = 'stock_return_receive'`,
      [ref]
    );
    await client.query(`DELETE FROM public.stock_return_receives WHERE id = $1`, [id]);
    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete SRR error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// --- EDI Item Stock Reports (using edi_itemstock tables) ---

// Get item-level stock (aggregated by item)
router.get('/item-stock', async (req, res) => {
  try {
    const { item_pk_no, item_name, item_barcode, item_category, su_pk_no } = req.query;

    const filters: string[] = [];
    const params: any[] = [];
    let paramCount = 1;

    if (item_pk_no) {
      params.push(item_pk_no);
      filters.push(`eis.item_pk_no = $${paramCount}`);
      paramCount++;
    }
    if (item_name) {
      params.push(`%${item_name}%`);
      filters.push(`eis.item_name ILIKE $${paramCount}`);
      paramCount++;
    }
    if (item_barcode) {
      params.push(`%${item_barcode}%`);
      filters.push(`eis.item_barcode ILIKE $${paramCount}`);
      paramCount++;
    }
    if (item_category) {
      params.push(item_category);
      filters.push(`eis.item_category = $${paramCount}`);
      paramCount++;
    }
    if (su_pk_no !== undefined) {
      if (su_pk_no === null || su_pk_no === '') {
        filters.push(`eis.su_pk_no IS NULL`);
      } else {
        params.push(su_pk_no);
        filters.push(`eis.su_pk_no = $${paramCount}`);
        paramCount++;
      }
    }

    const whereClause = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';

    const result = await query(
      `SELECT 
        eis.stock_pk_no,
        eis.stock_uid,
        eis.item_barcode,
        eis.item_pk_no,
        eis.item_name,
        eis.item_rate,
        eis.opening_date,
        eis.opening_qty,
        eis.recieve_qty,
        eis.issue_qty,
        eis.recieve_return_qty,
        eis.issue_return_qty,
        eis.damage_qty,
        eis.write_on_qty,
        eis.write_off_qty,
        eis.transfer_in_qty,
        eis.transfer_out_qty,
        eis.balance_qty,
        eis.status,
        eis.item_category,
        eis.demand_item_rate,
        eis.manual_issue_qty,
        eis.au_entry_at,
        eis.au_update_at
      FROM public.edi_itemstock eis
      WHERE eis.status = 1
      ${whereClause ? `AND ${whereClause.replace('WHERE ', '')}` : ''}
      ORDER BY eis.item_name
      LIMIT 1000`,
      params
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Get item stock error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

// Get batch-level stock (detailed by batch)
router.get('/batch-stock', async (req, res) => {
  try {
    const { item_pk_no, item_name, batch_no, item_barcode, item_category, su_pk_no, expiry_date_from, expiry_date_to } = req.query;

    const filters: string[] = [];
    const params: any[] = [];
    let paramCount = 1;

    if (item_pk_no) {
      params.push(item_pk_no);
      filters.push(`eisd.item_pk_no = $${paramCount}`);
      paramCount++;
    }
    if (item_name) {
      params.push(`%${item_name}%`);
      filters.push(`eisd.item_name ILIKE $${paramCount}`);
      paramCount++;
    }
    if (batch_no) {
      params.push(`%${batch_no}%`);
      filters.push(`eisd.batch_no ILIKE $${paramCount}`);
      paramCount++;
    }
    if (item_barcode) {
      params.push(`%${item_barcode}%`);
      filters.push(`eisd.item_barcode ILIKE $${paramCount}`);
      paramCount++;
    }
    if (item_category) {
      params.push(item_category);
      filters.push(`eisd.item_category = $${paramCount}`);
      paramCount++;
    }
    if (su_pk_no !== undefined) {
      if (su_pk_no === null || su_pk_no === '') {
        filters.push(`eisd.su_pk_no IS NULL`);
      } else {
        params.push(su_pk_no);
        filters.push(`eisd.su_pk_no = $${paramCount}`);
        paramCount++;
      }
    }
    if (expiry_date_from) {
      params.push(expiry_date_from);
      filters.push(`eisd.expiry_date >= $${paramCount}`);
      paramCount++;
    }
    if (expiry_date_to) {
      params.push(expiry_date_to);
      filters.push(`eisd.expiry_date <= $${paramCount}`);
      paramCount++;
    }

    const whereClause = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';

    const result = await query(
      `SELECT 
        eisd.stockdtl_pk_no,
        eisd.stock_pk_no,
        eisd.stockdtl_uid,
        eisd.item_barcode,
        eisd.item_pk_no,
        eisd.item_name,
        eisd.batch_no,
        eisd.expiry_date,
        eisd.manufacturing_date,
        eisd.item_rate,
        eisd.opening_date,
        eisd.opening_qty,
        eisd.recieve_qty,
        eisd.issue_qty,
        eisd.recieve_return_qty,
        eisd.issue_return_qty,
        eisd.damage_qty,
        eisd.write_on_qty,
        eisd.write_off_qty,
        eisd.transfer_in_qty,
        eisd.transfer_out_qty,
        eisd.balance_qty,
        eisd.status,
        eisd.item_category,
        eisd.master_barcode,
        eisd.manual_issue_qty,
        eisd.au_entry_at,
        eisd.au_update_at,
        eis.balance_qty as item_total_balance
      FROM public.edi_itemstock_dtl eisd
      LEFT JOIN public.edi_itemstock eis ON eisd.stock_pk_no = eis.stock_pk_no AND eis.status = 1
      WHERE eisd.status = 1
      ${whereClause ? `AND ${whereClause.replace('WHERE ', '')}` : ''}
      ORDER BY eisd.item_name, eisd.batch_no
      LIMIT 1000`,
      params
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Get batch stock error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

// Get stock summary (item with batch details)
router.get('/stock-summary', async (req, res) => {
  try {
    const { item_pk_no } = req.query;

    if (!item_pk_no) {
      return res.status(400).json({ error: 'item_pk_no is required' });
    }

    // Get item stock
    const itemStockResult = await query(
      `SELECT * FROM public.edi_itemstock WHERE item_pk_no = $1 AND status = 1`,
      [item_pk_no]
    );

    if (itemStockResult.rows.length === 0) {
      return res.status(404).json({ error: 'Item stock not found' });
    }

    // Get batch details
    const batchStockResult = await query(
      `SELECT * FROM public.edi_itemstock_dtl 
       WHERE item_pk_no = $1 AND status = 1
       ORDER BY batch_no`,
      [item_pk_no]
    );

    res.json({
      item_stock: itemStockResult.rows[0],
      batch_details: batchStockResult.rows
    });
  } catch (error) {
    console.error('Get stock summary error:', error);
    const errorMessage = process.env.NODE_ENV === 'production' 
      ? 'An error occurred' 
      : (error instanceof Error ? error.message : 'Unknown error');
    res.status(500).json({ error: errorMessage });
  }
});

// ========== GRN (Goods Receipt Note) Routes ==========

// Generate GRN number
router.get('/grn/next-number', async (req, res) => {
  try {
    // Generate GRN number in format: GRN251226001 (GRN + YYMMDD + 3-digit sequence)
    const result = await query(
      `SELECT 'GRN' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(nextval('grn_number_seq')::TEXT, 3, '0') as grn_number`
    );
    res.json({ grn_number: result.rows[0].grn_number });
  } catch (error) {
    console.error('Get GRN number error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Get purchase orders for GRN (pending/partial)
router.get('/grn/purchase-orders', async (req, res) => {
  try {
    const { supplier_id, location_id } = req.query;
    const params: any[] = [];
    let whereClause =
      "WHERE po.status IN ('draft', 'sent', 'partial', 'submitted', 'approved')";
    
    if (supplier_id) {
      whereClause += ` AND po.supplier_id = $${params.length + 1}`;
      params.push(supplier_id);
    }
    
    if (location_id) {
      whereClause += ` AND po.location_id = $${params.length + 1}`;
      params.push(location_id);
    }

    const result = await query(
      `SELECT 
        po.id,
        po.po_number,
        po.supplier_id,
        po.location_id,
        po.status,
        po.total_amount,
        po.created_at,
        s.company_name as supplier_name,
        l.name as location_name,
        json_agg(
          json_build_object(
            'id', poi.id,
            'medicine_id', poi.medicine_id,
            'medicine_name', m.name,
            'medicine_barcode', m.barcode,
            'medicine_unit', m.unit,
            'quantity_ordered', poi.quantity_ordered,
            'quantity_received', poi.quantity_received,
            'remaining_qty', poi.quantity_ordered - COALESCE(poi.quantity_received, 0),
            'unit_price', poi.unit_price,
            'mrp', poi.mrp,
            'vat_amount', poi.vat_amount,
            'discount_amount', poi.discount_amount,
            'supplier_name', s.company_name
          )
        ) as items
      FROM public.purchase_orders po
      INNER JOIN public.suppliers s ON s.id = po.supplier_id
      INNER JOIN public.locations l ON l.id = po.location_id
      LEFT JOIN public.purchase_order_items poi ON poi.purchase_order_id = po.id
      LEFT JOIN public.medicines m ON m.id = poi.medicine_id
      ${whereClause}
      GROUP BY po.id, po.po_number, po.supplier_id, po.location_id, po.status, po.total_amount, po.created_at, s.company_name, l.name
      ORDER BY po.created_at DESC`,
      params
    );
    
    res.json(result.rows);
  } catch (error) {
    console.error('Get purchase orders for GRN error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Get single purchase order with items
router.get('/grn/purchase-orders/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await query(
      `SELECT 
        po.*,
        s.company_name as supplier_name,
        l.name as location_name,
        json_agg(
          json_build_object(
            'id', poi.id,
            'medicine_id', poi.medicine_id,
            'medicine_name', m.name,
            'medicine_barcode', m.barcode,
            'medicine_unit', m.unit,
            'quantity_ordered', poi.quantity_ordered,
            'quantity_received', poi.quantity_received,
            'remaining_qty', poi.quantity_ordered - COALESCE(poi.quantity_received, 0),
            'unit_price', poi.unit_price,
            'mrp', poi.mrp,
            'vat_amount', poi.vat_amount,
            'discount_amount', poi.discount_amount,
            'supplier_name', s.company_name
          )
        ) FILTER (WHERE poi.id IS NOT NULL) as items
      FROM public.purchase_orders po
      INNER JOIN public.suppliers s ON s.id = po.supplier_id
      INNER JOIN public.locations l ON l.id = po.location_id
      LEFT JOIN public.purchase_order_items poi ON poi.purchase_order_id = po.id
      LEFT JOIN public.medicines m ON m.id = poi.medicine_id
      WHERE po.id = $1
      GROUP BY po.id, s.company_name, l.name`,
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Purchase order not found' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Generate batch number
router.post('/generate-batch-number', async (req, res) => {
  try {
    const { expiry_date } = req.body;
    
    if (!expiry_date) {
      return res.status(400).json({ error: 'Expiry date is required' });
    }
    
    const batchNumber = await generateBatchNumber(expiry_date);
    res.json({ batch_number: batchNumber });
  } catch (error) {
    console.error('Generate batch number error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'Failed to generate batch number') });
  }
});

// Create GRN
router.post('/grn', async (req, res) => {
  const client = await getClient();
  try {
    if (!(await hasGoodsReceiptNotesTable())) {
      return res.status(503).json({ error: GRN_SCHEMA_HINT });
    }
    const tenantId = getReqTenantId(req);
    await client.query('BEGIN');
    const userId = req.user!.userId;

    const {
      grn_type = 'General Purchase',
      purchase_order_id,
      challan_no,
      receive_by,
      supplier_id,
      supplier_invoice_no,
      invoice_date,
      invoice_amount,
      invoice_due_date,
      receive_note,
      items
    } = req.body;

    if (!supplier_id || !receive_by || !items || !Array.isArray(items) || items.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Supplier, Receive By, and at least one item are required' });
    }

    // Generate GRN number in format: GRN251226001 (GRN + YYMMDD + 3-digit sequence)
    const grnResult = await query(
      `SELECT 'GRN' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(nextval('grn_number_seq')::TEXT, 3, '0') as grn_number`
    );
    const grnNumber = grnResult.rows[0].grn_number;

    // Get location from receive_by (assuming it's a location name or ID)
    // For now, we'll need to get location_id from the request or find it
    let locationId = req.body.location_id;
    if (!locationId && purchase_order_id) {
      const poResult = await query('SELECT location_id FROM public.purchase_orders WHERE id = $1', [purchase_order_id]);
      if (poResult.rows.length > 0) {
        locationId = poResult.rows[0].location_id;
      }
    }
    if (!locationId) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Location is required' });
    }
    if (!(await assertLocationInTenant(String(locationId), tenantId))) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Invalid store for this organization' });
    }
    if (!(await assertSupplierInTenant(String(supplier_id), tenantId))) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Invalid supplier for this organization' });
    }

    // Calculate total amount
    let totalAmount = 0;
    for (const item of items) {
      for (const batch of item.batches || []) {
        totalAmount += (batch.receive_qty || 0) * (batch.rate || 0);
      }
    }

    const invAmt =
      invoice_amount != null && invoice_amount !== ''
        ? Number(invoice_amount)
        : null;

    const draftCol = await client.query(
      `SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'goods_receipt_notes' AND column_name = 'draft_lines'`
    );
    const hasDraftLinesCol = draftCol.rows.length > 0;

    let draftLinesJson: string | null = null;
    try {
      draftLinesJson = JSON.stringify(items ?? []);
    } catch {
      draftLinesJson = '[]';
    }

    let grn: any;
    if (hasDraftLinesCol) {
      const grnResult2 = await client.query(
        `INSERT INTO public.goods_receipt_notes (
          grn_number, purchase_order_id, supplier_id, location_id,
          invoice_number, invoice_date, invoice_amount, invoice_due_date,
          total_amount, notes, grn_type,
          challan_no, status, user_id, draft_lines, tenant_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16)
        RETURNING *`,
        [
          grnNumber,
          purchase_order_id || null,
          supplier_id,
          locationId,
          supplier_invoice_no || null,
          invoice_date || null,
          invAmt != null && !Number.isNaN(invAmt) ? invAmt : null,
          invoice_due_date || null,
          totalAmount,
          receive_note || null,
          grn_type || 'General Purchase',
          challan_no || null,
          'draft',
          userId,
          draftLinesJson,
          tenantId,
        ]
      );
      grn = grnResult2.rows[0];
    } else {
      const grnResult2 = await client.query(
        `INSERT INTO public.goods_receipt_notes (
          grn_number, purchase_order_id, supplier_id, location_id,
          invoice_number, invoice_date, invoice_amount, invoice_due_date,
          total_amount, notes, grn_type,
          challan_no, status, user_id, tenant_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
        RETURNING *`,
        [
          grnNumber,
          purchase_order_id || null,
          supplier_id,
          locationId,
          supplier_invoice_no || null,
          invoice_date || null,
          invAmt != null && !Number.isNaN(invAmt) ? invAmt : null,
          invoice_due_date || null,
          totalAmount,
          receive_note || null,
          grn_type || 'General Purchase',
          challan_no || null,
          'draft',
          userId,
          tenantId,
        ]
      );
      grn = grnResult2.rows[0];
      await applyGrnReceiptStock(client, {
        grnNumber,
        supplierId: supplier_id,
        locationId,
        purchaseOrderId: purchase_order_id || null,
        items: items ?? [],
        userId,
      });
    }

    await client.query('COMMIT');
    res.status(201).json(grn);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create GRN error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Get GRN list with filters
router.get('/grn', async (req, res) => {
  try {
    if (!(await hasGoodsReceiptNotesTable())) {
      return res.json([]);
    }
    const tenantId = getReqTenantId(req);
    const {
      receive_date_from,
      receive_date_to,
      grn_type,
      status,
      challan_no,
      supplier_id,
      purchase_order_id,
    } = req.query;

    let sql = `
      SELECT 
        grn.id,
        grn.grn_number,
        grn.purchase_order_id,
        grn.location_id,
        grn.invoice_number,
        grn.invoice_date,
        grn.total_amount,
        grn.created_at,
        grn.status,
        grn.grn_type,
        grn.challan_no,
        grn.submitted_at,
        grn.approved_at,
        s.company_name as supplier_name,
        s.id as supplier_id,
        l.name as location_name,
        po.po_number
      FROM public.goods_receipt_notes grn
      INNER JOIN public.suppliers s ON s.id = grn.supplier_id AND s.tenant_id = grn.tenant_id
      INNER JOIN public.locations l ON l.id = grn.location_id AND l.tenant_id = grn.tenant_id
      LEFT JOIN public.purchase_orders po ON po.id = grn.purchase_order_id AND po.tenant_id = grn.tenant_id
      WHERE grn.tenant_id = $1
    `;
    const params: unknown[] = [tenantId];
    let paramCount = 2;

    if (receive_date_from) {
      sql += ` AND DATE(grn.created_at) >= $${paramCount}`;
      params.push(receive_date_from);
      paramCount++;
    }

    if (receive_date_to) {
      sql += ` AND DATE(grn.created_at) <= $${paramCount}`;
      params.push(receive_date_to);
      paramCount++;
    }

    if (grn_type) {
      sql += ` AND grn.grn_type = $${paramCount}`;
      params.push(grn_type);
      paramCount++;
    }

    if (status && status !== 'All') {
      sql += ` AND grn.status = $${paramCount}`;
      params.push(status);
      paramCount++;
    }

    if (challan_no) {
      sql += ` AND grn.challan_no ILIKE $${paramCount}`;
      params.push(`%${challan_no}%`);
      paramCount++;
    }

    if (supplier_id) {
      sql += ` AND grn.supplier_id = $${paramCount}`;
      params.push(supplier_id);
      paramCount++;
    }

    if (purchase_order_id) {
      sql += ` AND grn.purchase_order_id = $${paramCount}`;
      params.push(purchase_order_id);
      paramCount++;
    }

    sql += ' ORDER BY grn.created_at DESC';

    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Get GRN list error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Get single GRN with items
router.get('/grn/:id', async (req, res) => {
  try {
    if (!(await hasGoodsReceiptNotesTable())) {
      return res.status(503).json({ error: GRN_SCHEMA_HINT });
    }
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    if (!(await assertGrnInTenant(id, tenantId))) {
      return res.status(404).json({ error: 'GRN not found' });
    }
    const result = await query(
      `SELECT 
        grn.*,
        s.company_name as supplier_name,
        l.name as location_name,
        po.po_number
      FROM public.goods_receipt_notes grn
      INNER JOIN public.suppliers s ON s.id = grn.supplier_id AND s.tenant_id = grn.tenant_id
      INNER JOIN public.locations l ON l.id = grn.location_id AND l.tenant_id = grn.tenant_id
      LEFT JOIN public.purchase_orders po ON po.id = grn.purchase_order_id AND po.tenant_id = grn.tenant_id
      WHERE grn.id = $1 AND grn.tenant_id = $2`,
      [id, tenantId]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'GRN not found' });
    }
    
    const grn = result.rows[0];
    
    // Get batches for this GRN (grn_received_qty = sum of purchase_in movements for this GRN ref)
    const batchesResult = await query(
      `SELECT 
        b.*,
        m.name as medicine_name,
        m.barcode as medicine_barcode,
        m.unit as medicine_unit,
        COALESCE((
          SELECT SUM(sm.quantity)::integer
          FROM public.stock_movements sm
          WHERE sm.batch_id = b.id::text
            AND sm.movement_type = 'purchase_in'
            AND sm.reference_number = $1
        ), 0) AS grn_received_qty
      FROM public.batches b
      INNER JOIN public.medicines m ON m.id = b.medicine_id
      WHERE b.grn_number = $1
      ORDER BY m.name, b.batch_number`,
      [grn.grn_number]
    );

    const parsedDraftLines = parseGrnDraftLines(grn.draft_lines);

    let batchesOut = batchesResult.rows;
    if (
      (grn.status === 'draft' || grn.status === 'submitted') &&
      parsedDraftLines.length > 0 &&
      batchesOut.length === 0
    ) {
      batchesOut = draftLinesToPreviewBatches(parsedDraftLines, grn);
      if (batchesOut.length > 0) {
        const medNames = await query(
          `SELECT id, name, barcode, unit FROM public.medicines WHERE id = ANY($1::uuid[])`,
          [batchesOut.map((r: { medicine_id: string }) => r.medicine_id).filter(Boolean)]
        );
        const byId = new Map(medNames.rows.map((m: any) => [m.id, m]));
        batchesOut = batchesOut.map((row: any) => {
          const m = byId.get(row.medicine_id);
          return {
            ...row,
            medicine_name: m?.name ?? null,
            medicine_barcode: m?.barcode ?? null,
            medicine_unit: m?.unit ?? null,
          };
        });
      }
    }

    res.json({ ...grn, draft_lines: parsedDraftLines, batches: batchesOut });
  } catch (error) {
    console.error('Get GRN error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Submit GRN
router.post('/grn/:id/submit', async (req, res) => {
  try {
    if (!(await hasGoodsReceiptNotesTable())) {
      return res.status(503).json({ error: GRN_SCHEMA_HINT });
    }
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    const userId = req.user!.userId;

    if (!(await assertGrnInTenant(id, tenantId))) {
      return res.status(404).json({ error: 'GRN not found' });
    }

    const result = await query(
      `UPDATE public.goods_receipt_notes 
       SET status = 'submitted', submitted_at = NOW()
       WHERE id = $1 AND tenant_id = $2 AND status = 'draft'
       RETURNING *`,
      [id, tenantId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'GRN not found or already submitted/approved' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Submit GRN error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Reject GRN back to draft (disapprove)
router.post('/grn/:id/reject', async (req, res) => {
  try {
    if (!(await hasGoodsReceiptNotesTable())) {
      return res.status(503).json({ error: GRN_SCHEMA_HINT });
    }
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    if (!(await assertGrnInTenant(id, tenantId))) {
      return res.status(404).json({ error: 'GRN not found' });
    }
    const result = await query(
      `UPDATE public.goods_receipt_notes 
       SET status = 'draft', submitted_at = NULL
       WHERE id = $1 AND tenant_id = $2 AND status = 'submitted'
       RETURNING *`,
      [id, tenantId]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({
        error:
          'GRN not found or not awaiting approval. Only submitted GRNs can be disapproved.',
      });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Reject GRN error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Approve GRN — posts stock (batches + movements + PO) unless already posted (legacy GRNs)
router.post('/grn/:id/approve', async (req, res) => {
  const client = await getClient();
  try {
    if (!(await hasGoodsReceiptNotesTable())) {
      return res.status(503).json({ error: GRN_SCHEMA_HINT });
    }
    const { id } = req.params;
    const userId = req.user!.userId;

    const tenantId = getReqTenantId(req);
    if (!(await assertGrnInTenant(id, tenantId))) {
      return res.status(404).json({ error: 'GRN not found' });
    }

    await client.query('BEGIN');

    const grnRes = await client.query(
      `SELECT * FROM public.goods_receipt_notes WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [id, tenantId]
    );
    if (grnRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'GRN not found' });
    }
    const grn = grnRes.rows[0];
    if (grn.status !== 'submitted') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'GRN must be submitted before approval' });
    }

    const movRes = await client.query(
      `SELECT COUNT(*)::int AS c FROM public.stock_movements 
       WHERE reference_number = $1 AND movement_type = 'purchase_in'`,
      [grn.grn_number]
    );
    const alreadyPosted = (movRes.rows[0]?.c ?? 0) > 0;

    if (!alreadyPosted) {
      const rawDraft = grn.draft_lines;
      let lineItems: any[] = [];
      if (rawDraft != null) {
        if (typeof rawDraft === 'string') {
          try {
            lineItems = JSON.parse(rawDraft);
          } catch {
            lineItems = [];
          }
        } else if (Array.isArray(rawDraft)) {
          lineItems = rawDraft;
        }
      }

      if (!Array.isArray(lineItems) || lineItems.length === 0) {
        const bc = await client.query(
          `SELECT COUNT(*)::int AS c FROM public.batches WHERE grn_number = $1`,
          [grn.grn_number]
        );
        if ((bc.rows[0]?.c ?? 0) === 0) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            error:
              'GRN has no draft_lines and no existing batches to infer stock. Run migration 062 and re-create the GRN.',
          });
        }
        console.warn(
          `[GRN approve] ${grn.grn_number}: no draft_lines; batches already on file (legacy create). Skipping stock posting.`
        );
      } else {
        await applyGrnReceiptStock(client, {
          grnNumber: grn.grn_number,
          supplierId: grn.supplier_id,
          locationId: grn.location_id,
          purchaseOrderId: grn.purchase_order_id || null,
          items: lineItems,
          userId,
        });

        await client.query(`UPDATE public.goods_receipt_notes SET draft_lines = NULL WHERE id = $1`, [id]);
      }
    }

    const result = await client.query(
      `UPDATE public.goods_receipt_notes 
       SET status = 'approved', approved_at = NOW(), approved_by = $1
       WHERE id = $2 AND status = 'submitted'
       RETURNING *`,
      [userId, id]
    );

    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'GRN not found or not in submitted status' });
    }

    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Approve GRN error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Update GRN
router.patch('/grn/:id', async (req, res) => {
  const client = await getClient();
  try {
    if (!(await hasGoodsReceiptNotesTable())) {
      return res.status(503).json({ error: GRN_SCHEMA_HINT });
    }
    await client.query('BEGIN');
    const { id } = req.params;
    const userId = req.user!.userId;

    // Check if GRN can be edited (only draft status)
    const checkResult = await client.query(
      'SELECT status FROM public.goods_receipt_notes WHERE id = $1',
      [id]
    );

    if (checkResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'GRN not found' });
    }

    if (checkResult.rows[0].status !== 'draft') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'GRN can only be edited when status is draft' });
    }

    const {
      challan_no,
      supplier_invoice_no,
      invoice_date,
      receive_note,
      grn_type,
      items,
      draft_lines,
    } = req.body;

    const updateFields: string[] = [];
    const params: any[] = [];
    let paramCount = 1;

    const linePayload = items ?? draft_lines;
    if (linePayload !== undefined) {
      if (!Array.isArray(linePayload)) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'items (or draft_lines) must be an array' });
      }
      let totalAmount = 0;
      for (const item of linePayload) {
        for (const batch of item.batches || []) {
          totalAmount += (parseInt(String(batch.receive_qty || 0), 10) || 0) * (parseFloat(String(batch.rate || 0)) || 0);
        }
      }
      updateFields.push(`draft_lines = $${paramCount}::jsonb`);
      params.push(JSON.stringify(linePayload));
      paramCount++;
      updateFields.push(`total_amount = $${paramCount}`);
      params.push(totalAmount);
      paramCount++;
    }

    if (challan_no !== undefined) {
      updateFields.push(`challan_no = $${paramCount}`);
      params.push(challan_no);
      paramCount++;
    }

    if (supplier_invoice_no !== undefined) {
      updateFields.push(`invoice_number = $${paramCount}`);
      params.push(supplier_invoice_no);
      paramCount++;
    }

    if (invoice_date !== undefined) {
      updateFields.push(`invoice_date = $${paramCount}`);
      params.push(invoice_date);
      paramCount++;
    }

    if (receive_note !== undefined) {
      updateFields.push(`notes = $${paramCount}`);
      params.push(receive_note);
      paramCount++;
    }

    if (grn_type !== undefined) {
      updateFields.push(`grn_type = $${paramCount}`);
      params.push(grn_type);
      paramCount++;
    }

    if (updateFields.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'No fields to update' });
    }

    params.push(id);
    const result = await client.query(
      `UPDATE public.goods_receipt_notes 
       SET ${updateFields.join(', ')}
       WHERE id = $${paramCount}
       RETURNING *`,
      params
    );

    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Update GRN error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Delete GRN
router.delete('/grn/:id', async (req, res) => {
  const client = await getClient();
  try {
    if (!(await hasGoodsReceiptNotesTable())) {
      return res.status(503).json({ error: GRN_SCHEMA_HINT });
    }
    await client.query('BEGIN');
    const { id } = req.params;

    // Check if GRN can be deleted (only draft status)
    const checkResult = await client.query(
      'SELECT status FROM public.goods_receipt_notes WHERE id = $1',
      [id]
    );

    if (checkResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'GRN not found' });
    }

    if (checkResult.rows[0].status !== 'draft') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'GRN can only be deleted when status is draft' });
    }

    // Delete batches associated with this GRN
    await client.query(
      'DELETE FROM public.batches WHERE grn_number = (SELECT grn_number FROM public.goods_receipt_notes WHERE id = $1)',
      [id]
    );

    // Delete stock movements
    await client.query(
      `DELETE FROM public.stock_movements 
       WHERE reference_number = (SELECT grn_number FROM public.goods_receipt_notes WHERE id = $1)`,
      [id]
    );

    // Delete GRN
    const result = await client.query(
      'DELETE FROM public.goods_receipt_notes WHERE id = $1 RETURNING *',
      [id]
    );

    await client.query('COMMIT');
    res.json({ message: 'GRN deleted successfully', data: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete GRN error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

export default router;

