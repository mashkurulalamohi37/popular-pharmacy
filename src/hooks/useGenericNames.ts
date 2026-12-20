import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

export interface GenericNameItem {
  generic_name_id: number;
  generic_name: string;
  therapeutic_class?: string;
  status: number;
  status_label?: string;
  total_products?: number;
  total_barcodes?: number;
  active_products?: number;
  active_barcodes?: number;
}

export interface GenericNamesResponse {
  items: GenericNameItem[];
  total: number;
  skip: number;
  limit: number;
  source?: "external" | "local";
  configured?: boolean;
}

interface UseGenericNamesOptions {
  search?: string;
  status?: number;
  limit?: number;
  skip?: number;
  enabled?: boolean;
}

export function useGenericNames(options: UseGenericNamesOptions = {}) {
  const { search, status = 1, limit = 100, skip = 0, enabled = true } = options;

  return useQuery<GenericNamesResponse>({
    queryKey: ["generic-names", search, status, limit, skip],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (search) params.append("search", search);
      if (status !== undefined) params.append("status", status.toString());
      if (limit) params.append("limit", limit.toString());
      if (skip) params.append("skip", skip.toString());

      const queryString = params.toString();
      const url = `/inventory/generic-names${queryString ? `?${queryString}` : ""}`;
      return apiClient.get<GenericNamesResponse>(url);
    },
    enabled,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: (failureCount, error: Error & { status?: number }) => {
      if (error?.status === 429) return false;
      return failureCount < 2;
    },
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 15000),
  });
}
