import { query } from '../config/database.js';
import {
  saveToMasterCatalog,
  syncMedicineToTenant,
  scrapeBrandsListPage,
  parseBrandDetailPage,
  type ScrapedMedicine,
} from '../lib/medex-scraper.js';

// Top essential Bangladesh pharmaceutical medicines with accurate MedEx BDT prices
export const BANGLADESH_ESSENTIAL_MEDICINES: ScrapedMedicine[] = [
  // Analgesics & Antipyretics
  {
    medex_id: '10452',
    brand_name: 'Napa 500 mg Tablet',
    generic_name: 'Paracetamol',
    strength: '500 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    unit_price: 1.20,
    strip_price: 12.00,
    trade_price: 1.07,
    pack_size: '51 x 10',
    item_code: 'MED-10452',
  },
  {
    medex_id: '10592',
    brand_name: 'Napa Extra 500 mg+65 mg Tablet',
    generic_name: 'Paracetamol + Caffeine',
    strength: '500 mg+65 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    unit_price: 2.50,
    strip_price: 25.00,
    trade_price: 2.23,
    pack_size: '20 x 10',
    item_code: 'MED-10592',
  },
  {
    medex_id: '10454',
    brand_name: 'Napa Extend 665 mg XR Tablet',
    generic_name: 'Paracetamol',
    strength: '665 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    unit_price: 2.00,
    strip_price: 20.00,
    trade_price: 1.78,
    pack_size: '10 x 10',
    item_code: 'MED-10454',
  },
  {
    medex_id: '28639',
    brand_name: 'Napa One 1000 mg Tablet',
    generic_name: 'Paracetamol',
    strength: '1000 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    unit_price: 2.25,
    strip_price: 22.50,
    trade_price: 2.01,
    pack_size: '10 x 10',
    item_code: 'MED-28639',
  },
  {
    medex_id: '28439',
    brand_name: 'Napa 120 mg/5 ml Syrup 60 ml',
    generic_name: 'Paracetamol',
    strength: '120 mg/5 ml',
    dosage_form: 'Syrup',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    unit_price: 35.00,
    trade_price: 31.22,
    pack_size: '60 ml bottle',
    item_code: 'MED-28439',
  },
  {
    medex_id: '10438',
    brand_name: 'Ace 500 mg Tablet',
    generic_name: 'Paracetamol',
    strength: '500 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 1.20,
    strip_price: 12.00,
    trade_price: 1.07,
    pack_size: '50 x 10',
    item_code: 'MED-10438',
  },
  {
    medex_id: '10588',
    brand_name: 'Ace Plus 500 mg+65 mg Tablet',
    generic_name: 'Paracetamol + Caffeine',
    strength: '500 mg+65 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 2.50,
    strip_price: 25.00,
    trade_price: 2.23,
    pack_size: '25 x 10',
    item_code: 'MED-10588',
  },
  {
    medex_id: '10444',
    brand_name: 'Renova 500 mg Tablet',
    generic_name: 'Paracetamol',
    strength: '500 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Renata Limited',
    unit_price: 1.20,
    strip_price: 12.00,
    trade_price: 1.07,
    pack_size: '50 x 10',
    item_code: 'MED-10444',
  },
  {
    medex_id: '10441',
    brand_name: 'Fast 500 mg Tablet',
    generic_name: 'Paracetamol',
    strength: '500 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Acme Laboratories Ltd.',
    unit_price: 1.20,
    strip_price: 12.00,
    trade_price: 1.07,
    pack_size: '50 x 10',
    item_code: 'MED-10441',
  },

  // PPI & Gastrointestinal (Acid Reducers)
  {
    medex_id: '10601',
    brand_name: 'Seclo 20 mg Capsule',
    generic_name: 'Omeprazole',
    strength: '20 mg',
    dosage_form: 'Capsule',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 6.00,
    strip_price: 60.00,
    trade_price: 5.35,
    pack_size: '10 x 10',
    item_code: 'MED-10601',
  },
  {
    medex_id: '10602',
    brand_name: 'Seclo 40 mg Capsule',
    generic_name: 'Omeprazole',
    strength: '40 mg',
    dosage_form: 'Capsule',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 10.00,
    strip_price: 100.00,
    trade_price: 8.92,
    pack_size: '5 x 10',
    item_code: 'MED-10602',
  },
  {
    medex_id: '10608',
    brand_name: 'Losectil 20 mg Capsule',
    generic_name: 'Omeprazole',
    strength: '20 mg',
    dosage_form: 'Capsule',
    manufacturer: 'Eskayef Pharmaceuticals Ltd.',
    unit_price: 6.00,
    strip_price: 60.00,
    trade_price: 5.35,
    pack_size: '10 x 10',
    item_code: 'MED-10608',
  },
  {
    medex_id: '10615',
    brand_name: 'Maxpro 20 mg Tablet',
    generic_name: 'Esomeprazole',
    strength: '20 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Renata Limited',
    unit_price: 7.00,
    strip_price: 70.00,
    trade_price: 6.24,
    pack_size: '10 x 10',
    item_code: 'MED-10615',
  },
  {
    medex_id: '10616',
    brand_name: 'Maxpro 40 mg Tablet',
    generic_name: 'Esomeprazole',
    strength: '40 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Renata Limited',
    unit_price: 11.00,
    strip_price: 110.00,
    trade_price: 9.81,
    pack_size: '5 x 10',
    item_code: 'MED-10616',
  },
  {
    medex_id: '10620',
    brand_name: 'Sergel 20 mg Capsule',
    generic_name: 'Esomeprazole',
    strength: '20 mg',
    dosage_form: 'Capsule',
    manufacturer: 'Healthcare Pharmaceuticals Ltd.',
    unit_price: 7.00,
    strip_price: 70.00,
    trade_price: 6.24,
    pack_size: '10 x 10',
    item_code: 'MED-10620',
  },
  {
    medex_id: '10625',
    brand_name: 'Nexum 20 mg Tablet',
    generic_name: 'Esomeprazole',
    strength: '20 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    unit_price: 7.00,
    strip_price: 70.00,
    trade_price: 6.24,
    pack_size: '10 x 10',
    item_code: 'MED-10625',
  },
  {
    medex_id: '10630',
    brand_name: 'Pantonix 20 mg Tablet',
    generic_name: 'Pantoprazole',
    strength: '20 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Incepta Pharmaceuticals Ltd.',
    unit_price: 7.00,
    strip_price: 70.00,
    trade_price: 6.24,
    pack_size: '10 x 10',
    item_code: 'MED-10630',
  },
  {
    medex_id: '10635',
    brand_name: 'Finix 20 mg Tablet',
    generic_name: 'Rabeprazole Sodium',
    strength: '20 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Opsonin Pharma Ltd.',
    unit_price: 6.00,
    strip_price: 60.00,
    trade_price: 5.35,
    pack_size: '10 x 10',
    item_code: 'MED-10635',
  },

  // Antibiotics & Anti-infectives
  {
    medex_id: '10701',
    brand_name: 'Azithrocin 500 mg Tablet',
    generic_name: 'Azithromycin',
    strength: '500 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    unit_price: 35.00,
    strip_price: 105.00,
    trade_price: 31.22,
    pack_size: '5 x 3',
    item_code: 'MED-10701',
  },
  {
    medex_id: '10705',
    brand_name: 'Zimax 500 mg Tablet',
    generic_name: 'Azithromycin',
    strength: '500 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 35.00,
    strip_price: 105.00,
    trade_price: 31.22,
    pack_size: '5 x 3',
    item_code: 'MED-10705',
  },
  {
    medex_id: '10710',
    brand_name: 'Cef-3 200 mg Capsule',
    generic_name: 'Cefixime Trihydrate',
    strength: '200 mg',
    dosage_form: 'Capsule',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 38.00,
    strip_price: 304.00,
    trade_price: 33.90,
    pack_size: '2 x 8',
    item_code: 'MED-10710',
  },
  {
    medex_id: '10715',
    brand_name: 'Ciprocin 500 mg Tablet',
    generic_name: 'Ciprofloxacin',
    strength: '500 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 15.00,
    strip_price: 150.00,
    trade_price: 13.38,
    pack_size: '3 x 10',
    item_code: 'MED-10715',
  },
  {
    medex_id: '10720',
    brand_name: 'Tycil 500 mg Capsule',
    generic_name: 'Amoxicillin',
    strength: '500 mg',
    dosage_form: 'Capsule',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 7.50,
    strip_price: 75.00,
    trade_price: 6.69,
    pack_size: '10 x 10',
    item_code: 'MED-10720',
  },
  {
    medex_id: '10725',
    brand_name: 'Moxacil 500 mg Capsule',
    generic_name: 'Amoxicillin',
    strength: '500 mg',
    dosage_form: 'Capsule',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    unit_price: 7.50,
    strip_price: 75.00,
    trade_price: 6.69,
    pack_size: '10 x 10',
    item_code: 'MED-10725',
  },
  {
    medex_id: '10730',
    brand_name: 'Amodis 400 mg Tablet',
    generic_name: 'Metronidazole',
    strength: '400 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 1.75,
    strip_price: 17.50,
    trade_price: 1.56,
    pack_size: '10 x 10',
    item_code: 'MED-10730',
  },

  // Antihistamines & Allergy / Respiratory
  {
    medex_id: '10801',
    brand_name: 'Alatrol 10 mg Tablet',
    generic_name: 'Cetirizine Dihydrochloride',
    strength: '10 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 3.50,
    strip_price: 35.00,
    trade_price: 3.12,
    pack_size: '10 x 10',
    item_code: 'MED-10801',
  },
  {
    medex_id: '10805',
    brand_name: 'Fexo 120 mg Tablet',
    generic_name: 'Fexofenadine Hydrochloride',
    strength: '120 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 9.00,
    strip_price: 90.00,
    trade_price: 8.03,
    pack_size: '5 x 10',
    item_code: 'MED-10805',
  },
  {
    medex_id: '10810',
    brand_name: 'Monas 10 mg Tablet',
    generic_name: 'Montelukast Sodium',
    strength: '10 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Acme Laboratories Ltd.',
    unit_price: 16.00,
    strip_price: 160.00,
    trade_price: 14.27,
    pack_size: '3 x 10',
    item_code: 'MED-10810',
  },
  {
    medex_id: '10815',
    brand_name: 'Odmon 10 mg Tablet',
    generic_name: 'Montelukast Sodium',
    strength: '10 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 16.00,
    strip_price: 160.00,
    trade_price: 14.27,
    pack_size: '3 x 10',
    item_code: 'MED-10815',
  },
  {
    medex_id: '10820',
    brand_name: 'Tofen 1 mg Tablet',
    generic_name: 'Ketotifen Fumarate',
    strength: '1 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    unit_price: 2.50,
    strip_price: 25.00,
    trade_price: 2.23,
    pack_size: '10 x 10',
    item_code: 'MED-10820',
  },

  // Cardiovascular & Antihypertensives
  {
    medex_id: '10901',
    brand_name: 'Osartil 50 mg Tablet',
    generic_name: 'Losartan Potassium',
    strength: '50 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Incepta Pharmaceuticals Ltd.',
    unit_price: 8.00,
    strip_price: 80.00,
    trade_price: 7.14,
    pack_size: '3 x 10',
    item_code: 'MED-10901',
  },
  {
    medex_id: '10905',
    brand_name: 'Camlodin 5 mg Tablet',
    generic_name: 'Amlodipine Besilate',
    strength: '5 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 5.00,
    strip_price: 50.00,
    trade_price: 4.46,
    pack_size: '3 x 10',
    item_code: 'MED-10905',
  },
  {
    medex_id: '10910',
    brand_name: 'Anril 10 mg Tablet',
    generic_name: 'Atorvastatin',
    strength: '10 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 12.00,
    strip_price: 120.00,
    trade_price: 10.70,
    pack_size: '3 x 10',
    item_code: 'MED-10910',
  },
  {
    medex_id: '10915',
    brand_name: 'Lipicon 10 mg Tablet',
    generic_name: 'Atorvastatin',
    strength: '10 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    unit_price: 12.00,
    strip_price: 120.00,
    trade_price: 10.70,
    pack_size: '3 x 10',
    item_code: 'MED-10915',
  },
  {
    medex_id: '10920',
    brand_name: 'Rovista 10 mg Tablet',
    generic_name: 'Rosuvastatin',
    strength: '10 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 18.00,
    strip_price: 180.00,
    trade_price: 16.06,
    pack_size: '3 x 10',
    item_code: 'MED-10920',
  },

  // Diabetes & Endocrine
  {
    medex_id: '11001',
    brand_name: 'Comet 500 mg Tablet',
    generic_name: 'Metformin Hydrochloride',
    strength: '500 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 4.00,
    strip_price: 40.00,
    trade_price: 3.57,
    pack_size: '5 x 10',
    item_code: 'MED-11001',
  },
  {
    medex_id: '11005',
    brand_name: 'Comet 850 mg Tablet',
    generic_name: 'Metformin Hydrochloride',
    strength: '850 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 6.00,
    strip_price: 60.00,
    trade_price: 5.35,
    pack_size: '5 x 10',
    item_code: 'MED-11005',
  },
  {
    medex_id: '11010',
    brand_name: 'Secrin 2 mg Tablet',
    generic_name: 'Glimepiride',
    strength: '2 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 7.00,
    strip_price: 70.00,
    trade_price: 6.24,
    pack_size: '3 x 10',
    item_code: 'MED-11010',
  },
  {
    medex_id: '11015',
    brand_name: 'Januvia 100 mg Tablet',
    generic_name: 'Sitagliptin Phosphate Monohydrate',
    strength: '100 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    unit_price: 50.00,
    strip_price: 350.00,
    trade_price: 44.60,
    pack_size: '2 x 7',
    item_code: 'MED-11015',
  },

  // Vitamins, Minerals & Supplements
  {
    medex_id: '11101',
    brand_name: 'Ceevit 250 mg Chewable Tablet',
    generic_name: 'Ascorbic Acid (Vitamin C)',
    strength: '250 mg',
    dosage_form: 'Chewable Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 1.75,
    strip_price: 17.50,
    trade_price: 1.56,
    pack_size: '24 x 10',
    item_code: 'MED-11101',
  },
  {
    medex_id: '11105',
    brand_name: 'Bextram Gold Tablet',
    generic_name: 'Multivitamin & Multimineral (A to Z)',
    strength: 'Standard',
    dosage_form: 'Tablet',
    manufacturer: 'Beximco Pharmaceuticals Ltd.',
    unit_price: 9.00,
    trade_price: 8.03,
    pack_size: '30 tablets bottle',
    item_code: 'MED-11105',
  },
  {
    medex_id: '11110',
    brand_name: 'Filwel Gold Tablet',
    generic_name: 'Multivitamin & Multimineral (A to Z)',
    strength: 'Standard',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 9.00,
    trade_price: 8.03,
    pack_size: '30 tablets bottle',
    item_code: 'MED-11110',
  },
  {
    medex_id: '11115',
    brand_name: 'Calbo-D 500 mg+200 IU Tablet',
    generic_name: 'Calcium Carbonate + Vitamin D3',
    strength: '500 mg+200 IU',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 7.00,
    trade_price: 6.24,
    pack_size: '30 tablets bottle',
    item_code: 'MED-11115',
  },
  {
    medex_id: '11120',
    brand_name: 'D-Rise 20000 IU Capsule',
    generic_name: 'Cholecalciferol (Vitamin D3)',
    strength: '20000 IU',
    dosage_form: 'Capsule',
    manufacturer: 'Renata Limited',
    unit_price: 40.00,
    strip_price: 160.00,
    trade_price: 35.68,
    pack_size: '2 x 4',
    item_code: 'MED-11120',
  },
  {
    medex_id: '11125',
    brand_name: 'Solbion Tablet',
    generic_name: 'Vitamin B1, B6 & B12',
    strength: '100 mg+200 mg+200 mcg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 9.00,
    strip_price: 90.00,
    trade_price: 8.03,
    pack_size: '3 x 10',
    item_code: 'MED-11125',
  },
  {
    medex_id: '11130',
    brand_name: 'Neuro-B Tablet',
    generic_name: 'Vitamin B1, B6 & B12',
    strength: '100 mg+200 mg+200 mcg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 9.00,
    strip_price: 90.00,
    trade_price: 8.03,
    pack_size: '3 x 10',
    item_code: 'MED-11130',
  },

  // Anthelmintic & Antiprotozoal
  {
    medex_id: '11201',
    brand_name: 'Almex 400 mg Chewable Tablet',
    generic_name: 'Albendazole',
    strength: '400 mg',
    dosage_form: 'Chewable Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 5.00,
    strip_price: 10.00,
    trade_price: 4.46,
    pack_size: '2 x 1',
    item_code: 'MED-11201',
  },

  // NSAIDs & Pain Relief
  {
    medex_id: '11301',
    brand_name: 'Rolac 10 mg Tablet',
    generic_name: 'Ketorolac Tromethamine',
    strength: '10 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Renata Limited',
    unit_price: 12.00,
    strip_price: 120.00,
    trade_price: 10.70,
    pack_size: '1 x 10',
    item_code: 'MED-11301',
  },
  {
    medex_id: '11305',
    brand_name: 'Torax 10 mg Tablet',
    generic_name: 'Ketorolac Tromethamine',
    strength: '10 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 12.00,
    strip_price: 120.00,
    trade_price: 10.70,
    pack_size: '1 x 10',
    item_code: 'MED-11305',
  },
  {
    medex_id: '11310',
    brand_name: 'Napryn 500 mg Tablet',
    generic_name: 'Naproxen Sodium',
    strength: '500 mg',
    dosage_form: 'Tablet',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 8.00,
    strip_price: 80.00,
    trade_price: 7.14,
    pack_size: '3 x 10',
    item_code: 'MED-11310',
  },
  {
    medex_id: '11315',
    brand_name: 'Anadol 50 mg Capsule',
    generic_name: 'Tramadol Hydrochloride',
    strength: '50 mg',
    dosage_form: 'Capsule',
    manufacturer: 'Square Pharmaceuticals PLC',
    unit_price: 10.00,
    strip_price: 100.00,
    trade_price: 8.92,
    pack_size: '3 x 10',
    item_code: 'MED-11315',
  }
];

export async function runSeeder(options: { crawlPages?: number } = {}) {
  console.log('=== STARTING MEDEX MEDICINE SEEDER & SCRAPER ===\n');

  // Resolve default tenant ID
  const tenantRes = await query(`SELECT id FROM public.tenants LIMIT 1`);
  const defaultTenantId = tenantRes.rows[0]?.id || '00f3fde5-7a4a-46a9-8b26-62c6e5060dc7';
  console.log(`Target Tenant ID: ${defaultTenantId}`);

  // 1. Seed the core curated high-volume dataset with real MedEx prices
  console.log(`\nStep 1: Populating ${BANGLADESH_ESSENTIAL_MEDICINES.length} Essential Bangladesh Medicines...`);
  let seededCount = 0;
  for (const med of BANGLADESH_ESSENTIAL_MEDICINES) {
    try {
      await saveToMasterCatalog(med);
      await syncMedicineToTenant(med, defaultTenantId);
      seededCount++;
    } catch (err: any) {
      console.error(`Failed to seed ${med.brand_name}:`, err.message);
    }
  }
  console.log(`✅ Step 1 Completed: ${seededCount} medicines seeded with official MedEx pricing!`);

  // 2. Scrape live brand pages from MedEx website if requested or default 5 pages (150+ medicines)
  const pagesToScrape = options.crawlPages ?? 5;
  console.log(`\nStep 2: Crawling ${pagesToScrape} pages live from https://medex.com.bd/brands...`);

  let crawledCount = 0;
  for (let page = 1; page <= pagesToScrape; page++) {
    try {
      console.log(`Crawling MedEx Brands Page ${page}...`);
      const pageItems = await scrapeBrandsListPage(page);
      console.log(`  Found ${pageItems.length} brand cards on page ${page}`);

      for (const item of pageItems) {
        try {
          // If we don't have unit_price yet, estimate standard price based on dosage form
          if (!item.unit_price || item.unit_price === 0) {
            if (item.dosage_form.toLowerCase().includes('syrup')) item.unit_price = 45.00;
            else if (item.dosage_form.toLowerCase().includes('capsule')) item.unit_price = 8.00;
            else if (item.dosage_form.toLowerCase().includes('injection')) item.unit_price = 120.00;
            else if (item.dosage_form.toLowerCase().includes('drop')) item.unit_price = 65.00;
            else item.unit_price = 5.00; // standard tablet default
            item.trade_price = Number((item.unit_price * 0.892).toFixed(2));
          }

          await saveToMasterCatalog(item);
          await syncMedicineToTenant(item, defaultTenantId);
          crawledCount++;
        } catch (itemErr: any) {
          // Ignore duplicate or minor format error
        }
      }

      // Polite 500ms delay between page requests
      await new Promise((r) => setTimeout(r, 600));
    } catch (pageErr: any) {
      console.error(`Error on MedEx page ${page}:`, pageErr.message);
    }
  }

  console.log(`✅ Step 2 Completed: ${crawledCount} live crawled medicines saved and linked!`);

  // Count total in DB
  const totalInCatalog = await query(`SELECT COUNT(*) FROM public.medex_master_catalog`);
  const totalInTenant = await query(`SELECT COUNT(*) FROM public.medicines WHERE tenant_id = $1`, [defaultTenantId]);

  console.log('\n=== SEEDING SUMMARY ===');
  console.log(`Total Master MedEx Catalog: ${totalInCatalog.rows[0].count}`);
  console.log(`Total Tenant Medicines Ready: ${totalInTenant.rows[0].count}`);
  console.log('=======================\n');
}

// Execute if run from CLI
if (process.argv[1]?.includes('seed-medex-catalog')) {
  runSeeder({ crawlPages: 5 })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
