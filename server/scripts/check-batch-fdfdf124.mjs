import pg from 'pg';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const pool = new pg.Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '',
});

const batchNo = process.argv[2] || 'fdfdf124';

try {
  const batch = await pool.query(
    `SELECT eisd.id, eisd.batch_no, eisd.expiry_date, eisd.balance_qty, eisd.issue_qty,
            eisd.recieve_qty, eisd.recieve_return_qty, eisd.trade_price, eisd.mrp,
            m.name AS medicine_name, m.barcode
     FROM public.edi_itemstock_dtl eisd
     LEFT JOIN public.medicines m ON m.id = eisd.medicine_id
     WHERE eisd.batch_no ILIKE $1
     ORDER BY eisd.updated_at DESC NULLS LAST
     LIMIT 5`,
    [`%${batchNo}%`]
  );
  console.log('--- edi_itemstock_dtl (source of inventory qty) ---');
  console.table(batch.rows);

  const view = await pool.query(
    `SELECT b.id, b.batch_number, b.expiry_date, b.quantity, b.trade_price, b.mrp,
            m.name
     FROM public.batches b
     JOIN public.medicines m ON m.id = b.medicine_id
     WHERE b.batch_number ILIKE $1
     LIMIT 5`,
    [`%${batchNo}%`]
  );
  console.log('--- public.batches view (what Inventory UI reads) ---');
  console.table(view.rows);

  const moves = await pool.query(
    `SELECT sm.movement_type, sm.quantity, sm.reference_number, sm.created_at
     FROM public.stock_movements sm
     WHERE sm.batch_id::text IN (SELECT id::text FROM public.edi_itemstock_dtl WHERE batch_no ILIKE $1)
        OR sm.reference_number ILIKE '%SR%'
     ORDER BY sm.created_at DESC
     LIMIT 15`,
    [`%${batchNo}%`]
  );
  console.log('--- recent stock_movements for this batch ---');
  console.table(moves.rows);

  const sr = await pool.query(
    `SELECT sro.return_number, sro.status, sri.quantity, sri.batch_number, sro.approved_at
     FROM supplier_return_orders sro
     JOIN supplier_return_items sri ON sri.supplier_return_order_id = sro.id
     WHERE sri.batch_number ILIKE $1 OR sri.batch_id::text IN (
       SELECT id::text FROM public.edi_itemstock_dtl WHERE batch_no ILIKE $1
     )
     ORDER BY sro.created_at DESC
     LIMIT 10`,
    [`%${batchNo}%`]
  );
  console.log('--- supplier returns for this batch ---');
  console.table(sr.rows);

  if (batch.rows[0]) {
    const c = batch.rows[0];
    const formula =
      Number(c.opening_qty || 0) +
      Number(c.recieve_qty || 0) -
      Number(c.issue_qty || 0) +
      Number(c.recieve_return_qty || 0) -
      Number(c.issue_return_qty || 0);
    const approvedSr = sr.rows.filter((r) => r.status === 'approved').length;
    const srQty = sr.rows
      .filter((r) => r.status === 'approved')
      .reduce((s, r) => s + Number(r.quantity || 0), 0);
    console.log('--- analysis ---');
    console.log({
      ui_quantity: Number(c.balance_qty),
      formula_from_counters: formula,
      grn_received: Number(c.recieve_qty),
      wrong_recieve_return_qty: Number(c.recieve_return_qty),
      approved_supplier_return_units: srQty,
      expected_after_fix: Number(c.recieve_qty) - srQty,
      note:
        'Bug added to recieve_return_qty on approve (inflates stock). Should use issue_qty instead.',
    });
  }
} finally {
  await pool.end();
}
