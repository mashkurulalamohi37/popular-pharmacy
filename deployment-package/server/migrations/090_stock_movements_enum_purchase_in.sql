-- GRN approve inserts stock_movements with movement_type = 'purchase_in'.
-- Some databases use enum public.movementtype (no underscore) without this value.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_type t
    WHERE t.typname = 'movement_type' AND t.typtype = 'e'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movement_type' AND e.enumlabel = 'purchase_in'
    ) THEN
      ALTER TYPE public.movement_type ADD VALUE 'purchase_in';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_type t
    WHERE t.typname = 'movementtype' AND t.typtype = 'e'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movementtype' AND e.enumlabel = 'purchase_in'
    ) THEN
      ALTER TYPE public.movementtype ADD VALUE 'purchase_in';
    END IF;
  END IF;
END $$;
