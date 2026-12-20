import type { PoolClient } from 'pg';
import { query } from '../config/database.js';

export type PrescriptionSource = 'manual' | 'ocr' | 'hospital_api' | 'pos';

export interface CreatePrescriptionItemInput {
  medicine_name: string;
  medicine_id?: string | null;
  dosage?: string | null;
  frequency?: string | null;
  duration?: string | null;
  prescribed_quantity: number;
  status_flags?: string[] | null;
}

export interface CreatePrescriptionInput {
  tenantId: string;
  userId: string | null;
  locationId: string;
  prescriptionNumber?: string | null;
  externalPrescriptionId?: string | null;
  source?: PrescriptionSource;
  integrationMetadata?: Record<string, unknown>;
  patientId?: string | null;
  patient?: { name: string; phone?: string | null; email?: string | null } | null;
  doctorName?: string | null;
  doctorPhone?: string | null;
  prescriptionDate?: string | null;
  ocrRawText?: string | null;
  imageUrl?: string | null;
  items: CreatePrescriptionItemInput[];
}

export class PrescriptionCreateError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'PrescriptionCreateError';
    this.statusCode = statusCode;
  }
}

export async function generatePrescriptionNumber(
  tenantId: string,
  client?: PoolClient
): Promise<string> {
  const run = client
    ? (text: string, params?: unknown[]) => client.query(text, params as [])
    : (text: string, params?: unknown[]) => query(text, params as []);

  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const countRes = await run(
    `SELECT COUNT(*)::int AS c FROM public.prescriptions
     WHERE tenant_id = $1 AND created_at::date = CURRENT_DATE`,
    [tenantId]
  );
  const seq = (Number(countRes.rows[0]?.c ?? 0) + 1).toString().padStart(4, '0');
  return `RX-${day}-${seq}`;
}

async function resolveMedicineId(
  client: PoolClient,
  tenantId: string,
  medicineName: string,
  explicitId?: string | null
): Promise<string | null> {
  if (explicitId) {
    const check = await client.query(
      `SELECT id FROM public.medicines WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [explicitId, tenantId]
    );
    if (check.rows.length === 0) {
      throw new PrescriptionCreateError(`Medicine not found: ${explicitId}`, 400);
    }
    return explicitId;
  }

  const trimmed = medicineName.trim();
  if (!trimmed) return null;

  const exact = await client.query(
    `SELECT id FROM public.medicines
     WHERE tenant_id = $1
       AND (LOWER(name) = LOWER($2) OR LOWER(COALESCE(generic_name, '')) = LOWER($2))
     LIMIT 1`,
    [tenantId, trimmed]
  );
  if (exact.rows[0]?.id) return String(exact.rows[0].id);

  const fuzzy = await client.query(
    `SELECT id FROM public.medicines
     WHERE tenant_id = $1
       AND (name ILIKE $2 OR generic_name ILIKE $2)
     ORDER BY LENGTH(name) ASC
     LIMIT 1`,
    [tenantId, `%${trimmed.slice(0, 80)}%`]
  );
  return fuzzy.rows[0]?.id ? String(fuzzy.rows[0].id) : null;
}

async function resolvePatientId(
  client: PoolClient,
  tenantId: string,
  patientId?: string | null,
  patient?: { name: string; phone?: string | null; email?: string | null } | null
): Promise<string | null> {
  if (patientId) {
    const check = await client.query(
      `SELECT id FROM public.patients WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [patientId, tenantId]
    );
    if (check.rows.length === 0) {
      throw new PrescriptionCreateError('Patient not found in this organization', 404);
    }
    return patientId;
  }

  if (!patient?.name?.trim()) return null;

  const phone = patient.phone?.trim() || null;
  if (phone) {
    const existing = await client.query(
      `SELECT id FROM public.patients WHERE tenant_id = $1 AND phone = $2 LIMIT 1`,
      [tenantId, phone]
    );
    if (existing.rows[0]?.id) return String(existing.rows[0].id);
  }

  const ins = await client.query(
    `INSERT INTO public.patients (name, phone, email, tenant_id)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [patient.name.trim(), phone, patient.email?.trim() || null, tenantId]
  );
  return String(ins.rows[0].id);
}

/**
 * Create prescription + line items in an open transaction.
 */
export async function createPrescriptionInTransaction(
  client: PoolClient,
  input: CreatePrescriptionInput
): Promise<{ id: string; prescription_number: string }> {
  const {
    tenantId,
    userId,
    locationId,
    items,
    source = 'manual',
    integrationMetadata = {},
  } = input;

  if (!items.length) {
    throw new PrescriptionCreateError('At least one prescription item is required');
  }

  const locCheck = await client.query(
    `SELECT id FROM public.locations WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
    [locationId, tenantId]
  );
  if (locCheck.rows.length === 0) {
    throw new PrescriptionCreateError('Invalid store for this organization', 403);
  }

  if (input.externalPrescriptionId) {
    const dup = await client.query(
      `SELECT id FROM public.prescriptions
       WHERE tenant_id = $1 AND external_prescription_id = $2 LIMIT 1`,
      [tenantId, input.externalPrescriptionId]
    );
    if (dup.rows.length > 0) {
      throw new PrescriptionCreateError(
        'External prescription ID already exists for this organization',
        409
      );
    }
  }

  const prescriptionNumber =
    input.prescriptionNumber?.trim() ||
    (await generatePrescriptionNumber(tenantId, client));

  const patientId = await resolvePatientId(
    client,
    tenantId,
    input.patientId,
    input.patient
  );

  const rxIns = await client.query(
    `INSERT INTO public.prescriptions (
       prescription_number, external_prescription_id, source, integration_metadata,
       patient_id, doctor_name, doctor_phone, prescription_date,
       image_url, ocr_raw_text, status, location_id, user_id, tenant_id
     ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8::date, $9, $10, 'pending', $11, $12, $13)
     RETURNING id, prescription_number`,
    [
      prescriptionNumber,
      input.externalPrescriptionId || null,
      source,
      JSON.stringify(integrationMetadata),
      patientId,
      input.doctorName || null,
      input.doctorPhone || null,
      input.prescriptionDate || null,
      input.imageUrl || null,
      input.ocrRawText || null,
      locationId,
      userId,
      tenantId,
    ]
  );

  const prescriptionId = String(rxIns.rows[0].id);

  for (const line of items) {
    const qty = Math.floor(Number(line.prescribed_quantity));
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new PrescriptionCreateError('Each item must have prescribed_quantity > 0');
    }

    const medicineId = await resolveMedicineId(
      client,
      tenantId,
      line.medicine_name,
      line.medicine_id
    );

    await client.query(
      `INSERT INTO public.prescription_items (
         prescription_id, medicine_id, medicine_name, dosage, frequency, duration,
         prescribed_quantity, delivered_quantity, status_flags
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8)`,
      [
        prescriptionId,
        medicineId,
        line.medicine_name.trim(),
        line.dosage || null,
        line.frequency || null,
        line.duration || null,
        qty,
        line.status_flags?.length ? line.status_flags : null,
      ]
    );
  }

  return {
    id: prescriptionId,
    prescription_number: String(rxIns.rows[0].prescription_number),
  };
}
