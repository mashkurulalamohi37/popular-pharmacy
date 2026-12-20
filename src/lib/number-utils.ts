/**
 * Safe number formatting utilities to prevent toFixed errors
 */

/**
 * Safely formats a number to fixed decimal places
 * @param value - The value to format (can be number, string, null, or undefined)
 * @param decimals - Number of decimal places (default: 2)
 * @returns Formatted string
 */
export function safeToFixed(value: number | string | null | undefined, decimals: number = 2): string {
  // Handle all edge cases: undefined, null, NaN, Infinity, empty string
  if (value === null || value === undefined || value === '') {
    return Number(0).toFixed(decimals);
  }
  
  const num = Number(value);
  
  // Check for NaN or Infinity
  if (isNaN(num) || !isFinite(num)) {
    return Number(0).toFixed(decimals);
  }
  
  return num.toFixed(decimals);
}

/**
 * Safely converts any value to a number, defaulting to 0 if invalid
 * Use this before calling .toFixed() on calculated values
 */
export function safeNumber(value: any): number {
  if (value === null || value === undefined || value === '') {
    return 0;
  }
  const num = Number(value);
  return isNaN(num) || !isFinite(num) ? 0 : num;
}

/**
 * Safely formats a number as currency
 * @param value - The value to format
 * @param currency - Currency symbol (default: '৳')
 * @param decimals - Number of decimal places (default: 2)
 * @returns Formatted currency string
 */
export function safeCurrency(value: number | string | null | undefined, currency: string = '৳', decimals: number = 2): string {
  return `${currency}${safeToFixed(value, decimals)}`;
}

/**
 * Safely formats a number with thousand separators
 * @param value - The value to format
 * @param decimals - Number of decimal places (default: 2)
 * @returns Formatted string with commas
 */
export function safeFormatNumber(value: number | string | null | undefined, decimals: number = 2): string {
  const formatted = safeToFixed(value, decimals);
  return formatted.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
