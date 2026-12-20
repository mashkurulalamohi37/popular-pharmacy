import type { PoolClient } from 'pg';
import { v4 as uuidv4 } from 'uuid';
import { getMainCashBalance } from './account-ledger.js';

/** Attach orphan SALE_RECEIPT rows to the sale's tenant (legacy rows missing tenant_id). */
export async function repairLedgerTenantIds(
  client: PoolClient,
  tenantId: string
): Promise<number> {
  const r = await client.query(
    `
    UPDATE public.account_transactions at
    SET tenant_id = s.tenant_id
    FROM public.sales s
    WHERE at.reference_id = s.id::text
      AND at.reference_type = 'sale'
      AND s.tenant_id = $1
      AND (at.tenant_id IS NULL OR at.tenant_id IS DISTINCT FROM s.tenant_id)
    `,
    [tenantId]
  );
  return r.rowCount ?? 0;
}

export interface SaleLedgerRow {
  id: string;
  invoice_number?: string | null;
  customer_id?: string | null;
  customer_name?: string | null;
  payment_method?: string | null;
  amount_received?: number | string | null;
  grand_total?: number | string | null;
  net_amount?: number | string | null;
  amount_due?: number | string | null;
  created_at?: Date | string;
  user_id?: string | null;
}

/** Cash collected on a sale that should appear in the main accounts ledger. */
export function saleCashReceivedAmount(sale: SaleLedgerRow): number {
  const received = Number(sale.amount_received ?? 0);
  if (Number.isFinite(received) && received > 0.005) {
    return Math.round(received * 100) / 100;
  }
  const due = Number(sale.amount_due ?? 0);
  const total = Number(sale.grand_total ?? sale.net_amount ?? 0);
  const implied = Math.max(0, total - due);
  return Math.round(implied * 100) / 100;
}

async function saleReceiptExists(
  client: PoolClient,
  tenantId: string,
  saleId: string
): Promise<boolean> {
  const r = await client.query(
    `SELECT 1 FROM public.account_transactions
     WHERE reference_id = $1::text
       AND reference_type = 'sale'
       AND transaction_type = 'SALE_RECEIPT'
       AND (tenant_id = $2 OR tenant_id IS NULL)
     LIMIT 1`,
    [saleId, tenantId]
  );
  return r.rows.length > 0;
}

/**
 * Idempotent: post SALE_RECEIPT for one completed sale (POS → accounts).
 */
export async function recordSaleReceiptInLedger(
  client: PoolClient,
  tenantId: string,
  sale: SaleLedgerRow
): Promise<boolean> {
  const saleId = String(sale.id);
  const amount = saleCashReceivedAmount(sale);
  if (amount <= 0) return false;

  if (await saleReceiptExists(client, tenantId, saleId)) {
    return false;
  }

  const currentBalance = await getMainCashBalance(client, tenantId);
  const balanceAfter = Math.round((currentBalance + amount) * 100) / 100;
  const paymentLabel = sale.payment_method || 'cash';
  const description = `Sale Receipt: ${sale.invoice_number ?? saleId}${
    sale.customer_name ? ` - ${sale.customer_name}` : ''
  } (${paymentLabel})`;

  await client.query(
    `INSERT INTO public.account_transactions (
      id, date, description, transaction_type, amount, balance_after,
      reference_id, reference_type, customer_id, created_by, tenant_id
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      uuidv4(),
      sale.created_at ? new Date(sale.created_at) : new Date(),
      description,
      'SALE_RECEIPT',
      amount,
      balanceAfter,
      saleId,
      'sale',
      sale.customer_id ? String(sale.customer_id) : null,
      sale.user_id ? String(sale.user_id) : null,
      tenantId,
    ]
  );

  return true;
}

/**
 * Backfill missing SALE_RECEIPT rows for all tenant sales (oldest first for running balance).
 */
export async function syncTenantSalesLedger(
  client: PoolClient,
  tenantId: string
): Promise<{ inserted: number; skipped: number; examined: number; repaired: number }> {
  const repaired = await repairLedgerTenantIds(client, tenantId);

  const salesResult = await client.query(
    `
    SELECT
      s.id,
      s.invoice_number,
      s.customer_id,
      s.customer_name,
      s.payment_method,
      s.amount_received,
      s.grand_total,
      s.net_amount,
      s.amount_due,
      s.created_at,
      s.user_id
    FROM public.sales s
    WHERE s.tenant_id = $1
      AND COALESCE(s.status, 'completed') = 'completed'
    ORDER BY s.created_at ASC, s.id ASC
    `,
    [tenantId]
  );

  let inserted = 0;
  let skipped = 0;

  for (const row of salesResult.rows as SaleLedgerRow[]) {
    const amount = saleCashReceivedAmount(row);
    if (amount <= 0) {
      skipped++;
      continue;
    }
    const ok = await recordSaleReceiptInLedger(client, tenantId, row);
    if (ok) inserted++;
    else skipped++;
  }

  return { inserted, skipped, examined: salesResult.rows.length, repaired };
}
