-- PHI tables: patients & prescriptions — tenant_id, permissions, RLS

-- ---------------------------------------------------------------------------
-- 1. Ensure tables exist (may have been dropped by 018 on some DBs)
-- ---------------------------------------------------------------------------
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.prescriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_number TEXT,
  patient_id UUID REFERENCES public.patients(id) ON DELETE SET NULL,
  doctor_name TEXT,
  doctor_phone TEXT,
  prescription_date DATE,
  image_url TEXT,
  ocr_raw_text TEXT,
  status TEXT DEFAULT 'pending',
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.prescription_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id UUID NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
  medicine_id UUID REFERENCES public.medicines(id) ON DELETE SET NULL,
  medicine_name TEXT NOT NULL,
  dosage TEXT,
  frequency TEXT,
  duration TEXT,
  prescribed_quantity INTEGER NOT NULL DEFAULT 1,
  delivered_quantity INTEGER DEFAULT 0,
  pending_quantity INTEGER GENERATED ALWAYS AS (prescribed_quantity - COALESCE(delivered_quantity, 0)) STORED,
  status_flags TEXT[],
  refill_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_prescriptions_number_tenant
  ON public.prescriptions(tenant_id, prescription_number)
  WHERE prescription_number IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. tenant_id columns + backfill
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  default_tid UUID;
BEGIN
  SELECT id INTO default_tid FROM public.tenants WHERE slug = 'default' LIMIT 1;

  IF to_regclass('public.patients') IS NOT NULL THEN
    ALTER TABLE public.patients ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
    IF default_tid IS NOT NULL THEN
      UPDATE public.patients SET tenant_id = default_tid WHERE tenant_id IS NULL;
    END IF;
    CREATE INDEX IF NOT EXISTS idx_patients_tenant ON public.patients(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_patients_tenant_phone ON public.patients(tenant_id, phone);
  END IF;

  IF to_regclass('public.prescriptions') IS NOT NULL THEN
    ALTER TABLE public.prescriptions ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
    UPDATE public.prescriptions pr
    SET tenant_id = pt.tenant_id
    FROM public.patients pt
    WHERE pr.patient_id = pt.id AND pr.tenant_id IS NULL AND pt.tenant_id IS NOT NULL;
    UPDATE public.prescriptions pr
    SET tenant_id = l.tenant_id
    FROM public.locations l
    WHERE pr.location_id = l.id AND pr.tenant_id IS NULL AND l.tenant_id IS NOT NULL;
    IF default_tid IS NOT NULL THEN
      UPDATE public.prescriptions SET tenant_id = default_tid WHERE tenant_id IS NULL;
    END IF;
    CREATE INDEX IF NOT EXISTS idx_prescriptions_tenant ON public.prescriptions(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_prescriptions_tenant_status ON public.prescriptions(tenant_id, status);
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Patient permissions (spec-aligned)
-- ---------------------------------------------------------------------------
INSERT INTO public.saas_permissions (code, description, resource, action) VALUES
  ('patient.read', 'View patients', 'patient', 'read'),
  ('patient.create', 'Create patients', 'patient', 'create'),
  ('patient.update', 'Update patients', 'patient', 'update'),
  ('patient.delete', 'Delete patients', 'patient', 'delete')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.saas_role_permissions (role, permission_code)
SELECT r.role, p.code
FROM (VALUES
  ('owner'), ('tenant_admin'), ('branch_manager'), ('pharmacist'), ('cashier'), ('viewer'), ('auditor')
) AS r(role)
CROSS JOIN (VALUES
  ('patient.read'), ('patient.create'), ('patient.update')
) AS p(code)
WHERE r.role IN ('owner', 'tenant_admin', 'branch_manager', 'pharmacist')
ON CONFLICT DO NOTHING;

INSERT INTO public.saas_role_permissions (role, permission_code) VALUES
  ('cashier', 'patient.read'),
  ('viewer', 'patient.read'),
  ('auditor', 'patient.read'),
  ('auditor', 'prescriptions.read')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. RLS
-- ---------------------------------------------------------------------------
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['patients', 'prescriptions'] LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'tenant_id'
       ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', tbl);
      EXECUTE format(
        'CREATE POLICY tenant_isolation ON public.%I FOR ALL
         USING (public.app_tenant_check(tenant_id))
         WITH CHECK (public.app_tenant_check(tenant_id))',
        tbl
      );
    END IF;
  END LOOP;
END $$;
