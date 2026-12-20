import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

const buildSearchParams = (search?: string, activeOnly?: boolean) => {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (activeOnly) params.set("active_only", "true");
  return params.toString();
};

export function useCustomerSearch(search: string) {
  return useQuery<Customer[]>({
    queryKey: ["customers", "search", search],
    queryFn: async () => {
      const query = buildSearchParams(search, true);
      const suffix = query ? `?${query}` : "";
      return apiClient.get<Customer[]>(`/customers${suffix}`);
    },
    enabled: search.trim().length >= 2,
    staleTime: 1000 * 60, // 1 minute
  });
}

export function useCustomers(search = "", activeOnly = false) {
  return useQuery<Customer[]>({
    queryKey: ["customers", "list", search, activeOnly],
    queryFn: async () => {
      const query = buildSearchParams(search, activeOnly);
      const suffix = query ? `?${query}` : "";
      return apiClient.get<Customer[]>(`/customers${suffix}`);
    },
  });
}

export function useCreateCustomer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: { name: string; phone: string; email?: string; address?: string }) =>
      apiClient.post<Customer>("/customers", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
  });
}

export function useUpdateCustomer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: { id: string; name?: string; phone?: string; email?: string; address?: string; is_active?: boolean }) =>
      apiClient.patch<Customer>(`/customers`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
  });
}
