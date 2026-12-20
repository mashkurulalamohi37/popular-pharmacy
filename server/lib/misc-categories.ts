import { query } from '../config/database.js';

export interface MiscCategoryOption {
  id: string;
  name: string;
}

const DEFAULT_MISC_CATEGORIES: MiscCategoryOption[] = [
  { id: 'MISC', name: 'Miscellaneous' },
  { id: 'EQUIPMENT', name: 'Equipment' },
  { id: 'DEVICE', name: 'Device' },
  { id: 'INSTRUMENT', name: 'Instrument' },
  { id: 'SUPPLY', name: 'Supply' },
  { id: 'OTHER', name: 'Other' },
];

function formatCategoryLabel(code: string): string {
  const found = DEFAULT_MISC_CATEGORIES.find(
    (c) => c.id.toUpperCase() === code.toUpperCase()
  );
  if (found) return found.name;
  return code
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Default misc categories plus distinct codes used on tenant non-medicine items.
 */
export async function listMiscCategories(tenantId: string): Promise<MiscCategoryOption[]> {
  const result = await query(
    `SELECT DISTINCT UPPER(TRIM(category)) AS code
     FROM public.medicines
     WHERE tenant_id = $1
       AND category IS NOT NULL
       AND TRIM(category) <> ''
       AND UPPER(TRIM(category)) <> 'MEDICINE'
     ORDER BY code`,
    [tenantId]
  );

  const map = new Map<string, MiscCategoryOption>();
  for (const d of DEFAULT_MISC_CATEGORIES) {
    map.set(d.id.toUpperCase(), d);
  }
  for (const row of result.rows) {
    const code = String((row as { code: string }).code);
    if (!map.has(code)) {
      map.set(code, { id: code, name: formatCategoryLabel(code) });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}
