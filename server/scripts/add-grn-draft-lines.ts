/**
 * Adds goods_receipt_notes.draft_lines when the GRN table exists.
 * SQL cannot be pasted into PowerShell — run this instead (uses .env DB_* vars):
 *
 *   npx tsx scripts/add-grn-draft-lines.ts
 *
 * Or use psql (one line):
 *   psql -h HOST -U USER -d DBNAME -c "ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS draft_lines JSONB;"
 */
import dotenv from 'dotenv';
dotenv.config();

import pool from '../config/database.js';

async function main() {
  await pool.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'goods_receipt_notes'
      ) THEN
        EXECUTE 'ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS draft_lines JSONB';
        EXECUTE $c$
          COMMENT ON COLUMN public.goods_receipt_notes.draft_lines IS
            'POST /stock/grn items[] JSON until approved; cleared after stock is posted.'
        $c$;
      END IF;
    END $$;
  `);

  const tbl = await pool.query(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = 'goods_receipt_notes'
     ) AS ok`
  );
  const col = await pool.query(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'goods_receipt_notes' AND column_name = 'draft_lines'
     ) AS ok`
  );

  if (!tbl.rows[0]?.ok) {
    console.log(
      'goods_receipt_notes is still missing. On Windows without psql, run:\n' +
        '  npm run setup:grn\n' +
        '(or: node run-migration.js 065_goods_receipt_notes_plain_postgres.sql)\n' +
        'If supplier/location FKs were skipped, run: npm run repair:grn-fks\n' +
        'Then run this script again (or re-run migration 062 for a full sync).'
    );
  } else if (col.rows[0]?.ok) {
    console.log('OK: public.goods_receipt_notes.draft_lines is present.');
  } else {
    console.log('Unexpected: table exists but draft_lines column missing — check DB permissions and errors above.');
  }

  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
