import { query } from '../config/database.js';

function randomSuffix(length = 4): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function slugifySubdomain(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'company';
}

export async function generateUniqueCompanyCode(baseName: string): Promise<string> {
  const base = baseName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8) || 'PHARM';
  let code = `${base}-${randomSuffix(4)}`;
  for (let i = 0; i < 20; i++) {
    const existing = await query(
      `SELECT 1 FROM public.tenants WHERE upper(company_code) = upper($1) AND status <> 'deleted'`,
      [code]
    );
    if (existing.rows.length === 0) return code;
    code = `${base}-${randomSuffix(4)}`;
  }
  throw new Error('Could not generate unique company code');
}
