import * as cheerio from 'cheerio';
import { query, getClient } from '../config/database.js';
import { getOrCreateBatch, updateBatchQuantity } from './edi-batch-operations.js';
import { getInventorySchemaCapabilities } from './inventory-schema-capabilities.js';

export interface ScrapedMedicine {
  medex_id?: string;
  brand_name: string;
  generic_name: string;
  strength: string;
  dosage_form: string;
  manufacturer: string;
  unit_price: number;
  strip_price?: number;
  trade_price?: number;
  pack_size?: string;
  category?: string;
  medex_url?: string;
  image_url?: string;
  item_code?: string;
}

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/**
 * Fetch HTML from medex with retry and headers
 */
export async function fetchMedexHtml(url: string, retries = 3): Promise<string> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} from ${url}`);
      }

      return await response.text();
    } catch (err: any) {
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 600 * attempt));
    }
  }
  throw new Error(`Failed to fetch ${url} after ${retries} attempts`);
}

/**
 * Clean string text
 */
function cleanText(text: string | null | undefined): string {
  if (!text) return '';
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Parse numeric price from text e.g. "৳ 1.20" -> 1.20
 */
function parsePrice(text: string | null | undefined): number {
  if (!text) return 0;
  const match = text.match(/[\d]+(?:\.[\d]+)?/);
  return match ? parseFloat(match[0]) : 0;
}

/**
 * Parse a single brand page from MedEx
 */
export async function parseBrandDetailPage(url: string): Promise<ScrapedMedicine | null> {
  try {
    const html = await fetchMedexHtml(url);
    const $ = cheerio.load(html);

    // Extract medex_id from URL: https://medex.com.bd/brands/10452/napa-500-mg-tablet
    const idMatch = url.match(/\/brands\/(\d+)/);
    const medexId = idMatch ? idMatch[1] : undefined;

    // Brand name
    const brandName = cleanText($('h1.brand, h1.page-heading-1-l').contents().first().text());
    if (!brandName) return null;

    // Dosage Form
    const dosageForm = cleanText($('.h1-subtitle').first().text()) || 'Tablet';

    // Generic
    const genericName = cleanText($('div[title="Generic Name"] a').text());

    // Strength
    const strength = cleanText($('div[title="Strength"]').text());

    // Manufacturer
    const manufacturer = cleanText($('div[title="Manufactured by"] a').text());

    // Unit Price
    let unitPrice = 0;
    const unitPriceSpan = $('span:contains("Unit Price:")').next('span');
    if (unitPriceSpan.length) {
      unitPrice = parsePrice(unitPriceSpan.text());
    } else {
      // Fallback search
      const priceText = $('.package-container, .packages').text();
      const pMatch = priceText.match(/Unit Price:\s*৳\s*([\d.]+)/i);
      if (pMatch) unitPrice = parseFloat(pMatch[1]);
    }

    // Strip Price
    let stripPrice = 0;
    const stripPriceSpan = $('span:contains("Strip Price:")').next('span');
    if (stripPriceSpan.length) {
      stripPrice = parsePrice(stripPriceSpan.text());
    }

    // Pack Size
    const packSize = cleanText($('.pack-size-info').text());

    // Image URL
    const imageUrl = $('.pi-badge, a.innovator-brand-badge').attr('href') || undefined;

    // Trade price estimate (standard ~11-12% pharma retail margin)
    const tradePrice = unitPrice > 0 ? Number((unitPrice * 0.892).toFixed(2)) : 0;

    return {
      medex_id: medexId,
      brand_name: brandName,
      generic_name: genericName,
      strength,
      dosage_form: dosageForm,
      manufacturer,
      unit_price: unitPrice,
      strip_price: stripPrice,
      trade_price: tradePrice,
      pack_size: packSize,
      category: 'Allopathic',
      medex_url: url,
      image_url: imageUrl,
      item_code: `MED-${medexId || Date.now()}`,
    };
  } catch (err) {
    console.error(`Error parsing brand detail ${url}:`, err);
    return null;
  }
}

/**
 * Scrape a brand listing page: https://medex.com.bd/brands?page={n}
 */
export async function scrapeBrandsListPage(pageNumber = 1): Promise<ScrapedMedicine[]> {
  const url = `https://medex.com.bd/brands?page=${pageNumber}`;
  const html = await fetchMedexHtml(url);
  const $ = cheerio.load(html);

  const items: ScrapedMedicine[] = [];

  $('a.brand-card').each((_, el) => {
    const card = $(el);
    const href = card.attr('href') || '';
    const idMatch = href.match(/\/brands\/(\d+)/);
    const medexId = idMatch ? idMatch[1] : undefined;

    const brandName = cleanText(card.find('.brand-card__name').text());
    const dosageImg = card.find('.dosage-icon').attr('alt') || card.find('.dosage-icon').attr('title');
    const dosageForm = dosageImg || 'Tablet';
    const strength = cleanText(card.find('.brand-card__strength').text());
    const genericName = cleanText(card.find('.brand-card__generic').text());
    const manufacturer = cleanText(card.find('.brand-card__company').text());

    if (brandName) {
      items.push({
        medex_id: medexId,
        brand_name: brandName,
        generic_name: genericName,
        strength,
        dosage_form: dosageForm,
        manufacturer,
        unit_price: 0, // Populated via detail or estimate
        trade_price: 0,
        category: 'Allopathic',
        medex_url: href,
        item_code: `MED-${medexId || Math.floor(100000 + Math.random() * 900000)}`,
      });
    }
  });

  return items;
}

/**
 * Live search MedEx website by brand name or generic
 */
export async function searchLiveMedex(queryStr: string): Promise<ScrapedMedicine[]> {
  const url = `https://medex.com.bd/search?search=${encodeURIComponent(queryStr)}&type=brands`;
  const html = await fetchMedexHtml(url);
  const $ = cheerio.load(html);

  const results: ScrapedMedicine[] = [];

  // Parse search results cards
  $('a.hoverable-block, a[href*="/brands/"]').each((_, el) => {
    const card = $(el);
    const href = card.attr('href') || '';
    if (!href.includes('/brands/')) return;

    const idMatch = href.match(/\/brands\/(\d+)/);
    const medexId = idMatch ? idMatch[1] : undefined;

    // Search results can have title and subtitle
    const text = cleanText(card.text());
    if (!text) return;

    // MedEx search result format e.g. "Napa 500 mg (Tablet)"
    const titleMatch = text.match(/^([^(]+)(?:\(([^)]+)\))?/);
    let brandWithStrength = titleMatch ? titleMatch[1].trim() : text;
    let dosage = titleMatch && titleMatch[2] ? titleMatch[2].trim() : 'Tablet';

    let generic = cleanText(card.find('small, .search-result-generic').text());
    let manufacturer = cleanText(card.find('.search-result-company').text());

    // Split brand and strength if present (e.g. "Napa 500 mg")
    const strengthMatch = brandWithStrength.match(/(\d+(?:\.\d+)?\s*(?:mg|gm|ml|mcg|iu|%|IU|w\/v|w\/w).*)$/i);
    let brand = brandWithStrength;
    let strength = '';
    if (strengthMatch) {
      strength = strengthMatch[1].trim();
      brand = brandWithStrength.replace(strengthMatch[1], '').trim();
    }

    if (brand && !results.some((r) => r.medex_id === medexId)) {
      results.push({
        medex_id: medexId,
        brand_name: brand,
        generic_name: generic,
        strength: strength,
        dosage_form: dosage,
        manufacturer: manufacturer,
        unit_price: 0,
        trade_price: 0,
        category: 'Allopathic',
        medex_url: href.startsWith('http') ? href : `https://medex.com.bd${href}`,
        item_code: `MED-${medexId || Date.now()}`,
      });
    }
  });

  return results.slice(0, 20);
}

/**
 * Save medicine into medex_master_catalog
 */
export async function saveToMasterCatalog(med: ScrapedMedicine): Promise<void> {
  await query(
    `INSERT INTO public.medex_master_catalog (
      medex_id, brand_name, generic_name, strength, dosage_form, manufacturer,
      unit_price, strip_price, trade_price, pack_size, category, medex_url, image_url, item_code, is_verified, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, true, NOW()
    )
    ON CONFLICT (medex_id) DO UPDATE SET
      brand_name = EXCLUDED.brand_name,
      generic_name = EXCLUDED.generic_name,
      strength = EXCLUDED.strength,
      dosage_form = EXCLUDED.dosage_form,
      manufacturer = EXCLUDED.manufacturer,
      unit_price = CASE WHEN EXCLUDED.unit_price > 0 THEN EXCLUDED.unit_price ELSE public.medex_master_catalog.unit_price END,
      strip_price = CASE WHEN EXCLUDED.strip_price > 0 THEN EXCLUDED.strip_price ELSE public.medex_master_catalog.strip_price END,
      trade_price = CASE WHEN EXCLUDED.trade_price > 0 THEN EXCLUDED.trade_price ELSE public.medex_master_catalog.trade_price END,
      pack_size = COALESCE(EXCLUDED.pack_size, public.medex_master_catalog.pack_size),
      updated_at = NOW()`,
    [
      med.medex_id || null,
      med.brand_name,
      med.generic_name || null,
      med.strength || null,
      med.dosage_form || 'Tablet',
      med.manufacturer || null,
      med.unit_price || 0,
      med.strip_price || 0,
      med.trade_price || (med.unit_price ? Number((med.unit_price * 0.892).toFixed(2)) : 0),
      med.pack_size || null,
      med.category || 'Allopathic',
      med.medex_url || null,
      med.image_url || null,
      med.item_code || null,
    ]
  );
}

/**
 * Run an optional step inside a SAVEPOINT so a failure does not abort the
 * surrounding transaction (Postgres rejects every later statement otherwise).
 */
async function optionalStep(client: { query: (sql: string) => Promise<unknown> }, name: string, fn: () => Promise<void>) {
  await client.query(`SAVEPOINT ${name}`);
  try {
    await fn();
    await client.query(`RELEASE SAVEPOINT ${name}`);
  } catch (err) {
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    console.warn(`[medex] optional step "${name}" skipped:`, (err as Error)?.message);
  }
}

/**
 * Add / Link a MedEx medicine directly into tenant's public.medicines inventory
 */
export async function syncMedicineToTenant(
  med: ScrapedMedicine,
  tenantId: string,
  stockOptions?: {
    locationId?: string;
    quantity?: number;
    batchNumber?: string;
    expiryDate?: string;
    costPrice?: number;
    sellPrice?: number;
  }
): Promise<{ medicineId: string; stockAdded: boolean }> {
  // Migration 084 renamed medicines.cost_price -> trade_price; support both schemas.
  const caps = await getInventorySchemaCapabilities();
  const tradeCol = caps.medicinesTradeExpr === 'm.cost_price' ? 'cost_price' : 'trade_price';

  const client = await getClient();
  try {
    await client.query('BEGIN');

    // 1. Ensure manufacturer exists in public.pharma_manufacturers
    let manufacturerId: string | null = null;
    if (med.manufacturer) {
      await optionalStep(client, 'medex_mfg', async () => {
        const mfgCheck = await client.query(
          `SELECT id FROM public.pharma_manufacturers WHERE lower(trim(name)) = lower(trim($1)) LIMIT 1`,
          [med.manufacturer]
        );
        if (mfgCheck.rows.length > 0) {
          manufacturerId = mfgCheck.rows[0].id;
        } else {
          const mfgInsert = await client.query(
            `INSERT INTO public.pharma_manufacturers (id, name, is_active, created_at, updated_at)
             VALUES (gen_random_uuid(), $1, true, NOW(), NOW())
             RETURNING id`,
            [med.manufacturer]
          );
          manufacturerId = mfgInsert.rows[0]?.id || null;
        }
      });
    }

    // 2. Ensure dosage form exists in public.dosage_forms
    let dosageName = med.dosage_form || 'Tab';
    const lowerDf = dosageName.toLowerCase();
    if (lowerDf.includes('tablet') || lowerDf === 'tab') dosageName = 'Tab';
    else if (lowerDf.includes('capsule') || lowerDf === 'cap') dosageName = 'Cap';
    else if (lowerDf.includes('injection') || lowerDf === 'inj') dosageName = 'Inj';
    else if (lowerDf.includes('syrup') || lowerDf.includes('suspension') || lowerDf === 'syr') dosageName = 'Syr';
    else if (lowerDf.includes('drop')) dosageName = 'Drops';
    else if (lowerDf.includes('ointment') || lowerDf === 'oint') dosageName = 'Oint';
    else if (lowerDf.includes('cream')) dosageName = 'Cream';
    else if (lowerDf.includes('gel')) dosageName = 'Gel';
    else if (lowerDf.includes('lotion')) dosageName = 'Lotion';
    else if (lowerDf.includes('powder')) dosageName = 'Powder';

    await optionalStep(client, 'medex_df', async () => {
      const dfCheck = await client.query(
        `SELECT id FROM public.dosage_forms WHERE lower(trim(name)) = lower(trim($1)) LIMIT 1`,
        [dosageName]
      );
      if (dfCheck.rows.length === 0) {
        const code = dosageName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'TABL';
        await client.query(
          `INSERT INTO public.dosage_forms (id, name, code, unified_numeric_code, is_active, status, created_at, updated_at)
           VALUES (
             gen_random_uuid(), 
             $1, 
             $2, 
             (SELECT COALESCE(MAX(unified_numeric_code), 120) + 1 FROM public.dosage_forms),
             true, 
             1, 
             NOW(), 
             NOW()
           )`,
          [dosageName, code]
        );
      }
    });

    // 3. Resolve product_class_id and product_family_id (Human medicine -> Allopathic)
    let productClassId: string | null = null;
    let productFamilyId: string | null = null;
    await optionalStep(client, 'medex_class', async () => {
      const classResult = await client.query(
        `SELECT id FROM public.product_classes WHERE lower(name) LIKE '%human%' OR is_active = true ORDER BY sort_order ASC LIMIT 1`
      );
      if (classResult.rows.length > 0) {
        productClassId = classResult.rows[0].id;
        const familyResult = await client.query(
          `SELECT id FROM public.product_families WHERE product_class_id = $1 AND (lower(name) LIKE '%allopathic%' OR is_active = true) ORDER BY sort_order ASC LIMIT 1`,
          [productClassId]
        );
        if (familyResult.rows.length > 0) {
          productFamilyId = familyResult.rows[0].id;
        }
      }
    });

    // 4. Resolve prices
    const mrp = stockOptions?.sellPrice ?? med.unit_price ?? 0;
    const costPrice = stockOptions?.costPrice ?? med.trade_price ?? (mrp > 0 ? Number((mrp * 0.892).toFixed(2)) : 0);
    const finalBarcode = med.item_code || `MED-${Date.now()}`;

    // 5. Check if medicine already exists for this tenant
    const existingMed = await client.query(
      `SELECT id, item_pk_no FROM public.medicines WHERE tenant_id = $1 AND lower(trim(name)) = lower(trim($2)) LIMIT 1`,
      [tenantId, med.brand_name]
    );

    let medicineId: string;
    if (existingMed.rows.length > 0) {
      medicineId = existingMed.rows[0].id;
      // Ensure item_pk_no exists
      if (!existingMed.rows[0].item_pk_no) {
        const maxRes = await client.query('SELECT COALESCE(MAX(item_pk_no), 0) + 1 as next_pk FROM public.medicines');
        await client.query('UPDATE public.medicines SET item_pk_no = $1 WHERE id = $2', [maxRes.rows[0].next_pk, medicineId]);
      }
      // Update price and generic if missing
      await client.query(
        `UPDATE public.medicines 
         SET mrp = COALESCE(NULLIF(mrp, 0), $1::numeric),
             sell_price = COALESCE(NULLIF(sell_price, 0), $1::numeric),
             ${tradeCol} = COALESCE(NULLIF(${tradeCol}, 0), $2::numeric),
             generic_name = COALESCE(generic_name, $3),
             generic = COALESCE(generic, $3),
             strength = COALESCE(strength, $4),
             dosage_form = COALESCE(dosage_form, $5),
             manufacturer = COALESCE(manufacturer, $6),
             manufacturer_id = COALESCE(manufacturer_id, $7),
             product_class_id = COALESCE(product_class_id, $8),
             product_family_id = COALESCE(product_family_id, $9),
             approved = true,
             is_active = true,
             updated_at = NOW()
         WHERE id = $10`,
        [
          mrp,
          costPrice,
          med.generic_name || null,
          med.strength || null,
          dosageName,
          med.manufacturer || null,
          manufacturerId,
          productClassId,
          productFamilyId,
          medicineId,
        ]
      );
    } else {
      const maxRes = await client.query('SELECT COALESCE(MAX(item_pk_no), 0) + 1 as next_pk FROM public.medicines');
      const itemPkNo = maxRes.rows[0]?.next_pk || 1;

      // medicines.item_code is globally UNIQUE on some DBs (migration 012); another tenant
      // may already hold this MedEx code, so make it unique instead of failing the insert.
      let itemCode = finalBarcode;
      const codeClash = await client.query(
        `SELECT 1 FROM public.medicines WHERE item_code = $1 OR barcode = $1 LIMIT 1`,
        [itemCode]
      );
      if (codeClash.rows.length > 0) itemCode = `${finalBarcode}-${itemPkNo}`;

      const medInsert = await client.query(
        `INSERT INTO public.medicines (
          id, item_pk_no, name, barcode, item_code, generic_name, generic, manufacturer, manufacturer_id,
          category, unit, uom_name, dosage_form, strength,
          unit_price, mrp, sell_price, ${tradeCol},
          product_class_id, product_family_id,
          approved, is_active, demand_flag, expirable,
          tenant_id, created_at, updated_at
        ) VALUES (
          gen_random_uuid(), $1, $2, $3, $4, $5, $5, $6, $7,
          'MEDICINE', 'Pcs', 'Pcs', $8, $9,
          $10, $10, $10, $11,
          $12, $13,
          true, true, true, true,
          $14, NOW(), NOW()
        ) RETURNING id`,
        [
          itemPkNo,
          med.brand_name,
          itemCode,
          itemCode,
          med.generic_name || null,
          med.manufacturer || null,
          manufacturerId,
          dosageName,
          med.strength || null,
          mrp,
          costPrice,
          productClassId,
          productFamilyId,
          tenantId,
        ]
      );
      medicineId = medInsert.rows[0].id;
    }

    // 6. If initial stock is specified, create batch stock using canonical EDI helpers
    let stockAdded = false;
    const qty = stockOptions?.quantity ? Number(stockOptions.quantity) : 0;
    if (qty > 0) {
      let locId = stockOptions?.locationId;
      if (!locId) {
        const locRes = await client.query(
          `SELECT id FROM public.locations WHERE tenant_id = $1 AND is_active = true ORDER BY created_at ASC LIMIT 1`,
          [tenantId]
        );
        locId = locRes.rows[0]?.id;
      }
      const batchNo = stockOptions?.batchNumber || `B${Date.now().toString().slice(-6)}`;
      const expDate = stockOptions?.expiryDate || '2028-12-31';

      if (locId) {
        const stockdtlPkNo = await getOrCreateBatch(
          medicineId,
          batchNo,
          expDate,
          costPrice,
          mrp,
          0,
          locId,
          1,
          client
        );
        await updateBatchQuantity(stockdtlPkNo, qty, 'opening_stock', 1, client);
        stockAdded = true;
      }
    }

    await client.query('COMMIT');
    return { medicineId, stockAdded };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
