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

const tenantId = process.argv[2];

async function main() {
  let tid = tenantId;
  if (!tid) {
    const t = await pool.query('SELECT id, name FROM public.tenants ORDER BY created_at ASC LIMIT 1');
    tid = t.rows[0]?.id;
    console.log('Tenant:', t.rows[0]?.name, tid);
  }

  const sales = await pool.query(
    `SELECT invoice_number, created_at, grand_total, net_amount, amount_received, amount_due,
            payment_method, status
     FROM public.sales WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 10`,
    [tid]
  );
  console.log('\n=== Recent sales ===');
  for (const r of sales.rows) {
    const recv = Number(r.amount_received ?? 0);
    const due = Number(r.amount_due ?? 0);
    const gt = Number(r.grand_total ?? 0);
    const cash = recv > 0 ? recv : Math.max(0, gt - due);
    console.log({
      inv: r.invoice_number,
      created: r.created_at,
      gt,
      recv,
      due,
      impliedCash: cash,
      pm: r.payment_method,
    });
  }

  const ledger = await pool.query(
    `SELECT at.date, at.created_at, at.transaction_type, at.amount, at.tenant_id,
            LEFT(at.description, 50) AS desc
     FROM public.account_transactions at
     WHERE at.tenant_id = $1
        OR (at.tenant_id IS NULL AND at.reference_id IN (SELECT id::text FROM sales WHERE tenant_id = $1))
     ORDER BY at.created_at DESC LIMIT 15`,
    [tid]
  );
  console.log('\n=== Recent ledger ===');
  console.table(ledger.rows);

  const from = '2026-05-01';
  const to = '2026-05-21';
  const periodTx = await pool.query(
    `SELECT transaction_type, COUNT(*)::int n, SUM(amount)::numeric sum
     FROM account_transactions
     WHERE tenant_id = $1 AND date >= $2::date AND date < ($3::date + interval '1 day')
     GROUP BY transaction_type`,
    [tid, from, to]
  );
  console.log('\n=== Ledger in period May 1-21 ===', from, to);
  console.table(periodTx.rows);

  const periodSales = await pool.query(
    `SELECT COUNT(*)::int n,
            SUM(COALESCE(net_amount, grand_total,0))::numeric revenue,
            SUM(COALESCE(amount_received,0))::numeric received
     FROM sales WHERE tenant_id = $1
       AND created_at >= $2::date AND created_at < ($3::date + interval '1 day')`,
    [tid, from, to]
  );
  console.log('\n=== Sales in period ===');
  console.log(periodSales.rows[0]);

  const bal = await pool.query(
    `SELECT COALESCE(SUM(amount),0)::numeric b FROM account_transactions WHERE tenant_id = $1`,
    [tid]
  );
  console.log('\nAll-time ledger balance (tenant):', bal.rows[0].b);

  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
