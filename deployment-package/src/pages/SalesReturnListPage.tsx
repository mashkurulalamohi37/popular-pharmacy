import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TableCell, TableHead, TableRow } from "@/components/ui/table";
import { TablePaginationBar } from "@/components/ui/table-pagination-bar";
import { Plus } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import {
  WorkflowFilterPanel,
  WorkflowFilterField,
  WorkflowStatusRadioGroup,
  WorkflowListTableShell,
  WorkflowActionsHead,
  WorkflowRowAction,
  WorkflowRowActions,
  WorkflowDeleteDialog,
  formatWorkflowDisplayDate,
  type WorkflowStatus,
} from "@/components/workflow";
import {
  canApproveReturnOrderRow,
  canDeleteApprovedReturnOrderRow,
  canDeletePendingReturnOrderRow,
  canSubmitReturnOrderRow,
  returnOrderStatusLabel,
  salesReturnListApiStatus,
} from "@/lib/document-workflow";
import { useWorkflowClientSearch } from "@/hooks/useWorkflowClientSearch";

interface SalesReturnRow {
  id: string;
  sr_number: string;
  sale_invoice_number?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  total_amount: number;
  status: string;
  store_id?: string | null;
  created_at: string;
}

export default function SalesReturnListPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<WorkflowStatus>("draft");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [storeId, setStoreId] = useState("");
  const [search, setSearch] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data: raw = [], isLoading, refetch, isFetching } = useQuery<SalesReturnRow[]>({
    queryKey: ["salesReturns", status],
    queryFn: () => apiClient.getSalesReturns(),
    refetchOnWindowFocus: true,
  });

  const data = useMemo(() => {
    const apiStatus = salesReturnListApiStatus(status);
    return raw.filter((row) => {
      if ((row.status || "").toLowerCase() !== apiStatus) return false;
      const d = row.created_at?.slice(0, 10) || "";
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      if (invoiceNo.trim()) {
        const q = invoiceNo.trim().toLowerCase();
        const inv = (row.sale_invoice_number || row.sr_number || "").toLowerCase();
        if (!inv.includes(q)) return false;
      }
      if (storeId && row.store_id && row.store_id !== storeId) return false;
      return true;
    });
  }, [raw, status, dateFrom, dateTo, invoiceNo, storeId]);

  const storeNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const loc of locations as { id: string; name: string }[]) {
      map.set(loc.id, loc.name);
    }
    return map;
  }, [locations]);

  const pickSearchText = useCallback(
    (row: SalesReturnRow) =>
      [
        row.sr_number,
        row.sale_invoice_number,
        row.customer_name,
        row.customer_phone,
        row.status,
        row.store_id ? storeNameById.get(row.store_id) : "",
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase(),
    [storeNameById]
  );

  const {
    pageItems,
    visibleRows,
    currentPage,
    setCurrentPage,
    itemsPerPage,
    totalPages,
    listCount,
    showingFrom,
    showingTo,
  } = useWorkflowClientSearch(data, search, pickSearchText, 10, [
    status,
    dateFrom,
    dateTo,
    invoiceNo,
    storeId,
    raw.length,
  ]);

  const submitMut = useMutation({
    mutationFn: (id: string) => apiClient.submitSalesReturn(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["salesReturns"] });
      toast.success("Sales return submitted for approval");
      refetch();
    },
    onError: (e: Error) => toast.error(e.message || "Submit failed"),
  });

  const approveMut = useMutation({
    mutationFn: (id: string) => apiClient.approveSalesReturn(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["salesReturns"] });
      toast.success("Sales return approved — stock and accounts updated");
      refetch();
    },
    onError: (e: Error) => toast.error(e.message || "Approve failed"),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiClient.deleteSalesReturn(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["salesReturns"] });
      toast.success("Sales return removed");
      setDeleteId(null);
    },
    onError: (e: Error) => toast.error(e.message || "Delete failed"),
  });

  const handleReset = () => {
    setStatus("draft");
    setDateFrom("");
    setDateTo("");
    setInvoiceNo("");
    setStoreId("");
    setSearch("");
  };

  const openListPrint = () => {
    window.open(
      `/stock/sales-returns/print?status=${salesReturnListApiStatus(status)}`,
      "_blank"
    );
  };

  const openRowPrint = (id: string) => {
    window.open(`/stock/sales-returns/print?id=${encodeURIComponent(id)}`, "_blank");
  };

  return (
    <MainLayout
      title="Sales Return List"
      subtitle="Submit pending returns, then approve submitted returns to restore stock"
    >
      <WorkflowFilterPanel
        filterFields={
          <>
            <WorkflowFilterField label="Date From">
              <Input
                className="os-input"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
            </WorkflowFilterField>
            <WorkflowFilterField label="Date To">
              <Input
                className="os-input"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </WorkflowFilterField>
            <WorkflowFilterField label="Invoice / SR No.">
              <Input
                className="os-input"
                placeholder="Sale invoice or SR number"
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
              />
            </WorkflowFilterField>
            <WorkflowFilterField label="Store">
              <Select
                value={storeId || "all"}
                onValueChange={(v) => setStoreId(v === "all" ? "" : v)}
              >
                <SelectTrigger className="os-input">
                  <SelectValue placeholder="All stores" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Stores</SelectItem>
                  {(locations as { id: string; name: string }[]).map((loc) => (
                    <SelectItem key={loc.id} value={loc.id}>
                      {loc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </WorkflowFilterField>
          </>
        }
        onSearch={() => refetch()}
        onReset={handleReset}
        onPrint={openListPrint}
        isFetching={isFetching}
        extraToolbarButtons={
          <Button
            type="button"
            className="os-btn-secondary"
            variant="outline"
            onClick={() => navigate("/stock/sales-returns")}
          >
            <Plus className="h-4 w-4 mr-1" />
            New Return
          </Button>
        }
        statusRadios={
          <WorkflowStatusRadioGroup
            mode="list"
            namePrefix="sales-return-list"
            value={status}
            onChange={(v) => setStatus(v as WorkflowStatus)}
          />
        }
        searchValue={search}
        onSearchValueChange={setSearch}
      />

      <WorkflowListTableShell
        isLoading={isLoading}
        isEmpty={!isLoading && visibleRows.length === 0}
        emptyColSpan={9}
        pagination={
          listCount > 0 ? (
            <TablePaginationBar
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              showingFrom={showingFrom}
              showingTo={showingTo}
              totalCount={listCount}
            />
          ) : undefined
        }
        headers={
          <>
            <TableHead>Sl.</TableHead>
            <TableHead>SR No.</TableHead>
            <TableHead>Date</TableHead>
            <TableHead>Invoice</TableHead>
            <TableHead>Customer</TableHead>
            <TableHead>Store</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            <TableHead>Status</TableHead>
            <WorkflowActionsHead />
          </>
        }
      >
        {pageItems.map((row, idx) => (
          <TableRow key={row.id} className="os-table-row">
            <TableCell>{(currentPage - 1) * itemsPerPage + idx + 1}</TableCell>
            <TableCell className="font-medium">{row.sr_number}</TableCell>
            <TableCell>{formatWorkflowDisplayDate(row.created_at)}</TableCell>
            <TableCell>{row.sale_invoice_number || "—"}</TableCell>
            <TableCell>{row.customer_name || "—"}</TableCell>
            <TableCell>
              {row.store_id ? storeNameById.get(row.store_id) || "—" : "—"}
            </TableCell>
            <TableCell className="text-right">
              ৳{Number(row.total_amount || 0).toFixed(2)}
            </TableCell>
            <TableCell className="text-sm">{returnOrderStatusLabel(row.status)}</TableCell>
            <TableCell className="text-center">
              <WorkflowRowActions>
                {canDeletePendingReturnOrderRow(row.status) && (
                  <WorkflowRowAction
                    kind="delete"
                    title="Delete return"
                    disabled={deleteMut.isPending}
                    onClick={() => setDeleteId(row.id)}
                  />
                )}
                {canSubmitReturnOrderRow(row.status) && (
                  <WorkflowRowAction
                    kind="submit"
                    title="Submit for approval"
                    loading={submitMut.isPending}
                    onClick={() => submitMut.mutate(row.id)}
                  />
                )}
                {canApproveReturnOrderRow(row.status) && (
                  <WorkflowRowAction
                    kind="approve"
                    title="Approve sales return"
                    loading={approveMut.isPending}
                    onClick={() => approveMut.mutate(row.id)}
                  />
                )}
                {canDeleteApprovedReturnOrderRow(row.status) && (
                  <WorkflowRowAction
                    kind="delete"
                    title="Delete and reverse stock"
                    disabled={deleteMut.isPending}
                    onClick={() => setDeleteId(row.id)}
                  />
                )}
                <WorkflowRowAction
                  kind="print"
                  title="Print return report"
                  onClick={() => openRowPrint(row.id)}
                />
              </WorkflowRowActions>
            </TableCell>
          </TableRow>
        ))}
      </WorkflowListTableShell>

      <WorkflowDeleteDialog
        open={!!deleteId}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Delete this sales return?"
        description="Pending returns are removed. Approved returns reverse stock and account entries."
        isPending={deleteMut.isPending}
        onConfirm={() => deleteId && deleteMut.mutate(deleteId)}
      />
    </MainLayout>
  );
}
