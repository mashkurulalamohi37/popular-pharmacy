import { query } from '../config/database.js';

type StoreScopedTable = 'opening_stock_entries' | 'stock_adjustments';

/** Tables with store_id → locations.tenant_id */
export async function assertStoreScopedStockEntry(
  table: StoreScopedTable,
  entryId: string,
  tenantId: string
): Promise<boolean> {
  const safeTable = table === 'opening_stock_entries' || table === 'stock_adjustments' ? table : null;
  if (!safeTable) return false;
  const result = await query(
    `SELECT 1
     FROM public.${safeTable} e
     INNER JOIN public.locations l ON e.store_id = l.id
     WHERE e.id = $1 AND l.tenant_id = $2
     LIMIT 1`,
    [entryId, tenantId]
  );
  return result.rows.length > 0;
}

export async function assertTransferOrderInTenant(
  table: 'transfer_in_orders' | 'transfer_out_orders',
  orderId: string,
  tenantId: string
): Promise<boolean> {
  const safe =
    table === 'transfer_in_orders' || table === 'transfer_out_orders' ? table : null;
  if (!safe) return false;
  const result = await query(
    `SELECT 1 FROM public.${safe} WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [orderId, tenantId]
  );
  return result.rows.length > 0;
}

export type StockOperationOrderTable =
  | 'misc_receive_orders'
  | 'misc_issue_orders'
  | 'production_out_orders';

export async function assertStockOperationOrderInTenant(
  table: StockOperationOrderTable,
  orderId: string,
  tenantId: string
): Promise<boolean> {
  const safe =
    table === 'misc_receive_orders' ||
    table === 'misc_issue_orders' ||
    table === 'production_out_orders'
      ? table
      : null;
  if (!safe) return false;
  const result = await query(
    `SELECT 1 FROM public.${safe} WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [orderId, tenantId]
  );
  return result.rows.length > 0;
}

export async function assertGrnInTenant(grnId: string, tenantId: string): Promise<boolean> {
  const result = await query(
    `SELECT 1 FROM public.goods_receipt_notes WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [grnId, tenantId]
  );
  return result.rows.length > 0;
}

/** SQL fragment: INNER JOIN locations for tenant filter on store-scoped entries */
export function sqlStoreEntryTenantJoin(entryAlias: string, locAlias: string, tenantParam: number): string {
  return `INNER JOIN public.locations ${locAlias} ON ${entryAlias}.store_id = ${locAlias}.id AND ${locAlias}.tenant_id = $${tenantParam}`;
}
