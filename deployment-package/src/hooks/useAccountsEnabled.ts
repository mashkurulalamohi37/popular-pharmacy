import { useAuth } from '@/hooks/useAuth';

/** Gate accounts React Query calls until tenant context is in the JWT. */
export function useAccountsEnabled() {
  const { organizationInToken, isLoading: authLoading } = useAuth();
  return {
    enabled: Boolean(organizationInToken && !authLoading),
    authLoading,
    organizationInToken: Boolean(organizationInToken),
  };
}
