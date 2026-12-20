import express from 'express';
import { query, getClient } from '../config/database.js';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import { requirePerm } from '../middleware/require-permission.js';
import Tesseract from 'tesseract.js';
import { getSafeErrorMessage } from '../lib/errors.js';
import { writeAuditLog } from '../lib/audit-log.js';
import {
  getReqTenantId,
  assertLocationInTenant,
  assertPrescriptionInTenant,
  assertRowInTenant,
} from '../lib/tenant-scope.js';
import {
  dispensePrescriptionInTransaction,
  DispenseError,
  type DispenseLineInput,
} from '../lib/prescription-dispense-flow.js';
import {
  createPrescriptionInTransaction,
  PrescriptionCreateError,
  type CreatePrescriptionItemInput,
} from '../lib/prescription-create-flow.js';
import {
  patientJsonSelect,
  fetchPrescriptionDetail,
} from '../lib/prescription-query.js';

const router = express.Router();
router.use(...authenticateWithTenant);

// Helper function to parse prescription text and extract medicine information
function parsePrescriptionText(text: string, ocrConfidence: number = 70): {
  patientName?: string;
  doctorName?: string;
  date?: string;
  medicines: Array<{
    name: string;
    dosage: string;
    frequency: string;
    duration: string;
    quantity: number;
    confidence: number;
  }>;
} {
  const lines = text.split('\n').map(line => line.trim()).filter(line => line.length > 0);
  
  let patientName: string | undefined;
  let doctorName: string | undefined;
  let date: string | undefined;
  const medicines: any[] = [];

  // Improved patterns for patient name
  const patientPatterns = [
    /patient[:\s]+([A-Za-z\s\.]+)/i,
    /name[:\s]+([A-Za-z\s\.]+)/i,
    /patient\s*name[:\s]+([A-Za-z\s\.]+)/i,
    /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)$/, // Simple pattern: First Last (multiple words)
    /^([A-Z][a-z]+\s+[A-Z][a-z]+)$/, // First Last (two words)
  ];

  // Improved patterns for doctor name
  const doctorPatterns = [
    /doctor[:\s]+([A-Za-z\s\.]+)/i,
    /dr[.\s]+([A-Za-z\s\.]+)/i,
    /physician[:\s]+([A-Za-z\s\.]+)/i,
    /prescribed\s+by[:\s]+([A-Za-z\s\.]+)/i,
    /^Dr\.?\s+([A-Za-z\s\.]+)/i,
  ];

  // Improved patterns for date
  const datePatterns = [
    /(\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4})/,
    /(\d{1,2}[-\/]\d{1,2}[-\/]\d{4})/,
    /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[\s,]+(\d{1,2})[,\s]+(\d{4})/i,
    /(january|february|march|april|may|june|july|august|september|october|november|december)[\s,]+(\d{1,2})[,\s]+(\d{4})/i,
    /date[:\s]+(\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4})/i,
  ];

  // Extract patient name, doctor name, and date with improved matching
  for (const line of lines) {
    // Check for patient name (clean up extracted name)
    if (!patientName) {
      for (const pattern of patientPatterns) {
        const match = line.match(pattern);
        if (match) {
          patientName = match[1].trim()
            .replace(/\s+/g, ' ') // Normalize spaces
            .replace(/[^\w\s\.]/g, '') // Remove special chars except dots
            .substring(0, 50); // Limit length
          if (patientName.length > 2) break; // Only accept if meaningful
        }
      }
    }

    // Check for doctor name (clean up extracted name)
    if (!doctorName) {
      for (const pattern of doctorPatterns) {
        const match = line.match(pattern);
        if (match) {
          doctorName = match[1].trim()
            .replace(/\s+/g, ' ') // Normalize spaces
            .replace(/[^\w\s\.]/g, '') // Remove special chars except dots
            .substring(0, 50); // Limit length
          if (doctorName.length > 2) break; // Only accept if meaningful
        }
      }
    }

    // Check for date (normalize format)
    if (!date) {
      for (const pattern of datePatterns) {
        const match = line.match(pattern);
        if (match) {
          date = match[0].trim()
            .replace(/\s+/g, ' ') // Normalize spaces
            .substring(0, 20); // Limit length
          if (date.length > 4) break; // Only accept if meaningful
        }
      }
    }
  }

  // Extract medicines - improved pattern matching for better accuracy
  // Common medicine indicators: dosage patterns (mg, ml, tabs, etc.)
  const medicineIndicators = [
    /\d+\s*(mg|ml|g|tab|tablet|capsule|cap|pcs|piece)/i,
    /\d+[-\s]+\d+[-\s]+\d+/, // Frequency pattern like "1-0-1"
    /(bd|tds|qid|od|bid|tid|once|twice|daily|after|before|meal|food)/i, // Common frequency abbreviations
    /(tab|tablet|capsule|cap|syrup|injection|inj|drops|cream|ointment)/i, // Medicine forms
  ];

  // Common medicine name patterns (brand names often start with capital letters)
  const medicineNamePattern = /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*(?:\s+\d+)?/;
  
  // Common dosage patterns
  const dosagePatterns = [
    /\d+\s*(mg|ml|g|mcg|iu)/i,
    /\d+\s*x\s*\d+\s*(mg|ml|g)/i, // e.g., "2 x 500mg"
  ];
  
  // Common frequency patterns
  const frequencyPatterns = [
    /\d+[-\s]+\d+[-\s]+\d+/, // "1-0-1", "1 0 1"
    /(bd|bid|twice|two times)/i, // Twice daily
    /(tds|tid|three times|thrice)/i, // Three times daily
    /(qid|four times)/i, // Four times daily
    /(od|once daily|once a day)/i, // Once daily
    /(after|before)\s*(meal|food|breakfast|lunch|dinner)/i,
  ];
  
  // Duration patterns
  const durationPatterns = [
    /\d+\s*(day|days|week|weeks|month|months|hour|hours)/i,
    /for\s+\d+\s*(day|days|week|weeks)/i,
  ];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.length < 3) continue; // Skip very short lines
    
    // Check if line might contain medicine information
    const hasMedicineIndicator = medicineIndicators.some(pattern => pattern.test(line));
    
    // Skip lines that are clearly headers or metadata
    const skipPatterns = [
      /^(patient|doctor|date|prescription|name|phone|address|age|gender)/i,
      /^[:\-]+$/, // Lines with only colons or dashes
    ];
    if (skipPatterns.some(p => p.test(line))) continue;
    
    if (hasMedicineIndicator || line.length > 8) {
      // Try to extract medicine information more accurately
      const words = line.split(/\s+/).filter(w => w.length > 0);
      
      let medicineName = '';
      let dosage = '';
      let frequency = '';
      let duration = '';
      let quantity = 0;
      
      // Extract medicine name (usually at the start, capitalized words)
      let nameWords: string[] = [];
      for (let j = 0; j < Math.min(words.length, 5); j++) {
        const word = words[j];
        // Check if it's likely part of medicine name
        if (word.length > 2 && (
          (word[0] === word[0].toUpperCase() && /^[A-Z][a-z]+/.test(word)) ||
          /^[A-Z]{2,}$/.test(word) // All caps short words (like "HCL", "SR")
        )) {
          // Don't include if it's a dosage or frequency indicator
          if (!dosagePatterns.some(p => p.test(word)) && 
              !frequencyPatterns.some(p => p.test(word)) &&
              !durationPatterns.some(p => p.test(word))) {
            nameWords.push(word);
          } else {
            break; // Stop if we hit a dosage/frequency indicator
          }
        } else if (nameWords.length > 0) {
          break; // Stop if we've started collecting name but hit non-name word
        }
      }
      medicineName = nameWords.join(' ').trim();
      
      // Extract dosage
      for (const word of words) {
        for (const pattern of dosagePatterns) {
          const match = word.match(pattern);
          if (match) {
            dosage = match[0];
            break;
          }
        }
        if (dosage) break;
      }
      
      // Extract frequency
      for (const word of words) {
        for (const pattern of frequencyPatterns) {
          if (pattern.test(word) || pattern.test(line)) {
            const match = line.match(pattern);
            if (match) {
              frequency = match[0];
              break;
            }
          }
        }
        if (frequency) break;
      }
      
      // Extract duration
      for (const pattern of durationPatterns) {
        const match = line.match(pattern);
        if (match) {
          duration = match[0];
          break;
        }
      }
      
      // Extract quantity (look for numbers that might be quantity)
      const quantityMatch = line.match(/(?:qty|quantity|qty\.|nos|pcs)[:\s]*(\d+)/i) || 
                           line.match(/\b(\d+)\s*(?:tab|tablet|capsule|cap|pcs|nos)\b/i);
      if (quantityMatch) {
        quantity = parseInt(quantityMatch[1], 10) || 0;
      } else {
        // Try to estimate quantity from frequency and duration
        if (frequency && duration) {
          const freqMatch = frequency.match(/(\d+)/);
          const durMatch = duration.match(/(\d+)/);
          if (freqMatch && durMatch) {
            const freqNum = parseInt(freqMatch[1], 10) || 1;
            const durNum = parseInt(durMatch[1], 10) || 7;
            quantity = freqNum * durNum; // Rough estimate
          }
        }
      }

      // If we found a potential medicine (name or dosage), add it
      if (medicineName || dosage || frequency) {
        medicines.push({
          name: medicineName || line.substring(0, 40).trim(), // Use first part of line if no name found
          dosage: dosage || '',
          frequency: frequency || '',
          duration: duration || '',
          quantity: quantity || 0,
          confidence: Math.min(ocrConfidence / 100, 0.95) || 0.7, // Use OCR confidence, cap at 0.95
        });
      }
    }
  }

  return {
    patientName,
    doctorName,
    date,
    medicines,
  };
}

// Prescription OCR endpoint using Tesseract.js
router.post('/ocr', requirePerm('prescriptions.write'), async (req, res) => {
  console.log('=== OCR ENDPOINT HIT (Tesseract.js) ===');
  console.log('Method:', req.method);
  console.log('Path:', req.path);
  
  try {
    const { imageBase64 } = req.body;

    if (!imageBase64) {
      console.log('OCR: No image provided');
      return res.status(400).json({
        success: false,
        error: 'No image provided',
        medicines: []
      });
    }

    console.log('OCR: Image received, size:', imageBase64?.length || 0);
    console.log('OCR: Starting Tesseract.js processing...');

    // Ensure imageBase64 has data URI prefix
    const imageDataUri = imageBase64.startsWith('data:') 
      ? imageBase64 
      : `data:image/jpeg;base64,${imageBase64}`;

    // Perform OCR with Tesseract.js with improved configuration for better accuracy
    const { data: { text, confidence } } = await Tesseract.recognize(
      imageDataUri,
      'eng',
      {
        logger: (m) => {
          if (m.status === 'recognizing text') {
            console.log(`OCR Progress: ${Math.round(m.progress * 100)}%`);
          }
        },
        // Improved OCR settings for better accuracy
        // @ts-ignore - Tesseract.js options that aren't in the type definitions
        tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:;/-()[]{}%mgmltabscapsule',
        // @ts-ignore
        tessedit_pageseg_mode: '6', // Assume uniform block of text
        // @ts-ignore
        preserve_interword_spaces: '1', // Preserve spaces between words
      }
    );

    console.log('OCR: Text extracted, length:', text.length);
    console.log('OCR: Confidence:', confidence);
    console.log('OCR: Extracted text preview:', text.substring(0, 200));

    // Parse the extracted text to find medicine information
    const parsed = parsePrescriptionText(text, confidence);

    // Clean and validate extracted medicines
    const cleanedMedicines = parsed.medicines
      .filter(m => m.name && m.name.trim().length > 0) // Remove medicines without names
      .map((m) => ({
        name: (m.name || "Unknown").trim().substring(0, 100), // Limit length
        dosage: (m.dosage || "").trim().substring(0, 50),
        frequency: (m.frequency || "").trim().substring(0, 50),
        duration: (m.duration || "").trim().substring(0, 50),
        quantity: Math.max(0, m.quantity || 0), // Ensure non-negative
        confidence: Math.min(Math.max(m.confidence || (confidence / 100), 0.5), 0.95), // Clamp between 0.5 and 0.95
      }))
      .filter(m => m.name !== "Unknown" || m.dosage || m.frequency); // Remove completely empty entries

    const result = {
      success: true,
      patientName: parsed.patientName || undefined,
      doctorName: parsed.doctorName || undefined,
      date: parsed.date || undefined,
      medicines: cleanedMedicines,
      rawText: text.substring(0, 5000), // Limit raw text length
    };

    console.log("OCR completed successfully, found", result.medicines.length, "medicines");

    try {
      const tenantId = getReqTenantId(req);
      await writeAuditLog({
        tenantId,
        userId: req.user?.userId,
        membershipId: req.membershipId,
        action: 'prescription.ocr',
        resourceType: 'prescription',
        metadata: { medicine_count: result.medicines.length },
        req,
      });
    } catch {
      /* audit must not break OCR response */
    }

    res.json(result);
  } catch (error: any) {
    console.error('OCR processing error:', error);
    const errorMessage = getSafeErrorMessage(error, 'Failed to process prescription image');
    res.status(500).json({
      success: false,
      error: errorMessage,
      medicines: [],
    });
  }
});

// Get prescriptions
router.get('/', requirePerm('prescriptions.read'), async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { status, location_id, search } = req.query;

    if (location_id && location_id !== 'all') {
      if (!(await assertLocationInTenant(String(location_id), tenantId))) {
        return res.status(403).json({ error: 'Invalid store for this organization' });
      }
    }

    let sql = `
      SELECT 
        p.*,
        ${patientJsonSelect} as patient,
        json_build_object(
          'id', l.id,
          'name', l.name
        ) as location,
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
        ) as items
      FROM public.prescriptions p
      LEFT JOIN public.patients pt ON p.patient_id = pt.id AND pt.tenant_id = p.tenant_id
      LEFT JOIN public.locations l ON p.location_id = l.id AND l.tenant_id = p.tenant_id
      LEFT JOIN public.prescription_items pi ON p.id = pi.prescription_id
      WHERE p.tenant_id = $1
    `;
    const params: unknown[] = [tenantId];
    let paramCount = 2;

    if (status && status !== 'all') {
      sql += ` AND p.status = $${paramCount}`;
      params.push(status);
      paramCount++;
    }

    if (location_id && location_id !== 'all') {
      sql += ` AND p.location_id = $${paramCount}`;
      params.push(location_id);
      paramCount++;
    }

    if (search && String(search).trim()) {
      const term = `%${String(search).trim()}%`;
      params.push(term);
      sql += ` AND (
        p.prescription_number ILIKE $${paramCount}
        OR p.external_prescription_id ILIKE $${paramCount}
        OR pt.name ILIKE $${paramCount}
        OR pt.phone ILIKE $${paramCount}
      )`;
      paramCount++;
    }

    sql += ` GROUP BY p.id, pt.id, l.id ORDER BY p.created_at DESC LIMIT 100`;

    const result = await query(sql, params);

    await writeAuditLog({
      tenantId,
      userId: req.user?.userId,
      membershipId: req.membershipId,
      action: 'prescription.list',
      resourceType: 'prescription',
      metadata: { count: result.rows.length },
      req,
    });

    res.json(result.rows);
  } catch (error) {
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Get prescriptions error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

/** Create prescription (+ items). OCR, manual entry, or future hospital_api payload. */
router.post('/', requirePerm('prescriptions.write'), async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    const body = req.body as Record<string, unknown>;
    const locationId = String(body.location_id || '');
    if (!locationId) {
      return res.status(400).json({ error: 'location_id is required' });
    }
    if (!(await assertLocationInTenant(locationId, tenantId))) {
      return res.status(403).json({ error: 'Invalid store for this organization' });
    }

    const rawItems = Array.isArray(body.items) ? body.items : [];
    const items = rawItems.map((row) => {
      const r = row as Record<string, unknown>;
      return {
        medicine_name: String(r.medicine_name || '').trim(),
        medicine_id: r.medicine_id ? String(r.medicine_id) : null,
        dosage: r.dosage ? String(r.dosage) : null,
        frequency: r.frequency ? String(r.frequency) : null,
        duration: r.duration ? String(r.duration) : null,
        prescribed_quantity: Number(r.prescribed_quantity ?? r.quantity ?? 1),
        status_flags: Array.isArray(r.status_flags) ? (r.status_flags as string[]) : null,
      } satisfies CreatePrescriptionItemInput;
    }).filter((i) => i.medicine_name);

    if (!items.length) {
      return res.status(400).json({ error: 'At least one item with medicine_name is required' });
    }

    const patientPayload = body.patient as Record<string, unknown> | undefined;

    await client.query('BEGIN');
    const created = await createPrescriptionInTransaction(client, {
      tenantId,
      userId: req.user?.userId ?? null,
      locationId,
      prescriptionNumber: body.prescription_number ? String(body.prescription_number) : null,
      externalPrescriptionId: body.external_prescription_id
        ? String(body.external_prescription_id)
        : null,
      source: (body.source as 'manual' | 'ocr' | 'hospital_api' | 'pos') || 'manual',
      integrationMetadata:
        body.integration_metadata && typeof body.integration_metadata === 'object'
          ? (body.integration_metadata as Record<string, unknown>)
          : {},
      patientId: body.patient_id ? String(body.patient_id) : null,
      patient: patientPayload?.name
        ? {
            name: String(patientPayload.name),
            phone: patientPayload.phone ? String(patientPayload.phone) : null,
            email: patientPayload.email ? String(patientPayload.email) : null,
          }
        : null,
      doctorName: body.doctor_name ? String(body.doctor_name) : null,
      doctorPhone: body.doctor_phone ? String(body.doctor_phone) : null,
      prescriptionDate: body.prescription_date ? String(body.prescription_date) : null,
      ocrRawText: body.ocr_raw_text ? String(body.ocr_raw_text) : null,
      imageUrl: body.image_url ? String(body.image_url) : null,
      items,
    });
    await client.query('COMMIT');

    const detail = await fetchPrescriptionDetail(created.id, tenantId);

    await writeAuditLog({
      tenantId,
      userId: req.user?.userId,
      membershipId: req.membershipId,
      action: 'prescription.create',
      resourceType: 'prescription',
      resourceId: created.id,
      metadata: { prescription_number: created.prescription_number, item_count: items.length },
      req,
    });

    res.status(201).json(detail);
  } catch (error) {
    await client.query('ROLLBACK');
    if (error instanceof PrescriptionCreateError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Create prescription error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'Failed to create prescription') });
  } finally {
    client.release();
  }
});

/**
 * Lookup by UUID, prescription_number, or external_prescription_id (POS scan / hospital ID).
 */
router.get('/lookup', requirePerm('prescriptions.read'), async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const q = String(req.query.q || req.query.id || '').trim();
    if (!q) {
      return res.status(400).json({ error: 'Query parameter q is required' });
    }

    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(q);

    let row: Record<string, unknown> | null = null;
    if (isUuid) {
      row = await fetchPrescriptionDetail(q, tenantId);
    } else {
      const found = await query(
        `SELECT id FROM public.prescriptions
         WHERE tenant_id = $1
           AND (
             prescription_number ILIKE $2
             OR external_prescription_id = $3
             OR prescription_number = $3
           )
         ORDER BY created_at DESC
         LIMIT 1`,
        [tenantId, q, q]
      );
      if (found.rows[0]?.id) {
        row = await fetchPrescriptionDetail(String(found.rows[0].id), tenantId);
      }
    }

    if (!row) {
      return res.status(404).json({ error: 'Prescription not found' });
    }

    await writeAuditLog({
      tenantId,
      userId: req.user?.userId,
      membershipId: req.membershipId,
      action: 'prescription.lookup',
      resourceType: 'prescription',
      resourceId: String(row.id),
      metadata: { q },
      req,
    });

    res.json(row);
  } catch (error) {
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Prescription lookup error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'Lookup failed') });
  }
});

// Get batches for dispensing (must be registered before /:id)
router.get('/batches', requirePerm('prescriptions.read'), async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { medicine_id, location_id } = req.query;

    if (location_id) {
      if (!(await assertLocationInTenant(String(location_id), tenantId))) {
        return res.status(403).json({ error: 'Invalid store for this organization' });
      }
    }

    let sql = `
      SELECT 
        COALESCE(eisd.id::text, eisd.stockdtl_pk_no::text) as id,
        eisd.batch_no as batch_number,
        eisd.expiry_date,
        eisd.balance_qty as quantity,
        COALESCE(m.unit_price, eisd.mrp, eisd.item_rate) as mrp,
        eisd.item_rate as trade_price,
        m.id as medicine_id,
        eisd.location_id,
        json_build_object(
          'name', m.name,
          'generic_name', m.generic_name
        ) as medicine
      FROM public.edi_itemstock_dtl eisd
      INNER JOIN public.medicines m ON m.id = eisd.medicine_id AND m.tenant_id = $1
      WHERE eisd.status = 1
        AND eisd.balance_qty > 0
        AND (eisd.expiry_date IS NULL OR eisd.expiry_date >= CURRENT_DATE)
    `;
    const params: unknown[] = [tenantId];
    let paramCount = 2;

    if (medicine_id) {
      sql += ` AND m.id = $${paramCount} AND m.tenant_id = $1`;
      params.push(medicine_id);
      paramCount++;
    }

    if (location_id) {
      sql += ` AND eisd.location_id = $${paramCount}::uuid`;
      params.push(location_id);
      paramCount++;
    }

    sql += ` ORDER BY eisd.expiry_date ASC`;

    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Get batches for dispensing error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

/** Dispense prescription lines (tenant-scoped, transactional) */
router.post('/:id/dispense', requirePerm('prescriptions.write'), async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    const body = req.body as { lines?: DispenseLineInput[]; skip_stock?: boolean };

    if (!(await assertPrescriptionInTenant(id, tenantId))) {
      return res.status(404).json({ error: 'Prescription not found' });
    }

    const lines = Array.isArray(body?.lines) ? body.lines : [];
    if (lines.length === 0) {
      return res.status(400).json({ error: 'At least one dispense line is required' });
    }

    await client.query('BEGIN');
    const result = await dispensePrescriptionInTransaction(client, {
      prescriptionId: id,
      tenantId,
      userId: req.user?.userId ?? null,
      lines,
      skipStock: Boolean(body.skip_stock),
    });
    await client.query('COMMIT');

    await writeAuditLog({
      tenantId,
      userId: req.user?.userId,
      membershipId: req.membershipId,
      action: 'prescription.dispense',
      resourceType: 'prescription',
      resourceId: id,
      metadata: { lineCount: lines.length, status: result.status },
      req,
    });

    res.json(result);
  } catch (error) {
    await client.query('ROLLBACK');
    if (error instanceof DispenseError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    const te = (error as Error).message === 'TENANT_REQUIRED';
    if (te) {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Dispense prescription error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'Dispense failed') });
  } finally {
    client.release();
  }
});

/** Update prescription header (status, doctor, patient link, external id). */
router.patch('/:id', requirePerm('prescriptions.write'), async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    const body = req.body as Record<string, unknown>;

    if (!(await assertPrescriptionInTenant(id, tenantId))) {
      return res.status(404).json({ error: 'Prescription not found' });
    }

    const current = await query(
      `SELECT status FROM public.prescriptions WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId]
    );
    if (current.rows.length === 0) {
      return res.status(404).json({ error: 'Prescription not found' });
    }
    const curStatus = String(current.rows[0].status);

    if (body.status !== undefined) {
      const nextStatus = String(body.status);
      if (!['pending', 'partial', 'dispensed', 'cancelled'].includes(nextStatus)) {
        return res.status(400).json({ error: 'Invalid status' });
      }
      if (curStatus === 'dispensed' && nextStatus !== 'dispensed') {
        return res.status(400).json({ error: 'Cannot change status of a fully dispensed prescription' });
      }
    }

    const fields: string[] = [];
    const params: unknown[] = [];
    let n = 1;

    const allowed = [
      'status',
      'doctor_name',
      'doctor_phone',
      'prescription_date',
      'external_prescription_id',
      'integration_metadata',
    ] as const;

    for (const key of allowed) {
      if (body[key] !== undefined) {
        if (key === 'integration_metadata') {
          fields.push(`${key} = $${n}::jsonb`);
          params.push(JSON.stringify(body[key]));
        } else {
          fields.push(`${key} = $${n}`);
          params.push(body[key]);
        }
        n++;
      }
    }

    if (body.patient_id !== undefined) {
      const pid = body.patient_id ? String(body.patient_id) : null;
      if (pid && !(await assertRowInTenant('patients', pid, tenantId))) {
        return res.status(400).json({ error: 'Patient not found in this organization' });
      }
      fields.push(`patient_id = $${n}`);
      params.push(pid);
      n++;
    }

    if (fields.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    fields.push('updated_at = NOW()');
    params.push(id, tenantId);

    await query(
      `UPDATE public.prescriptions SET ${fields.join(', ')} WHERE id = $${n} AND tenant_id = $${n + 1}`,
      params
    );

    const row = await fetchPrescriptionDetail(id, tenantId);

    await writeAuditLog({
      tenantId,
      userId: req.user?.userId,
      membershipId: req.membershipId,
      action: body.status === 'cancelled' ? 'prescription.cancel' : 'prescription.update',
      resourceType: 'prescription',
      resourceId: id,
      req,
    });

    res.json(row);
  } catch (error) {
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Update prescription error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'Update failed') });
  }
});

/** Single prescription (IDOR-safe) */
router.get('/:id', requirePerm('prescriptions.read'), async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;

    if (!(await assertPrescriptionInTenant(id, tenantId))) {
      return res.status(404).json({ error: 'Prescription not found' });
    }

    const row = await fetchPrescriptionDetail(id, tenantId);
    if (!row) {
      return res.status(404).json({ error: 'Prescription not found' });
    }

    await writeAuditLog({
      tenantId,
      userId: req.user?.userId,
      membershipId: req.membershipId,
      action: 'prescription.read',
      resourceType: 'prescription',
      resourceId: id,
      req,
    });

    res.json(row);
  } catch (error) {
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Get prescription error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

export default router;

