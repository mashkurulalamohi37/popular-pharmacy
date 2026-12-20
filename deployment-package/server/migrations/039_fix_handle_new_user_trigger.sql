-- Fix handle_new_user trigger to work without raw_user_meta_data field
-- The trigger was designed for Supabase which has raw_user_meta_data,
-- but our custom auth.users table doesn't have this field.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  display_name_value TEXT;
BEGIN
  -- Use email prefix as display name (since we don't have raw_user_meta_data)
  display_name_value := split_part(NEW.email, '@', 1);
  
  INSERT INTO public.profiles (user_id, display_name)
  VALUES (NEW.id, display_name_value)
  ON CONFLICT (user_id) DO NOTHING;
  
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'cashier')
  ON CONFLICT (user_id, role) DO NOTHING;
  
  RETURN NEW;
END;
$$;

