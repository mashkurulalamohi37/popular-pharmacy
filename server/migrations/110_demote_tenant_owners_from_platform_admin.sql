-- Tenant owners must remain pharmacy admins. Platform console access is operator-only.
UPDATE public.user_roles ur
SET role = 'admin'
WHERE ur.role = 'platform_admin'
  AND EXISTS (
    SELECT 1
    FROM public.tenant_members tm
    WHERE tm.user_id = ur.user_id
      AND tm.member_role = 'owner'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = ur.user_id
      AND lower(u.email) = 'admin@mediflow.com'
  );
