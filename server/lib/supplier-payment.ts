import type { PoolClient } from 'pg';

/** Apply cash payment against one purchase order (caps at current amount_due). */
export async function applyPaymentToPurchaseOrder(
  client: PoolClient,
  purchaseOrderId: string,
  supplierId: string,
  amount: number
): Promise<number> {
  const amt = Math.max(0, Number(amount) || 0);
  if (amt <= 0) return 0;

  const poR = await client.query<{ amount_due: string; total_amount: string }>(
    `SELECT amount_due, total_amount FROM public.purchase_orders
     WHERE id = $1 AND supplier_id = $2 FOR UPDATE`,
    [purchaseOrderId, supplierId]
  );
  if (poR.rows.length === 0) return 0;

  const due =
    parseFloat(String(poR.rows[0].amount_due ?? poR.rows[0].total_amount ?? '0')) || 0;
  const applied = Math.min(amt, due);
  if (applied <= 0) return 0;

  await client.query(
    `UPDATE public.purchase_orders
     SET amount_paid = COALESCE(amount_paid, 0) + $1,
         amount_due = GREATEST(0, COALESCE(amount_due, total_amount) - $1),
         updated_at = now()
     WHERE id = $2 AND supplier_id = $3`,
    [applied, purchaseOrderId, supplierId]
  );
  return applied;
}

/** Reduce suppliers.opening_payable (legacy balance). */
export async function applyPaymentToOpeningPayable(
  client: PoolClient,
  supplierId: string,
  amount: number
): Promise<number> {
  const amt = Math.max(0, Number(amount) || 0);
  if (amt <= 0) return 0;

  const sr = await client.query<{ opening_payable: string }>(
    `SELECT COALESCE(opening_payable, 0)::text AS opening_payable
     FROM public.suppliers WHERE id = $1 FOR UPDATE`,
    [supplierId]
  );
  if (sr.rows.length === 0) return 0;

  const opening = parseFloat(String(sr.rows[0].opening_payable ?? '0')) || 0;
  const applied = Math.min(amt, opening);
  if (applied <= 0) return 0;

  await client.query(
    `UPDATE public.suppliers
     SET opening_payable = GREATEST(0, COALESCE(opening_payable, 0) - $1),
         updated_at = now()
     WHERE id = $2`,
    [applied, supplierId]
  );
  return applied;
}

/** Allocate payment: opening payable first, then oldest PO dues. */
export async function allocateSupplierPayment(
  client: PoolClient,
  supplierId: string,
  amount: number,
  purchaseOrderId?: string | null
): Promise<{ applied: number; po_applied: number; opening_applied: number }> {
  let remaining = Math.max(0, Number(amount) || 0);
  let poApplied = 0;
  let openingApplied = 0;

  if (purchaseOrderId) {
    const onPo = await applyPaymentToPurchaseOrder(
      client,
      purchaseOrderId,
      supplierId,
      remaining
    );
    poApplied += onPo;
    remaining -= onPo;
    return { applied: poApplied + openingApplied, po_applied: poApplied, opening_applied: openingApplied };
  }

  openingApplied = await applyPaymentToOpeningPayable(client, supplierId, remaining);
  remaining -= openingApplied;

  if (remaining > 0) {
    const pos = await client.query<{ id: string; amount_due: string }>(
      `SELECT id, amount_due FROM public.purchase_orders
       WHERE supplier_id = $1 AND COALESCE(amount_due, 0) > 0
       ORDER BY created_at ASC`,
      [supplierId]
    );
    for (const po of pos.rows) {
      if (remaining <= 0) break;
      const onPo = await applyPaymentToPurchaseOrder(client, po.id, supplierId, remaining);
      poApplied += onPo;
      remaining -= onPo;
    }
  }

  return {
    applied: poApplied + openingApplied,
    po_applied: poApplied,
    opening_applied: openingApplied,
  };
}
