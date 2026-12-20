import { useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { apiClient } from "@/lib/api-client";
import { returnOrderStatusLabel } from "@/lib/document-workflow";
import {
  PurchaseReturnPrintDocument,
  type PurchaseReturnPrintData,
} from "@/components/reports/PurchaseReturnPrintDocument";
import {
  WorkflowListReportDocument,
  type WorkflowListReportColumn,
} from "@/components/reports/WorkflowListReportDocument";

interface PurchaseReturnListRow {
  id: string;
  pr_number: string;
  grn_number?: string | null;
  supplier_name?: string | null;
  supplier_id?: string | null;
  supplier_invoice_no?: string | null;
  total_amount: number;
  status: string;
  store_id?: string | null;
  created_at: string;
}

function mapSingleOrder(
  raw: Record<string, unknown>,
  storeName?: string
): PurchaseReturnPrintData {
  const items = Array.isArray(raw.items) ? raw.items : [];
  return {
    pr_number: String(raw.pr_number ?? ""),
    status: raw.status as string | null,
    grn_number: raw.grn_number as string | null,
    supplier_name: (raw.supplier_name as string | null) || null,
    supplier_invoice_no: raw.supplier_invoice_no as string | null,
    store_name: storeName,
    total_amount: Number(raw.total_amount ?? 0),
    notes: raw.notes as string | null,
    created_at: raw.created_at as string | null,
    approved_at: raw.approved_at as string | null,
    items: items.map((it: Record<string, unknown>) => ({
      id: String(it.id ?? ""),
      medicine_name: it.medicine_name as string | null,
      batch_number: it.batch_number as string | null,
      grn_number: it.grn_number as string | null,
      quantity: Number(it.quantity ?? 0),
      unit_price: Number(it.unit_price ?? 0),
      total_price: Number(it.total_price ?? 0),
      reason: it.reason as string | null,
    })),
  };
}

export default function PurchaseReturnPrint() {
  const [searchParams] = useSearchParams();
  const returnId = searchParams.get("id");
  const statusFilter = searchParams.get("status") || "pending";

  const { data: locations = [] } = useQuery({
    queryKey: ["locations-print"],
    queryFn: () => apiClient.getLocations(true),
  });

  const storeNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const loc of locations as { id: string; name: string }[]) {
      map.set(loc.id, loc.name);
    }
    return map;
  }, [locations]);

  const {
    data: singleRaw,
    isLoading: isLoadingSingle,
    isError: isSingleError,
    error: singleError,
  } = useQuery({
    queryKey: ["purchase-return-print", returnId],
    queryFn: async () => {
      if (!returnId) return null;
      return apiClient.getPurchaseReturn(returnId);
    },
    enabled: !!returnId,
  });

  const singleOrder = useMemo(() => {
    if (!singleRaw) return null;
    const storeId = singleRaw.store_id as string | undefined;
    return mapSingleOrder(
      singleRaw as Record<string, unknown>,
      storeId ? storeNameById.get(storeId) : undefined
    );
  }, [singleRaw, storeNameById]);

  const { data: allRows = [], isLoading: isLoadingList } = useQuery<PurchaseReturnListRow[]>({
    queryKey: ["purchase-returns-print-list", statusFilter],
    queryFn: () => apiClient.getPurchaseReturns(),
    enabled: !returnId,
  });

  const listRows = useMemo(
    () =>
      allRows.filter((r) => (r.status || "").toLowerCase() === statusFilter.toLowerCase()),
    [allRows, statusFilter]
  );

  const listTotal = useMemo(
    () => listRows.reduce((sum, r) => sum + Number(r.total_amount || 0), 0),
    [listRows]
  );

  const listColumns: WorkflowListReportColumn<PurchaseReturnListRow>[] = [
    {
      header: "SL",
      align: "center",
      className: "w-10",
      render: (_row, idx) => idx + 1,
    },
    { header: "PR No.", render: (row) => row.pr_number || "—" },
    {
      header: "Date",
      render: (row) =>
        row.created_at ? format(new Date(row.created_at), "dd/MM/yyyy") : "—",
    },
    { header: "GRN No.", render: (row) => row.grn_number?.trim() || "—" },
    {
      header: "Supplier",
      render: (row) => row.supplier_name?.trim() || "—",
    },
    {
      header: "Invoice",
      render: (row) => row.supplier_invoice_no || "—",
    },
    {
      header: "Amount",
      align: "right",
      render: (row) => `৳${Number(row.total_amount || 0).toFixed(2)}`,
    },
  ];

  useEffect(() => {
    if (returnId && !isLoadingSingle && singleOrder && !isSingleError) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    }
    if (!returnId && !isLoadingList) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    }
  }, [returnId, isLoadingSingle, isLoadingList, singleOrder, isSingleError]);

  if (returnId && isSingleError) {
    const message =
      singleError instanceof Error ? singleError.message : "Failed to load purchase return";
    return (
      <div className="p-8 text-center text-sm text-destructive">
        Could not load report: {message}
      </div>
    );
  }

  if (returnId && singleOrder) {
    return <PurchaseReturnPrintDocument order={singleOrder} />;
  }

  if (!returnId) {
    return (
      <WorkflowListReportDocument
        title="Purchase Return List Report"
        statusLabel={returnOrderStatusLabel(statusFilter)}
        rows={listRows}
        columns={listColumns}
        footerTotalValue={`৳${listTotal.toFixed(2)}`}
        emptyMessage={
          isLoadingList
            ? "Loading…"
            : `No ${returnOrderStatusLabel(statusFilter).toLowerCase()} returns`
        }
      />
    );
  }

  if (isLoadingSingle || isLoadingList) {
    return <div className="p-8 text-center text-sm">Loading purchase return report…</div>;
  }

  return <div className="p-8 text-center text-sm">No purchase return data available</div>;
}
