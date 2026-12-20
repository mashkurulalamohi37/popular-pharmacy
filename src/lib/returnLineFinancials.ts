/** Shared with purchase return & supplier return; must match server `computePurchaseReturnLineAmounts`. */

export type PurchaseReturnTier = 'none' | 'fixed' | 'percentage';

export function parseTierValue(type: PurchaseReturnTier, valueStr: string): number {
  if (type === 'none') return 0;
  const n = parseFloat(valueStr);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

export function computePurchaseReturnLineFinancials(
  returnQty: number,
  tradePrice: number,
  discountType: PurchaseReturnTier,
  discountValue: number,
  taxType: PurchaseReturnTier,
  taxValue: number,
  vatType: PurchaseReturnTier,
  vatValue: number
): { payableAmount: number } {
  const q = Math.max(0, returnQty);
  const up = Math.max(0, tradePrice);
  const gross = Number((q * up).toFixed(4));

  let discountAmount = 0;
  if (discountType === 'percentage') {
    const p = Math.max(0, Math.min(100, discountValue));
    discountAmount = Number(((gross * p) / 100).toFixed(4));
  } else if (discountType === 'fixed') {
    discountAmount = Math.min(Number(discountValue.toFixed(4)), gross);
  }

  const afterDisc = Number(Math.max(0, gross - discountAmount).toFixed(4));

  let taxAmount = 0;
  if (taxType === 'percentage') {
    const p = Math.max(0, Math.min(100, taxValue));
    taxAmount = Number(((afterDisc * p) / 100).toFixed(4));
  } else if (taxType === 'fixed') {
    taxAmount = Number(Math.max(0, taxValue).toFixed(4));
  }

  const afterTax = Number((afterDisc + taxAmount).toFixed(4));

  let vatAmount = 0;
  if (vatType === 'percentage') {
    const p = Math.max(0, Math.min(100, vatValue));
    vatAmount = Number(((afterTax * p) / 100).toFixed(4));
  } else if (vatType === 'fixed') {
    vatAmount = Number(Math.max(0, vatValue).toFixed(4));
  }

  const payableAmount = Number(Math.max(0, afterDisc + taxAmount + vatAmount).toFixed(4));
  return { payableAmount };
}

export interface ReturnLineTierState {
  returnQty: number;
  tradePrice: number;
  discountType: PurchaseReturnTier;
  discountValue: string;
  taxType: PurchaseReturnTier;
  taxValue: string;
  vatType: PurchaseReturnTier;
  vatValue: string;
}

export function linePayableFromTiers(l: ReturnLineTierState): number {
  if (l.returnQty <= 0) return 0;
  return computePurchaseReturnLineFinancials(
    l.returnQty,
    l.tradePrice,
    l.discountType,
    parseTierValue(l.discountType, l.discountValue),
    l.taxType,
    parseTierValue(l.taxType, l.taxValue),
    l.vatType,
    parseTierValue(l.vatType, l.vatValue)
  ).payableAmount;
}
