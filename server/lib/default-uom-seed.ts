import { query } from '../config/database.js';

export interface DefaultUomSeed {
  name: string;
  abbreviation: string;
  description: string;
}

/** Standard pharmacy units — matches migration 038 defaults. */
export const DEFAULT_UOM_SEEDS: DefaultUomSeed[] = [
  { name: 'Pcs', abbreviation: 'Pcs', description: 'Pieces' },
  { name: 'Box', abbreviation: 'Box', description: 'Box' },
  { name: 'Bottle', abbreviation: 'Btl', description: 'Bottle' },
  { name: 'Strip', abbreviation: 'Stp', description: 'Strip' },
  { name: 'Vial', abbreviation: 'Vial', description: 'Vial' },
  { name: 'Amp', abbreviation: 'Amp', description: 'Ampoule' },
  { name: 'Tube', abbreviation: 'Tube', description: 'Tube' },
  { name: 'Sachet', abbreviation: 'Sch', description: 'Sachet' },
  { name: 'Pack', abbreviation: 'Pck', description: 'Pack' },
  { name: 'Nos', abbreviation: 'Nos', description: 'Numbers' },
  { name: 'Tablet', abbreviation: 'TAB', description: 'Tablet' },
  { name: 'Capsule', abbreviation: 'CAP', description: 'Capsule' },
  { name: 'Piece', abbreviation: 'PCS', description: 'Piece' },
  { name: 'Unit', abbreviation: 'UNT', description: 'Unit' },
  { name: 'Set', abbreviation: 'SET', description: 'Set' },
  { name: 'Pair', abbreviation: 'PR', description: 'Pair' },
  { name: 'Carton', abbreviation: 'CTN', description: 'Carton' },
  { name: 'Other', abbreviation: 'Oth', description: 'Other' },
];

export interface SeedDefaultUomsResult {
  inserted: number;
  skipped: number;
  total: number;
}

/**
 * Insert default UOM rows (global table). Uses ON CONFLICT DO NOTHING on unique name.
 */
export async function seedDefaultUoms(): Promise<SeedDefaultUomsResult> {
  let inserted = 0;
  for (const u of DEFAULT_UOM_SEEDS) {
    const result = await query(
      `INSERT INTO public.uom (name, abbreviation, description, is_active, status, created_at, updated_at)
       VALUES ($1, $2, $3, true, 1, now(), now())
       ON CONFLICT (name) DO NOTHING
       RETURNING id`,
      [u.name, u.abbreviation, u.description]
    );
    if (result.rows.length > 0) {
      inserted += 1;
    }
  }
  const totalRow = await query(
    `SELECT COUNT(*)::int AS c FROM public.uom WHERE status = 1`
  );
  const total = Number(totalRow.rows[0]?.c ?? 0);
  return {
    inserted,
    skipped: DEFAULT_UOM_SEEDS.length - inserted,
    total,
  };
}
