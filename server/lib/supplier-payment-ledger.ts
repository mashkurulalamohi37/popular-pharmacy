import type { PoolClient } from 'pg';
import { v4 as uuidv4 } from 'uuid';
import { getMainCashBalance } from './account-ledger.js';

/** Post supplier payment to account_transactions (cash out). */
export async function recordSupplierCashOut(
  client: PoolClient,
  params: {
    supplier_id: string;
    amount: number;
    purchase_order_id?: string | null;
    description: string;
    created_by: string | null;
    reference_type?: string;
  }
): Promise<void> {
  const amt = Math.abs(Number(params.amount) || 0);
  if (amt <= 0) return;

  const currentBalance = await getMainCashBalance(client);
  const balanceAfter = currentBalance - amt;
  const id = uuidv4();

  await client.query(
    `INSERT INTO public.account_transactions (
      id, date, description, transaction_type, amount, balance_after,
      reference_id, reference_type, supplier_id, created_by
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      id,
      new Date(),
      params.description,
      'PURCHASE_PAYMENT',
      -amt,
      balanceAfter,
      params.purchase_order_id ?? null,
      params.reference_type ?? (params.purchase_order_id ? 'purchase_order' : 'supplier_payment'),
      params.supplier_id,
      params.created_by,
    ]
  );
}
