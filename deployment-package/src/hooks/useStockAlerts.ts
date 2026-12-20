import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { addDays } from "date-fns";
import { apiClient } from "@/lib/api-client";

/**
 * Single source of truth for the stock-alert counts shown in the Sidebar
 * badge, the Header bell-icon popover AND the /alerts page.
 *
 * After migration 080_merge_batches_into_edi_itemstock_dtl:
 *   - public.edi_itemstock_dtl is the ONLY physical stock table.
 *   - public.batches is a backwards-compat VIEW over it (status = 1 only),
 *     so the legacy column names (batch_number, quantity, mrp, trade_price)
 *     still work and the response shape consumed below is unchanged.
 *   - INSTEAD OF triggers on the view make writes through `public.batches`
 *     delegate to the underlying edi table.
 *
 * The four alert categories mirror the /alerts page exactly:
 *   - expired       : expiry_date < today AND quantity > 0
 *   - expiringSoon  : expiry_date within `expiryDays` AND quantity > 0
 *   - outOfStock    : quantity === 0
 *   - lowStock      : medicine total stock > 0 but <= reorder_level
 */

export interface InventoryBatch {
  id: string;
  batch_number: string;
  expiry_date: string | null;
  trade_price: number;
  mrp: number;
  quantity: number;
  medicine_id: string;
  location_id: string | null;
  medicines: {
    id: string;
    name: string;
    generic_name: string | null;
    barcode: string | null;
    unit: string | null;
    category: string | null;
    reorder_level: number | null;
    manufacturer: string | null;
  };
  source?: string;
}

export interface MedicineWithReorder {
  id: string;
  name: string | null;
  reorder_level: number | null;
  category: string | null;
}

/**
 * Unified shape consumed by Header.tsx (the bell-icon popover).
 * One entry per "thing the user should see in their notifications list".
 */
export interface StockAlert {
  type: "expired" | "expiring_soon" | "out_of_stock" | "low_stock";
  medicineName: string;
  message: string;
  batchId?: string;
  medicineId?: string;
  batchNumber?: string | null;
  expiryDate?: string | null;
  quantity?: number;
}

/** Human-readable detail for bell popover and lists. */
export function formatStockAlertDetail(alert: StockAlert): string {
  const batchLabel = alert.batchNumber?.trim() ? `Batch ${alert.batchNumber.trim()}` : "Batch";
  switch (alert.type) {
    case "expired":
      return alert.expiryDate
        ? `${batchLabel} expired on ${alert.expiryDate.slice(0, 10)}`
        : `${batchLabel} has expired`;
    case "expiring_soon":
      return alert.expiryDate
        ? `${batchLabel} expires on ${alert.expiryDate.slice(0, 10)}`
        : `${batchLabel} expiring soon`;
    case "out_of_stock":
      return `${batchLabel} is out of stock`;
    case "low_stock":
      return "Total stock is below reorder level";
    default:
      return alert.message;
  }
}

const ALERT_TYPE_PRIORITY: Record<StockAlert["type"], number> = {
  expired: 0,
  expiring_soon: 1,
  out_of_stock: 2,
  low_stock: 3,
};

export function compareStockAlerts(a: StockAlert, b: StockAlert): number {
  return ALERT_TYPE_PRIORITY[a.type] - ALERT_TYPE_PRIORITY[b.type];
}

export interface UseStockAlertsOptions {
  /** Days-until-expiry threshold for the "expiring soon" bucket. */
  expiryDays?: number;
  /** When false, skips fetching (e.g. customer portal users). */
  enabled?: boolean;
}

export interface UseStockAlertsResult {
  expiredBatches: InventoryBatch[];
  expiringSoonBatches: InventoryBatch[];
  outOfStockBatches: InventoryBatch[];
  lowStockMedicines: MedicineWithReorder[];
  /** Aggregated balance per medicine_id (used by /alerts for the Low Stock tab). */
  stockByMedicineId: Record<string, number>;
  /** Total count shown on the sidebar badge / bell icon. */
  count: number;
  /** Flattened list used by the Header bell-icon popover. */
  alerts: StockAlert[];
  /** Useful for the /alerts page header. */
  batches: InventoryBatch[];
  medicines: MedicineWithReorder[];
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

export function useStockAlerts(
  options: UseStockAlertsOptions = {}
): UseStockAlertsResult {
  const { expiryDays = 30, enabled = true } = options;

  // The /inventory/batches endpoint also filters quantity > 0 on the server
  // for the listing, BUT we want to count out-of-stock batches too. Set
  // quantity_gt=-1 so the server returns ALL active batches (qty >= 0).
  const {
    data: batches = [],
    isLoading: isLoadingBatches,
    isError: isErrorBatches,
    refetch: refetchBatches,
  } = useQuery<InventoryBatch[]>({
    queryKey: ["inventory-batches", "all-for-alerts"],
    queryFn: async () => {
      // NOTE: the endpoint default WHERE is quantity > 0; passing -1 widens
      // it to include zero-stock batches we want to flag as "out of stock".
      const data = await apiClient.get<InventoryBatch[]>(
        `/inventory/batches?quantity_gt=-1`,
      );
      return data ?? [];
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
    enabled,
  });

  // Active medicines with reorder thresholds (for the Low Stock bucket).
  const {
    data: medicines = [],
    isLoading: isLoadingMedicines,
    isError: isErrorMedicines,
  } = useQuery<MedicineWithReorder[]>({
    queryKey: ["medicines-with-reorder"],
    queryFn: async () => {
      const rows = await apiClient.get<MedicineWithReorder[]>(
        "/inventory/medicines?active_only=true"
      );
      return (rows ?? []).map((m) => ({
        id: m.id,
        name: m.name,
        reorder_level: m.reorder_level ?? null,
        category: m.category ?? null,
      }));
    },
    staleTime: 60_000,
    enabled,
  });

  const derived = useMemo(() => {
    const today = new Date();
    const threshold = addDays(today, expiryDays);

    const expiredBatches: InventoryBatch[] = [];
    const expiringSoonBatches: InventoryBatch[] = [];
    const outOfStockBatches: InventoryBatch[] = [];

    // Single pass over batches — categorise each row into exactly one bucket
    // so total = sum of buckets (no double counting).
    for (const b of batches) {
      const qty = Number(b.quantity ?? 0);
      const exp = b.expiry_date ? new Date(b.expiry_date) : null;
      if (qty === 0) {
        outOfStockBatches.push(b);
      } else if (exp && exp < today) {
        expiredBatches.push(b);
      } else if (exp && exp <= threshold) {
        expiringSoonBatches.push(b);
      }
    }

    const stockByMedicineId: Record<string, number> = {};
    for (const b of batches) {
      const id = b.medicine_id;
      stockByMedicineId[id] = (stockByMedicineId[id] ?? 0) + Number(b.quantity ?? 0);
    }

    const lowStockMedicines = medicines.filter((m) => {
      const total = stockByMedicineId[m.id] ?? 0;
      const reorder = m.reorder_level ?? 50;
      return total > 0 && total <= reorder;
    });

    const count =
      expiredBatches.length +
      expiringSoonBatches.length +
      outOfStockBatches.length +
      lowStockMedicines.length;

    // Flatten into a single notification feed for the Header bell icon.
    // Order: expired first (most urgent) -> expiring soon -> out of stock -> low stock.
    const alerts: StockAlert[] = [
      ...expiredBatches.map<StockAlert>((b) => {
        const row: StockAlert = {
          type: "expired",
          medicineName: b.medicines?.name ?? "Unknown medicine",
          message: "Batch has expired",
          batchId: b.id,
          medicineId: b.medicine_id,
          batchNumber: b.batch_number ?? null,
          expiryDate: b.expiry_date ?? null,
          quantity: Number(b.quantity ?? 0),
        };
        row.message = formatStockAlertDetail(row);
        return row;
      }),
      ...expiringSoonBatches.map<StockAlert>((b) => {
        const row: StockAlert = {
          type: "expiring_soon",
          medicineName: b.medicines?.name ?? "Unknown medicine",
          message: "Batch is expiring soon",
          batchId: b.id,
          medicineId: b.medicine_id,
          batchNumber: b.batch_number ?? null,
          expiryDate: b.expiry_date ?? null,
          quantity: Number(b.quantity ?? 0),
        };
        row.message = formatStockAlertDetail(row);
        return row;
      }),
      ...outOfStockBatches.map<StockAlert>((b) => {
        const row: StockAlert = {
          type: "out_of_stock",
          medicineName: b.medicines?.name ?? "Unknown medicine",
          message: "Batch is out of stock",
          batchId: b.id,
          medicineId: b.medicine_id,
          batchNumber: b.batch_number ?? null,
          expiryDate: b.expiry_date ?? null,
          quantity: Number(b.quantity ?? 0),
        };
        row.message = formatStockAlertDetail(row);
        return row;
      }),
      ...lowStockMedicines.map<StockAlert>((m) => ({
        type: "low_stock",
        medicineName: m.name ?? "Unknown medicine",
        medicineId: m.id,
        message: formatStockAlertDetail({
          type: "low_stock",
          medicineName: m.name ?? "Unknown medicine",
          message: "Stock below reorder level",
        }),
      })),
    ];

    return {
      expiredBatches,
      expiringSoonBatches,
      outOfStockBatches,
      lowStockMedicines,
      stockByMedicineId,
      count,
      alerts,
    };
  }, [batches, medicines, expiryDays]);

  return {
    ...derived,
    batches,
    medicines,
    isLoading: isLoadingBatches || isLoadingMedicines,
    isError: isErrorBatches || isErrorMedicines,
    refetch: () => {
      refetchBatches();
    },
  };
}
