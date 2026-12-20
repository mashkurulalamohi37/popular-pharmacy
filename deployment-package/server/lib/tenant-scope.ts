import type { Request } from 'express';
import { query } from '../config/database.js';

export function getReqTenantId(req: Request): string {
  const id = req.tenantId;
  if (!id) {
    throw new Error('TENANT_REQUIRED');
  }
  return id;
}

/** Append `AND alias.tenant_id = $n` and push tenantId to params. Returns new param index. */
export function pushTenantFilter(
  conditions: string[],
  params: unknown[],
  tenantId: string,
  alias = 't'
): number {
  params.push(tenantId);
  conditions.push(`${alias}.tenant_id = $${params.length}`);
  return params.length + 1;
}

export function sqlTenantAnd(alias: string, paramIndex: number): string {
  return ` AND ${alias}.tenant_id = $${paramIndex}`;
}

export async function assertRowInTenant(
  table: string,
  id: string,
  tenantId: string,
  idColumn = 'id'
): Promise<boolean> {
  const safeTable = table.replace(/[^a-z_]/gi, '');
  const result = await query(
    `SELECT 1 FROM public.${safeTable} WHERE ${idColumn} = $1 AND tenant_id = $2 LIMIT 1`,
    [id, tenantId]
  );
  return result.rows.length > 0;
}

export async function assertLocationInTenant(
  locationId: string,
  tenantId: string
): Promise<boolean> {
  const result = await query(
    `SELECT 1 FROM public.locations WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [locationId, tenantId]
  );
  return result.rows.length > 0;
}

export async function assertSupplierInTenant(
  supplierId: string,
  tenantId: string
): Promise<boolean> {
  const result = await query(
    `SELECT 1 FROM public.suppliers WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [supplierId, tenantId]
  );
  return result.rows.length > 0;
}

export async function assertMedicineInTenant(
  medicineId: string,
  tenantId: string
): Promise<boolean> {
  const result = await query(
    `SELECT 1 FROM public.medicines WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [medicineId, tenantId]
  );
  return result.rows.length > 0;
}

export async function assertCustomerInTenant(
  customerId: string,
  tenantId: string
): Promise<boolean> {
  const result = await query(
    `SELECT 1 FROM public.customers WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [customerId, tenantId]
  );
  return result.rows.length > 0;
}

export async function assertPatientInTenant(
  patientId: string,
  tenantId: string
): Promise<boolean> {
  const result = await query(
    `SELECT 1 FROM public.patients WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [patientId, tenantId]
  );
  return result.rows.length > 0;
}

export async function assertPrescriptionInTenant(
  prescriptionId: string,
  tenantId: string
): Promise<boolean> {
  const result = await query(
    `SELECT 1 FROM public.prescriptions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [prescriptionId, tenantId]
  );
  return result.rows.length > 0;
}
