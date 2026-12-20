/**
 * Currency configuration for the application
 * All currency displays should use this constant
 */
export const CURRENCY_SYMBOL = '৳';

/**
 * Formats a number as currency with the default Taka symbol
 * @param value - The value to format
 * @param decimals - Number of decimal places (default: 2)
 * @returns Formatted currency string
 */
export function formatCurrency(value: number | string | null | undefined, decimals: number = 2): string {
  const safeValue = value === null || value === undefined || value === '' ? 0 : Number(value);
  if (isNaN(safeValue) || !isFinite(safeValue)) {
    return `${CURRENCY_SYMBOL}0.00`;
  }
  return `${CURRENCY_SYMBOL}${safeValue.toFixed(decimals)}`;
}

/**
 * Formats a number as currency with thousand separators
 * @param value - The value to format
 * @param decimals - Number of decimal places (default: 2)
 * @returns Formatted currency string with commas
 */
export function formatCurrencyWithCommas(value: number | string | null | undefined, decimals: number = 2): string {
  const safeValue = value === null || value === undefined || value === '' ? 0 : Number(value);
  if (isNaN(safeValue) || !isFinite(safeValue)) {
    return `${CURRENCY_SYMBOL}0.00`;
  }
  return `${CURRENCY_SYMBOL}${safeValue.toFixed(decimals).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}
