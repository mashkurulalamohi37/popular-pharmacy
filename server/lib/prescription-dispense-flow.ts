import type { PoolClient } from 'pg';
import { getBatchById, updateBatchQuantity } from './edi-batch-operations.js';

export interface DispenseLineInput {
  prescription_item_id: string;
  batch_id: string;
  quantity: number;
}

export interface DispensePrescriptionResult {
  id: string;
  status: string;
  items: Array<{
    id: string;
    prescribed_quantity: number;
    delivered_quantity: number;
    pending_quantity: number;
  }>;
}

export class DispenseError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'DispenseError';
    this.statusCode = statusCode;
  }
}

/**
 * Apply dispense lines inside an open transaction (caller commits).
 */
export async function dispensePrescriptionInTransaction(
  client: PoolClient,
  params: {
    prescriptionId: string;
    tenantId: string;
    userId: string | null;
    lines: DispenseLineInput[];
    /** When true (POS sale already issued stock), only update Rx fulfillment tables. */
    skipStock?: boolean;
  }
): Promise<DispensePrescriptionResult> {
  const { prescriptionId, tenantId, userId, lines, skipStock = false } = params;

  if (!lines.length) {
    throw new DispenseError('No dispense lines provided');
  }

  const rxRes = await client.query(
    `SELECT id, prescription_number, location_id, status, tenant_id
     FROM public.prescriptions
     WHERE id = $1 AND tenant_id = $2
     FOR UPDATE`,
    [prescriptionId, tenantId]
  );
  if (rxRes.rows.length === 0) {
    throw new DispenseError('Prescription not found', 404);
  }
  const rx = rxRes.rows[0] as {
    id: string;
    prescription_number: string | null;
    location_id: string | null;
    status: string;
  };

  if (rx.status === 'cancelled') {
    throw new DispenseError('Cannot dispense a cancelled prescription');
  }
  if (rx.status === 'dispensed') {
    throw new DispenseError('Prescription is already fully dispensed');
  }

  const itemsRes = await client.query(
    `SELECT id, medicine_id, medicine_name, prescribed_quantity, delivered_quantity, pending_quantity
     FROM public.prescription_items
     WHERE prescription_id = $1`,
    [prescriptionId]
  );
  const itemsById = new Map(
    itemsRes.rows.map((row) => [String(row.id), row as Record<string, unknown>])
  );

  const numericUserId = 1;
  const dispensingTable = await client.query(
    `SELECT to_regclass('public.dispensing_records')::text AS reg`
  );
  const hasDispensingTable = Boolean(dispensingTable.rows[0]?.reg);

  for (const line of lines) {
    const qty = Math.floor(Number(line.quantity));
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new DispenseError('Each line quantity must be a positive integer');
    }

    const item = itemsById.get(line.prescription_item_id);
    if (!item) {
      throw new DispenseError(`Invalid prescription item: ${line.prescription_item_id}`);
    }

    const pending = Number(item.pending_quantity ?? 0);
    if (qty > pending) {
      throw new DispenseError(
        `Quantity ${qty} exceeds pending (${pending}) for ${item.medicine_name}`
      );
    }

    const batch = skipStock ? null : await getBatchById(line.batch_id);
    if (!skipStock) {
      if (!batch) {
        throw new DispenseError(`Batch not found: ${line.batch_id}`);
      }
      if (Number(batch.quantity) < qty) {
        throw new DispenseError(`Insufficient stock for ${item.medicine_name}`);
      }
    }

    if (!skipStock) {
      const itemMedicineId = item.medicine_id ? String(item.medicine_id) : null;
      const batchMedicineId = batch!.medicine_id ? String(batch!.medicine_id) : null;
      if (itemMedicineId && batchMedicineId && itemMedicineId !== batchMedicineId) {
        throw new DispenseError(`Selected batch does not match ${item.medicine_name}`);
      }

      const medicineIdForTenant = batchMedicineId || itemMedicineId;
      if (medicineIdForTenant) {
        const medRes = await client.query(
          `SELECT 1 FROM public.medicines WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
          [medicineIdForTenant, tenantId]
        );
        if (medRes.rows.length === 0) {
          throw new DispenseError('Medicine not found in this organization', 403);
        }
      }

      if (
        rx.location_id &&
        batch!.location_id &&
        String(rx.location_id) !== String(batch!.location_id)
      ) {
        throw new DispenseError('Batch belongs to a different store than this prescription');
      }

      await updateBatchQuantity(line.batch_id, qty, 'dispense_out', numericUserId, client);

      const locationId = batch!.location_id || rx.location_id;
      await client.query(
        `INSERT INTO public.stock_movements (
           batch_id, location_id, movement_type, quantity, reference_number, notes, user_id
         ) VALUES ($1, $2, 'dispense_out', $3, $4, $5, $6)`,
        [
          line.batch_id,
          locationId,
          -qty,
          rx.prescription_number,
          `Dispense Rx ${rx.prescription_number || prescriptionId} — ${item.medicine_name}`,
          userId,
        ]
      );
    }

    if (hasDispensingTable) {
      await client.query(
        `INSERT INTO public.dispensing_records (
           prescription_item_id, batch_id, quantity, user_id
         ) VALUES ($1, $2, $3, $4)`,
        [line.prescription_item_id, line.batch_id, qty, userId]
      );
    }

    await client.query(
      `UPDATE public.prescription_items
       SET delivered_quantity = COALESCE(delivered_quantity, 0) + $1,
           updated_at = NOW()
       WHERE id = $2`,
      [qty, line.prescription_item_id]
    );

    const newDelivered = Number(item.delivered_quantity ?? 0) + qty;
    item.delivered_quantity = newDelivered;
    item.pending_quantity = Number(item.prescribed_quantity) - newDelivered;
  }

  const updatedItems = await client.query(
    `SELECT id, prescribed_quantity, delivered_quantity, pending_quantity
     FROM public.prescription_items
     WHERE prescription_id = $1`,
    [prescriptionId]
  );

  const allDelivered = updatedItems.rows.every(
    (i) => Number(i.delivered_quantity) >= Number(i.prescribed_quantity)
  );
  const anyDelivered = updatedItems.rows.some((i) => Number(i.delivered_quantity) > 0);
  const newStatus = allDelivered ? 'dispensed' : anyDelivered ? 'partial' : rx.status;

  await client.query(
    `UPDATE public.prescriptions SET status = $1, updated_at = NOW() WHERE id = $2`,
    [newStatus, prescriptionId]
  );

  return {
    id: prescriptionId,
    status: newStatus,
    items: updatedItems.rows as DispensePrescriptionResult['items'],
  };
}
