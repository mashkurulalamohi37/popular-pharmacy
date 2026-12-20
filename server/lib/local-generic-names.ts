import { query } from '../config/database.js';

export interface LocalGenericNameItem {
  generic_name_id: number;
  generic_name: string;
  therapeutic_class?: string;
  status: number;
  status_label: string;
}

export interface LocalGenericNamesResponse {
  items: LocalGenericNameItem[];
  total: number;
  skip: number;
  limit: number;
  source: 'local';
}

/**
 * Distinct generic names already used on tenant medicines (fallback when external API unavailable).
 */
export async function fetchLocalGenericNames(
  tenantId: string,
  options: { search?: string; limit?: number; skip?: number } = {}
): Promise<LocalGenericNamesResponse> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
  const skip = Math.max(options.skip ?? 0, 0);
  const search = options.search?.trim();

  const params: unknown[] = [tenantId];
  let searchClause = '';
  if (search) {
    params.push(`%${search}%`);
    searchClause = `AND gn ILIKE $${params.length}`;
  }

  const countResult = await query(
    `SELECT COUNT(*)::int AS c FROM (
       SELECT DISTINCT TRIM(m.generic_name) AS gn
       FROM public.medicines m
       WHERE m.tenant_id = $1
         AND m.generic_name IS NOT NULL
         AND TRIM(m.generic_name) <> ''
         ${searchClause}
     ) sub`,
    params
  );
  const total = Number(countResult.rows[0]?.c ?? 0);

  params.push(limit, skip);
  const listResult = await query(
    `SELECT gn FROM (
       SELECT DISTINCT TRIM(m.generic_name) AS gn
       FROM public.medicines m
       WHERE m.tenant_id = $1
         AND m.generic_name IS NOT NULL
         AND TRIM(m.generic_name) <> ''
         ${searchClause}
     ) sub
     ORDER BY gn ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  const items: LocalGenericNameItem[] = listResult.rows.map((row, idx) => ({
    generic_name_id: skip + idx + 1,
    generic_name: String((row as { gn: string }).gn),
    status: 1,
    status_label: 'Active',
  }));

  return { items, total, skip, limit, source: 'local' };
}
