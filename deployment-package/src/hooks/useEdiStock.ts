import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

export interface EdiItemStock {
  stock_pk_no: number;
  stock_uid: string;
  item_barcode: string;
  item_pk_no: number;
  item_name: string;
  item_rate: number;
  opening_date: string | null;
  opening_qty: number;
  recieve_qty: number;
  issue_qty: number;
  recieve_return_qty: number;
  issue_return_qty: number;
  damage_qty: number;
  write_on_qty: number;
  write_off_qty: number;
  transfer_in_qty: number;
  transfer_out_qty: number;
  balance_qty: number;
  status: number | null;
  item_category: string | null;
  demand_item_rate: number | null;
  manual_issue_qty: number | null;
  au_entry_at: string;
  au_update_at: string | null;
}

export interface EdiBatchStock {
  stockdtl_pk_no: number;
  stock_pk_no: number;
  stockdtl_uid: string;
  item_barcode: string;
  item_pk_no: number;
  item_name: string;
  batch_no: string | null;
  expiry_date: string | null;
  manufacturing_date: string | null;
  item_rate: number;
  opening_date: string | null;
  opening_qty: number;
  recieve_qty: number;
  issue_qty: number;
  recieve_return_qty: number;
  issue_return_qty: number;
  damage_qty: number;
  write_on_qty: number;
  write_off_qty: number;
  transfer_in_qty: number;
  transfer_out_qty: number;
  balance_qty: number;
  status: number | null;
  item_category: string | null;
  master_barcode: string | null;
  manual_issue_qty: number | null;
  au_entry_at: string;
  au_update_at: string | null;
  item_total_balance?: number;
}

export interface StockSummary {
  item_stock: EdiItemStock;
  batch_details: EdiBatchStock[];
}

export function useItemStock(filters?: {
  item_pk_no?: number;
  item_name?: string;
  item_barcode?: string;
  item_category?: string;
  su_pk_no?: number | null;
}) {
  return useQuery({
    queryKey: ["edi-item-stock", filters],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters?.item_pk_no) params.append("item_pk_no", filters.item_pk_no.toString());
      if (filters?.item_name) params.append("item_name", filters.item_name);
      if (filters?.item_barcode) params.append("item_barcode", filters.item_barcode);
      if (filters?.item_category) params.append("item_category", filters.item_category);
      if (filters?.su_pk_no !== undefined) {
        params.append("su_pk_no", filters.su_pk_no?.toString() || "");
      }

      // apiClient.get returns the parsed JSON body directly (not an Axios-style { data } wrapper),
      // and the backend returns a plain array. Destructuring `{ data }` here previously
      // produced `undefined`, which React Query forbids. Coalesce to [] just in case.
      const data = await apiClient.get<EdiItemStock[]>(
        `/stock/item-stock?${params.toString()}`
      );
      return data ?? [];
    },
  });
}

export function useBatchStock(filters?: {
  item_pk_no?: number;
  item_name?: string;
  batch_no?: string;
  item_barcode?: string;
  item_category?: string;
  su_pk_no?: number | null;
  expiry_date_from?: string;
  expiry_date_to?: string;
}) {
  return useQuery({
    queryKey: ["edi-batch-stock", filters],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters?.item_pk_no) params.append("item_pk_no", filters.item_pk_no.toString());
      if (filters?.item_name) params.append("item_name", filters.item_name);
      if (filters?.batch_no) params.append("batch_no", filters.batch_no);
      if (filters?.item_barcode) params.append("item_barcode", filters.item_barcode);
      if (filters?.item_category) params.append("item_category", filters.item_category);
      if (filters?.su_pk_no !== undefined) {
        params.append("su_pk_no", filters.su_pk_no?.toString() || "");
      }
      if (filters?.expiry_date_from) params.append("expiry_date_from", filters.expiry_date_from);
      if (filters?.expiry_date_to) params.append("expiry_date_to", filters.expiry_date_to);

      const data = await apiClient.get<EdiBatchStock[]>(
        `/stock/batch-stock?${params.toString()}`
      );
      return data ?? [];
    },
  });
}

export function useStockSummary(itemPkNo: number) {
  return useQuery({
    queryKey: ["edi-stock-summary", itemPkNo],
    queryFn: async () => {
      const data = await apiClient.get<StockSummary>(
        `/stock/stock-summary?item_pk_no=${itemPkNo}`
      );
      return data ?? null;
    },
    enabled: !!itemPkNo,
  });
}

