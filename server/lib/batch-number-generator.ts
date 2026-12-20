import { query } from '../config/database.js';

/**
 * Generate batch number in format: B########MMYY
 * B + 8-digit sequence + 4-digit expiry (MMYY)
 * Example: B000000011225 (B + 00000001 + 1225 for December 2025)
 */
export async function generateBatchNumber(expiryDate: string): Promise<string> {
  try {
    // Parse expiry date
    const dateObj = new Date(expiryDate + 'T00:00:00');
    if (isNaN(dateObj.getTime())) {
      throw new Error('Invalid expiry date');
    }

    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    const year = String(dateObj.getFullYear()).slice(-2);
    const expirySuffix = `${month}${year}`;

    // Pattern to match existing batch numbers: B########MMYY
    const batchPattern = /^B(\d{8})(\d{4})$/;

    // Get all existing batch numbers from edi_itemstock_dtl
    // PostgreSQL uses [0-9] instead of \d in regex
    const result = await query(
      `SELECT DISTINCT batch_no 
       FROM public.edi_itemstock_dtl 
       WHERE batch_no ~ '^B[0-9]{8}[0-9]{4}$'`
    );

    const allBatchSequences = result.rows
      .map((row) => row.batch_no)
      .filter((bn) => bn && typeof bn === 'string' && batchPattern.test(bn))
      .map((bn) => {
        const match = bn.match(batchPattern);
        return match ? parseInt(match[1], 10) : 0;
      });

    // Get the highest 8-digit sequence number globally
    const maxSequence = allBatchSequences.length > 0 ? Math.max(...allBatchSequences) : 0;
    const nextSequence = maxSequence + 1;

    // Generate batch number: B + 8-digit sequence + 4-digit expiry (MMYY)
    const sequenceStr = String(nextSequence).padStart(8, '0');
    const newBatchNumber = `B${sequenceStr}${expirySuffix}`;

    return newBatchNumber;
  } catch (error) {
    console.error('Error generating batch number:', error);
    // Fallback: generate with sequence 00000001
    try {
      const dateObj = new Date(expiryDate + 'T00:00:00');
      const month = String(dateObj.getMonth() + 1).padStart(2, '0');
      const year = String(dateObj.getFullYear()).slice(-2);
      return `B00000001${month}${year}`;
    } catch (fallbackError) {
      // If date parsing fails, use current date
      const now = new Date();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const year = String(now.getFullYear()).slice(-2);
      return `B00000001${month}${year}`;
    }
  }
}

