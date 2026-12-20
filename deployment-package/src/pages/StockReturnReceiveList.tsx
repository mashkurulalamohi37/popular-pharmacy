import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  canApproveWorkflowRow,
  canDeleteWorkflowRow,
  canSubmitWorkflowRow,
  workflowStatusLabel,
} from "@/lib/document-workflow";
import { useWorkflowClientSearch } from "@/hooks/useWorkflowClientSearch";

interface StockReturnReceiveRow {
  id: string;
  receive_number: string;
  grn_number?: string | null;
  status: string;
  supplier_name?: string;
  location_name?: string;
  receive_date?: string | null;
  created_at: string;
  total_amount: number;
}

export default function StockReturnReceiveList() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<WorkflowStatus>("draft");
  const [receiveDateFrom, setReceiveDateFrom] = useState("");
  const [receiveDateTo, setReceiveDateTo] = useState("");
  const [grnNo, setGrnNo] = useState("");
  const [search, setSearch] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data = [], isLoading, refetch, isFetching } = useQuery<StockReturnReceiveRow[]>({
    queryKey: ["stock-return-receives", status, receiveDateFrom, receiveDateTo, grnNo],
    queryFn: async () => {
      return apiClient.getStockReturnReceives({
        status,
        receive_date_from: receiveDateFrom || undefined,
        receive_date_to: receiveDateTo || undefined,
        grn_number: grnNo.trim() || undefined,
      });
    },
    refetchOnWindowFocus: true,
  });

  const pickSearchText = useCallback(
    (row: StockReturnReceiveRow) =>
      [
        row.receive_number,
        row.grn_number,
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
    receiveDateFrom,
    receiveDateTo,
    grnNo,
  ]);

  const submitMut = useMutation({
    mutationFn: (id: string) => apiClient.submitStockReturnReceive(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["stock-return-receives"] });
      toast.success("Stock return receive submitted for approval");
    },
    onError: (e: Error) => toast.error(e.message || "Submit failed"),
  });

  const approveMut = useMutation({
    mutationFn: (id: string) => apiClient.approveStockReturnReceive(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["stock-return-receives"] });
      toast.success("Stock return receive approved");
      refetch();
    },
    onError: (e: Error) => toast.error(e.message || "Approve failed"),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiClient.deleteStockReturnReceive(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["stock-return-receives"] });
      toast.success("Stock return receive deleted");
      setDeleteId(null);
    },
    onError: (e: Error) => toast.error(e.message || "Delete failed"),
  });

  const handleReset = () => {
    setStatus("draft");
    setReceiveDateFrom("");
    setReceiveDateTo("");
    setGrnNo("");
    setSearch("");
  };

  const openListPrint = () => {
    window.open(`/stock/stock-return-receives/print?status=${status}`, "_blank");
  };

  return (
    <MainLayout
      title="Stock Return Receive List"
      subtitle="View and manage stock return receives"
    >
      <WorkflowFilterPanel
        filterFields={
          <>
            <WorkflowFilterField label="GRN No.">
              <Input
                className="os-input"
                placeholder="GRN number"
                value={grnNo}
                onChange={(e) => setGrnNo(e.target.value)}
              />
            </WorkflowFilterField>
            <WorkflowFilterField label="Receive Date From">
              <Input
                className="os-input"
                type="date"
                value={receiveDateFrom}
                onChange={(e) => setReceiveDateFrom(e.target.value)}
              />
            </WorkflowFilterField>
            <WorkflowFilterField label="Receive Date To">
              <Input
                className="os-input"
                type="date"
                value={receiveDateTo}
                onChange={(e) => setReceiveDateTo(e.target.value)}
              />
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
            onClick={() => navigate("/stock/stock-return-receives/entry")}
          >
            <Plus className="h-4 w-4 mr-1" />
            New Entry
          </Button>
        }
        statusRadios={
          <WorkflowStatusRadioGroup
            mode="list"
            namePrefix="stock-return-receive-list"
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
            <TableHead>Receive No.</TableHead>
            <TableHead>GRN No.</TableHead>
            <TableHead>Receive Date</TableHead>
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
            <TableCell className="font-medium">{row.receive_number}</TableCell>
            <TableCell>{row.grn_number?.trim() || "—"}</TableCell>
            <TableCell>
              {formatWorkflowDisplayDate(row.receive_date || row.created_at)}
            </TableCell>
            <TableCell>{row.supplier_name || "—"}</TableCell>
            <TableCell>{row.location_name || "—"}</TableCell>
            <TableCell className="text-right">
              ৳{Number(row.total_amount || 0).toFixed(2)}
            </TableCell>
            <TableCell className="text-sm">{workflowStatusLabel(row.status)}</TableCell>
            <TableCell className="text-center">
              <WorkflowRowActions>
                {canDeleteWorkflowRow(row.status) && (
                  <WorkflowRowAction
                    kind="delete"
                    title="Delete receive"
                    disabled={deleteMut.isPending}
                    onClick={() => setDeleteId(row.id)}
                  />
                )}
                {canSubmitWorkflowRow(row.status) && (
                  <WorkflowRowAction
                    kind="submit"
                    title="Submit for approval"
                    loading={submitMut.isPending}
                    onClick={() => submitMut.mutate(row.id)}
                  />
                )}
                {canApproveWorkflowRow(row.status) && (
                  <WorkflowRowAction
                    kind="approve"
                    title="Approve receive"
                    loading={approveMut.isPending}
                    onClick={() => approveMut.mutate(row.id)}
                  />
                )}
                <WorkflowRowAction
                  kind="print"
                  title="Print receive"
                  onClick={() =>
                    window.open(
                      `/stock/stock-return-receives/print?id=${row.id}`,
                      "_blank"
                    )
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
        title="Delete this stock return receive?"
        description="Only pending receives can be deleted."
        isPending={deleteMut.isPending}
        onConfirm={() => deleteId && deleteMut.mutate(deleteId)}
      />
    </MainLayout>
  );
}
