/**
 * Quick DB sanity checks for stock workflow changes (migration 062, GRN draft_lines, SRR).
 * Does not modify data. Run from server folder:
 *   npx tsx scripts/regression-stock-sanity.ts
 *
 * Full regression (purchase/supplier return approve + batch qty) should be run via API or UI:
 * 1. Create GRN as draft — batches should NOT increase until approve.
 * 2. Submit GRN, then approve — batches increase; stock_movements purchase_in rows appear.
 * 3. Approve purchase return with a line that has batch_id = public.batches.id — qty decreases.
 * 4. Create stock return receive — stock_movements with movement_type stock_return_receive, positive qty.
 */
import { query, getClient } from '../config/database.js';

async function main() {
  const draftCol = await query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'goods_receipt_notes' AND column_name = 'draft_lines'`
  );
  console.log(draftCol.rows.length ? '[OK] goods_receipt_notes.draft_lines exists' : '[!!] Run migration 062 — draft_lines missing');

  const srr = await query(
    `SELECT 1 FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = 'stock_return_receives'`
  );
  console.log(srr.rows.length ? '[OK] stock_return_receives table exists' : '[!!] stock_return_receives missing (migration 062)');

  try {
    const movTypes = await query(
      `SELECT COUNT(*)::int AS n FROM public.stock_movements WHERE movement_type::text = 'stock_return_receive'`
    );
    console.log(`[info] stock_return_receive movements in DB: ${movTypes.rows[0]?.n ?? 0}`);
  } catch {
    console.log('[info] could not count stock_return_receive movements (enum/column differs — OK on fresh TEXT schema)');
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const b = await client.query(
      `SELECT id, quantity::text FROM public.batches WHERE quantity >= 1 LIMIT 1`
    );
    if (b.rows[0]) {
      console.log(`[info] sample batch ${b.rows[0].id} qty=${b.rows[0].quantity} (use for manual return approve test)`);
    } else {
      console.log('[info] no batches with qty >= 1 — seed stock before return tests');
    }
    await client.query('ROLLBACK');
  } finally {
    client.release();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
