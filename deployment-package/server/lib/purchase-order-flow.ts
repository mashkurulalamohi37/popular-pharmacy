import type { PoolClient } from 'pg';
import { query } from '../config/database.js';

let purchaseOrderTablesCache: boolean | null = null;
let poItemColumnsCache: Set<string> | null = null;
let poHeaderColumnsCache: Set<string> | null = null;
let generatePoNumberFnCache: boolean | null = null;

export async function hasPurchaseOrderTables(): Promise<boolean> {
  if (purchaseOrderTablesCache !== null) return purchaseOrderTablesCache;
  const r = await query(
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'purchase_orders'
    ) AND EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'purchase_order_items'
    ) AS ok`
  );
  purchaseOrderTablesCache = Boolean(r.rows[0]?.ok);
  return purchaseOrderTablesCache;
}

async function getPoItemColumns(): Promise<Set<string>> {
  if (poItemColumnsCache) return poItemColumnsCache;
  const r = await query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'purchase_order_items'`
  );
  poItemColumnsCache = new Set(r.rows.map((row: { column_name: string }) => row.column_name));
  return poItemColumnsCache;
}

async function getPoHeaderColumns(): Promise<Set<string>> {
  if (poHeaderColumnsCache) return poHeaderColumnsCache;
  const r = await query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'purchase_orders'`
  );
  poHeaderColumnsCache = new Set(r.rows.map((row: { column_name: string }) => row.column_name));
  return poHeaderColumnsCache;
}

export function computePoLineFinancials(input: {
  quantity: number;
  tradePrice: number;
  discountType: 'fixed' | 'percentage' | 'none';
  discountValue: number;
  vatType: 'none' | 'fixed' | 'percentage';
  vatValue: number;
}): { discount_amount: number; vat_amount: number; line_total: number } {
  const discountType = input.discountType === 'none' ? 'fixed' : input.discountType;
  const q = Math.max(0, Number(input.quantity) || 0);
  const cp = Math.max(0, Number(input.tradePrice) || 0);
  const base = Number((q * cp).toFixed(4));
  let disc = 0;
  if (discountType === 'percentage') {
    const pct = Math.max(0, Number(input.discountValue) || 0);
    disc = Number(((base * pct) / 100).toFixed(4));
  } else if (discountType === 'fixed') {
    disc = Math.max(0, Number(input.discountValue) || 0);
    if (disc > base) disc = base;
  }
  const afterDisc = Number(Math.max(0, base - disc).toFixed(4));
  let vat = 0;
  if (input.vatType === 'percentage') {
    const pct = Math.max(0, Number(input.vatValue) || 0);
    vat = Number(((afterDisc * pct) / 100).toFixed(4));
  } else if (input.vatType === 'fixed') {
    vat = Math.max(0, Number(input.vatValue) || 0);
  }
  const line_total = Number((afterDisc + vat).toFixed(4));
  return { discount_amount: disc, vat_amount: vat, line_total };
}

export type NormalizedPoLine = {
  medicine_id: string;
  medicine_name: string;
  quantity_ordered: number;
  free_qty: number;
  unit_price: number;
  mrp: number | null;
  vat_amount: number;
  discount_amount: number;
  line_total: number;
};

export function normalizePoLineItem(raw: Record<string, unknown>): NormalizedPoLine {
  const medicine_id = String(raw.medicine_id || '');
  const medicine_name = String(raw.medicine_name || '').trim();
  const quantity_ordered = Math.max(
    0,
    Math.round(Number(raw.quantity_ordered) || 0)
  );
  const free_qty = Math.max(0, Number(raw.free_qty) || 0);
  const unit_price = Math.max(0, Number(raw.unit_price) || 0);
  const mrpRaw = raw.mrp;
  const mrp =
    mrpRaw === null || mrpRaw === undefined || mrpRaw === ''
      ? null
      : Math.max(0, Number(mrpRaw) || 0);

  const discountType = String(raw.discount_type || 'fixed').toLowerCase() as
    | 'fixed'
    | 'percentage'
    | 'none';
  const vatType = String(raw.vat_type || 'none').toLowerCase() as
    | 'none'
    | 'fixed'
    | 'percentage';

  const fin = computePoLineFinancials({
    quantity: quantity_ordered,
    tradePrice: unit_price,
    discountType,
    discountValue: Number(raw.discount_value) || Number(raw.discount) || 0,
    vatType,
    vatValue: Number(raw.vat_value) || Number(raw.vat) || Number(raw.vat_amount) || 0,
  });

  return {
    medicine_id,
    medicine_name,
    quantity_ordered,
    free_qty,
    unit_price,
    mrp,
    vat_amount: fin.vat_amount,
    discount_amount: fin.discount_amount,
    line_total: fin.line_total,
  };
}

export type PoNotesMeta = {
  po_date?: string | null;
  delivery_date?: string | null;
  po_expire_date?: string | null;
  purchase_type?: string | null;
  payment_method?: string | null;
};

/** Split user-visible notes from embedded PO metadata. */
export function parsePoNotes(notes: string | null | undefined): {
  userNotes: string;
  meta: PoNotesMeta;
} {
  if (!notes || !String(notes).trim()) {
    return { userNotes: '', meta: {} };
  }
  const lines = String(notes).split('\n');
  let userNotes = '';
  let meta: PoNotesMeta = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('__po_meta__:')) {
      try {
        meta = JSON.parse(trimmed.slice('__po_meta__:'.length)) as PoNotesMeta;
      } catch {
        /* ignore malformed meta */
      }
    } else if (trimmed) {
      userNotes = userNotes ? `${userNotes}\n${line}` : line;
    }
  }
  return { userNotes, meta };
}

export function buildPoNotes(
  userNotes: string | null | undefined,
  meta: PoNotesMeta
): string | null {
  const parts: string[] = [];
  if (userNotes && String(userNotes).trim()) parts.push(String(userNotes).trim());
  const metaPayload = {
    po_date: meta.po_date || null,
    delivery_date: meta.delivery_date || null,
    po_expire_date: meta.po_expire_date || null,
    purchase_type: meta.purchase_type || null,
    payment_method: meta.payment_method || null,
  };
  const hasMeta = Object.values(metaPayload).some((v) => v != null && String(v).trim() !== '');
  if (hasMeta) {
    parts.push(`__po_meta__:${JSON.stringify(metaPayload)}`);
  }
  return parts.length ? parts.join('\n') : null;
}

async function hasGeneratePoNumberFunction(): Promise<boolean> {
  if (generatePoNumberFnCache !== null) return generatePoNumberFnCache;
  const r = await query(
    `SELECT EXISTS (
      SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = 'generate_po_number'
    ) AS ok`
  );
  generatePoNumberFnCache = Boolean(r.rows[0]?.ok);
  return generatePoNumberFnCache;
}

async function generatePodhnPoNumber(client?: PoolClient): Promise<string> {
  const today = new Date();
  const yy = String(today.getFullYear()).slice(-2);
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const datePrefix = `${yy}${mm}${dd}`;
  const prefix = `PODHN${datePrefix}`;

  const last = client
    ? await client.query(
        `SELECT po_number FROM public.purchase_orders
         WHERE po_number LIKE $1
         ORDER BY po_number DESC
         LIMIT 1
         FOR UPDATE`,
        [`${prefix}%`]
      )
    : await query(
        `SELECT po_number FROM public.purchase_orders
         WHERE po_number LIKE $1
         ORDER BY po_number DESC
         LIMIT 1`,
        [`${prefix}%`]
      );

  let nextNum = 1;
  if (last.rows[0]?.po_number) {
    const tail = String(last.rows[0].po_number).slice(-5);
    const parsed = parseInt(tail, 10);
    if (!Number.isNaN(parsed)) nextNum = parsed + 1;
  }
  return `${prefix}${String(nextNum).padStart(5, '0')}`;
}

/** Allocate a PO number. Prefer calling before BEGIN; safe inside a transaction when client is passed. */
export async function generatePoNumber(client?: PoolClient): Promise<string> {
  if (await hasGeneratePoNumberFunction()) {
    const run = client
      ? (text: string, params?: unknown[]) => client.query(text, params)
      : query;
    const fn = await run(`SELECT public.generate_po_number() AS po_number`);
    const n = fn.rows[0]?.po_number;
    if (n) return String(n);
  }
  return generatePodhnPoNumber(client);
}

/** purchase_orders.user_id FK targets public.users, not auth.users (JWT). */
export async function resolvePurchaseOrderUserId(
  client: PoolClient,
  jwtUserId: string | null | undefined
): Promise<string | null> {
  const id = jwtUserId?.trim();
  if (!id) return null;
  const hit = await client.query<{ id: string }>(
    'SELECT id FROM public.users WHERE id = $1',
    [id]
  );
  return hit.rows.length > 0 ? id : null;
}

async function loadPoItems(purchaseOrderId: string) {
  const itemCols = await getPoItemColumns();
  const nameExpr = itemCols.has('medicine_name')
    ? 'COALESCE(poi.medicine_name, m.name)'
    : 'm.name';
  const lineTotalExpr = itemCols.has('line_total')
    ? 'poi.line_total'
    : `ROUND(COALESCE(poi.quantity_ordered, 0) * COALESCE(poi.unit_price, 0), 2)`;

  const optionalSelect = ['free_qty', 'mrp', 'vat_amount', 'discount_amount']
    .filter((c) => itemCols.has(c))
    .map((c) => `poi.${c}`)
    .join(',\n      ');

  const items = await query(
    `SELECT
      poi.id,
      poi.purchase_order_id,
      poi.medicine_id,
      ${nameExpr} AS medicine_name,
      poi.quantity_ordered,
      COALESCE(poi.quantity_received, 0) AS quantity_received,
      poi.unit_price,
      ${lineTotalExpr} AS line_total,
      poi.created_at
      ${itemCols.has('updated_at') ? ', poi.updated_at' : ''}
      ${optionalSelect ? `,\n      ${optionalSelect}` : ''}
    FROM public.purchase_order_items poi
    LEFT JOIN public.medicines m ON m.id = poi.medicine_id
    WHERE poi.purchase_order_id = $1
    ORDER BY poi.created_at`,
    [purchaseOrderId]
  );
  return items.rows;
}

export async function fetchPurchaseOrderById(id: string, tenantId?: string) {
  const params: unknown[] = [id];
  let tenantSql = '';
  if (tenantId) {
    params.push(tenantId);
    tenantSql = ` AND po.tenant_id = $${params.length}`;
  }
  const head = await query(
    `SELECT po.*,
      s.company_name AS supplier_name,
      l.name AS location_name
    FROM public.purchase_orders po
    INNER JOIN public.suppliers s ON s.id = po.supplier_id AND s.tenant_id = po.tenant_id
    INNER JOIN public.locations l ON l.id = po.location_id AND l.tenant_id = po.tenant_id
    WHERE po.id = $1${tenantSql}`,
    params
  );
  if (head.rows.length === 0) return null;
  const items = await loadPoItems(id);
  return { ...head.rows[0], items };
}

export async function listPurchaseOrders(filters: {
  tenant_id?: string;
  status?: string;
  supplier_id?: string;
  location_id?: string;
  po_number?: string;
  date_from?: string;
  date_to?: string;
}) {
  const params: unknown[] = [];
  let n = 1;
  let sql = `
    SELECT po.*,
      s.company_name AS supplier_name,
      l.name AS location_name
    FROM public.purchase_orders po
    INNER JOIN public.suppliers s ON s.id = po.supplier_id AND s.tenant_id = po.tenant_id
    INNER JOIN public.locations l ON l.id = po.location_id AND l.tenant_id = po.tenant_id
    WHERE 1=1
  `;

  if (filters.tenant_id) {
    sql += ` AND po.tenant_id = $${n}`;
    params.push(filters.tenant_id);
    n++;
  }

  if (filters.status && filters.status !== 'all') {
    sql += ` AND po.status = $${n}`;
    params.push(filters.status);
    n++;
  }
  if (filters.supplier_id) {
    sql += ` AND po.supplier_id = $${n}`;
    params.push(filters.supplier_id);
    n++;
  }
  if (filters.location_id) {
    sql += ` AND po.location_id = $${n}`;
    params.push(filters.location_id);
    n++;
  }
  if (filters.po_number && String(filters.po_number).trim()) {
    sql += ` AND po.po_number ILIKE $${n}`;
    params.push(`%${String(filters.po_number).trim()}%`);
    n++;
  }
  if (filters.date_from) {
    sql += ` AND po.created_at::date >= $${n}::date`;
    params.push(String(filters.date_from));
    n++;
  }
  if (filters.date_to) {
    sql += ` AND po.created_at::date <= $${n}::date`;
    params.push(String(filters.date_to));
    n++;
  }

  sql += ' ORDER BY po.created_at DESC';
  const heads = await query(sql, params);

  const supplierDueMap = new Map<string, number>();
  if (filters.tenant_id) {
    const dueParams: unknown[] = [filters.tenant_id];
    const dueRows = await query(
      `SELECT s.id AS supplier_id,
              (COALESCE(SUM(po2.amount_due), 0) + COALESCE(s.opening_payable, 0))::text AS overall_due
       FROM public.suppliers s
       LEFT JOIN public.purchase_orders po2
         ON po2.supplier_id = s.id AND po2.tenant_id = s.tenant_id
       WHERE s.tenant_id = $1
       GROUP BY s.id, s.opening_payable`,
      dueParams
    );
    for (const d of dueRows.rows) {
      supplierDueMap.set(
        String(d.supplier_id),
        parseFloat(String(d.overall_due ?? '0')) || 0
      );
    }
  }

  const result: Record<string, unknown>[] = [];
  for (const row of heads.rows) {
    const items = await loadPoItems(row.id);
    const sid = String(row.supplier_id);
    result.push({
      ...row,
      items,
      total_overall_due:
        supplierDueMap.get(sid) ??
        (parseFloat(String(row.amount_due ?? '0')) || 0),
    });
  }
  return result;
}

export async function insertPurchaseOrderItem(
  client: PoolClient,
  purchaseOrderId: string,
  line: NormalizedPoLine
): Promise<void> {
  const cols = await getPoItemColumns();
  const fields: string[] = [];
  const values: unknown[] = [];

  if (cols.has('id')) {
    fields.push('id');
  }
  fields.push(
    'purchase_order_id',
    'medicine_id',
    'quantity_ordered',
    'quantity_received',
    'unit_price'
  );
  values.push(purchaseOrderId, line.medicine_id, line.quantity_ordered, 0, line.unit_price);

  if (cols.has('medicine_name')) {
    fields.push('medicine_name');
    values.push(line.medicine_name || 'Item');
  }
  if (cols.has('line_total')) {
    fields.push('line_total');
    values.push(line.line_total);
  }
  if (cols.has('free_qty')) {
    fields.push('free_qty');
    values.push(line.free_qty);
  }
  if (cols.has('mrp')) {
    fields.push('mrp');
    values.push(line.mrp);
  }
  if (cols.has('vat_amount')) {
    fields.push('vat_amount');
    values.push(line.vat_amount);
  }
  if (cols.has('discount_amount')) {
    fields.push('discount_amount');
    values.push(line.discount_amount);
  }

  const placeholders = buildInsertPlaceholders(fields);
  await client.query(
    `INSERT INTO public.purchase_order_items (${fields.join(', ')})
     VALUES (${placeholders})`,
    values
  );
}

function buildInsertPlaceholders(fields: string[]): string {
  let n = 0;
  return fields
    .map((field) => {
      if (field === 'id') return 'gen_random_uuid()';
      n += 1;
      return `$${n}`;
    })
    .join(', ');
}

export async function insertPurchaseOrderHeader(
  client: PoolClient,
  input: {
    po_number: string;
    supplier_id: string;
    location_id: string;
    tenant_id: string;
    total_amount: number;
    notes: string | null;
    expected_date: string | null;
    user_id: string | null;
    amount_paid?: number;
  }
): Promise<string> {
  const cols = await getPoHeaderColumns();
  const fields: string[] = [];
  const values: unknown[] = [];

  if (cols.has('id')) {
    fields.push('id');
  }
  fields.push(
    'po_number',
    'supplier_id',
    'location_id',
    'status',
    'total_amount',
    'notes',
    'expected_date',
    'user_id'
  );
  values.push(
    input.po_number,
    input.supplier_id,
    input.location_id,
    'draft',
    input.total_amount,
    input.notes,
    input.expected_date,
    input.user_id
  );

  const paid = Math.max(
    0,
    Math.min(Number(input.total_amount) || 0, Number(input.amount_paid ?? 0) || 0)
  );
  const due = Math.max(0, Number((Number(input.total_amount) - paid).toFixed(4)));

  if (cols.has('amount_paid')) {
    fields.push('amount_paid');
    values.push(paid);
  }
  if (cols.has('amount_due')) {
    fields.push('amount_due');
    values.push(due);
  }
  if (cols.has('tenant_id')) {
    fields.push('tenant_id');
    values.push(input.tenant_id);
  }

  const placeholders = buildInsertPlaceholders(fields);
  const ins = await client.query(
    `INSERT INTO public.purchase_orders (${fields.join(', ')})
     VALUES (${placeholders})
     RETURNING id`,
    values
  );
  return String(ins.rows[0].id);
}
