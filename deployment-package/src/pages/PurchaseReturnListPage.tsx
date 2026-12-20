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
  purchaseReturnListApiStatus,
  returnOrderStatusLabel,
} from "@/lib/document-workflow";
import { useWorkflowClientSearch } from "@/hooks/useWorkflowClientSearch";

interface PurchaseReturnRow {
  id: string;
  pr_number: string;
  grn_number?: string | null;
  supplier_name?: string | null;
  supplier_id?: string | null;
  total_amount: number;
  status: string;
  store_id?: string | null;
  created_at: string;
}

export default function PurchaseReturnListPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<WorkflowStatus>("draft");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [grnNo, setGrnNo] = useState("");
  const [storeId, setStoreId] = useState("");
  const [search, setSearch] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data: raw = [], isLoading, refetch, isFetching } = useQuery<PurchaseReturnRow[]>({
    queryKey: ["purchaseReturns", status],
    queryFn: () => apiClient.getPurchaseReturns(),
    refetchOnWindowFocus: true,
  });

  const data = useMemo(() => {
    const apiStatus = purchaseReturnListApiStatus(status);
    return raw.filter((row) => {
      if ((row.status || "").toLowerCase() !== apiStatus) return false;
      const d = row.created_at?.slice(0, 10) || "";
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      if (grnNo.trim()) {
        const q = grnNo.trim().toLowerCase();
        const ref = (row.grn_number || row.pr_number || "").toLowerCase();
        if (!ref.includes(q)) return false;
      }
      if (storeId && row.store_id && row.store_id !== storeId) return false;
      return true;
    });
  }, [raw, status, dateFrom, dateTo, grnNo, storeId]);

  const storeNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const loc of locations as { id: string; name: string }[]) {
      map.set(loc.id, loc.name);
    }
    return map;
  }, [locations]);

  const pickSearchText = useCallback(
    (row: PurchaseReturnRow) =>
      [
        row.pr_number,
        row.grn_number,
        row.supplier_name,
        row.supplier_id,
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
    grnNo,
    storeId,
    raw.length,
  ]);

  const submitMut = useMutation({
    mutationFn: (id: string) => apiClient.submitPurchaseReturn(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchaseReturns"] });
      toast.success("Purchase return submitted for approval");
      refetch();
    },
    onError: (e: Error) => toast.error(e.message || "Submit failed"),
  });

  const approveMut = useMutation({
    mutationFn: (id: string) => apiClient.approvePurchaseReturn(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchaseReturns"] });
      toast.success("Purchase return approved — stock updated");
      refetch();
    },
    onError: (e: Error) => toast.error(e.message || "Approve failed"),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiClient.deletePurchaseReturn(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchaseReturns"] });
      toast.success("Purchase return deleted");
      setDeleteId(null);
    },
    onError: (e: Error) => toast.error(e.message || "Delete failed"),
  });

  const handleReset = () => {
    setStatus("draft");
    setDateFrom("");
    setDateTo("");
    setGrnNo("");
    setStoreId("");
    setSearch("");
  };

  const openListPrint = () => {
    window.open(
      `/stock/purchase-returns/print?status=${purchaseReturnListApiStatus(status)}`,
      "_blank"
    );
  };

  const openRowPrint = (id: string) => {
    window.open(`/stock/purchase-returns/print?id=${encodeURIComponent(id)}`, "_blank");
  };

  return (
    <MainLayout
      title="Purchase Return List"
      subtitle="Submit pending returns, then approve submitted returns to update stock"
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
            <WorkflowFilterField label="GRN / PR No.">
              <Input
                className="os-input"
                placeholder="GRN or PR number"
                value={grnNo}
                onChange={(e) => setGrnNo(e.target.value)}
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
            onClick={() => navigate("/stock/purchase-returns")}
          >
            <Plus className="h-4 w-4 mr-1" />
            New Return
          </Button>
        }
        statusRadios={
          <WorkflowStatusRadioGroup
            mode="list"
            namePrefix="purchase-return-list"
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
        emptyColSpan={8}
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
            <TableHead>PR No.</TableHead>
            <TableHead>Date</TableHead>
            <TableHead>GRN No.</TableHead>
            <TableHead>Supplier</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            <TableHead>Status</TableHead>
            <WorkflowActionsHead />
          </>
        }
      >
        {pageItems.map((row, idx) => (
          <TableRow key={row.id} className="os-table-row">
            <TableCell>{(currentPage - 1) * itemsPerPage + idx + 1}</TableCell>
            <TableCell className="font-medium">{row.pr_number}</TableCell>
            <TableCell>{formatWorkflowDisplayDate(row.created_at)}</TableCell>
            <TableCell>{row.grn_number?.trim() || "—"}</TableCell>
            <TableCell>{row.supplier_name?.trim() || "—"}</TableCell>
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
                    title="Approve purchase return"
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
        title="Delete this purchase return?"
        description="Pending returns are removed. Approved returns reverse stock changes."
        isPending={deleteMut.isPending}
        onConfirm={() => deleteId && deleteMut.mutate(deleteId)}
      />
    </MainLayout>
  );
}
