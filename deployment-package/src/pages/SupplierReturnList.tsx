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
  canApproveSupplierReturnRow,
  canDeleteSupplierReturnRow,
  canSubmitSupplierReturnRow,
  supplierReturnListApiStatus,
  supplierReturnStatusLabel,
} from "@/lib/document-workflow";
import { useWorkflowClientSearch } from "@/hooks/useWorkflowClientSearch";

interface SupplierReturnRow {
  id: string;
  return_number: string;
  challan_no?: string | null;
  grn_reference?: string | null;
  status: string;
  supplier_name?: string;
  location_name?: string;
  store_id?: string;
  return_date?: string | null;
  created_at: string;
  total_amount: number;
  supplier?: { name?: string };
  location?: { name?: string };
}

function mapSupplierReturnRow(r: SupplierReturnRow): SupplierReturnRow {
  return {
    ...r,
    supplier_name: r.supplier_name || r.supplier?.name,
    location_name: r.location_name || r.location?.name,
  };
}

function rowDateIso(row: SupplierReturnRow): string {
  return row.return_date || row.created_at;
}

export default function SupplierReturnList() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<WorkflowStatus>("draft");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [challanNo, setChallanNo] = useState("");
  const [storeId, setStoreId] = useState("");
  const [search, setSearch] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: async () => {
      const result = await apiClient.get("/inventory/locations?active_only=true");
      return result || [];
    },
  });

  const { data: raw = [], isLoading, refetch, isFetching } = useQuery<SupplierReturnRow[]>({
    queryKey: ["supplier-returns", status, dateFrom, dateTo, challanNo, storeId],
    queryFn: async () => {
      const rows = await apiClient.getSupplierReturns({
        status: supplierReturnListApiStatus(status),
      });
      return (rows || []).map(mapSupplierReturnRow);
    },
    refetchOnWindowFocus: true,
  });

  const data = useMemo(() => {
    return raw.filter((row) => {
      const d = rowDateIso(row).slice(0, 10);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      if (challanNo.trim()) {
        const q = challanNo.trim().toLowerCase();
        const ref = (row.grn_reference || row.challan_no || "").toLowerCase();
        if (!ref.includes(q)) return false;
      }
      if (storeId && row.store_id && row.store_id !== storeId) return false;
      return true;
    });
  }, [raw, dateFrom, dateTo, challanNo, storeId, locations]);

  const pickSearchText = useCallback(
    (row: SupplierReturnRow) =>
      [
        row.return_number,
        row.grn_reference,
        row.challan_no,
        row.supplier_name,
        row.location_name,
        row.status,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase(),
    []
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
    challanNo,
    storeId,
  ]);

  const submitMut = useMutation({
    mutationFn: (id: string) => apiClient.submitSupplierReturn(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["supplier-returns"] });
      toast.success("Supplier return submitted for approval");
      refetch();
    },
    onError: (e: Error) => toast.error(e.message || "Submit failed"),
  });

  const approveMut = useMutation({
    mutationFn: (id: string) => apiClient.approveSupplierReturn(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["supplier-returns"] });
      toast.success("Supplier return approved");
      refetch();
    },
    onError: (e: Error) => toast.error(e.message || "Approve failed"),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiClient.deleteSupplierReturn(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["supplier-returns"] });
      toast.success("Supplier return deleted");
      setDeleteId(null);
    },
    onError: (e: Error) => toast.error(e.message || "Delete failed"),
  });

  const handleReset = () => {
    setStatus("draft");
    setDateFrom("");
    setDateTo("");
    setChallanNo("");
    setStoreId("");
    setSearch("");
  };

  const openListPrint = () => {
    window.open(
      `/stock/supplier-returns/print?status=${supplierReturnListApiStatus(status)}`,
      "_blank"
    );
  };

  return (
    <MainLayout title="Supplier Return List" subtitle="View and manage supplier returns">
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
            <WorkflowFilterField label="GRN / Challan Ref.">
              <Input
                className="os-input"
                placeholder="GRN or challan reference"
                value={challanNo}
                onChange={(e) => setChallanNo(e.target.value)}
              />
            </WorkflowFilterField>
            <WorkflowFilterField label="Return From">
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
            onClick={() => navigate("/stock/supplier-returns/entry")}
          >
            <Plus className="h-4 w-4 mr-1" />
            New Return
          </Button>
        }
        statusRadios={
          <WorkflowStatusRadioGroup
            mode="list"
            namePrefix="supplier-return-list"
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
            <TableHead>Return No.</TableHead>
            <TableHead>GRN Ref.</TableHead>
            <TableHead>Return Date</TableHead>
            <TableHead>Supplier</TableHead>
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
            <TableCell className="font-medium">{row.return_number}</TableCell>
            <TableCell>{(row.grn_reference || row.challan_no)?.trim() || "—"}</TableCell>
            <TableCell>{formatWorkflowDisplayDate(rowDateIso(row))}</TableCell>
            <TableCell>{row.supplier_name || "—"}</TableCell>
            <TableCell>{row.location_name || "—"}</TableCell>
            <TableCell className="text-right">
              ৳{Number(row.total_amount || 0).toFixed(2)}
            </TableCell>
            <TableCell className="text-sm">{supplierReturnStatusLabel(row.status)}</TableCell>
            <TableCell className="text-center">
              <WorkflowRowActions>
                {canDeleteSupplierReturnRow(row.status) && (
                  <WorkflowRowAction
                    kind="delete"
                    title="Delete return"
                    disabled={deleteMut.isPending}
                    onClick={() => setDeleteId(row.id)}
                  />
                )}
                {canSubmitSupplierReturnRow(row.status) && (
                  <WorkflowRowAction
                    kind="submit"
                    title="Submit challan for approval"
                    loading={submitMut.isPending}
                    onClick={() => submitMut.mutate(row.id)}
                  />
                )}
                {canApproveSupplierReturnRow(row.status) && (
                  <WorkflowRowAction
                    kind="approve"
                    title="Approve return"
                    loading={approveMut.isPending}
                    onClick={() => approveMut.mutate(row.id)}
                  />
                )}
                <WorkflowRowAction
                  kind="print"
                  title="Print return"
                  onClick={() =>
                    window.open(`/stock/supplier-returns/print?id=${row.id}`, "_blank")
                  }
                />
              </WorkflowRowActions>
            </TableCell>
          </TableRow>
        ))}
      </WorkflowListTableShell>

      <WorkflowDeleteDialog
        open={!!deleteId}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Delete this supplier return?"
        description="Only pending returns can be deleted."
        isPending={deleteMut.isPending}
        onConfirm={() => deleteId && deleteMut.mutate(deleteId)}
      />
    </MainLayout>
  );
}
