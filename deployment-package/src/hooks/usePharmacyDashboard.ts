import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useAuthContext } from "@/contexts/AuthContext";

export function usePharmacyDashboard() {
  const { role, organizationInToken } = useAuthContext();
  const enabled =
    Boolean(role && role !== "customer") && apiClient.hasOrganizationInToken();

  return useQuery({
    queryKey: ["pharmacy-dashboard"],
    queryFn: () => apiClient.getPharmacyDashboard(),
    enabled,
    staleTime: 60_000,
    refetchInterval: 120_000,
  });
}
