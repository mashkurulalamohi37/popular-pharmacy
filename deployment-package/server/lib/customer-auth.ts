import type { PoolClient } from 'pg';
import { query } from '../config/database.js';

/** Resolve pharmacy customer id for a logged-in auth user. */
export async function getCustomerIdForUser(
  userId: string,
  client?: PoolClient
): Promise<string | null> {
  const run = client ? client.query.bind(client) : query;
  try {
    const result = await run(
      `SELECT id FROM public.customers WHERE user_id = $1::uuid LIMIT 1`,
      [userId]
    );
    return result.rows[0]?.id ? String(result.rows[0].id) : null;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('does not exist')) {
      return null;
    }
    throw error;
  }
}

/** Normalize phone for lookup (digits only, keep leading + if present). */
export function normalizePhone(phone: string): string {
  const trimmed = String(phone || '').trim();
  if (!trimmed) return '';
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  return hasPlus ? `+${digits}` : digits;
}
