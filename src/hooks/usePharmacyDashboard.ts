import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useAuthContext } from "@/contexts/AuthContext";

export interface DashboardParams {
  period?: string;
  startDate?: string;
  endDate?: string;
  branch?: string;
  outletId?: string;
}

export function usePharmacyDashboard(params?: DashboardParams) {
  const { role } = useAuthContext();
  const enabled =
    Boolean(role && role !== "customer") && apiClient.hasOrganizationInToken();

  return useQuery({
    queryKey: ["pharmacy-dashboard", params],
    queryFn: () => apiClient.getPharmacyDashboard(params),
    enabled,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}
