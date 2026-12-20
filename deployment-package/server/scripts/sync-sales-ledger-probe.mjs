/**
 * Probe: sync POS sales → account_transactions for default tenant.
 * Usage: node scripts/sync-sales-ledger-probe.mjs
 */
import pg from 'pg';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const pool = new pg.Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

async function main() {
  const tenant = await pool.query(
    `SELECT id, name FROM public.tenants ORDER BY created_at ASC LIMIT 1`
  );
  const tenantId = tenant.rows[0]?.id;
  if (!tenantId) {
    console.log('No tenant found');
    process.exit(1);
  }
  console.log('Tenant:', tenant.rows[0].name, tenantId);

  const sales = await pool.query(
    `SELECT COUNT(*)::int AS c FROM public.sales WHERE tenant_id = $1`,
    [tenantId]
  );
  const ledger = await pool.query(
    `SELECT COUNT(*)::int AS c FROM public.account_transactions
     WHERE tenant_id = $1 AND transaction_type = 'SALE_RECEIPT'`,
    [tenantId]
  );
  console.log('Sales:', sales.rows[0].c, 'SALE_RECEIPT ledger rows:', ledger.rows[0].c);

  const missing = await pool.query(
    `
    SELECT COUNT(*)::int AS c
    FROM public.sales s
    WHERE s.tenant_id = $1
      AND COALESCE(s.status, 'completed') = 'completed'
      AND NOT EXISTS (
        SELECT 1 FROM public.account_transactions at
        WHERE at.reference_id = s.id::text
          AND at.reference_type = 'sale'
          AND at.transaction_type = 'SALE_RECEIPT'
          AND (at.tenant_id = $1 OR at.tenant_id IS NULL)
      )
    `,
    [tenantId]
  );
  console.log('Sales missing ledger link:', missing.rows[0].c);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
