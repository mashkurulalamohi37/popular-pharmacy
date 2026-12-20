-- INSERT into medicines omits id and relies on DEFAULT gen_random_uuid().
-- Legacy databases may have lost the default.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'medicines'
      AND column_name = 'id'
      AND udt_name = 'uuid'
  ) THEN
    ALTER TABLE public.medicines ALTER COLUMN id SET DEFAULT gen_random_uuid();
  END IF;
END $$;
