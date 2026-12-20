-- stock_movements.movement_type may use enum public.movementtype or public.movement_type.
-- Requisition issue/receive (and transfer approve flows) insert 'transfer_out' / 'transfer_in'.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_type t
    WHERE t.typname = 'movement_type' AND t.typtype = 'e'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movement_type' AND e.enumlabel = 'transfer_in'
    ) THEN
      ALTER TYPE public.movement_type ADD VALUE 'transfer_in';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movement_type' AND e.enumlabel = 'transfer_out'
    ) THEN
      ALTER TYPE public.movement_type ADD VALUE 'transfer_out';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_type t
    WHERE t.typname = 'movementtype' AND t.typtype = 'e'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movementtype' AND e.enumlabel = 'transfer_in'
    ) THEN
      ALTER TYPE public.movementtype ADD VALUE 'transfer_in';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movementtype' AND e.enumlabel = 'transfer_out'
    ) THEN
      ALTER TYPE public.movementtype ADD VALUE 'transfer_out';
    END IF;
  END IF;
END $$;
