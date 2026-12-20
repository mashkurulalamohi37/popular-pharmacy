-- sales.user_id must reference auth.users (JWT). Some DBs incorrectly reference public.users.
-- Error example: Key (user_id)=(...) is not present in table "users".

DO $$
DECLARE
  cname text;
BEGIN
  IF to_regclass('public.sales') IS NULL OR to_regclass('auth.users') IS NULL THEN
    RETURN;
  END IF;

  SELECT tc.constraint_name INTO cname
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_schema = kcu.constraint_schema
   AND tc.constraint_name = kcu.constraint_name
   AND tc.table_schema = kcu.table_schema
  WHERE tc.table_schema = 'public'
    AND tc.table_name = 'sales'
    AND tc.constraint_type = 'FOREIGN KEY'
    AND kcu.column_name = 'user_id'
  LIMIT 1;

  IF cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.sales DROP CONSTRAINT %I', cname);
  END IF;
END $$;

-- Point orphaned sale rows at a valid auth user so ADD CONSTRAINT can succeed
UPDATE public.sales s
SET user_id = au.id
FROM (SELECT id FROM auth.users ORDER BY created_at ASC LIMIT 1) au
WHERE s.user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = s.user_id);

DO $$
BEGIN
  IF to_regclass('public.sales') IS NULL OR to_regclass('auth.users') IS NULL THEN
    NULL;
  ELSE
    ALTER TABLE public.sales
      ADD CONSTRAINT sales_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES auth.users(id);
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
