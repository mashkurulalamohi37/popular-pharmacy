import { useCallback, useState } from "react";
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
  fiscalYearFromDate,
  formatWorkflowDisplayDate,
  type WorkflowStatus,
} from "@/components/workflow";
import {
  canApproveWorkflowRow,
  canDeleteWorkflowRow,
  canEditWorkflowRow,
  canSubmitWorkflowRow,
  workflowStatusLabel,
} from "@/lib/document-workflow";
import { useWorkflowClientSearch } from "@/hooks/useWorkflowClientSearch";

interface Location {
  id: string;
  name: string;
}

interface DpoRow {
  id: string;
  dpo_number: string;
  status: string;
  invoice_date?: string | null;
  document_date?: string | null;
  created_at?: string;
  invoice_no?: string | null;
  total_amount: number;
  supplier_name?: string;
  location_name?: string;
}

function dpoInvoiceDate(row: DpoRow): string | null | undefined {
  return row.invoice_date ?? row.document_date ?? row.created_at;
}

export default function DirectPurchaseOrderList() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<WorkflowStatus>("draft");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [dpoNumber, setDpoNumber] = useState("");
  const [locationId, setLocationId] = useState("");
  const [search, setSearch] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data = [], isLoading, refetch, isFetching } = useQuery<DpoRow[]>({
    queryKey: ["direct-purchase-orders", status, dateFrom, dateTo, dpoNumber, locationId],
    queryFn: async () => {
      const p = new URLSearchParams();
      p.set("status", status);
      if (dateFrom) p.set("date_from", dateFrom);
      if (dateTo) p.set("date_to", dateTo);
      if (dpoNumber.trim()) p.set("dpo_number", dpoNumber.trim());
      if (locationId) p.set("location_id", locationId);
      return apiClient.get<DpoRow[]>(`/purchasing/direct-purchase-orders?${p.toString()}`);
    },
  });

  const pickSearchText = useCallback(
    (row: DpoRow) =>
      [row.dpo_number, row.supplier_name, row.location_name, row.invoice_no]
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
    dpoNumber,
    locationId,
  ]);

  const submitMut = useMutation({
    mutationFn: (id: string) =>
      apiClient.post(`/purchasing/direct-purchase-orders/${id}/submit`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["direct-purchase-orders"] });
      toast.success("Submitted for approval");
    },
    onError: (e: Error) => toast.error(e.message || "Submit failed"),
  });

  const approveMut = useMutation({
    mutationFn: (id: string) =>
      apiClient.post(`/purchasing/direct-purchase-orders/${id}/approve`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["direct-purchase-orders"] });
      queryClient.invalidateQueries({ queryKey: ["direct-purchase-orders-approve"] });
      toast.success("Approved — stock updated");
      refetch();
    },
    onError: (e: Error) => toast.error(e.message || "Approve failed"),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/purchasing/direct-purchase-orders/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["direct-purchase-orders"] });
      toast.success("Direct purchase order deleted");
      setDeleteId(null);
    },
    onError: (e: Error) => toast.error(e.message || "Delete failed"),
  });

  const handleReset = () => {
    setStatus("draft");
    setDpoNumber("");
    setLocationId("");
    setDateFrom("");
    setDateTo("");
    setSearch("");
  };

  return (
    <MainLayout
      title="Direct Purchase Order List"
      subtitle="Review and manage direct purchase orders"
    >
      <WorkflowFilterPanel
        filterFields={
          <>
            <WorkflowFilterField label="DPO No.">
              <Input
                className="os-input"
                placeholder="DPO number"
                value={dpoNumber}
                onChange={(e) => setDpoNumber(e.target.value)}
              />
            </WorkflowFilterField>
            <WorkflowFilterField label="Invoice Date From">
              <Input
                className="os-input"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
            </WorkflowFilterField>
            <WorkflowFilterField label="Invoice Date To">
              <Input
                className="os-input"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </WorkflowFilterField>
            <WorkflowFilterField label="Location">
              <Select
                value={locationId || "all"}
                onValueChange={(v) => setLocationId(v === "all" ? "" : v)}
              >
                <SelectTrigger className="os-input">
                  <SelectValue placeholder="Select location" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Locations</SelectItem>
                  {locations.map((loc) => (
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
        isFetching={isFetching}
        extraToolbarButtons={
          <Button
            type="button"
            className="os-btn-secondary"
            variant="outline"
            onClick={() => navigate("/purchasing/direct-purchase-order-entry")}
          >
            <Plus className="h-4 w-4 mr-1" />
            New direct purchase
          </Button>
        }
        statusRadios={
          <WorkflowStatusRadioGroup
            mode="list"
            namePrefix="direct-purchase"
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
            <TableHead>Fiscal Year</TableHead>
            <TableHead>DPO No.</TableHead>
            <TableHead>Invoice Date</TableHead>
            <TableHead>Invoice No.</TableHead>
            <TableHead>Supplier</TableHead>
            <TableHead>Location</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            <TableHead>Status</TableHead>
            <WorkflowActionsHead />
          </>
        }
      >
        {pageItems.map((row, idx) => (
          <TableRow key={row.id} className="os-table-row">
            <TableCell>{(currentPage - 1) * itemsPerPage + idx + 1}</TableCell>
            <TableCell>
              {fiscalYearFromDate(dpoInvoiceDate(row) || row.created_at || "")}
            </TableCell>
            <TableCell className="font-medium">{row.dpo_number}</TableCell>
            <TableCell>{formatWorkflowDisplayDate(dpoInvoiceDate(row))}</TableCell>
            <TableCell>{row.invoice_no?.trim() || "—"}</TableCell>
            <TableCell>{row.supplier_name || "—"}</TableCell>
            <TableCell>{row.location_name || "—"}</TableCell>
            <TableCell className="text-right">
              ৳{Number(row.total_amount || 0).toFixed(2)}
            </TableCell>
            <TableCell className="text-sm">{workflowStatusLabel(row.status)}</TableCell>
            <TableCell className="text-center">
              <WorkflowRowActions>
                {canEditWorkflowRow(row.status) && (
                  <WorkflowRowAction
                    kind="edit"
                    title="Edit direct purchase"
                    onClick={() =>
                      navigate(`/purchasing/direct-purchase-order-entry?edit=${row.id}`)
                    }
                  />
                )}
                {canDeleteWorkflowRow(row.status) && (
                  <WorkflowRowAction
                    kind="delete"
                    title="Delete direct purchase"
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
                    title="Approve and receive stock"
                    loading={approveMut.isPending}
                    onClick={() => approveMut.mutate(row.id)}
                  />
                )}
              </WorkflowRowActions>
            </TableCell>
          </TableRow>
        ))}
      </WorkflowListTableShell>

      <WorkflowDeleteDialog
        open={!!deleteId}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Delete this direct purchase order?"
        description="This removes the draft direct purchase order and all its lines. This cannot be undone."
        isPending={deleteMut.isPending}
        onConfirm={() => deleteId && deleteMut.mutate(deleteId)}
      />
    </MainLayout>
  );
}
