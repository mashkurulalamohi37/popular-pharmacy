import type { PoolClient } from 'pg';
import { v4 as uuidv4 } from 'uuid';

/** Supplier-side ledger rows that must not change pharmacy main cash balance. */
export const SUPPLIER_LEDGER_ONLY_REFERENCE_TYPES = [
  'supplier_return_supplier_ledger',
  'stock_return_receive_supplier',
] as const;

/** Transaction types that increase main pharmacy cash. */
export const MAIN_CASH_INFLOW_TYPES = [
  'SALE_RECEIPT',
  'CUSTOMER_PAYMENT',
  'CAPITAL_IN',
  'advance_deposit',
  'SUPPLIER_RETURN_CREDIT',
  'PURCHASE_RETURN_CREDIT',
  'SALES_RETURN_REFUND_REVERSAL',
] as const;

/** Transaction types that decrease main pharmacy cash. */
export const MAIN_CASH_OUTFLOW_TYPES = [
  'EXPENSE',
  'PURCHASE_PAYMENT',
  'CAPITAL_OUT',
  'SALES_RETURN_REFUND',
  'PURCHASE_RETURN_CREDIT_REVERSAL',
] as const;

/** SQL fragment: ledger rows for a tenant (includes legacy SALE_RECEIPT with null tenant_id). */
export function sqlTenantLedgerScope(tableAlias: string, tenantParamIndex: number): string {
  const p = `$${tenantParamIndex}`;
  return `(
    ${tableAlias}.tenant_id = ${p}
    OR (
      ${tableAlias}.tenant_id IS NULL
      AND ${tableAlias}.reference_type = 'sale'
      AND ${tableAlias}.reference_id IN (SELECT id::text FROM public.sales WHERE tenant_id = ${p})
    )
  )`;
}

export function transactionAffectsMainCash(
  referenceType: string | null | undefined
): boolean {
  const refType = referenceType ?? null;
  return (
    !refType ||
    !SUPPLIER_LEDGER_ONLY_REFERENCE_TYPES.includes(
      refType as (typeof SUPPLIER_LEDGER_ONLY_REFERENCE_TYPES)[number]
    )
  );
}

/**
 * Running balance for pharmacy main cash (excludes supplier-ledger-only reference types).
 * When tenantId is set, only that organization's ledger rows are included.
 */
export async function getMainCashBalance(
  client: PoolClient,
  tenantId?: string | null
): Promise<number> {
  const result = tenantId
    ? await client.query(
        `SELECT COALESCE(SUM(amount), 0) AS balance
         FROM public.account_transactions
         WHERE COALESCE(reference_type, '') <> ALL($2::text[])
           AND (
             tenant_id = $1
             OR (
               tenant_id IS NULL
               AND reference_type = 'sale'
               AND reference_id IN (SELECT id::text FROM public.sales WHERE tenant_id = $1)
             )
           )`,
        [tenantId, SUPPLIER_LEDGER_ONLY_REFERENCE_TYPES]
      )
    : await client.query(
        `SELECT COALESCE(SUM(amount), 0) AS balance
         FROM public.account_transactions
         WHERE COALESCE(reference_type, '') <> ALL($1::text[])`,
        [SUPPLIER_LEDGER_ONLY_REFERENCE_TYPES]
      );
  return parseFloat(String(result.rows[0]?.balance ?? '0')) || 0;
}

export interface PostAccountLedgerParams {
  description: string;
  transaction_type: string;
  amount: number;
  reference_id?: string | null;
  reference_type?: string | null;
  customer_id?: string | null;
  supplier_id?: string | null;
  created_by?: string | null;
  transaction_date?: Date;
  tenant_id?: string | null;
}

/** Insert account_transactions row; uses main-cash balance rules for balance_after. */
export async function postAccountLedgerEntry(
  client: PoolClient,
  params: PostAccountLedgerParams
): Promise<void> {
  const amt = Number(params.amount);
  if (!Number.isFinite(amt) || amt === 0) return;

  const refType = params.reference_type ?? null;
  const affectsMainCash =
    !refType || !SUPPLIER_LEDGER_ONLY_REFERENCE_TYPES.includes(refType as (typeof SUPPLIER_LEDGER_ONLY_REFERENCE_TYPES)[number]);

  let balanceAfter: number | null = null;
  if (affectsMainCash) {
    const currentBalance = await getMainCashBalance(client, params.tenant_id ?? null);
    balanceAfter = currentBalance + amt;
  }

  const id = uuidv4();
  await client.query(
    `INSERT INTO public.account_transactions (
      id, date, description, transaction_type, amount, balance_after,
      reference_id, reference_type, customer_id, supplier_id, created_by, tenant_id
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      id,
      params.transaction_date ?? new Date(),
      params.description,
      params.transaction_type,
      amt,
      balanceAfter,
      params.reference_id ?? null,
      refType,
      params.customer_id ?? null,
      params.supplier_id ?? null,
      params.created_by ?? null,
      params.tenant_id ?? null,
    ]
  );
}

async function ledgerAlreadyPosted(
  client: PoolClient,
  referenceId: string,
  referenceType: string,
  transactionType: string
): Promise<boolean> {
  const r = await client.query(
    `SELECT 1 FROM public.account_transactions
     WHERE reference_id = $1::text
       AND reference_type = $2
       AND transaction_type = $3
     LIMIT 1`,
    [referenceId, referenceType, transactionType]
  );
  return r.rows.length > 0;
}

/**
 * Supplier return approve: credit pharmacy main cash (return value in).
 */
export async function recordSupplierReturnApprovalAccounts(
  client: PoolClient,
  params: {
    orderId: string;
    returnNumber: string;
    supplierId: string | null;
    totalAmount: number;
    createdBy: string | null;
  }
): Promise<void> {
  const total = Math.abs(Number(params.totalAmount) || 0);
  if (total <= 0) return;

  const refId = String(params.orderId);
  if (await ledgerAlreadyPosted(client, refId, 'supplier_return', 'SUPPLIER_RETURN_CREDIT')) {
    return;
  }

  await postAccountLedgerEntry(client, {
    description: `Supplier return credit — ${params.returnNumber}`,
    transaction_type: 'SUPPLIER_RETURN_CREDIT',
    amount: total,
    reference_id: refId,
    reference_type: 'supplier_return',
    supplier_id: null,
    created_by: params.createdBy,
  });
}

/**
 * Stock return receive approve: apply return value on supplier account (reduces payable; supplier ledger only).
 */
export async function recordStockReturnReceiveApprovalAccounts(
  client: PoolClient,
  params: {
    receiveId: string;
    receiveNumber: string;
    supplierId: string | null;
    totalAmount: number;
    createdBy: string | null;
  }
): Promise<void> {
  const total = Math.abs(Number(params.totalAmount) || 0);
  if (total <= 0 || !params.supplierId) return;

  const refId = String(params.receiveId);
  if (
    await ledgerAlreadyPosted(client, refId, 'stock_return_receive_supplier', 'STOCK_RETURN_RECEIVE')
  ) {
    return;
  }

  await postAccountLedgerEntry(client, {
    description: `Stock return receive (supplier credit) — ${params.receiveNumber}`,
    transaction_type: 'STOCK_RETURN_RECEIVE',
    amount: -total,
    reference_id: refId,
    reference_type: 'stock_return_receive_supplier',
    supplier_id: String(params.supplierId),
    created_by: params.createdBy,
  });
}

/**
 * Purchase return approve: supplier credit for returned goods (reduces effective payable / cash in).
 */
export async function recordPurchaseReturnApprovalAccounts(
  client: PoolClient,
  params: {
    orderId: string;
    prNumber: string;
    supplierId: string | null;
    totalAmount: number;
    createdBy: string | null;
  }
): Promise<void> {
  const total = Math.abs(Number(params.totalAmount) || 0);
  if (total <= 0) return;

  const refId = String(params.orderId);
  if (await ledgerAlreadyPosted(client, refId, 'purchase_return', 'PURCHASE_RETURN_CREDIT')) {
    return;
  }

  await postAccountLedgerEntry(client, {
    description: `Purchase return credit — ${params.prNumber}`,
    transaction_type: 'PURCHASE_RETURN_CREDIT',
    amount: total,
    reference_id: refId,
    reference_type: 'purchase_return',
    supplier_id: params.supplierId,
    created_by: params.createdBy,
  });
}

/**
 * Reversal when an approved purchase return is deleted.
 */
export async function recordPurchaseReturnReversalAccounts(
  client: PoolClient,
  params: {
    orderId: string;
    prNumber: string;
    supplierId: string | null;
    totalAmount: number;
    createdBy: string | null;
  }
): Promise<void> {
  const total = Math.abs(Number(params.totalAmount) || 0);
  if (total <= 0) return;

  const refId = String(params.orderId);
  if (
    await ledgerAlreadyPosted(client, refId, 'purchase_return', 'PURCHASE_RETURN_CREDIT_REVERSAL')
  ) {
    return;
  }

  await postAccountLedgerEntry(client, {
    description: `Reversal: removed purchase return ${params.prNumber}`,
    transaction_type: 'PURCHASE_RETURN_CREDIT_REVERSAL',
    amount: -total,
    reference_id: refId,
    reference_type: 'purchase_return',
    supplier_id: params.supplierId,
    created_by: params.createdBy,
  });
}
