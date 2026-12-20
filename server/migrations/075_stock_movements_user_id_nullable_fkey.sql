-- Allow stock_movements.user_id NULL when no matching auth.users row (still enforce FK when set).

ALTER TABLE public.stock_movements DROP CONSTRAINT IF EXISTS stock_movements_user_id_fkey;

ALTER TABLE public.stock_movements
  ALTER COLUMN user_id DROP NOT NULL;

UPDATE public.stock_movements sm
SET user_id = NULL
WHERE sm.user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = sm.user_id);

ALTER TABLE public.stock_movements
  ADD CONSTRAINT stock_movements_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
