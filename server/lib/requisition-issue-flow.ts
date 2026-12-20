import { getClient } from '../config/database.js';
import { getOrCreateBatch, updateBatchQuantity } from './edi-batch-operations.js';

function generateIssueNumber(): string {
  const prefix = 'IS';
  const date = new Date();
  const y = date.getFullYear().toString().slice(-2);
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const tail = Date.now().toString().slice(-8);
  return `${prefix}${y}${m}${d}${tail}`;
}

function numUserId(): number {
  return 1;
}

async function findBatchesWithClient(
  client: import('pg').PoolClient,
  medicineId: string,
  locationId: string
) {
  const result = await client.query(
    `SELECT
      eisd.id::text       AS id,
      eisd.batch_no       AS batch_number,
      eisd.expiry_date,
      eisd.trade_price     AS trade_price,
      eisd.mrp            AS mrp,
      eisd.balance_qty    AS quantity,
      eisd.item_pk_no,
      eisd.medicine_id    AS medicine_id,
      eisd.location_id    AS location_id
    FROM public.edi_itemstock_dtl eisd
    WHERE eisd.medicine_id = $1
      AND eisd.location_id = $2
      AND eisd.balance_qty > 0
      AND eisd.status = 1
    ORDER BY eisd.expiry_date ASC NULLS LAST, eisd.au_entry_at ASC`,
    [medicineId, locationId]
  );
  return result.rows;
}

/** One indent line: either total qty (FIFO) or explicit per-batch picks. */
export interface RequisitionIssueLineInput {
  requisitiondtl_pk_no: number;
  /** Used only when `batches` is absent or empty — deducts FIFO at issuer. */
  issue_qty?: number;
  /** When non-empty, only these batches are used (user-selected); `issue_qty` is ignored. */
  batches?: { batch_id: string; issue_qty: number }[];
}

/**
 * Creates an issue document, deducts stock at the issuing store (user-selected batches or FIFO), and marks requisition as issued (status 3).
 */
export async function executeRequisitionIssue(params: {
  requisitionPkNo: number;
  issuingLocationId: string;
  issueDate: string;
  userId: string | null;
  lines: RequisitionIssueLineInput[];
}): Promise<{ issue_id: string; issue_number: string }> {
  const { requisitionPkNo, issuingLocationId, issueDate, userId, lines } = params;
  if (!lines.length) {
    throw new Error('At least one line is required');
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const mRes = await client.query(
      `SELECT requisition_pk_no, requisition_status,
              requisition_from_store_uuid AS requesting_location_id,
              requisition_to_store_uuid AS issuing_location_id
       FROM public.edih_requisition_master
       WHERE requisition_pk_no = $1
       FOR UPDATE`,
      [requisitionPkNo]
    );
    if (mRes.rows.length === 0) {
      throw new Error('Requisition not found');
    }
    const master = mRes.rows[0];
    if (Number(master.requisition_status) !== 1) {
      throw new Error('Only submitted requisitions can be issued');
    }
    if (String(master.issuing_location_id) !== String(issuingLocationId)) {
      throw new Error('This requisition is not assigned to your store to issue');
    }

    const dup = await client.query(
      `SELECT 1 FROM public.requisition_issues WHERE requisition_pk_no = $1`,
      [requisitionPkNo]
    );
    if (dup.rows.length > 0) {
      throw new Error('This requisition has already been issued');
    }

    const issueNumber = generateIssueNumber();
    const insIssue = await client.query(
      `INSERT INTO public.requisition_issues
        (requisition_pk_no, issue_number, issue_date, issuing_location_id, requesting_location_id, created_by)
       VALUES ($1, $2, $3::date, $4, $5, $6)
       RETURNING id`,
      [
        requisitionPkNo,
        issueNumber,
        issueDate || new Date().toISOString().slice(0, 10),
        issuingLocationId,
        master.requesting_location_id,
        userId,
      ]
    );
    const issueId = insIssue.rows[0].id as string;

    for (const ln of lines) {
      const dRes = await client.query(
        `SELECT requisitiondtl_pk_no, medicine_id_uuid AS medicine_id, quantity AS indent_qty
         FROM public.edih_requisition_details
         WHERE requisitiondtl_pk_no = $1 AND requisition_pk_no = $2`,
        [ln.requisitiondtl_pk_no, requisitionPkNo]
      );
      if (dRes.rows.length === 0) {
        throw new Error(`Invalid requisition line ${ln.requisitiondtl_pk_no}`);
      }
      const detail = dRes.rows[0];
      const medicineId = detail.medicine_id as string;
      if (!medicineId) {
        throw new Error(`Requisition line ${ln.requisitiondtl_pk_no} has no medicine_id; cannot issue`);
      }
      const indentQty = Number(detail.indent_qty) || 0;

      const explicitBatches = Array.isArray(ln.batches)
        ? ln.batches.filter((b) => b && String(b.batch_id).trim() && Number(b.issue_qty) > 0)
        : [];

      if (explicitBatches.length > 0) {
        let sumPick = 0;
        for (const b of explicitBatches) {
          sumPick += Number(b.issue_qty) || 0;
        }
        if (sumPick <= 0) continue;
        if (sumPick > indentQty + 1e-6) {
          throw new Error(
            `Line ${ln.requisitiondtl_pk_no}: total selected batch qty (${sumPick}) exceeds indent (${indentQty})`
          );
        }

        for (const b of explicitBatches) {
          const take = Number(b.issue_qty);
          if (!Number.isFinite(take) || take <= 0) continue;

          const batchIdNorm = String(b.batch_id).trim();
          const br = await client.query(
            `SELECT eisd.id::text AS id, eisd.balance_qty AS quantity
             FROM public.edi_itemstock_dtl eisd
             WHERE eisd.id = $1::uuid
               AND eisd.medicine_id = $2::uuid
               AND eisd.location_id = $3::uuid
               AND eisd.status = 1
             FOR UPDATE`,
            [batchIdNorm, medicineId, issuingLocationId]
          );
          if (br.rows.length === 0) {
            throw new Error(`Batch ${batchIdNorm} is not valid for this item and issuing store`);
          }
          const avail = Number(br.rows[0].quantity) || 0;
          if (take > avail + 1e-6) {
            throw new Error(`Batch ${b.batch_id}: requested ${take} but only ${avail} available`);
          }

          const batchId = String(br.rows[0].id);

          await client.query(
            `INSERT INTO public.requisition_issue_lines
              (issue_id, requisitiondtl_pk_no, medicine_id, batch_id, issue_qty, received_qty)
             VALUES ($1, $2, $3, $4, $5, 0)`,
            [issueId, ln.requisitiondtl_pk_no, medicineId, batchId, take]
          );

          await updateBatchQuantity(batchId, take, 'transfer_out', numUserId(), client);
          await client.query(
            `INSERT INTO public.stock_movements
              (batch_id, location_id, movement_type, quantity, reference_number, notes, user_id)
             VALUES ($1, $2, 'transfer_out', $3, $4, $5, $6)`,
            [
              batchId,
              issuingLocationId,
              -Math.abs(take),
              issueNumber,
              `Requisition issue REQ_PK=${requisitionPkNo}`,
              userId,
            ]
          );
        }
        continue;
      }

      const want = Number(ln.issue_qty);
      if (!Number.isFinite(want) || want <= 0) continue;

      let remaining = Math.min(want, indentQty);
      if (remaining <= 0) continue;

      const batches = await findBatchesWithClient(client, medicineId, issuingLocationId);
      if (!batches.length) {
        throw new Error(`No stock batches found for ${medicineId} at issuing location`);
      }

      for (const batch of batches) {
        if (remaining <= 0) break;
        const avail = Number(batch.quantity) || 0;
        if (avail <= 0) continue;
        const take = Math.min(remaining, avail);
        const batchId = String(batch.id);

        await client.query(
          `INSERT INTO public.requisition_issue_lines
            (issue_id, requisitiondtl_pk_no, medicine_id, batch_id, issue_qty, received_qty)
           VALUES ($1, $2, $3, $4, $5, 0)`,
          [issueId, ln.requisitiondtl_pk_no, medicineId, batchId, take]
        );

        await updateBatchQuantity(batchId, take, 'transfer_out', numUserId(), client);
        await client.query(
          `INSERT INTO public.stock_movements
            (batch_id, location_id, movement_type, quantity, reference_number, notes, user_id)
           VALUES ($1, $2, 'transfer_out', $3, $4, $5, $6)`,
          [
            batchId,
            issuingLocationId,
            -Math.abs(take),
            issueNumber,
            `Requisition issue REQ_PK=${requisitionPkNo}`,
            userId,
          ]
        );

        remaining -= take;
      }

      if (remaining > 0.0001) {
        throw new Error(`Insufficient stock for line ${ln.requisitiondtl_pk_no}; short by ${remaining}`);
      }
    }

    const lineCountRes = await client.query(
      `SELECT COUNT(*)::int AS c FROM public.requisition_issue_lines WHERE issue_id = $1`,
      [issueId]
    );
    if (Number(lineCountRes.rows[0]?.c) === 0) {
      throw new Error('No issue lines were saved; enter positive quantities or check line data.');
    }

    await client.query(
      `UPDATE public.edih_requisition_master
       SET requisition_status = 3, au_update_at = NOW()
       WHERE requisition_pk_no = $1`,
      [requisitionPkNo]
    );

    await client.query('COMMIT');
    return { issue_id: issueId, issue_number: issueNumber };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Credits stock at the requesting store for selected issue lines (partial allowed).
 * Marks requisition received (status 2) when every issue line is fully received.
 */
export async function executeRequisitionReceive(params: {
  requisitionPkNo: number;
  requestingLocationId: string;
  userId: string | null;
  lines: { issue_line_id: string; receive_qty: number; receiving_batch_no?: string | null }[];
}): Promise<{ completed: boolean }> {
  if (!params.lines.length) {
    throw new Error('Select at least one line to receive');
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const mRes = await client.query(
      `SELECT requisition_pk_no, requisition_status,
              requisition_from_store_uuid AS requesting_location_id
       FROM public.edih_requisition_master
       WHERE requisition_pk_no = $1
       FOR UPDATE`,
      [params.requisitionPkNo]
    );
    if (mRes.rows.length === 0) {
      throw new Error('Requisition not found');
    }
    const master = mRes.rows[0];
    if (Number(master.requisition_status) !== 3) {
      throw new Error('Requisition is not awaiting receive');
    }
    if (String(master.requesting_location_id) !== String(params.requestingLocationId)) {
      throw new Error('Receive must be done by the requesting store');
    }

    const issueRes = await client.query(
      `SELECT id FROM public.requisition_issues WHERE requisition_pk_no = $1`,
      [params.requisitionPkNo]
    );
    if (issueRes.rows.length === 0) {
      throw new Error('No issue found for this requisition');
    }
    const issueId = issueRes.rows[0].id as string;

    let applied = 0;
    for (const ln of params.lines) {
      const qty = Number(ln.receive_qty);
      if (!Number.isFinite(qty) || qty <= 0) continue;
      applied++;

      const lineRes = await client.query(
        `SELECT id, issue_id, medicine_id, batch_id, issue_qty, received_qty
         FROM public.requisition_issue_lines
         WHERE id = $1 AND issue_id = $2
         FOR UPDATE`,
        [ln.issue_line_id, issueId]
      );
      if (lineRes.rows.length === 0) {
        throw new Error('Invalid issue line');
      }
      const row = lineRes.rows[0];
      const maxRecv = Number(row.issue_qty) - Number(row.received_qty);
      if (qty > maxRecv + 1e-9) {
        throw new Error('Receive quantity exceeds remaining on a line');
      }
      const medicineId = row.medicine_id as string;
      if (!medicineId) {
        throw new Error('Issue line missing medicine');
      }

      const meta = await client.query(
        `SELECT batch_no, expiry_date::text AS expiry_date, trade_price, mrp
         FROM public.edi_itemstock_dtl
         WHERE id::text = $1 OR stockdtl_pk_no::text = $1
         LIMIT 1`,
        [String(row.batch_id)]
      );
      if (meta.rows.length === 0) {
        throw new Error('Source batch metadata not found');
      }
      const metaRow = meta.rows[0];
      const batchNo = String(metaRow.batch_no || '').trim();
      if (!batchNo) {
        throw new Error('Issued batch number is missing; cannot receive into inventory');
      }
      const expiryDate = metaRow.expiry_date
        ? String(metaRow.expiry_date).slice(0, 10)
        : null;
      if (!expiryDate) {
        throw new Error('Issued batch expiry date is missing; cannot receive into inventory');
      }
      const tradePrice = Number(metaRow.trade_price) || 0;
      const mrp = Number(metaRow.mrp) || tradePrice;

      const stockdtlPk = await getOrCreateBatch(
        medicineId,
        batchNo,
        expiryDate,
        tradePrice,
        mrp,
        0,
        params.requestingLocationId,
        numUserId(),
        client
      );

      await updateBatchQuantity(stockdtlPk, qty, 'transfer_in', numUserId(), client);
      await client.query(
        `INSERT INTO public.stock_movements
          (batch_id, location_id, movement_type, quantity, reference_number, notes, user_id)
         VALUES ($1, $2, 'transfer_in', $3, $4, $5, $6)`,
        [
          stockdtlPk,
          params.requestingLocationId,
          Math.abs(qty),
          `REQ_RECV_${params.requisitionPkNo}`,
          `Requisition receive (issue ${issueId})`,
          params.userId,
        ]
      );

      await client.query(
        `UPDATE public.requisition_issue_lines
         SET received_qty = received_qty + $1
         WHERE id = $2`,
        [qty, ln.issue_line_id]
      );
    }

    if (applied === 0) {
      throw new Error('No positive receive quantities in request');
    }

    const pend = await client.query(
      `SELECT COUNT(*)::int AS c
       FROM public.requisition_issue_lines
       WHERE issue_id = $1 AND received_qty < issue_qty - 0.0001`,
      [issueId]
    );
    const completed = Number(pend.rows[0]?.c) === 0;
    if (completed) {
      await client.query(
        `UPDATE public.edih_requisition_master
         SET requisition_status = 2,
             approved_ind = 1,
             approved_at = NOW(),
             au_update_at = NOW()
         WHERE requisition_pk_no = $1`,
        [params.requisitionPkNo]
      );
    }

    await client.query('COMMIT');
    return { completed };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
