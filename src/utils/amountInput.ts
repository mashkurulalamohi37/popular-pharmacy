/**
 * Format a monetary value for amount input fields: integers without decimals,
 * fractional values with exactly two decimal places (e.g. 20, 20.50).
 */
export function formatAmountForInput(value: number | string | undefined | null): string {
  const n = typeof value === 'string' ? parseFloat(value.replace(/,/g, '')) : Number(value);
  if (!Number.isFinite(n)) return '';
  const rounded = Math.round(n * 100) / 100;
  if (Math.abs(rounded - Math.round(rounded)) < 1e-9) {
    return String(Math.round(rounded));
  }
  return rounded.toFixed(2);
}
