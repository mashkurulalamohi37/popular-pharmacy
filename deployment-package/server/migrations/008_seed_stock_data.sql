-- Seed medicines and batches with stock for testing
-- This migration inserts sample medicines and batches with stock quantities

-- Same column as 012_extend_medicines_table.sql (runs later); needed so seeds work on DBs that only ran migrations 001–007.
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS approved BOOLEAN DEFAULT false;

-- Insert sample medicines (matching the report data)
-- `approved` is required on extended schemas (see 012_extend_medicines_table.sql); seed rows are pre-approved for demos.
-- Explicit `id` avoids failures when `id` has no default on some legacy databases.
INSERT INTO public.medicines (id, barcode, name, category, unit, is_active, approved)
SELECT gen_random_uuid(), v.barcode, v.name, v.category, v.unit, v.is_active, v.approved
FROM (VALUES
  ('M01000001', '5 Amino Salicylic Acid 400mg', 'MEDICINE', 'Nos', true, true),
  ('M01000003', 'Aceclofenac 100 mg', 'MEDICINE', 'Nos', true, true),
  ('M01000004', 'Acetazolamide 250 mg', 'MEDICINE', 'Nos', true, true),
  ('M01000005', 'Acyclovir 200 mg', 'MEDICINE', 'Nos', true, true),
  ('M01000006', 'Acyclovir 400 mg', 'MEDICINE', 'Nos', true, true),
  ('M01000007', 'Adefovir Dipivoxil 10 mg', 'MEDICINE', 'Nos', true, true),
  ('M01000008', 'Alarginine, Folic acid, VitaB12, VitaB6, Selenium With Micronutrients Diatary Suppliment (Ovocare For', 'MEDICINE', 'Nos', true, true),
  ('M01000009', 'Albendazole 400 mg', 'MEDICINE', 'Nos', true, true),
  ('M01000010', 'Alendronate Sodium 70 mg +Cholecalciferol 2800', 'MEDICINE', 'Nos', true, true),
  ('M01000011', 'Alfuzosin HCL 10 mg', 'MEDICINE', 'Nos', true, true),
  ('M01000012', 'Allopurinol 100 mg', 'MEDICINE', 'Nos', true, true),
  ('M01000013', 'Allylestrenol 5 mg', 'MEDICINE', 'Nos', true, true),
  ('M01000014', 'Almitrine bismesylate30 mg+Raubasine 10 mg (Truxil)', 'MEDICINE', 'Nos', true, true),
  ('M01000016', 'Alprazolam 0.5 mg', 'MEDICINE', 'Nos', true, true),
  ('M01000017', 'Alprazolam 0.25 mg', 'MEDICINE', 'Nos', true, true),
  ('M01000018', 'Alprazolom 1 mg', 'MEDICINE', 'Nos', true, true),
  ('M01000019', 'Aluminium Hydroxide + Magnesium + Simethicon', 'MEDICINE', 'Nos', true, true),
  ('M01000020', 'Aluminium Hydroxide + Magnesium Hydroxide', 'MEDICINE', 'Nos', true, true),
  ('M02000011', 'Amlodipine 5 mg Tab', 'MEDICINE', 'Nos', true, true)
) AS v(barcode, name, category, unit, is_active, approved)
WHERE NOT EXISTS (
  SELECT 1 FROM public.medicines m WHERE m.barcode = v.barcode
);

-- Get the first location (or create one if none exists)
DO $$
DECLARE
  v_location_id UUID;
  v_medicine_id UUID;
BEGIN
  -- Get or create a location
  SELECT id INTO v_location_id FROM public.locations WHERE is_active = true LIMIT 1;
  
  IF v_location_id IS NULL THEN
    INSERT INTO public.locations (name, is_active) VALUES ('Medicine Store BGHD', true) RETURNING id INTO v_location_id;
  END IF;

  -- Insert batches for medicines with stock (no ON CONFLICT: unique constraint may be absent on older DBs)
  -- Acetazolamide 250 mg - 100 stock
  SELECT id INTO v_medicine_id FROM public.medicines WHERE barcode = 'M01000004';
  IF v_medicine_id IS NOT NULL THEN
    UPDATE public.batches SET quantity = 100, mrp = 50.00, cost_price = 40.00, expiry_date = '2028-08-29'::date
    WHERE medicine_id = v_medicine_id AND location_id = v_location_id AND batch_number = 'M010000040828';
    IF NOT FOUND THEN
      INSERT INTO public.batches (id, medicine_id, location_id, batch_number, expiry_date, mrp, cost_price, quantity)
      VALUES (gen_random_uuid(), v_medicine_id, v_location_id, 'M010000040828', '2028-08-29', 50.00, 40.00, 100);
    END IF;
  END IF;

  -- Albendazole 400 mg - 2208 stock
  SELECT id INTO v_medicine_id FROM public.medicines WHERE barcode = 'M01000009';
  IF v_medicine_id IS NOT NULL THEN
    UPDATE public.batches SET quantity = 2208, mrp = 25.00, cost_price = 20.00, expiry_date = '2025-01-25'::date
    WHERE medicine_id = v_medicine_id AND location_id = v_location_id AND batch_number = 'M010000090125';
    IF NOT FOUND THEN
      INSERT INTO public.batches (id, medicine_id, location_id, batch_number, expiry_date, mrp, cost_price, quantity)
      VALUES (gen_random_uuid(), v_medicine_id, v_location_id, 'M010000090125', '2025-01-25', 25.00, 20.00, 2208);
    END IF;
  END IF;

  -- Alprazolam 0.25 mg - 100 stock
  SELECT id INTO v_medicine_id FROM public.medicines WHERE barcode = 'M01000017';
  IF v_medicine_id IS NOT NULL THEN
    UPDATE public.batches SET quantity = 100, mrp = 30.00, cost_price = 25.00, expiry_date = '2026-06-30'::date
    WHERE medicine_id = v_medicine_id AND location_id = v_location_id AND batch_number = 'M010000170630';
    IF NOT FOUND THEN
      INSERT INTO public.batches (id, medicine_id, location_id, batch_number, expiry_date, mrp, cost_price, quantity)
      VALUES (gen_random_uuid(), v_medicine_id, v_location_id, 'M010000170630', '2026-06-30', 30.00, 25.00, 100);
    END IF;
  END IF;

  -- Aluminium Hydroxide + Magnesium + Simethicon - 2400 stock
  SELECT id INTO v_medicine_id FROM public.medicines WHERE barcode = 'M01000019';
  IF v_medicine_id IS NOT NULL THEN
    UPDATE public.batches SET quantity = 2400, mrp = 45.00, cost_price = 35.00, expiry_date = '2025-04-15'::date
    WHERE medicine_id = v_medicine_id AND location_id = v_location_id AND batch_number = 'M010000190415';
    IF NOT FOUND THEN
      INSERT INTO public.batches (id, medicine_id, location_id, batch_number, expiry_date, mrp, cost_price, quantity)
      VALUES (gen_random_uuid(), v_medicine_id, v_location_id, 'M010000190415', '2025-04-15', 45.00, 35.00, 2400);
    END IF;
  END IF;

  -- Aluminium Hydroxide + Magnesium Hydroxide - 3000 stock
  SELECT id INTO v_medicine_id FROM public.medicines WHERE barcode = 'M01000020';
  IF v_medicine_id IS NOT NULL THEN
    UPDATE public.batches SET quantity = 3000, mrp = 40.00, cost_price = 30.00, expiry_date = '2025-05-20'::date
    WHERE medicine_id = v_medicine_id AND location_id = v_location_id AND batch_number = 'M010000200520';
    IF NOT FOUND THEN
      INSERT INTO public.batches (id, medicine_id, location_id, batch_number, expiry_date, mrp, cost_price, quantity)
      VALUES (gen_random_uuid(), v_medicine_id, v_location_id, 'M010000200520', '2025-05-20', 40.00, 30.00, 3000);
    END IF;
  END IF;

  -- Amlodipine 5 mg Tab - add some stock
  SELECT id INTO v_medicine_id FROM public.medicines WHERE barcode = 'M02000011';
  IF v_medicine_id IS NOT NULL THEN
    UPDATE public.batches SET quantity = 500, mrp = 35.00, cost_price = 28.00, expiry_date = '2026-01-01'::date
    WHERE medicine_id = v_medicine_id AND location_id = v_location_id AND batch_number = 'M020000110101';
    IF NOT FOUND THEN
      INSERT INTO public.batches (id, medicine_id, location_id, batch_number, expiry_date, mrp, cost_price, quantity)
      VALUES (gen_random_uuid(), v_medicine_id, v_location_id, 'M020000110101', '2026-01-01', 35.00, 28.00, 500);
    END IF;
  END IF;

END $$;

