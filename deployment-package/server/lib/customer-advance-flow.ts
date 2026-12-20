import type { PoolClient } from 'pg';
import { v4 as uuidv4 } from 'uuid';

export interface AdvanceApplicationResult {
  totalApplied: number;
  appliedToCurrentSale: number;
  allocations: Array<{ sale_id: string; invoice_number: string; amount: number }>;
}

/**
 * Apply prepaid customer advance_balance to unpaid sales (oldest due first), then the current sale.
 * Updates sales.amount_due / amount_received / advance_applied and reduces customers.advance_balance.
 */
export async function applyCustomerAdvanceToOpenSales(
  client: PoolClient,
  customerId: string,
  options: { currentSaleId?: string | null; createdBy: string }
): Promise<AdvanceApplicationResult> {
  const { currentSaleId = null, createdBy } = options;
  const allocations: AdvanceApplicationResult['allocations'] = [];
  let appliedToCurrentSale = 0;
  let totalApplied = 0;

  const custRes = await client.query(
    `SELECT COALESCE(advance_balance, 0)::numeric AS adv
     FROM public.customers WHERE id = $1::uuid FOR UPDATE`,
    [customerId]
  );
  if (custRes.rows.length === 0) {
    return { totalApplied: 0, appliedToCurrentSale: 0, allocations: [] };
  }

  let pool = parseFloat(String(custRes.rows[0]?.adv ?? '0')) || 0;
  if (pool <= 1e-6) {
    return { totalApplied: 0, appliedToCurrentSale: 0, allocations: [] };
  }

  const applyToSale = async (saleRow: {
    id: string;
    invoice_number: string;
    amount_due: string | number;
    amount_received: string | number;
    advance_applied: string | number;
  }) => {
    if (pool <= 1e-6) return;
    const due = parseFloat(String(saleRow.amount_due ?? '0')) || 0;
    if (due <= 1e-6) return;
    const use = Math.min(due, pool);
    if (use <= 1e-6) return;

    const prevRecv = parseFloat(String(saleRow.amount_received ?? '0')) || 0;
    const prevAdv = parseFloat(String(saleRow.advance_applied ?? '0')) || 0;
    const newDue = Math.max(0, Number((due - use).toFixed(2)));
    const newRecv = Number((prevRecv + use).toFixed(2));
    const newAdv = Number((prevAdv + use).toFixed(2));

    await client.query(
      `UPDATE public.sales
       SET amount_due = $1,
           amount_received = $2,
           advance_applied = $3,
           payment_status = CASE WHEN $1::numeric > 0 THEN 'partial' ELSE 'completed' END,
           updated_at = now()
       WHERE id = $4`,
      [newDue, newRecv, newAdv, saleRow.id]
    );

    pool = Math.max(0, Number((pool - use).toFixed(2)));
    totalApplied += use;
    allocations.push({
      sale_id: saleRow.id,
      invoice_number: saleRow.invoice_number || saleRow.id,
      amount: use,
    });

    if (currentSaleId && saleRow.id === currentSaleId) {
      appliedToCurrentSale += use;
    }
  };

  if (currentSaleId) {
    const others = await client.query(
      `SELECT id, invoice_number, amount_due, amount_received, advance_applied
       FROM public.sales
       WHERE customer_id = $1::uuid
         AND id <> $2::uuid
         AND COALESCE(amount_due, 0) > 0
       ORDER BY created_at ASC, id ASC
       FOR UPDATE`,
      [customerId, currentSaleId]
    );
    for (const row of others.rows) {
      await applyToSale(row);
    }
    const cur = await client.query(
      `SELECT id, invoice_number, amount_due, amount_received, advance_applied
       FROM public.sales
       WHERE id = $1::uuid
       FOR UPDATE`,
      [currentSaleId]
    );
    if (cur.rows[0]) {
      await applyToSale(cur.rows[0]);
    }
  } else {
    const open = await client.query(
      `SELECT id, invoice_number, amount_due, amount_received, advance_applied
       FROM public.sales
       WHERE customer_id = $1::uuid
         AND COALESCE(amount_due, 0) > 0
       ORDER BY created_at ASC, id ASC
       FOR UPDATE`,
      [customerId]
    );
    for (const row of open.rows) {
      await applyToSale(row);
    }
  }

  if (totalApplied > 0) {
    await client.query(
      `UPDATE public.customers
       SET advance_balance = GREATEST(0, COALESCE(advance_balance, 0) - $1),
           updated_at = now()
       WHERE id = $2::uuid`,
      [totalApplied, customerId]
    );

    try {
      const balRes = await client.query(
        `SELECT COALESCE(SUM(amount), 0)::numeric AS balance FROM public.account_transactions`
      );
      const balanceAfter = parseFloat(String(balRes.rows[0]?.balance ?? '0')) || 0;
      for (const alloc of allocations) {
        await client.query(
          `INSERT INTO public.account_transactions (
            id, date, description, transaction_type, amount, balance_after,
            reference_id, reference_type, customer_id, created_by
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::text, $10)`,
          [
            uuidv4(),
            new Date(),
            `Advance applied to sale ${alloc.invoice_number}`,
            'advance_allocation',
            0,
            balanceAfter,
            alloc.sale_id,
            'sale',
            customerId,
            createdBy,
          ]
        );
      }
    } catch (ledgerErr) {
      console.warn('advance_allocation ledger rows skipped:', ledgerErr);
    }
  }

  return { totalApplied, appliedToCurrentSale, allocations };
}
