import pg from 'pg';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });
const pool = new pg.Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

const meds = await pool.query(
  `SELECT id, name, barcode, item_code, approved, is_active
   FROM medicines WHERE name ILIKE '%napa%' ORDER BY name, created_at`
);
console.log('medicines named Napa:');
console.table(meds.rows);

const batches = await pool.query(
  `SELECT eisd.batch_no, eisd.balance_qty, m.id, m.name, m.approved
   FROM edi_itemstock_dtl eisd
   JOIN medicines m ON m.id = eisd.medicine_id
   WHERE m.name ILIKE '%napa%' AND eisd.balance_qty > 0
   ORDER BY m.name, eisd.batch_no`
);
console.log('batches with stock:');
console.table(batches.rows);
await pool.end();
