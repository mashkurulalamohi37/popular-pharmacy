// Re-runs the two SQL queries that were throwing
// "operator does not exist: character varying = uuid" to verify the fix.
import 'dotenv/config';
import pkg from 'pg';
const { Pool } = pkg;

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

async function run(name, sql, params = []) {
  process.stdout.write(`\n[${name}]\n`);
  try {
    const r = await pool.query(sql, params);
    console.log(`  OK — ${r.rowCount} rows`);
    if (r.rows.length > 0) {
      console.log('  sample:', JSON.stringify(r.rows[0]).slice(0, 220));
    }
  } catch (e) {
    console.log(`  FAIL — ${e.message}`);
  }
}

try {
  // 1) /api/accounts/customer-dues — exact query (with the new ::text cast)
  await run(
    'customer-dues',
    `
    SELECT
      c.id as customer_id,
      c.name as customer_name,
      c.phone as customer_phone,
      COALESCE(SUM(s.amount_due), 0) as total_due,
      COUNT(s.id) as invoice_count,
      MAX(s.created_at) as last_sale_date,
      (SELECT MAX(payment_date) FROM public.payments WHERE customer_id = c.id::text) as last_payment_date
    FROM customers c
    LEFT JOIN sales s ON c.id = s.customer_id AND s.amount_due > 0
    GROUP BY c.id, c.name, c.phone
    HAVING COALESCE(SUM(s.amount_due), 0) > 0
    ORDER BY total_due DESC
    `
  );

  // 2) /api/accounts/transactions — exact query (with the new ::text casts)
  await run(
    'accounts/transactions',
    `
    SELECT
      at.*,
      c.name as customer_name,
      c.phone as customer_phone,
      s.invoice_number,
      s.grand_total as sale_amount
    FROM account_transactions at
    LEFT JOIN customers c ON at.customer_id = c.id::text
    LEFT JOIN sales s ON at.reference_id = s.id::text AND at.reference_type = 'sale'
    WHERE 1=1
    ORDER BY at.date DESC, at.created_at DESC
    LIMIT 5 OFFSET 0
    `
  );

  // 3) POS-touching join (must stay OK — uuid = uuid). Same shape as POS uses.
  await run(
    'pos-sales-customer-join (sanity)',
    `
    SELECT s.id, s.customer_id, c.name
    FROM sales s
    LEFT JOIN customers c ON c.id = s.customer_id
    LIMIT 5
    `
  );
} finally {
  await pool.end();
}
