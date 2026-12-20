import type { PoolClient } from 'pg';
import pool, { query } from '../config/database.js';

/**
 * Set PostgreSQL session variables for Row-Level Security.
 * Must be called at the start of each request transaction.
 */
export async function setTenantDbContext(
  client: PoolClient,
  tenantId: string | null,
  options?: { bypassRls?: boolean }
): Promise<void> {
  if (options?.bypassRls) {
    await client.query(`SELECT set_config('app.bypass_rls', 'on', true)`);
    await client.query(`SELECT set_config('app.current_tenant', '', true)`);
    return;
  }
  await client.query(`SELECT set_config('app.bypass_rls', '', true)`);
  if (tenantId) {
    await client.query(`SELECT set_config('app.current_tenant', $1, true)`, [tenantId]);
  } else {
    await client.query(`SELECT set_config('app.current_tenant', '', true)`);
  }
}

export async function withTenantDbContext<T>(
  tenantId: string | null,
  fn: (client: PoolClient) => Promise<T>,
  options?: { bypassRls?: boolean }
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setTenantDbContext(client, tenantId, options);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Run a single query with tenant RLS context (pooled connection). */
export async function tenantQuery<T = unknown>(
  tenantId: string,
  text: string,
  params?: unknown[]
) {
  return withTenantDbContext(tenantId, async (client) => {
    const res = await client.query(text, params);
    return res;
  });
}
