-- Fill every sidebar list: missing tables/columns + 22 demo rows per list.
-- Safe to re-run. After apply: docker restart mediflow_backend

-- ========== Shared columns ==========
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS net_amount NUMERIC(12,2);
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS amount_due NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS amount_received NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS grand_total NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'completed';
UPDATE public.sales SET net_amount = grand_total WHERE net_amount IS NULL;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS advance_balance NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS opening_payable NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'approved';
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS challan_no TEXT;
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS grn_type TEXT;
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS total_amount NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS amount_due NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.purchase_order_items ADD COLUMN IF NOT EXISTS quantity_received INTEGER DEFAULT 0;
ALTER TABLE public.purchase_order_items ADD COLUMN IF NOT EXISTS unit_price NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.purchase_order_items ADD COLUMN IF NOT EXISTS line_total NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS reference_id TEXT;
ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS reference_type TEXT;
ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS approved_by UUID;
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS chalan_no TEXT;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS approved_by UUID;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS tenant_id UUID;

CREATE TABLE IF NOT EXISTS public.initial_capital (
  id VARCHAR PRIMARY KEY, amount DOUBLE PRECISION NOT NULL, description TEXT,
  set_by VARCHAR NOT NULL, created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payments (
  id VARCHAR PRIMARY KEY, customer_id VARCHAR, supplier_id VARCHAR, amount FLOAT NOT NULL,
  payment_date TIMESTAMPTZ NOT NULL DEFAULT now(), payment_method VARCHAR NOT NULL,
  description TEXT, reference_number VARCHAR, created_by VARCHAR, created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.prescription_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id UUID NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
  medicine_id UUID, medicine_name TEXT NOT NULL, dosage TEXT, frequency TEXT, duration TEXT,
  prescribed_quantity INTEGER NOT NULL DEFAULT 1, delivered_quantity INTEGER DEFAULT 0,
  pending_quantity INTEGER DEFAULT 1,
  status_flags TEXT[], created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.prescription_items ADD COLUMN IF NOT EXISTS dosage TEXT;
ALTER TABLE public.prescription_items ADD COLUMN IF NOT EXISTS frequency TEXT;
ALTER TABLE public.prescription_items ADD COLUMN IF NOT EXISTS duration TEXT;
ALTER TABLE public.prescription_items ADD COLUMN IF NOT EXISTS prescribed_quantity INTEGER DEFAULT 1;
ALTER TABLE public.prescription_items ADD COLUMN IF NOT EXISTS delivered_quantity INTEGER DEFAULT 0;
ALTER TABLE public.prescription_items ADD COLUMN IF NOT EXISTS pending_quantity INTEGER;
ALTER TABLE public.prescription_items ADD COLUMN IF NOT EXISTS status_flags TEXT[];

CREATE TABLE IF NOT EXISTS public.stock_adjustment_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  adjustment_id UUID NOT NULL REFERENCES public.stock_adjustments(id) ON DELETE CASCADE,
  medicine_id UUID, batch_id UUID, adjusted_qty NUMERIC(12,2) NOT NULL DEFAULT 0,
  adjust_type TEXT, adjust_reason TEXT, remarks TEXT, created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.edi_itemstock_dtl (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  medicine_id UUID, batch_no TEXT, expiry_date DATE, balance_qty NUMERIC(12,2) DEFAULT 0
);

-- ========== Returns ==========
CREATE TABLE IF NOT EXISTS public.sales_return_orders (
  id VARCHAR PRIMARY KEY, sr_number VARCHAR UNIQUE NOT NULL, customer_id UUID, customer_name VARCHAR,
  sale_id UUID, status VARCHAR DEFAULT 'pending', notes TEXT, total_amount FLOAT DEFAULT 0,
  store_id UUID, created_by UUID, approved_by UUID, approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.sales_return_items (
  id VARCHAR PRIMARY KEY,
  sales_return_order_id VARCHAR NOT NULL REFERENCES public.sales_return_orders(id) ON DELETE CASCADE,
  medicine_id UUID, quantity INTEGER NOT NULL, unit_price FLOAT NOT NULL, total_price FLOAT NOT NULL,
  reason TEXT, sale_item_id UUID, created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.sales_return_items ADD COLUMN IF NOT EXISTS sale_item_id UUID;

CREATE TABLE IF NOT EXISTS public.purchase_return_orders (
  id VARCHAR PRIMARY KEY, pr_number VARCHAR UNIQUE NOT NULL, supplier_id UUID,
  status VARCHAR DEFAULT 'pending', notes TEXT, total_amount FLOAT DEFAULT 0, store_id UUID,
  created_by UUID, approved_by UUID, approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.purchase_return_items (
  id VARCHAR PRIMARY KEY,
  purchase_return_order_id VARCHAR NOT NULL REFERENCES public.purchase_return_orders(id) ON DELETE CASCADE,
  medicine_id UUID, quantity INTEGER NOT NULL, unit_price FLOAT NOT NULL, total_price FLOAT NOT NULL,
  reason TEXT, notes TEXT, batch_id UUID, batch_number TEXT, grn_number TEXT,
  free_qty NUMERIC(18,4) DEFAULT 0, trade_price NUMERIC(18,4), mrp NUMERIC(18,4),
  discount_type TEXT DEFAULT 'none', discount_value NUMERIC(18,4) DEFAULT 0,
  tax_type TEXT DEFAULT 'none', tax_value NUMERIC(18,4) DEFAULT 0,
  vat_type TEXT DEFAULT 'none', vat_value NUMERIC(18,4) DEFAULT 0,
  discount_amount NUMERIC(18,4) DEFAULT 0, tax_amount NUMERIC(18,4) DEFAULT 0,
  vat_amount NUMERIC(18,4) DEFAULT 0, payable_amount NUMERIC(18,4), receive_qty INTEGER,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS batch_id UUID;
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS batch_number TEXT;
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS grn_number TEXT;
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS free_qty NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS trade_price NUMERIC(18,4);
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS mrp NUMERIC(18,4);
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS discount_type TEXT DEFAULT 'none';
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS discount_value NUMERIC(18,4);
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS tax_type TEXT DEFAULT 'none';
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS tax_value NUMERIC(18,4);
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS vat_type TEXT DEFAULT 'none';
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS vat_value NUMERIC(18,4);
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(18,4);
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(18,4);
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS vat_amount NUMERIC(18,4);
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS payable_amount NUMERIC(18,4);
ALTER TABLE public.purchase_return_items ADD COLUMN IF NOT EXISTS receive_qty INTEGER;

CREATE TABLE IF NOT EXISTS public.supplier_return_orders (
  id VARCHAR PRIMARY KEY, return_number VARCHAR UNIQUE NOT NULL, supplier_id UUID NOT NULL,
  status VARCHAR DEFAULT 'pending', notes TEXT, total_amount FLOAT DEFAULT 0, store_id UUID,
  created_by UUID, approved_by UUID, approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.supplier_return_items (
  id VARCHAR PRIMARY KEY,
  supplier_return_order_id VARCHAR NOT NULL REFERENCES public.supplier_return_orders(id) ON DELETE CASCADE,
  medicine_id UUID, quantity INTEGER NOT NULL, unit_price FLOAT NOT NULL, total_price FLOAT DEFAULT 0,
  reason TEXT, notes TEXT, batch_id UUID, batch_number TEXT, free_qty NUMERIC(18,4) DEFAULT 0,
  trade_price NUMERIC(18,4), mrp NUMERIC(18,4),
  discount_type TEXT DEFAULT 'none', discount_value NUMERIC(18,4) DEFAULT 0,
  tax_type TEXT DEFAULT 'none', tax_value NUMERIC(18,4) DEFAULT 0,
  vat_type TEXT DEFAULT 'none', vat_value NUMERIC(18,4) DEFAULT 0,
  discount_amount NUMERIC(18,4) DEFAULT 0, tax_amount NUMERIC(18,4) DEFAULT 0,
  vat_amount NUMERIC(18,4) DEFAULT 0, payable_amount NUMERIC(18,4), receive_qty INTEGER,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS total_price FLOAT DEFAULT 0;
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS batch_id UUID;
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS batch_number TEXT;
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS free_qty NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS trade_price NUMERIC(18,4);
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS mrp NUMERIC(18,4);
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS discount_type TEXT DEFAULT 'none';
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS discount_value NUMERIC(18,4);
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS tax_type TEXT DEFAULT 'none';
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS tax_value NUMERIC(18,4);
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS vat_type TEXT DEFAULT 'none';
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS vat_value NUMERIC(18,4);
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(18,4);
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(18,4);
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS vat_amount NUMERIC(18,4);
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS payable_amount NUMERIC(18,4);
ALTER TABLE public.supplier_return_items ADD COLUMN IF NOT EXISTS receive_qty INTEGER;

CREATE TABLE IF NOT EXISTS public.stock_return_receives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receive_number TEXT UNIQUE NOT NULL, grn_number TEXT, supplier_invoice_no TEXT,
  supplier_id UUID, location_id UUID NOT NULL, receive_date DATE DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'draft', notes TEXT, total_amount NUMERIC(14,2) DEFAULT 0,
  created_by UUID, submitted_at TIMESTAMPTZ, approved_at TIMESTAMPTZ, approved_by UUID,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.stock_return_receive_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receive_id UUID NOT NULL REFERENCES public.stock_return_receives(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL, batch_number TEXT, item_name TEXT, receive_qty INTEGER NOT NULL,
  rate NUMERIC(14,4) NOT NULL, total_amount NUMERIC(14,2) NOT NULL
);

-- ========== Requisitions ==========
CREATE TABLE IF NOT EXISTS public.edih_requisition_master (
  requisition_pk_no bigserial PRIMARY KEY,
  au_entry_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  au_entry_by int4 NOT NULL DEFAULT 1,
  au_entry_hospital_pk_no int8 NOT NULL DEFAULT 1,
  au_entry_session varchar(200) NOT NULL DEFAULT '',
  requisition_date timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  requisition_uid varchar(100) NOT NULL UNIQUE,
  status int4 DEFAULT 1,
  requisition_status int4 DEFAULT 0,
  notes text,
  submit_at timestamp,
  approved_at timestamp,
  requisition_from_store_uuid uuid,
  requisition_to_store_uuid uuid
);
ALTER TABLE public.edih_requisition_master ADD COLUMN IF NOT EXISTS requisition_from_store_uuid uuid;
ALTER TABLE public.edih_requisition_master ADD COLUMN IF NOT EXISTS requisition_to_store_uuid uuid;
ALTER TABLE public.edih_requisition_master ADD COLUMN IF NOT EXISTS requisition_status int4 DEFAULT 0;
ALTER TABLE public.edih_requisition_master ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE public.edih_requisition_master ADD COLUMN IF NOT EXISTS submit_at timestamp;
ALTER TABLE public.edih_requisition_master ADD COLUMN IF NOT EXISTS approved_at timestamp;

CREATE TABLE IF NOT EXISTS public.edih_requisition_details (
  requisitiondtl_pk_no bigserial PRIMARY KEY,
  au_entry_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  au_entry_by int4 NOT NULL DEFAULT 1,
  au_entry_hospital_pk_no int8 NOT NULL DEFAULT 1,
  au_entry_session varchar(200) NOT NULL DEFAULT '',
  item_pk_no int8 NOT NULL DEFAULT 1,
  item_name varchar(200),
  quantity float8 NOT NULL DEFAULT 0,
  requisition_pk_no int8 REFERENCES public.edih_requisition_master(requisition_pk_no) ON DELETE CASCADE,
  medicine_id_uuid uuid,
  current_stock float8 DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.requisition_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL, requisition_from UUID, requisition_to UUID,
  items JSONB NOT NULL DEFAULT '[]'::jsonb, created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.requisition_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requisition_pk_no bigint NOT NULL REFERENCES public.edih_requisition_master(requisition_pk_no) ON DELETE CASCADE,
  issue_number text NOT NULL UNIQUE, issue_date date NOT NULL DEFAULT CURRENT_DATE,
  issuing_location_id uuid NOT NULL, requesting_location_id uuid NOT NULL,
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.requisition_issue_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES public.requisition_issues(id) ON DELETE CASCADE,
  requisitiondtl_pk_no bigint NOT NULL,
  medicine_id uuid, batch_id text NOT NULL DEFAULT 'DEMO',
  issue_qty double precision NOT NULL DEFAULT 1, received_qty double precision NOT NULL DEFAULT 0
);

-- ========== Direct purchase ==========
CREATE SEQUENCE IF NOT EXISTS public.dpo_number_seq START WITH 1 INCREMENT BY 1;
CREATE TABLE IF NOT EXISTS public.direct_purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dpo_number TEXT NOT NULL UNIQUE, supplier_id UUID NOT NULL, location_id UUID NOT NULL,
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE, notes TEXT, status TEXT NOT NULL DEFAULT 'draft',
  total_amount NUMERIC(18,4) NOT NULL DEFAULT 0, invoice_no TEXT, tenant_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.direct_purchase_orders ADD COLUMN IF NOT EXISTS invoice_date DATE DEFAULT CURRENT_DATE;
ALTER TABLE public.direct_purchase_orders ADD COLUMN IF NOT EXISTS tenant_id UUID;
CREATE TABLE IF NOT EXISTS public.direct_purchase_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  header_id UUID NOT NULL REFERENCES public.direct_purchase_orders(id) ON DELETE CASCADE,
  line_no INT NOT NULL, medicine_id UUID NOT NULL, quantity NUMERIC(18,4) NOT NULL,
  unit_price NUMERIC(18,4) NOT NULL DEFAULT 0, line_amount NUMERIC(18,4) NOT NULL DEFAULT 0,
  expiry_date DATE NOT NULL, batch_number TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ========== Master data / billing ==========
CREATE TABLE IF NOT EXISTS public.product_classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL, description TEXT, sort_order INTEGER NOT NULL DEFAULT 0,
  requires_dosage_form BOOLEAN NOT NULL DEFAULT true, is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.product_families (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_class_id UUID NOT NULL REFERENCES public.product_classes(id) ON DELETE CASCADE,
  code VARCHAR(32) NOT NULL, name VARCHAR(200) NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_class_id, code)
);
CREATE TABLE IF NOT EXISTS public.product_segments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_family_id UUID NOT NULL REFERENCES public.product_families(id) ON DELETE CASCADE,
  code VARCHAR(32) NOT NULL, name VARCHAR(200) NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_family_id, code)
);

CREATE TABLE IF NOT EXISTS public.tenant_subscription_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL, amount NUMERIC(12,2) DEFAULT 0, currency TEXT DEFAULT 'BDT',
  status TEXT DEFAULT 'paid', invoice_number TEXT, reference_no TEXT, notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.tenant_subscription_orders ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'paid';
ALTER TABLE public.tenant_subscription_orders ADD COLUMN IF NOT EXISTS invoice_number TEXT;

CREATE TABLE IF NOT EXISTS public.tenant_subscription_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  order_id UUID, invoice_number TEXT NOT NULL, amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'BDT', status TEXT NOT NULL DEFAULT 'pending',
  due_date TIMESTAMPTZ, issued_at TIMESTAMPTZ NOT NULL DEFAULT now(), paid_at TIMESTAMPTZ,
  notes TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ========== Ecommerce schema (lists need FastAPI; tables so they are not missing) ==========
CREATE TABLE IF NOT EXISTS public.ecommerce_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id UUID NOT NULL UNIQUE, is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  delivery_radius_km NUMERIC(5,2) DEFAULT 10, min_order_amount NUMERIC(10,2) DEFAULT 0,
  delivery_charge NUMERIC(10,2) DEFAULT 40, auto_sync_inventory BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.ecommerce_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id UUID NOT NULL, medicine_id UUID NOT NULL, is_listed BOOLEAN NOT NULL DEFAULT TRUE,
  online_price NUMERIC(10,2), discount_percentage NUMERIC(5,2) DEFAULT 0,
  max_quantity_per_order INTEGER DEFAULT 10, featured BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(location_id, medicine_id)
);
CREATE TABLE IF NOT EXISTS public.delivery_executives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id UUID NOT NULL, name VARCHAR(100) NOT NULL, phone VARCHAR(20) NOT NULL,
  vehicle_number VARCHAR(20), is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.ecommerce_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number VARCHAR(50) NOT NULL UNIQUE, location_id UUID NOT NULL, customer_id UUID NOT NULL,
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0, final_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  delivery_address TEXT NOT NULL, customer_phone VARCHAR(20) NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'cod', payment_status TEXT NOT NULL DEFAULT 'pending',
  order_status TEXT NOT NULL DEFAULT 'pending', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.product_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ecommerce_product_id UUID NOT NULL, customer_id UUID NOT NULL,
  rating INTEGER NOT NULL DEFAULT 5, review_text TEXT, is_approved BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ========== Seed ==========
DO $$
DECLARE
  tid UUID; loc1 UUID; loc2 UUID; uid UUID; mid UUID; sid UUID; cid UUID; sale_id UUID;
  i INT; n INT; eid UUID; pid UUID; hid UUID; rpk BIGINT; oid UUID; epid UUID;
  recs TEXT[] := ARRAY['draft','submitted'];
  rec TEXT;
BEGIN
  SELECT id INTO tid FROM public.tenants WHERE upper(company_code) = 'MEDIFLOW-PROD' LIMIT 1;
  IF tid IS NULL THEN SELECT id INTO tid FROM public.tenants ORDER BY created_at ASC LIMIT 1; END IF;
  IF tid IS NULL THEN RAISE NOTICE 'No tenant'; RETURN; END IF;

  SELECT id INTO loc1 FROM public.locations WHERE tenant_id = tid ORDER BY created_at ASC LIMIT 1;
  IF loc1 IS NULL THEN
    INSERT INTO public.locations (name, address, phone, is_active, tenant_id)
    VALUES ('Main Store', 'Dhaka', '01710000000', true, tid) RETURNING id INTO loc1;
  END IF;
  SELECT id INTO loc2 FROM public.locations WHERE tenant_id = tid AND id <> loc1 ORDER BY created_at ASC LIMIT 1;
  IF loc2 IS NULL THEN
    INSERT INTO public.locations (name, address, phone, is_active, tenant_id)
    VALUES ('Branch Store', 'Chittagong', '01710000001', true, tid) RETURNING id INTO loc2;
  END IF;

  SELECT id INTO uid FROM auth.users WHERE lower(email) = 'admin@mediflow.com' LIMIT 1;
  SELECT id INTO sid FROM public.suppliers WHERE tenant_id = tid ORDER BY company_name ASC LIMIT 1;
  SELECT id INTO cid FROM public.customers WHERE tenant_id = tid ORDER BY name ASC LIMIT 1;
  SELECT id INTO mid FROM public.medicines WHERE tenant_id = tid AND COALESCE(category,'MEDICINE') = 'MEDICINE' ORDER BY name ASC LIMIT 1;
  SELECT id INTO sale_id FROM public.sales WHERE tenant_id = tid ORDER BY created_at ASC LIMIT 1;

  IF NOT EXISTS (SELECT 1 FROM public.initial_capital) THEN
    INSERT INTO public.initial_capital (id, amount, description, set_by)
    VALUES ('ic-prod-1', 100000, 'Opening capital', 'system');
  END IF;

  -- Customer dues + advance
  UPDATE public.sales SET amount_due = GREATEST(COALESCE(amount_due,0), 150)
  WHERE tenant_id = tid AND customer_id IS NOT NULL
    AND id IN (SELECT id FROM public.sales WHERE tenant_id = tid AND customer_id IS NOT NULL ORDER BY created_at LIMIT 22);
  UPDATE public.customers SET advance_balance = GREATEST(COALESCE(advance_balance,0), 200)
  WHERE tenant_id = tid
    AND id IN (SELECT id FROM public.customers WHERE tenant_id = tid ORDER BY name LIMIT 22);
  UPDATE public.suppliers SET opening_payable = GREATEST(COALESCE(opening_payable,0), 500)
  WHERE tenant_id = tid;

  -- Misc items (22)
  SELECT COUNT(*)::int INTO n FROM public.medicines WHERE tenant_id = tid AND UPPER(COALESCE(category,'')) <> 'MEDICINE';
  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.medicines (name, generic_name, barcode, item_code, category, unit, uom_name, is_active, approved, tenant_id, trade_price, mrp, sell_price)
    VALUES ('Misc Item '||i, 'Supply '||i, '88'||lpad(i::text,8,'0'), 'MSC'||lpad(i::text,4,'0'),
            (ARRAY['EQUIPMENT','DEVICE','SUPPLY','INSTRUMENT'])[1 + ((i-1)%4)],
            'Pcs', 'Pcs', true, true, tid, 50, 80, 80);
  END LOOP;

  -- Product classification (22 classes)
  SELECT COUNT(*)::int INTO n FROM public.product_classes;
  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.product_classes (code, name, sort_order)
    VALUES ('CLS'||lpad(i::text,3,'0'), 'Product Class '||i, i)
    ON CONFLICT (code) DO NOTHING;
  END LOOP;

  -- Prescription items
  INSERT INTO public.prescription_items (prescription_id, medicine_id, medicine_name, dosage, frequency, duration, prescribed_quantity)
  SELECT p.id, mid, COALESCE(m.name,'Medicine'), '1 tab', 'TID', '5 days', 15
  FROM public.prescriptions p
  LEFT JOIN public.medicines m ON m.id = mid
  WHERE p.tenant_id = tid
    AND NOT EXISTS (SELECT 1 FROM public.prescription_items pi WHERE pi.prescription_id = p.id)
    AND mid IS NOT NULL;

  -- Opening stock submitted
  SELECT COUNT(*)::int INTO n FROM public.opening_stock_entries e WHERE e.status = 'submitted' AND (e.tenant_id = tid OR e.store_id = loc1);
  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.opening_stock_entries (chalan_no, entry_date, store_id, status, notes, created_by, submitted_at, tenant_id)
    VALUES ('OS-SUB-'||lpad(i::text,4,'0'), CURRENT_DATE - i, loc1, 'submitted', 'Submitted opening '||i, uid, now(), tid);
  END LOOP;

  -- PO submitted
  SELECT COUNT(*)::int INTO n FROM public.purchase_orders WHERE tenant_id = tid AND status = 'submitted';
  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.purchase_orders (po_number, supplier_id, location_id, status, order_date, notes, tenant_id, total_amount, amount_due)
    VALUES ('PO-SUB-'||lpad(i::text,4,'0'), sid, loc1, 'submitted', CURRENT_DATE - i, 'Submitted PO '||i, tid, 900, 900)
    RETURNING id INTO pid;
    IF mid IS NOT NULL THEN
      INSERT INTO public.purchase_order_items (purchase_order_id, medicine_id, medicine_name, quantity_ordered, quantity_received, unit_price, line_total)
      VALUES (pid, mid, 'Line', 12, 0, 20, 240);
    END IF;
  END LOOP;

  -- DPO draft + submitted
  IF sid IS NOT NULL AND mid IS NOT NULL THEN
    FOREACH rec IN ARRAY recs LOOP
      SELECT COUNT(*)::int INTO n FROM public.direct_purchase_orders WHERE status = rec AND location_id = loc1;
      FOR i IN (n + 1)..22 LOOP
        INSERT INTO public.direct_purchase_orders (dpo_number, supplier_id, location_id, invoice_date, notes, status, total_amount, invoice_no, tenant_id)
        VALUES ('DPO-'||upper(rec)||'-'||lpad(i::text,4,'0'), sid, loc1, CURRENT_DATE - i, rec||' DPO '||i, rec, 450, 'INV-DPO-'||rec||i, tid)
        RETURNING id INTO hid;
        INSERT INTO public.direct_purchase_order_items (header_id, line_no, medicine_id, quantity, unit_price, line_amount, expiry_date, batch_number)
        VALUES (hid, 1, mid, 10, 18, 180, CURRENT_DATE + 180, 'DPOB-'||i);
      END LOOP;
    END LOOP;
  END IF;

  -- GRN draft + submitted
  FOREACH rec IN ARRAY recs LOOP
    SELECT COUNT(*)::int INTO n FROM public.goods_receipt_notes WHERE tenant_id = tid AND status = rec;
    FOR i IN (n + 1)..22 LOOP
      INSERT INTO public.goods_receipt_notes (grn_number, supplier_id, location_id, invoice_number, invoice_date, total_amount, status, grn_type, challan_no, tenant_id, submitted_at)
      VALUES ('GRN-'||upper(rec)||'-'||lpad(i::text,4,'0'), sid, loc1, 'SUP-'||rec||i, CURRENT_DATE - i, 600, rec, 'General Purchase', 'CH-'||rec||i, tid,
              CASE WHEN rec = 'submitted' THEN now() ELSE NULL END);
    END LOOP;
  END LOOP;

  -- Sales returns
  SELECT COUNT(*)::int INTO n FROM public.sales_return_orders;
  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.sales_return_orders (id, sr_number, customer_id, customer_name, sale_id, status, notes, total_amount, store_id, created_by)
    VALUES ('sro-'||i, 'SR-'||lpad(i::text,4,'0'), cid, 'Demo customer', sale_id, CASE WHEN i%2=0 THEN 'pending' ELSE 'approved' END,
            'Sales return '||i, 120, loc1, uid)
    ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.sales_return_items (id, sales_return_order_id, medicine_id, quantity, unit_price, total_price, reason)
    VALUES ('sri-'||i, 'sro-'||i, mid, 2, 60, 120, 'Expired')
    ON CONFLICT (id) DO NOTHING;
  END LOOP;

  -- Purchase returns
  SELECT COUNT(*)::int INTO n FROM public.purchase_return_orders;
  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.purchase_return_orders (id, pr_number, supplier_id, status, notes, total_amount, store_id, created_by)
    VALUES ('pro-'||i, 'PR-'||lpad(i::text,4,'0'), sid, CASE WHEN i%2=0 THEN 'pending' ELSE 'approved' END,
            'Purchase return '||i, 200, loc1, uid)
    ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.purchase_return_items (id, purchase_return_order_id, medicine_id, quantity, unit_price, total_price, reason, batch_number, grn_number, trade_price, mrp, payable_amount)
    VALUES ('pri-'||i, 'pro-'||i, mid, 3, 40, 120, 'Damaged', 'PRB-'||i, 'GRN-DEMO-0001', 40, 55, 120)
    ON CONFLICT (id) DO NOTHING;
  END LOOP;

  -- Supplier returns pending (draft tab) + submitted
  FOREACH rec IN ARRAY ARRAY['pending','submitted'] LOOP
    SELECT COUNT(*)::int INTO n FROM public.supplier_return_orders WHERE status = rec;
    FOR i IN (n + 1)..22 LOOP
      INSERT INTO public.supplier_return_orders (id, return_number, supplier_id, status, notes, total_amount, store_id, created_by)
      VALUES ('suro-'||rec||'-'||i, 'SUR-'||rec||'-'||lpad(i::text,4,'0'), sid, rec, rec||' supplier return '||i, 90, loc1, uid)
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.supplier_return_items (id, supplier_return_order_id, medicine_id, quantity, unit_price, total_price, payable_amount, reason, batch_number)
      VALUES ('suri-'||rec||'-'||i, 'suro-'||rec||'-'||i, mid, 1, 90, 90, 90, 'Short expiry', 'SURB-'||i)
      ON CONFLICT (id) DO NOTHING;
    END LOOP;
  END LOOP;

  -- Stock return receives
  FOREACH rec IN ARRAY recs LOOP
    SELECT COUNT(*)::int INTO n FROM public.stock_return_receives WHERE status = rec AND location_id = loc1;
    FOR i IN (n + 1)..22 LOOP
      INSERT INTO public.stock_return_receives (receive_number, grn_number, supplier_invoice_no, supplier_id, location_id, receive_date, status, total_amount, created_by)
      VALUES ('SRR-'||upper(rec)||'-'||lpad(i::text,4,'0'), 'GRN-RET-'||i, 'SINV-'||i, sid, loc1, CURRENT_DATE - i, rec, 300, uid);
    END LOOP;
  END LOOP;

  -- Requisitions draft + submitted + issued history
  FOREACH rec IN ARRAY recs LOOP
    SELECT COUNT(*)::int INTO n FROM public.edih_requisition_master
    WHERE requisition_status = CASE WHEN rec='draft' THEN 0 ELSE 1 END
      AND requisition_from_store_uuid = loc1;
    FOR i IN (n + 1)..22 LOOP
      INSERT INTO public.edih_requisition_master (
        requisition_uid, requisition_date, requisition_status, notes,
        requisition_from_store_uuid, requisition_to_store_uuid, submit_at
      ) VALUES (
        'REQ-'||upper(rec)||'-'||lpad(i::text,4,'0'), CURRENT_DATE - i,
        CASE WHEN rec='draft' THEN 0 ELSE 1 END, rec||' requisition '||i,
        loc1, loc2, CASE WHEN rec='submitted' THEN now() ELSE NULL END
      ) RETURNING requisition_pk_no INTO rpk;
      INSERT INTO public.edih_requisition_details (item_pk_no, item_name, quantity, requisition_pk_no, medicine_id_uuid)
      VALUES (i, 'Req item '||i, 5 + i, rpk, mid);
    END LOOP;
  END LOOP;

  SELECT COUNT(*)::int INTO n FROM public.edih_requisition_master WHERE requisition_status = 3 AND requisition_from_store_uuid = loc1;
  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.edih_requisition_master (
      requisition_uid, requisition_date, requisition_status, notes,
      requisition_from_store_uuid, requisition_to_store_uuid, submit_at
    ) VALUES (
      'REQ-ISS-'||lpad(i::text,4,'0'), CURRENT_DATE - i, 3, 'Issued requisition '||i, loc1, loc2, now()
    ) RETURNING requisition_pk_no INTO rpk;
    INSERT INTO public.edih_requisition_details (item_pk_no, item_name, quantity, requisition_pk_no, medicine_id_uuid)
    VALUES (100+i, 'Issued item '||i, 4, rpk, mid);
    INSERT INTO public.requisition_issues (requisition_pk_no, issue_number, issue_date, issuing_location_id, requesting_location_id, created_by)
    VALUES (rpk, 'ISS-'||lpad(i::text,4,'0'), CURRENT_DATE - i, loc2, loc1, uid);
  END LOOP;

  SELECT COUNT(*)::int INTO n FROM public.requisition_templates;
  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.requisition_templates (name, requisition_from, requisition_to, items)
    VALUES ('Template '||i, loc1, loc2, '[]'::jsonb)
    ON CONFLICT (name) DO NOTHING;
  END LOOP;

  -- Billing
  SELECT COUNT(*)::int INTO n FROM public.tenant_subscription_orders WHERE tenant_id = tid;
  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.tenant_subscription_orders (tenant_id, plan_code, amount, status, invoice_number, reference_no)
    VALUES (tid, 'PRO', 2000 + i * 50, CASE WHEN i%3=0 THEN 'pending' ELSE 'paid' END, 'SUB-INV-'||lpad(i::text,4,'0'), 'REF-'||i)
    RETURNING id INTO oid;
    IF NOT EXISTS (
      SELECT 1 FROM public.tenant_subscription_invoices
      WHERE tenant_id = tid AND invoice_number = 'INV-PLAT-'||lpad(i::text,4,'0')
    ) THEN
      INSERT INTO public.tenant_subscription_invoices (tenant_id, order_id, invoice_number, amount, status, due_date)
      VALUES (tid, oid, 'INV-PLAT-'||lpad(i::text,4,'0'), 2000 + i * 50,
              CASE WHEN i%3=0 THEN 'pending' ELSE 'paid' END, now() + (i||' days')::interval);
    END IF;
  END LOOP;

  -- Ecommerce demo rows (schema only unless FastAPI is wired)
  INSERT INTO public.ecommerce_settings (location_id, is_enabled)
  VALUES (loc1, true) ON CONFLICT (location_id) DO NOTHING;
  SELECT COUNT(*)::int INTO n FROM public.ecommerce_products WHERE location_id = loc1;
  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.ecommerce_products (location_id, medicine_id, is_listed, online_price, featured)
    SELECT loc1, m.id, true, 25 + i, (i%5=0)
    FROM public.medicines m WHERE m.tenant_id = tid ORDER BY m.name OFFSET (i-1) LIMIT 1
    ON CONFLICT DO NOTHING;
  END LOOP;
  SELECT COUNT(*)::int INTO n FROM public.delivery_executives WHERE location_id = loc1;
  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.delivery_executives (location_id, name, phone, vehicle_number)
    VALUES (loc1, 'Rider '||i, '0172'||lpad(i::text,7,'0'), 'DH-'||i);
  END LOOP;
  SELECT COUNT(*)::int INTO n FROM public.ecommerce_orders WHERE location_id = loc1;
  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.ecommerce_orders (order_number, location_id, customer_id, total_amount, final_amount, delivery_address, customer_phone, order_status)
    VALUES ('ECO-'||lpad(i::text,4,'0'), loc1, cid, 500, 540, 'House '||i||', Dhaka', '01710000000', 'pending')
    ON CONFLICT (order_number) DO NOTHING;
  END LOOP;
  SELECT id INTO epid FROM public.ecommerce_products WHERE location_id = loc1 LIMIT 1;
  IF epid IS NOT NULL THEN
    SELECT COUNT(*)::int INTO n FROM public.product_reviews;
    FOR i IN (n + 1)..22 LOOP
      INSERT INTO public.product_reviews (ecommerce_product_id, customer_id, rating, review_text, is_approved)
      VALUES (epid, cid, 4, 'Demo review '||i, (i%2=0));
    END LOOP;
  END IF;

  -- Accounts August rows if still short
  SELECT COUNT(*)::int INTO n FROM public.account_transactions WHERE tenant_id = tid AND date >= DATE '2026-08-01' AND date < DATE '2026-09-01';
  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.account_transactions (id, date, description, transaction_type, amount, balance_after, reference_type, customer_id, tenant_id)
    VALUES ('txn-aug26-'||lpad(i::text,3,'0'), TIMESTAMP '2026-08-01'+(i||' days')::interval,
            'Demo receipt '||i, 'SALE_RECEIPT', 250, 50000, 'sale', cid::text, tid)
    ON CONFLICT (id) DO NOTHING;
  END LOOP;
END $$;
