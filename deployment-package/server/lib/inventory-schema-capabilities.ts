import { query } from '../config/database.js';

/**
 * Cached introspection so inventory APIs work against older DBs that have not
 * run migrations 048 (racks), 082 (product classification), or 084 (trade_price rename).
 */
export interface InventorySchemaCapabilities {
  hasRacksTable: boolean;
  hasProductClassesTable: boolean;
  batchesPriceExpr: string;
  medicinesTradeExpr: string;
  medicinesManufacturerIdExpr: string;
  medicinesRackFragment: string;
  medicinesRackJoin: string;
  medicinesClassificationFragment: string;
  medicinesClassificationJoins: string;
}

let cache: InventorySchemaCapabilities | null = null;

/** For tests or after applying migrations without restart. */
export function clearInventorySchemaCapabilitiesCache(): void {
  cache = null;
}

export async function getInventorySchemaCapabilities(): Promise<InventorySchemaCapabilities> {
  if (cache) return cache;

  /** Prefer pg_catalog over information_schema — some DBs report stale/wrong columns on views. */
  const r = await query(
    `SELECT
       EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'racks'
       ) AS has_racks_table,
       EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'product_classes'
       ) AS has_product_classes_table,
       EXISTS (
         SELECT 1 FROM pg_catalog.pg_attribute a
         JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relname = 'batches'
           AND a.attname = 'trade_price' AND a.attnum > 0 AND NOT a.attisdropped
       ) AS batches_has_trade_price,
       EXISTS (
         SELECT 1 FROM pg_catalog.pg_attribute a
         JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relname = 'batches'
           AND a.attname = 'cost_price' AND a.attnum > 0 AND NOT a.attisdropped
       ) AS batches_has_cost_price,
       EXISTS (
         SELECT 1 FROM pg_catalog.pg_attribute a
         JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relname = 'batches'
           AND a.attname = 'item_rate' AND a.attnum > 0 AND NOT a.attisdropped
       ) AS batches_has_item_rate,
       EXISTS (
         SELECT 1 FROM pg_catalog.pg_attribute a
         JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relname = 'medicines'
           AND a.attname = 'trade_price' AND a.attnum > 0 AND NOT a.attisdropped
       ) AS medicines_has_trade_price,
       EXISTS (
         SELECT 1 FROM pg_catalog.pg_attribute a
         JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relname = 'medicines'
           AND a.attname = 'cost_price' AND a.attnum > 0 AND NOT a.attisdropped
       ) AS medicines_has_cost_price,
       EXISTS (
         SELECT 1 FROM pg_catalog.pg_attribute a
         JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relname = 'medicines'
           AND a.attname = 'rack_id' AND a.attnum > 0 AND NOT a.attisdropped
       ) AS medicines_has_rack_id,
       EXISTS (
         SELECT 1 FROM pg_catalog.pg_attribute a
         JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relname = 'medicines'
           AND a.attname = 'rack_name' AND a.attnum > 0 AND NOT a.attisdropped
       ) AS medicines_has_rack_name,
       EXISTS (
         SELECT 1 FROM pg_catalog.pg_attribute a
         JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relname = 'medicines'
           AND a.attname = 'product_class_id' AND a.attnum > 0 AND NOT a.attisdropped
       ) AS medicines_has_product_class_id,
       EXISTS (
         SELECT 1 FROM pg_catalog.pg_attribute a
         JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relname = 'medicines'
           AND a.attname = 'manufacturer_id' AND a.attnum > 0 AND NOT a.attisdropped
       ) AS medicines_has_manufacturer_id`
  );

  const row = r.rows[0] as Record<string, boolean>;

  const hasRacksTable = Boolean(row.has_racks_table);
  const hasProductClassesTable = Boolean(row.has_product_classes_table);

  let batchesPriceExpr = 'NULL::double precision';
  if (row.batches_has_trade_price) {
    batchesPriceExpr = 'b.trade_price::double precision';
  } else if (row.batches_has_cost_price) {
    batchesPriceExpr = 'b.cost_price::double precision';
  } else if (row.batches_has_item_rate) {
    batchesPriceExpr = 'b.item_rate::double precision';
  }

  let medicinesTradeExpr = 'NULL::numeric';
  if (row.medicines_has_trade_price) {
    medicinesTradeExpr = 'm.trade_price';
  } else if (row.medicines_has_cost_price) {
    medicinesTradeExpr = 'm.cost_price';
  }

  const medicinesManufacturerIdExpr = row.medicines_has_manufacturer_id
    ? 'm.manufacturer_id'
    : 'NULL::uuid AS manufacturer_id';

  const rackId = row.medicines_has_rack_id ? 'm.rack_id' : 'NULL::uuid';
  const rackName = row.medicines_has_rack_name ? 'm.rack_name' : 'NULL::text';
  const rackLabel =
    hasRacksTable && row.medicines_has_rack_id
      ? 'COALESCE(r.name, m.rack_name) AS rack_label'
      : row.medicines_has_rack_name
        ? 'm.rack_name AS rack_label'
        : 'NULL::text AS rack_label';

  const medicinesRackFragment = `
        ${rackId} AS rack_id,
        ${rackName} AS rack_name,
        ${rackLabel}`;

  const medicinesRackJoin =
    hasRacksTable && row.medicines_has_rack_id
      ? 'LEFT JOIN public.racks r ON r.id = m.rack_id'
      : '';

  const canClassify = hasProductClassesTable && row.medicines_has_product_class_id;
  const medicinesClassificationFragment = canClassify
    ? `
        m.product_class_id,
        m.product_family_id,
        m.product_segment_id,
        pc.code AS product_class_code,
        pc.name AS product_class_name,
        pf.code AS product_family_code,
        pf.name AS product_family_name,
        ps.code AS product_segment_code,
        ps.name AS product_segment_name`
    : `
        ${row.medicines_has_product_class_id ? 'm.product_class_id' : 'NULL::uuid'} AS product_class_id,
        ${row.medicines_has_product_class_id ? 'm.product_family_id' : 'NULL::uuid'} AS product_family_id,
        ${row.medicines_has_product_class_id ? 'm.product_segment_id' : 'NULL::uuid'} AS product_segment_id,
        NULL::varchar AS product_class_code,
        NULL::varchar AS product_class_name,
        NULL::varchar AS product_family_code,
        NULL::varchar AS product_family_name,
        NULL::varchar AS product_segment_code,
        NULL::varchar AS product_segment_name`;

  const medicinesClassificationJoins = canClassify
    ? `
      LEFT JOIN public.product_classes pc ON pc.id = m.product_class_id
      LEFT JOIN public.product_families pf ON pf.id = m.product_family_id
      LEFT JOIN public.product_segments ps ON ps.id = m.product_segment_id`
    : '';

  cache = {
    hasRacksTable,
    hasProductClassesTable,
    batchesPriceExpr,
    medicinesTradeExpr,
    medicinesManufacturerIdExpr,
    medicinesRackFragment,
    medicinesRackJoin,
    medicinesClassificationFragment,
    medicinesClassificationJoins,
  };

  if (!row.batches_has_trade_price || !hasRacksTable || !hasProductClassesTable) {
    console.warn(
      '[inventory-schema] Compatibility mode: older schema detected. Apply migrations 048, 082, 084+ for full features.'
    );
  }

  return cache;
}
