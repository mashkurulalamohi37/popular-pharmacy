/**
 * Global number safety utilities
 * This file provides a comprehensive safety layer for all number operations
 */

/**
 * Safely formats any value to fixed decimal places
 * This is the ultimate safe wrapper that handles ALL edge cases
 */
export function safeToFixed(value: any, decimals: number = 2): string {
  // Handle all falsy values
  if (value === null || value === undefined || value === '' || value === false) {
    return Number(0).toFixed(decimals);
  }
  
  // Handle arrays and objects
  if (typeof value === 'object' && !(value instanceof Date)) {
    return Number(0).toFixed(decimals);
  }
  
  // Convert to number
  const num = Number(value);
  
  // Handle NaN and Infinity
  if (isNaN(num) || !isFinite(num)) {
    return Number(0).toFixed(decimals);
  }
  
  return num.toFixed(decimals);
}

/**
 * Safely converts any value to a number
 */
export function toSafeNumber(value: any): number {
  if (value === null || value === undefined || value === '' || value === false) {
    return 0;
  }
  
  if (typeof value === 'object' && !(value instanceof Date)) {
    return 0;
  }
  
  const num = Number(value);
  return isNaN(num) || !isFinite(num) ? 0 : num;
}

/**
 * Wraps a calculation to ensure the result is safe for toFixed
 */
export function safeCalculate(calculation: () => any, fallback: number = 0): number {
  try {
    const result = calculation();
    return toSafeNumber(result);
  } catch {
    return fallback;
  }
}

// Export a helper that can be used in JSX
export const formatNumber = (value: any, decimals: number = 2): string => {
  return safeToFixed(value, decimals);
};

export const formatCurrency = (value: any, currency: string = '৳', decimals: number = 2): string => {
  return `${currency}${safeToFixed(value, decimals)}`;
};
