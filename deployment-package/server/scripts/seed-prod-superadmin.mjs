/**
 * Bootstrap SaaS auth tables and seed production Super Admin + company ID.
 * Safe to re-run. Usage:
 *   node scripts/seed-prod-superadmin.mjs
 *
 * Env overrides: PROD_ADMIN_EMAIL, PROD_ADMIN_PASSWORD, PROD_COMPANY_CODE, PROD_COMPANY_NAME
 */
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import pg from 'pg';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '..', '.env') });

const email = (process.env.PROD_ADMIN_EMAIL || 'admin@mediflow.com').toLowerCase().trim();
const password = process.env.PROD_ADMIN_PASSWORD || 'MediFlow@2026!';
const companyCode = (process.env.PROD_COMPANY_CODE || 'MEDIFLOW-PROD').toUpperCase().trim();
const companyName = process.env.PROD_COMPANY_NAME || 'MediFlow Production';

const pool = new pg.Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

const BOOTSTRAP_SQL = `
CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  encrypted_password TEXT NOT NULL,
  email_confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL UNIQUE,
  display_name TEXT,
  avatar_url TEXT,
  phone TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role TEXT NOT NULL DEFAULT 'cashier',
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, role)
);

CREATE TABLE IF NOT EXISTS public.subscription_plans (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  max_users INTEGER NOT NULL DEFAULT 5,
  max_locations INTEGER NOT NULL DEFAULT 1,
  price_monthly NUMERIC(10, 2) NOT NULL DEFAULT 0,
  features JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.subscription_plans (code, name, max_users, max_locations, price_monthly, features)
VALUES
  ('trial', 'Trial', 3, 1, 0, '{"trial_days": 14}'::jsonb),
  ('starter', 'Starter', 10, 2, 49, '{}'::jsonb),
  ('professional', 'Professional', 50, 10, 149, '{}'::jsonb),
  ('enterprise', 'Enterprise', -1, -1, 499, '{"priority_support": true}'::jsonb)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  plan_code TEXT NOT NULL DEFAULT 'professional' REFERENCES public.subscription_plans(code),
  status TEXT NOT NULL DEFAULT 'active',
  trial_ends_at TIMESTAMPTZ,
  plan_valid_until TIMESTAMPTZ,
  billing_email TEXT,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  company_code TEXT,
  logo_url TEXT,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  subdomain_slug TEXT,
  theme_primary TEXT DEFAULT '#0d9488',
  enabled_modules JSONB NOT NULL DEFAULT '["pos","inventory","purchasing","accounts","reports"]'::jsonb,
  feature_flags JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS company_code TEXT;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS contact_person TEXT;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS subdomain_slug TEXT;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS theme_primary TEXT;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS enabled_modules JSONB;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS feature_flags JSONB;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS plan_valid_until TIMESTAMPTZ;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS billing_email TEXT;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS settings JSONB;

CREATE TABLE IF NOT EXISTS public.tenant_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_role TEXT NOT NULL DEFAULT 'owner',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id)
);

ALTER TABLE public.tenant_members ADD COLUMN IF NOT EXISTS status TEXT;
ALTER TABLE public.tenant_members ALTER COLUMN status SET DEFAULT 'active';
UPDATE public.tenant_members SET status = 'active' WHERE status IS NULL;

CREATE TABLE IF NOT EXISTS public.locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  name TEXT
);

CREATE TABLE IF NOT EXISTS public.saas_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  membership_id UUID REFERENCES public.tenant_members(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id TEXT,
  request_id TEXT,
  ip_address INET,
  user_agent TEXT,
  old_values JSONB,
  new_values JSONB,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.saas_permissions (
  code TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  resource TEXT NOT NULL,
  action TEXT NOT NULL
);

INSERT INTO public.saas_permissions (code, description, resource, action) VALUES
  ('platform.tenants', 'SaaS control plane', 'platform', 'admin')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.tenant_platform_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  read_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'platform',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

async function ensurePlatformAdminRoleLabel(client) {
  const enumRow = await client.query(`
    SELECT e.enumlabel
    FROM pg_attribute a
    JOIN pg_type t ON a.atttypid = t.oid
    JOIN pg_enum e ON e.enumtypid = t.oid
    WHERE a.attrelid = 'public.user_roles'::regclass
      AND a.attname = 'role'
      AND lower(e.enumlabel) = 'platform_admin'
    LIMIT 1
  `);
  if (enumRow.rows[0]?.enumlabel) return enumRow.rows[0].enumlabel;

  const isEnum = await client.query(`
    SELECT t.typtype
    FROM pg_attribute a
    JOIN pg_type t ON a.atttypid = t.oid
    WHERE a.attrelid = 'public.user_roles'::regclass
      AND a.attname = 'role'
    LIMIT 1
  `);
  if (isEnum.rows[0]?.typtype === 'e') {
    await client.query(`ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'platform_admin'`);
    const again = await client.query(`
      SELECT e.enumlabel
      FROM pg_attribute a
      JOIN pg_type t ON a.atttypid = t.oid
      JOIN pg_enum e ON e.enumtypid = t.oid
      WHERE a.attrelid = 'public.user_roles'::regclass
        AND a.attname = 'role'
        AND lower(e.enumlabel) = 'platform_admin'
      LIMIT 1
    `);
    if (again.rows[0]?.enumlabel) return again.rows[0].enumlabel;
  }
  return 'platform_admin';
}

const DEMO_SCHEMA_SQL = `
ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_status_check;
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS public.saas_role_permissions (
  role TEXT NOT NULL,
  permission_code TEXT NOT NULL REFERENCES public.saas_permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role, permission_code)
);

INSERT INTO public.saas_permissions (code, description, resource, action) VALUES
  ('sales.read', 'View sales', 'sales', 'read'),
  ('sales.create', 'Create sales / POS', 'sales', 'create'),
  ('inventory.read', 'View inventory', 'inventory', 'read'),
  ('inventory.write', 'Modify inventory', 'inventory', 'write'),
  ('purchasing.read', 'View purchasing', 'purchasing', 'read'),
  ('purchasing.write', 'Create PO/GRN', 'purchasing', 'write'),
  ('users.manage', 'Manage employees', 'users', 'write'),
  ('settings.manage', 'Company settings', 'settings', 'write'),
  ('reports.read', 'View reports', 'reports', 'read'),
  ('accounts.read', 'View accounts', 'accounts', 'read'),
  ('accounts.write', 'Post accounts', 'accounts', 'write'),
  ('prescriptions.read', 'View prescriptions', 'prescriptions', 'read'),
  ('prescriptions.write', 'Dispense prescriptions', 'prescriptions', 'write'),
  ('patient.read', 'View patients', 'patient', 'read'),
  ('patient.create', 'Create patients', 'patient', 'create'),
  ('patient.update', 'Update patients', 'patient', 'update'),
  ('stock.read', 'View stock operations', 'stock', 'read'),
  ('stock.write', 'Create stock operations', 'stock', 'write'),
  ('platform.tenants', 'SaaS control plane', 'platform', 'admin')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  address TEXT,
  is_active BOOLEAN DEFAULT true,
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE public.tenant_members ADD COLUMN IF NOT EXISTS branch_id UUID;
ALTER TABLE public.tenant_members ADD COLUMN IF NOT EXISTS joined_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.tenant_members ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ;
ALTER TABLE public.tenant_members ADD COLUMN IF NOT EXISTS tenant_role_id UUID;

CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  address TEXT,
  city TEXT,
  is_active BOOLEAN DEFAULT true,
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS company_name TEXT;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

CREATE TABLE IF NOT EXISTS public.medicines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  generic_name TEXT,
  barcode TEXT,
  item_code TEXT,
  manufacturer TEXT,
  category TEXT DEFAULT 'MEDICINE',
  unit TEXT DEFAULT 'Box',
  uom_name TEXT DEFAULT 'Pcs',
  dosage_form TEXT,
  reorder_level INTEGER DEFAULT 10,
  re_order_qty INTEGER DEFAULT 20,
  unit_price NUMERIC(12,2) DEFAULT 0,
  supplier_id UUID,
  demand_flag BOOLEAN DEFAULT false,
  expirable BOOLEAN DEFAULT true,
  is_active BOOLEAN DEFAULT true,
  approved BOOLEAN DEFAULT true,
  pharma_type TEXT,
  strength TEXT,
  dar TEXT,
  min_qty INTEGER DEFAULT 5,
  max_qty INTEGER DEFAULT 500,
  vat_type TEXT,
  vat_value NUMERIC(12,2) DEFAULT 0,
  discount_required BOOLEAN DEFAULT false,
  medicine_description TEXT,
  is_vaccine BOOLEAN DEFAULT false,
  other_attributes JSONB DEFAULT '{}'::jsonb,
  trade_price NUMERIC(12,2) DEFAULT 0,
  mrp NUMERIC(12,2) DEFAULT 0,
  sell_price NUMERIC(12,2) DEFAULT 0,
  no_of_strips INTEGER DEFAULT 1,
  free_strips INTEGER DEFAULT 0,
  formula TEXT,
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS generic_name TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS barcode TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS item_code TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS manufacturer TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS category TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS unit TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS uom_name TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS dosage_form TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS reorder_level INTEGER;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS re_order_qty INTEGER;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS unit_price NUMERIC(12,2);
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS supplier_id UUID;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS demand_flag BOOLEAN;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS expirable BOOLEAN;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS is_active BOOLEAN;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS approved BOOLEAN;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS pharma_type TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS strength TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS dar TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS min_qty INTEGER;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS max_qty INTEGER;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS vat_type TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS vat_value NUMERIC(12,2);
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS discount_required BOOLEAN;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS medicine_description TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS is_vaccine BOOLEAN;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS other_attributes JSONB;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS trade_price NUMERIC(12,2);
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS mrp NUMERIC(12,2);
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS sell_price NUMERIC(12,2);
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS no_of_strips INTEGER;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS free_strips INTEGER;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS formula TEXT;

CREATE TABLE IF NOT EXISTS public.patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  date_of_birth DATE,
  gender TEXT,
  address TEXT,
  allergies TEXT[] DEFAULT '{}',
  medical_conditions TEXT[] DEFAULT '{}',
  loyalty_points INTEGER DEFAULT 0,
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.prescriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_number TEXT,
  patient_id UUID REFERENCES public.patients(id) ON DELETE SET NULL,
  doctor_name TEXT,
  doctor_phone TEXT,
  prescription_date DATE,
  status TEXT DEFAULT 'pending',
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS invoice_sequence START 1001;
CREATE TABLE IF NOT EXISTS public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT UNIQUE NOT NULL,
  customer_name TEXT,
  customer_phone TEXT,
  customer_id UUID,
  patient_id UUID,
  location_id UUID,
  user_id UUID,
  subtotal NUMERIC(12,2) DEFAULT 0,
  discount_amount NUMERIC(12,2) DEFAULT 0,
  tax_amount NUMERIC(12,2) DEFAULT 0,
  grand_total NUMERIC(12,2) DEFAULT 0,
  amount_due NUMERIC(12,2) DEFAULT 0,
  payment_method TEXT DEFAULT 'cash',
  amount_received NUMERIC(12,2) DEFAULT 0,
  change_amount NUMERIC(12,2) DEFAULT 0,
  status TEXT DEFAULT 'completed',
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS customer_id UUID;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS customer_phone TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS amount_due NUMERIC(12,2) DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  medicine_id UUID,
  batch_id UUID,
  medicine_name TEXT NOT NULL,
  batch_number TEXT,
  expiry_date DATE,
  quantity INTEGER NOT NULL,
  unit_price NUMERIC(12,2) NOT NULL,
  discount_percent NUMERIC(5,2) DEFAULT 0,
  line_total NUMERIC(12,2) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dosage_forms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT,
  unified_numeric_code INTEGER,
  description TEXT,
  is_active BOOLEAN DEFAULT true,
  status INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.uom (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  abbreviation TEXT,
  description TEXT,
  is_active BOOLEAN DEFAULT true,
  status INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.racks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT,
  notes TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.pharma_manufacturers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number TEXT,
  supplier_id UUID,
  location_id UUID,
  status TEXT DEFAULT 'approved',
  order_date DATE DEFAULT CURRENT_DATE,
  notes TEXT,
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id UUID REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  medicine_id UUID,
  medicine_name TEXT,
  quantity_ordered INTEGER DEFAULT 1,
  quantity_received INTEGER DEFAULT 0,
  unit_price NUMERIC(18,4) DEFAULT 0,
  line_total NUMERIC(18,4) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS total_amount NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS amount_due NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.purchase_order_items ADD COLUMN IF NOT EXISTS quantity_received INTEGER DEFAULT 0;
ALTER TABLE public.purchase_order_items ADD COLUMN IF NOT EXISTS unit_price NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.purchase_order_items ADD COLUMN IF NOT EXISTS line_total NUMERIC(18,4) DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.goods_receipt_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_number TEXT UNIQUE,
  purchase_order_id UUID,
  supplier_id UUID NOT NULL,
  location_id UUID NOT NULL,
  invoice_number TEXT,
  invoice_date DATE,
  total_amount NUMERIC(12,2) DEFAULT 0,
  notes TEXT,
  grn_type TEXT DEFAULT 'General Purchase',
  status TEXT DEFAULT 'approved',
  challan_no TEXT,
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'approved';
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS challan_no TEXT;
ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS grn_type TEXT;

CREATE TABLE IF NOT EXISTS public.opening_stock_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chalan_no TEXT,
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  store_id UUID NOT NULL REFERENCES public.locations(id),
  status TEXT NOT NULL DEFAULT 'approved',
  notes TEXT,
  created_by UUID,
  submitted_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  approved_by UUID,
  tenant_id UUID,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS approved_by UUID;
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS tenant_id UUID;

CREATE TABLE IF NOT EXISTS public.opening_stock_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id UUID NOT NULL REFERENCES public.opening_stock_entries(id) ON DELETE CASCADE,
  medicine_id UUID,
  batch_number TEXT,
  expiry_date DATE,
  mrp NUMERIC(12,2) DEFAULT 0,
  trade_price NUMERIC(12,2) DEFAULT 0,
  current_stock INTEGER DEFAULT 0,
  quantity INTEGER NOT NULL,
  au TEXT,
  category TEXT,
  supplier_id UUID,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS trade_price NUMERIC(12,2);
ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS supplier_id UUID;

CREATE TABLE IF NOT EXISTS public.stock_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chalan_no TEXT,
  store_id UUID REFERENCES public.locations(id),
  entry_date DATE DEFAULT CURRENT_DATE,
  status TEXT DEFAULT 'approved',
  notes TEXT,
  created_by UUID,
  submitted_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  approved_by UUID,
  tenant_id UUID,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS chalan_no TEXT;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS approved_by UUID;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS tenant_id UUID;

CREATE TABLE IF NOT EXISTS public.account_transactions (
  id TEXT PRIMARY KEY,
  date TIMESTAMPTZ NOT NULL DEFAULT now(),
  description TEXT NOT NULL,
  transaction_type TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  balance_after DOUBLE PRECISION DEFAULT 0,
  reference_id TEXT,
  reference_type TEXT,
  customer_id TEXT,
  supplier_id TEXT,
  tenant_id UUID,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS reference_id TEXT;
ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS reference_type TEXT;

CREATE TABLE IF NOT EXISTS public.expenses (
  id TEXT PRIMARY KEY,
  amount DOUBLE PRECISION NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  payment_method TEXT,
  expense_date TIMESTAMPTZ DEFAULT now(),
  created_by TEXT,
  tenant_id UUID,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS tenant_id UUID;

CREATE TABLE IF NOT EXISTS public.tenant_subscription_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL,
  amount NUMERIC(12,2) DEFAULT 0,
  currency TEXT DEFAULT 'BDT',
  period_months INTEGER DEFAULT 1,
  valid_from TIMESTAMPTZ DEFAULT now(),
  valid_until TIMESTAMPTZ,
  payment_method TEXT,
  reference_no TEXT,
  notes TEXT,
  status TEXT DEFAULT 'paid',
  invoice_number TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
`;

const TARGET = 22;

const PHARMACY_NAMES = [
  'Green Life Pharmacy', 'City Care Drug Store', 'Pulse Health Mart', 'Nova Pharma Hub',
  'MediPlus Outlet', 'Wellness Corner', 'Apollo Local Store', 'Sunrise Pharmacy',
  'Dhaka Central Drugs', 'Chittagong Medico', 'Sylhet Relief Pharma', 'Rajshahi Care',
  'Khulna Health Point', 'Barishal Meds', 'Rangpur Pharmacy', 'Mymensingh Drugs',
  'Uttara MediCare', 'Gulshan Pharma', 'Dhanmondi Health', 'Mirpur Medico',
  'Banani Wellness', 'Motijheel Drugs',
];

const MEDICINE_NAMES = [
  ['Napa 500mg', 'Paracetamol'], ['Seclo 20mg', 'Omeprazole'], ['Amoxicap 500', 'Amoxicillin'],
  ['Azithro 500', 'Azithromycin'], ['Cef-3 400', 'Cefixime'], ['Losectil 20', 'Omeprazole'],
  ['Monas 10', 'Montelukast'], ['Fexo 120', 'Fexofenadine'], ['Neoceptin R', 'Ranitidine'],
  ['Ace Plus', 'Paracetamol'], ['Zimax 500', 'Azithromycin'], ['Ciprocin 500', 'Ciprofloxacin'],
  ['Tamen 500', 'Paracetamol'], ['Rupa 10', 'Rupatadine'], ['Alatrol 10', 'Cetirizine'],
  ['Nexum 20', 'Esomeprazole'], ['Pantonix 20', 'Pantoprazole'], ['E-Cap 400', 'Vitamin E'],
  ['B-50 Forte', 'Vitamin B'], ['Calbo D', 'Calcium'], ['ORSaline-N', 'ORS'], ['Histacin', 'Chlorpheniramine'],
];

async function countOf(client, sql, params = []) {
  const r = await client.query(sql, params);
  return Number(r.rows[0]?.n || 0);
}

async function seedDemoLists(client, { tenantId, userId, email: adminEmail, hash }) {
  await client.query(DEMO_SCHEMA_SQL);

  const statuses = ['active', 'active', 'active', 'pending_approval', 'suspended'];
  const plans = ['trial', 'starter', 'professional', 'enterprise'];
  for (let i = 0; i < TARGET; i += 1) {
    const code = i === 0 ? companyCode : `PHARM-${String(i).padStart(2, '0')}`;
    const slug = i === 0 ? 'default' : `pharmacy-${String(i).padStart(2, '0')}`;
    const name = i === 0 ? companyName : PHARMACY_NAMES[i] || `Pharmacy ${i}`;
    await client.query(
      `INSERT INTO public.tenants (name, slug, company_code, plan_code, status, theme_primary, billing_email)
       VALUES ($1, $2, $3, $4, $5, '#0d9488', $6)
       ON CONFLICT (slug) DO UPDATE SET
         company_code = COALESCE(public.tenants.company_code, EXCLUDED.company_code),
         name = public.tenants.name`,
      [name, slug, code, plans[i % plans.length], statuses[i % statuses.length], adminEmail]
    );
  }

  for (let i = 1; i <= TARGET; i += 1) {
    await client.query(
      `INSERT INTO public.subscription_plans (code, name, max_users, max_locations, price_monthly, features, is_active)
       VALUES ($1, $2, $3, $4, $5, '{}'::jsonb, true)
       ON CONFLICT (code) DO NOTHING`,
      [`pack-${String(i).padStart(2, '0')}`, `Package ${i}`, 5 + i, 1 + (i % 5), i * 49]
    );
  }

  const tenantRows = await client.query(
    `SELECT id, company_code FROM public.tenants WHERE status <> 'deleted' ORDER BY created_at`
  );

  for (let i = 1; i <= TARGET; i += 1) {
    const staffEmail = `staff${String(i).padStart(2, '0')}@mediflow.com`;
    const existing = await client.query('SELECT id FROM auth.users WHERE lower(email) = lower($1)', [staffEmail]);
    let staffId = existing.rows[0]?.id;
    if (!staffId) {
      const ins = await client.query(
        `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, created_at, updated_at)
         VALUES ($1, $2, NOW(), NOW(), NOW()) RETURNING id`,
        [staffEmail, hash]
      );
      staffId = ins.rows[0].id;
    }
    await client.query(
      `INSERT INTO public.profiles (id, user_id, display_name, phone, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, $2, $3, NOW(), NOW())
       ON CONFLICT (user_id) DO NOTHING`,
      [staffId, `Staff User ${i}`, `0171${String(1000000 + i).slice(-7)}`]
    );
    const home = tenantRows.rows[i % tenantRows.rows.length];
    await client.query(
      `INSERT INTO public.tenant_members (tenant_id, user_id, member_role, is_default, status)
       VALUES ($1, $2, $3, FALSE, 'active')
       ON CONFLICT (tenant_id, user_id) DO NOTHING`,
      [home.id, staffId, i % 4 === 0 ? 'pharmacist' : 'member']
    );
  }

  for (const t of tenantRows.rows) {
    const n = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.tenant_platform_notifications WHERE tenant_id = $1', [t.id]);
    if (n >= 1) continue;
    await client.query(
      `INSERT INTO public.tenant_platform_notifications (tenant_id, title, message, severity, source)
       VALUES ($1, $2, $3, 'info', 'platform')`,
      [t.id, `Welcome ${t.company_code}`, `Workspace ${t.company_code} is ready. Review your subscription and users.`]
    );
  }
  const notifyCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.tenant_platform_notifications');
  if (notifyCount < TARGET) {
    const extra = TARGET - notifyCount;
    for (let i = 0; i < extra; i += 1) {
      await client.query(
        `INSERT INTO public.tenant_platform_notifications (tenant_id, title, message, severity, source)
         VALUES ($1, $2, $3, $4, 'platform')`,
        [tenantId, `Platform notice ${i + 1}`, `Demo notification ${i + 1} for Super Admin review.`, i % 2 ? 'warning' : 'info']
      );
    }
  }

  const locCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.locations WHERE tenant_id = $1', [tenantId]);
  for (let i = locCount + 1; i <= TARGET; i += 1) {
    await client.query(
      `INSERT INTO public.locations (name, address, phone, is_active, tenant_id)
       VALUES ($1, $2, $3, true, $4)`,
      [`Store ${i}`, `Road ${i}, Dhaka`, `0181${String(2000000 + i).slice(-7)}`, tenantId]
    );
  }
  const locations = await client.query('SELECT id FROM public.locations WHERE tenant_id = $1 ORDER BY name', [tenantId]);
  const firstLoc = locations.rows[0]?.id || null;

  const custCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.customers WHERE tenant_id = $1', [tenantId]);
  for (let i = custCount + 1; i <= TARGET; i += 1) {
    await client.query(
      `INSERT INTO public.customers (name, phone, email, address, is_active, tenant_id)
       VALUES ($1, $2, $3, $4, true, $5)`,
      [`Customer ${i}`, `0191${String(3000000 + i).slice(-7)}`, `customer${i}@demo.local`, `House ${i}, Dhaka`, tenantId]
    );
  }
  const customers = await client.query('SELECT id, name, phone FROM public.customers WHERE tenant_id = $1', [tenantId]);

  const supCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.suppliers WHERE tenant_id = $1', [tenantId]);
  for (let i = supCount + 1; i <= TARGET; i += 1) {
    await client.query(
      `INSERT INTO public.suppliers (company_name, email, phone, address, city, is_active, tenant_id)
       VALUES ($1, $2, $3, $4, 'Dhaka', true, $5)`,
      [`Supplier ${i} Ltd`, `supply${i}@demo.local`, `0161${String(4000000 + i).slice(-7)}`, `Industrial Area ${i}`, tenantId]
    );
  }
  const suppliers = await client.query('SELECT id FROM public.suppliers WHERE tenant_id = $1', [tenantId]);

  const medCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.medicines WHERE tenant_id = $1', [tenantId]);
  for (let i = medCount; i < TARGET; i += 1) {
    const [name, generic] = MEDICINE_NAMES[i] || [`Medicine ${i + 1}`, 'Generic'];
    const isMisc = i >= 18;
    await client.query(
      `INSERT INTO public.medicines (
         name, generic_name, barcode, item_code, manufacturer, category, unit, uom_name,
         dosage_form, unit_price, trade_price, mrp, sell_price, is_active, approved, tenant_id, strength
       ) VALUES ($1,$2,$3,$4,$5,$6,'Box','Pcs','Tablet',$7,$7,$8,$8,true,true,$9,$10)`,
      [
        name,
        generic,
        `890${String(1000000 + i)}`,
        `ITM${String(i + 1).padStart(4, '0')}`,
        `Maker ${(i % 8) + 1}`,
        isMisc ? 'MISC' : 'MEDICINE',
        12 + i,
        18 + i,
        tenantId,
        `${(i + 1) * 10}mg`,
      ]
    );
  }
  const medicines = await client.query('SELECT id, name FROM public.medicines WHERE tenant_id = $1', [tenantId]);

  const patCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.patients WHERE tenant_id = $1', [tenantId]);
  for (let i = patCount + 1; i <= TARGET; i += 1) {
    await client.query(
      `INSERT INTO public.patients (name, phone, email, date_of_birth, gender, address, loyalty_points, tenant_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        `Patient ${i}`,
        `0151${String(5000000 + i).slice(-7)}`,
        `patient${i}@demo.local`,
        `198${i % 10}-0${(i % 9) + 1}-15`,
        i % 2 ? 'male' : 'female',
        `Ward ${i}, Dhaka`,
        i * 10,
        tenantId,
      ]
    );
  }
  const patients = await client.query('SELECT id FROM public.patients WHERE tenant_id = $1', [tenantId]);

  const rxCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.prescriptions WHERE tenant_id = $1', [tenantId]);
  for (let i = rxCount + 1; i <= TARGET; i += 1) {
    await client.query(
      `INSERT INTO public.prescriptions (prescription_number, patient_id, doctor_name, doctor_phone, prescription_date, status, location_id, user_id, tenant_id)
       VALUES ($1,$2,$3,$4,CURRENT_DATE - $5::int,$6,$7,$8,$9)`,
      [
        `RX-${String(1000 + i)}`,
        patients.rows[(i - 1) % patients.rows.length]?.id || null,
        `Dr. Rahman ${i}`,
        `0131${String(6000000 + i).slice(-7)}`,
        i,
        i % 3 === 0 ? 'dispensed' : 'pending',
        firstLoc,
        userId,
        tenantId,
      ]
    );
  }

  const saleCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.sales WHERE tenant_id = $1', [tenantId]);
  for (let i = saleCount + 1; i <= TARGET; i += 1) {
    const cust = customers.rows[(i - 1) % customers.rows.length];
    const med = medicines.rows[(i - 1) % medicines.rows.length];
    const total = 100 + i * 25;
    const sale = await client.query(
      `INSERT INTO public.sales (
         invoice_number, customer_name, customer_phone, customer_id, location_id, user_id,
         subtotal, grand_total, payment_method, amount_received, status, tenant_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,$7,'completed',$9)
       RETURNING id`,
      [
        `INV-DEMO-${String(i).padStart(4, '0')}`,
        cust?.name || `Walk-in ${i}`,
        cust?.phone || null,
        cust?.id || null,
        firstLoc,
        userId,
        total,
        i % 3 === 0 ? 'card' : 'cash',
        tenantId,
      ]
    );
    if (med) {
      await client.query(
        `INSERT INTO public.sale_items (sale_id, medicine_id, medicine_name, quantity, unit_price, line_total, batch_number)
         VALUES ($1,$2,$3,2,$4,$5,$6)`,
        [sale.rows[0].id, med.id, med.name, total / 2, total, `BTH-${100 + i}`]
      );
    }
  }

  const dfCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.dosage_forms');
  const forms = ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Cream', 'Ointment', 'Drops', 'Inhaler', 'Suspension', 'Gel', 'Lotion', 'Spray', 'Patch', 'Suppository', 'Powder', 'Solution', 'Emulsion', 'Lozenge', 'Granules', 'Foam', 'Shampoo', 'Oil'];
  for (let i = dfCount; i < TARGET; i += 1) {
    await client.query(
      `INSERT INTO public.dosage_forms (name, code, unified_numeric_code, description, is_active, status)
       VALUES ($1,$2,$3,$1,true,1)`,
      [forms[i] || `Form ${i + 1}`, `DF${String(i + 1).padStart(2, '0')}`, i + 1]
    );
  }

  const uomCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.uom');
  const uoms = ['Piece', 'Box', 'Strip', 'Bottle', 'Vial', 'Tube', 'Pack', 'Carton', 'Ampoule', 'Sachet', 'Jar', 'Can', 'Bag', 'Roll', 'Pair', 'Dozen', 'Kg', 'Gram', 'Litre', 'ML', 'IU', 'Kit'];
  for (let i = uomCount; i < TARGET; i += 1) {
    await client.query(
      `INSERT INTO public.uom (name, abbreviation, description, is_active, status)
       VALUES ($1,$2,$1,true,1)`,
      [uoms[i] || `UOM ${i + 1}`, (uoms[i] || 'U').slice(0, 4)]
    );
  }

  const rackCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.racks');
  for (let i = rackCount + 1; i <= TARGET; i += 1) {
    await client.query(
      `INSERT INTO public.racks (name, code, notes, is_active) VALUES ($1,$2,$3,true)`,
      [`Rack ${i}`, `R${String(i).padStart(2, '0')}`, `Aisle ${i}`]
    );
  }

  const mfrCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.pharma_manufacturers');
  const makers = ['Square', 'Beximco', 'Incepta', 'ACI', 'Renata', 'Aristopharma', 'Healthcare', 'Opsonin', 'Eskayef', 'Drug International', 'Popular', 'ACMELAB', 'The Ibn Sina', 'Radiant', 'General Pharma', 'Beacon', 'Nuvista', 'SK+F', 'Jayson', 'Globe', 'Sanofi', 'Novartis'];
  for (let i = mfrCount; i < TARGET; i += 1) {
    await client.query(
      `INSERT INTO public.pharma_manufacturers (name, is_active) VALUES ($1,true)`,
      [makers[i] || `Manufacturer ${i + 1}`]
    );
  }

  const poCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.purchase_orders WHERE tenant_id = $1', [tenantId]);
  for (let i = poCount + 1; i <= TARGET; i += 1) {
    const po = await client.query(
      `INSERT INTO public.purchase_orders (po_number, supplier_id, location_id, status, order_date, notes, tenant_id)
       VALUES ($1,$2,$3,'approved',CURRENT_DATE - $4::int,$5,$6)
       RETURNING id`,
      [
        `PO-DEMO-${String(i).padStart(4, '0')}`,
        suppliers.rows[(i - 1) % suppliers.rows.length]?.id,
        firstLoc,
        i,
        `Demo purchase order ${i}`,
        tenantId,
      ]
    );
    const med = medicines.rows[(i - 1) % medicines.rows.length];
    if (med) {
      await client.query(
        `INSERT INTO public.purchase_order_items (purchase_order_id, medicine_id, medicine_name, quantity_ordered)
         VALUES ($1,$2,$3,$4)`,
        [po.rows[0].id, med.id, med.name, 10 + i]
      );
    }
  }

  const grnCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.goods_receipt_notes WHERE tenant_id = $1', [tenantId]);
  const pos = await client.query('SELECT id FROM public.purchase_orders WHERE tenant_id = $1', [tenantId]);
  for (let i = grnCount + 1; i <= TARGET; i += 1) {
    await client.query(
      `INSERT INTO public.goods_receipt_notes (
         grn_number, purchase_order_id, supplier_id, location_id, invoice_number, invoice_date,
         total_amount, status, grn_type, challan_no, tenant_id
       ) VALUES ($1,$2,$3,$4,$5,CURRENT_DATE,$6,'approved','General Purchase',$7,$8)`,
      [
        `GRN-DEMO-${String(i).padStart(4, '0')}`,
        pos.rows[(i - 1) % pos.rows.length]?.id || null,
        suppliers.rows[(i - 1) % suppliers.rows.length]?.id,
        firstLoc,
        `SUP-INV-${i}`,
        500 + i * 40,
        `CH-${i}`,
        tenantId,
      ]
    );
  }

  const osCount = await countOf(
    client,
    `SELECT COUNT(*)::int AS n FROM public.opening_stock_entries e
     JOIN public.locations l ON l.id = e.store_id WHERE l.tenant_id = $1`,
    [tenantId]
  );
  for (let i = osCount + 1; i <= TARGET; i += 1) {
    const entry = await client.query(
      `INSERT INTO public.opening_stock_entries (chalan_no, entry_date, store_id, status, notes, created_by, approved_at)
       VALUES ($1, CURRENT_DATE - $2::int, $3, 'approved', $4, $5, NOW())
       RETURNING id`,
      [`OS-${String(i).padStart(4, '0')}`, i, firstLoc, `Opening stock ${i}`, userId]
    );
    const med = medicines.rows[(i - 1) % medicines.rows.length];
    if (med) {
      await client.query(
        `INSERT INTO public.opening_stock_items (entry_id, medicine_id, batch_number, quantity, trade_price, mrp, category)
         VALUES ($1,$2,$3,50,10,15,'MEDICINE')`,
        [entry.rows[0].id, med.id, `OB-${i}`]
      );
    }
  }

  const adjCount = await countOf(
    client,
    `SELECT COUNT(*)::int AS n FROM public.stock_adjustments a
     JOIN public.locations l ON l.id = a.store_id WHERE l.tenant_id = $1`,
    [tenantId]
  );
  for (let i = adjCount + 1; i <= TARGET; i += 1) {
    await client.query(
      `INSERT INTO public.stock_adjustments (store_id, entry_date, status, notes, created_by)
       VALUES ($1, CURRENT_DATE - $2::int, 'approved', $3, $4)`,
      [firstLoc, i, `Stock adjustment ${i}`, userId]
    );
  }

  const txnCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.account_transactions WHERE tenant_id = $1', [tenantId]);
  for (let i = txnCount + 1; i <= TARGET; i += 1) {
    await client.query(
      `INSERT INTO public.account_transactions (id, date, description, transaction_type, amount, balance_after, tenant_id)
       VALUES ($1, NOW() - ($2 || ' days')::interval, $3, $4, $5, $6, $7)`,
      [`txn-demo-${i}`, String(i), `Demo ledger ${i}`, i % 2 ? 'credit' : 'debit', 200 + i * 15, 5000 + i * 20, tenantId]
    );
  }

  const expCount = await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.expenses WHERE tenant_id = $1', [tenantId]);
  const cats = ['Rent', 'Salary', 'Utility', 'Transport', 'Maintenance'];
  for (let i = expCount + 1; i <= TARGET; i += 1) {
    await client.query(
      `INSERT INTO public.expenses (id, amount, category, description, payment_method, tenant_id, created_by)
       VALUES ($1,$2,$3,$4,'cash',$5,$6)`,
      [`exp-demo-${i}`, 100 + i * 10, cats[i % cats.length], `Demo expense ${i}`, tenantId, userId]
    );
  }

  return {
    companies: await countOf(client, `SELECT COUNT(*)::int AS n FROM public.tenants WHERE status <> 'deleted'`),
    users: await countOf(client, 'SELECT COUNT(*)::int AS n FROM auth.users'),
    packages: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.subscription_plans'),
    notifications: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.tenant_platform_notifications'),
    stores: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.locations WHERE tenant_id = $1', [tenantId]),
    customers: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.customers WHERE tenant_id = $1', [tenantId]),
    suppliers: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.suppliers WHERE tenant_id = $1', [tenantId]),
    medicines: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.medicines WHERE tenant_id = $1', [tenantId]),
    patients: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.patients WHERE tenant_id = $1', [tenantId]),
    prescriptions: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.prescriptions WHERE tenant_id = $1', [tenantId]),
    sales: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.sales WHERE tenant_id = $1', [tenantId]),
    dosage_forms: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.dosage_forms'),
    uom: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.uom'),
    racks: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.racks'),
    manufacturers: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.pharma_manufacturers'),
    purchase_orders: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.purchase_orders WHERE tenant_id = $1', [tenantId]),
    grn: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.goods_receipt_notes WHERE tenant_id = $1', [tenantId]),
    opening_stock: await countOf(client, `SELECT COUNT(*)::int AS n FROM public.opening_stock_entries e JOIN public.locations l ON l.id = e.store_id WHERE l.tenant_id = $1`, [tenantId]),
    adjustments: await countOf(client, `SELECT COUNT(*)::int AS n FROM public.stock_adjustments a JOIN public.locations l ON l.id = a.store_id WHERE l.tenant_id = $1`, [tenantId]),
    transactions: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.account_transactions WHERE tenant_id = $1', [tenantId]),
    expenses: await countOf(client, 'SELECT COUNT(*)::int AS n FROM public.expenses WHERE tenant_id = $1', [tenantId]),
  };
}

async function main() {
  const client = await pool.connect();
  try {
    await client.query(BOOTSTRAP_SQL);

    const roleLabel = await ensurePlatformAdminRoleLabel(client);
    const hash = await bcrypt.hash(password, 10);

    let userId;
    const existing = await client.query(
      'SELECT id FROM auth.users WHERE lower(email) = lower($1)',
      [email]
    );
    if (existing.rows[0]) {
      userId = existing.rows[0].id;
      await client.query(
        `UPDATE auth.users
         SET encrypted_password = $2, email_confirmed_at = COALESCE(email_confirmed_at, NOW()), updated_at = NOW()
         WHERE id = $1`,
        [userId, hash]
      );
    } else {
      const inserted = await client.query(
        `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, created_at, updated_at)
         VALUES ($1, $2, NOW(), NOW(), NOW())
         RETURNING id`,
        [email, hash]
      );
      userId = inserted.rows[0].id;
    }

    await client.query(
      `INSERT INTO public.profiles (id, user_id, display_name, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, 'Super Admin', NOW(), NOW())
       ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = NOW()`,
      [userId]
    );

    await client.query('DELETE FROM public.user_roles WHERE user_id = $1', [userId]);
    await client.query(
      `INSERT INTO public.user_roles (id, user_id, role, created_at)
       VALUES (gen_random_uuid(), $1, $2, NOW())`,
      [userId, roleLabel]
    );

    let tenantId;
    const tenantByCode = await client.query(
      `SELECT id FROM public.tenants WHERE upper(company_code) = upper($1) LIMIT 1`,
      [companyCode]
    );
    const tenantBySlug = await client.query(
      `SELECT id FROM public.tenants WHERE slug = 'default' LIMIT 1`
    );
    if (tenantByCode.rows[0]) {
      tenantId = tenantByCode.rows[0].id;
    } else if (tenantBySlug.rows[0]) {
      tenantId = tenantBySlug.rows[0].id;
      await client.query(
        `UPDATE public.tenants
         SET name = $2, company_code = $3, status = 'active', plan_code = 'professional', updated_at = NOW()
         WHERE id = $1`,
        [tenantId, companyName, companyCode]
      );
    } else {
      const created = await client.query(
        `INSERT INTO public.tenants (
           name, slug, company_code, plan_code, status, theme_primary, billing_email
         ) VALUES ($1, 'default', $2, 'professional', 'active', '#0d9488', $3)
         RETURNING id`,
        [companyName, companyCode, email]
      );
      tenantId = created.rows[0].id;
    }

    await client.query(
      `INSERT INTO public.tenant_members (tenant_id, user_id, member_role, is_default, status)
       VALUES ($1, $2, 'owner', TRUE, 'active')
       ON CONFLICT (tenant_id, user_id) DO UPDATE
         SET member_role = 'owner', is_default = TRUE, status = 'active'`,
      [tenantId, userId]
    );

    const counts = await seedDemoLists(client, { tenantId, userId, email, hash });

    const tenant = await client.query(
      `SELECT name, company_code, status FROM public.tenants WHERE id = $1`,
      [tenantId]
    );

    console.log('\n=== MediFlow production Super Admin ===\n');
    console.log(`Company ID:    ${tenant.rows[0].company_code}`);
    console.log(`Username:      ${email}`);
    console.log(`Password:      ${password}`);
    console.log('Super Admin:   http://103.168.140.89:9084/platform/admin/companies');
    console.log('\nList row counts (target 22+):');
    for (const [k, v] of Object.entries(counts)) {
      console.log(`  ${k.padEnd(22)} ${v}`);
    }
    console.log('');
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err.message || err);
  process.exit(1);
});
