/**
 * Global safety wrapper for number operations
 * 
 * IMPORTANT: This file must be imported early in the application lifecycle
 * (e.g., in main.tsx) to ensure utilities are available.
 */

/**
 * Safely calls toFixed on any value, handling all edge cases
 * This is a drop-in replacement for .toFixed() that never fails
 * 
 * Usage: safeToFixed(value) instead of value.toFixed()
 */
export function safeToFixed(value: any, decimals: number = 2): string {
  // Handle null, undefined, empty string
  if (value === null || value === undefined || value === '') {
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
 * Safely formats a number as currency
 */
export function safeCurrency(value: any, currency: string = '৳', decimals: number = 2): string {
  return `${currency}${safeToFixed(value, decimals)}`;
}

console.log('✅ Safe number utilities loaded');
