import { query } from '../config/database.js';

export const patientJsonSelect = `
  json_build_object(
    'id', pt.id,
    'name', pt.name,
    'phone', pt.phone,
    'allergies', COALESCE(pt.allergies, '{}'),
    'medical_conditions', COALESCE(pt.medical_conditions, '{}')
  )`;

export const prescriptionDetailSql = `
  SELECT p.*,
    ${patientJsonSelect} AS patient,
    json_build_object('id', l.id, 'name', l.name) AS location,
    COALESCE(
      json_agg(
        json_build_object(
          'id', pi.id,
          'medicine_id', pi.medicine_id,
          'medicine_name', pi.medicine_name,
          'dosage', pi.dosage,
          'frequency', pi.frequency,
          'duration', pi.duration,
          'prescribed_quantity', pi.prescribed_quantity,
          'delivered_quantity', pi.delivered_quantity,
          'pending_quantity', pi.pending_quantity,
          'status_flags', pi.status_flags
        )
      ) FILTER (WHERE pi.id IS NOT NULL),
      '[]'::json
    ) AS items
  FROM public.prescriptions p
  LEFT JOIN public.patients pt ON p.patient_id = pt.id AND pt.tenant_id = p.tenant_id
  LEFT JOIN public.locations l ON p.location_id = l.id AND l.tenant_id = p.tenant_id
  LEFT JOIN public.prescription_items pi ON p.id = pi.prescription_id`;

export async function fetchPrescriptionDetail(
  prescriptionId: string,
  tenantId: string
): Promise<Record<string, unknown> | null> {
  const result = await query(
    `${prescriptionDetailSql}
     WHERE p.id = $1 AND p.tenant_id = $2
     GROUP BY p.id, pt.id, l.id`,
    [prescriptionId, tenantId]
  );
  return (result.rows[0] as Record<string, unknown>) || null;
}
