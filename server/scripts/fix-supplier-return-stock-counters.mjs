/**
 * Repairs edi_itemstock_dtl counters after supplier-return approve bug
 * (recieve_return_qty was increased instead of issue_qty, inflating balance_qty).
 *
 * Run: node scripts/fix-supplier-return-stock-counters.mjs
 * Dry run: node scripts/fix-supplier-return-stock-counters.mjs --dry-run
 */
import pg from 'pg';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const dryRun = process.argv.includes('--dry-run');

const pool = new pg.Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '',
});

const RECALC_BALANCE = `
  UPDATE public.edi_itemstock_dtl
  SET balance_qty = GREATEST(0,
    opening_qty +
    recieve_qty -
    issue_qty +
    recieve_return_qty -
    issue_return_qty -
    damage_qty +
    write_on_qty -
    write_off_qty +
    transfer_in_qty -
    transfer_out_qty
  ),
  au_update_at = CURRENT_TIMESTAMP
  WHERE id = $1
`;

try {
  const affected = await pool.query(`
    SELECT sm.batch_id::text AS batch_id,
           SUM(ABS(sm.quantity::numeric))::numeric AS sr_units
    FROM public.stock_movements sm
    WHERE sm.movement_type::text = 'supplier_return'
      AND sm.quantity::numeric < 0
      AND sm.batch_id IS NOT NULL
    GROUP BY sm.batch_id
  `);

  console.log(`Found ${affected.rows.length} batch(es) with supplier_return movements`);
  const client = await pool.connect();
  try {
    if (!dryRun) await client.query('BEGIN');

    for (const row of affected.rows) {
      const batchId = row.batch_id;
      const srUnits = Number(row.sr_units) || 0;
      if (srUnits <= 0) continue;

      const before = await client.query(
        `SELECT batch_no, balance_qty, issue_qty, recieve_return_qty, recieve_qty
         FROM public.edi_itemstock_dtl WHERE id::text = $1`,
        [batchId]
      );
      if (before.rows.length === 0) continue;
      const b = before.rows[0];
      const shift = Math.min(Number(b.recieve_return_qty) || 0, srUnits);

      if (shift <= 0) {
        console.log(`  skip ${b.batch_no}: no recieve_return_qty to shift`);
        continue;
      }

      console.log(
        `  ${b.batch_no}: balance ${b.balance_qty} -> shift ${shift} from recieve_return_qty to issue_qty`
      );

      if (!dryRun) {
        await client.query(
          `UPDATE public.edi_itemstock_dtl
           SET issue_qty = issue_qty + $1,
               recieve_return_qty = GREATEST(0, recieve_return_qty - $1)
           WHERE id::text = $2`,
          [shift, batchId]
        );
        await client.query(RECALC_BALANCE, [batchId]);

        const stockPk = await client.query(
          `SELECT stock_pk_no FROM public.edi_itemstock_dtl WHERE id::text = $1`,
          [batchId]
        );
        if (stockPk.rows[0]?.stock_pk_no) {
          await client.query(
            `UPDATE public.edi_itemstock
             SET balance_qty = (
               SELECT COALESCE(SUM(balance_qty), 0)
               FROM public.edi_itemstock_dtl
               WHERE stock_pk_no = $1 AND status = 1
             ),
             au_update_at = CURRENT_TIMESTAMP
             WHERE stock_pk_no = $1`,
            [stockPk.rows[0].stock_pk_no]
          );
        }
      }

      const after = dryRun
        ? null
        : (
            await client.query(
              `SELECT balance_qty, issue_qty, recieve_return_qty FROM public.edi_itemstock_dtl WHERE id::text = $1`,
              [batchId]
            )
          ).rows[0];
      if (after) {
        console.log(
          `    => balance ${after.balance_qty}, issue_qty ${after.issue_qty}, recieve_return_qty ${after.recieve_return_qty}`
        );
      }
    }

    if (!dryRun) {
      await client.query('COMMIT');
      console.log('Repair committed.');
    } else {
      console.log('Dry run — no changes written.');
    }
  } catch (e) {
    if (!dryRun) await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
