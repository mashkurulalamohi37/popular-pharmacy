-- opening_stock_entries.created_by / approved_by must reference auth.users (JWT ids).
-- Some databases used REFERENCES users(id) (public.users) from legacy scripts; inserts then fail
-- when the API stores auth.users ids.

DO $$
DECLARE
  cname text;
BEGIN
  IF to_regclass('public.opening_stock_entries') IS NULL OR to_regclass('auth.users') IS NULL THEN
    RETURN;
  END IF;

  SELECT tc.constraint_name INTO cname
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_schema = kcu.constraint_schema
   AND tc.constraint_name = kcu.constraint_name
   AND tc.table_schema = kcu.table_schema
  WHERE tc.table_schema = 'public'
    AND tc.table_name = 'opening_stock_entries'
    AND tc.constraint_type = 'FOREIGN KEY'
    AND kcu.column_name = 'created_by'
  LIMIT 1;

  IF cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.opening_stock_entries DROP CONSTRAINT %I', cname);
  END IF;
END $$;

DO $$
DECLARE
  cname text;
BEGIN
  IF to_regclass('public.opening_stock_entries') IS NULL OR to_regclass('auth.users') IS NULL THEN
    RETURN;
  END IF;

  SELECT tc.constraint_name INTO cname
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_schema = kcu.constraint_schema
   AND tc.constraint_name = kcu.constraint_name
   AND tc.table_schema = kcu.table_schema
  WHERE tc.table_schema = 'public'
    AND tc.table_name = 'opening_stock_entries'
    AND tc.constraint_type = 'FOREIGN KEY'
    AND kcu.column_name = 'approved_by'
  LIMIT 1;

  IF cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.opening_stock_entries DROP CONSTRAINT %I', cname);
  END IF;
END $$;

UPDATE public.opening_stock_entries e
SET created_by = NULL
WHERE e.created_by IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = e.created_by);

UPDATE public.opening_stock_entries e
SET approved_by = NULL
WHERE e.approved_by IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = e.approved_by);

DO $$
BEGIN
  IF to_regclass('public.opening_stock_entries') IS NULL OR to_regclass('auth.users') IS NULL THEN
    NULL;
  ELSE
    ALTER TABLE public.opening_stock_entries
      ADD CONSTRAINT opening_stock_entries_created_by_fkey
      FOREIGN KEY (created_by) REFERENCES auth.users(id);
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  IF to_regclass('public.opening_stock_entries') IS NULL OR to_regclass('auth.users') IS NULL THEN
    NULL;
  ELSE
    ALTER TABLE public.opening_stock_entries
      ADD CONSTRAINT opening_stock_entries_approved_by_fkey
      FOREIGN KEY (approved_by) REFERENCES auth.users(id);
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
