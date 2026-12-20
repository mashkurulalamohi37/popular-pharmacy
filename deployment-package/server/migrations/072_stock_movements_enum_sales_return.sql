-- stock_movements.movement_type may be a PostgreSQL enum; approve sales return inserts 'sales_return'.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_type t
    WHERE t.typname = 'movement_type' AND t.typtype = 'e'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movement_type' AND e.enumlabel = 'sales_return'
    ) THEN
      ALTER TYPE public.movement_type ADD VALUE 'sales_return';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_type t
    WHERE t.typname = 'movementtype' AND t.typtype = 'e'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movementtype' AND e.enumlabel = 'sales_return'
    ) THEN
      ALTER TYPE public.movementtype ADD VALUE 'sales_return';
    END IF;
  END IF;
END $$;
