-- Post-login 500s: medicine-strengths, generic-names, users, tenant-roles.
-- Safe to re-run.

-- ========== Strengths dropdown ==========
CREATE TABLE IF NOT EXISTS public.medicine_strengths (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_medicine_strengths_label_lower
  ON public.medicine_strengths (lower(trim(label)));

INSERT INTO public.medicine_strengths (label, sort_order)
SELECT v.label, v.ord FROM (VALUES
  ('125 mg', 5), ('250 mg', 10), ('500 mg', 20), ('750 mg', 25), ('1 g', 30),
  ('2 mg', 40), ('2.5 mg', 45), ('5 mg', 50), ('10 mg', 60), ('20 mg', 70),
  ('40 mg', 80), ('50 mg', 90), ('100 mg', 100), ('200 mg', 110),
  ('2.5 ml', 120), ('5 ml', 130), ('10 ml', 140), ('15 ml', 150),
  ('0.5%', 160), ('1%', 170), ('2%', 180), ('5%', 190)
) AS v(label, ord)
WHERE NOT EXISTS (
  SELECT 1 FROM public.medicine_strengths s
  WHERE lower(trim(s.label)) = lower(trim(v.label))
);

-- ========== Generic names local catalog ==========
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS generic_name TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS generic TEXT;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS tenant_id UUID;
UPDATE public.medicines
SET generic = generic_name
WHERE generic IS NULL AND generic_name IS NOT NULL;

UPDATE public.medicines m
SET tenant_id = t.id
FROM public.tenants t
WHERE m.tenant_id IS NULL
  AND upper(t.company_code) = 'MEDIFLOW-PROD';

-- ========== Users + custom roles ==========
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role TEXT NOT NULL DEFAULT 'cashier',
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, role)
);

CREATE TABLE IF NOT EXISTS public.tenant_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  is_full_access BOOLEAN NOT NULL DEFAULT FALSE,
  legacy_app_role TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.tenant_roles ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE public.tenant_roles ADD COLUMN IF NOT EXISTS is_system BOOLEAN DEFAULT FALSE;
ALTER TABLE public.tenant_roles ADD COLUMN IF NOT EXISTS is_full_access BOOLEAN DEFAULT FALSE;
ALTER TABLE public.tenant_roles ADD COLUMN IF NOT EXISTS legacy_app_role TEXT;
ALTER TABLE public.tenant_roles ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.tenant_roles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.tenant_roles DROP CONSTRAINT IF EXISTS tenant_roles_legacy_app_role_check;
CREATE UNIQUE INDEX IF NOT EXISTS tenant_roles_tenant_slug_uidx ON public.tenant_roles(tenant_id, slug);
CREATE INDEX IF NOT EXISTS idx_tenant_roles_tenant ON public.tenant_roles(tenant_id);

CREATE TABLE IF NOT EXISTS public.tenant_role_menu_grants (
  tenant_role_id UUID NOT NULL REFERENCES public.tenant_roles(id) ON DELETE CASCADE,
  menu_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_role_id, menu_key)
);

ALTER TABLE public.tenant_members ADD COLUMN IF NOT EXISTS tenant_role_id UUID;
ALTER TABLE public.tenant_members ADD COLUMN IF NOT EXISTS status TEXT;
ALTER TABLE public.tenant_members ADD COLUMN IF NOT EXISTS member_role TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS display_name TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS user_id UUID;
UPDATE public.tenant_members SET status = 'active' WHERE status IS NULL;
ALTER TABLE public.tenant_members ALTER COLUMN status SET DEFAULT 'active';

INSERT INTO public.tenant_roles (tenant_id, name, slug, description, is_system, is_full_access, legacy_app_role)
SELECT t.id, v.name, v.slug, v.description, TRUE, v.full_access, v.legacy
FROM public.tenants t
CROSS JOIN (VALUES
  ('Administrator', 'administrator', 'Full access to all menus', TRUE, 'admin'),
  ('Pharmacist', 'pharmacist', 'Inventory, dispensing, stock operations', FALSE, 'pharmacist'),
  ('Cashier', 'cashier', 'POS and sales history', FALSE, 'cashier')
) AS v(name, slug, description, full_access, legacy)
WHERE NOT EXISTS (
  SELECT 1 FROM public.tenant_roles tr
  WHERE tr.tenant_id = t.id AND tr.slug = v.slug
);

INSERT INTO public.tenant_role_menu_grants (tenant_role_id, menu_key)
SELECT tr.id, '*'
FROM public.tenant_roles tr
WHERE tr.slug = 'administrator'
ON CONFLICT DO NOTHING;

INSERT INTO public.tenant_role_menu_grants (tenant_role_id, menu_key)
SELECT tr.id, k.menu_key
FROM public.tenant_roles tr
CROSS JOIN (VALUES
  ('/'), ('/pos'), ('/prescriptions'), ('/dispensing'), ('/patients'),
  ('/sales-history'), ('/inventory'), ('/opening-stock'), ('/adjustment'),
  ('/requisition'), ('/purchasing'), ('/receive'), ('/stock'),
  ('/item-stock-report'), ('/batch-stock-report'), ('/alerts')
) AS k(menu_key)
WHERE tr.slug = 'pharmacist'
ON CONFLICT DO NOTHING;

INSERT INTO public.tenant_role_menu_grants (tenant_role_id, menu_key)
SELECT tr.id, k.menu_key
FROM public.tenant_roles tr
CROSS JOIN (VALUES ('/'), ('/pos'), ('/sales-history')) AS k(menu_key)
WHERE tr.slug = 'cashier'
ON CONFLICT DO NOTHING;

UPDATE public.tenant_members tm
SET tenant_role_id = tr.id
FROM public.tenant_roles tr
WHERE tr.tenant_id = tm.tenant_id
  AND tr.slug = 'administrator'
  AND tm.member_role IN ('owner', 'admin')
  AND tm.tenant_role_id IS NULL;

SELECT 'medicine_strengths' AS rel, COUNT(*)::int AS n FROM public.medicine_strengths
UNION ALL
SELECT 'tenant_roles', COUNT(*)::int FROM public.tenant_roles
UNION ALL
SELECT 'medicines_with_generic', COUNT(*)::int FROM public.medicines WHERE COALESCE(generic, generic_name, '') <> '';
