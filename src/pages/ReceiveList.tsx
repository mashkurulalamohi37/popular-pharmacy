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

interface GrnRow {
  id: string;
  grn_number: string;
  status: string;
  grn_type?: string | null;
  challan_no?: string | null;
  supplier_name?: string;
  location_name?: string;
  po_number?: string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  total_amount: number;
  created_at: string;
}

const GRN_TYPES = [
  "General Purchase",
  "Emergency Purchase",
  "Direct Purchase",
] as const;

export default function ReceiveList() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<WorkflowStatus>("draft");
  const [receiveDateFrom, setReceiveDateFrom] = useState("");
  const [receiveDateTo, setReceiveDateTo] = useState("");
  const [grnType, setGrnType] = useState("all");
  const [challanNo, setChallanNo] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [search, setSearch] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers"],
    queryFn: async () => {
      const result = await apiClient.get("/purchasing/suppliers");
      return result || [];
    },
  });

  const { data = [], isLoading, refetch, isFetching } = useQuery<GrnRow[]>({
    queryKey: [
      "grns",
      status,
      receiveDateFrom,
      receiveDateTo,
      grnType,
      challanNo,
      supplierId,
    ],
    queryFn: async () => {
      const p = new URLSearchParams();
      p.set("status", status);
      if (receiveDateFrom) p.set("receive_date_from", receiveDateFrom);
      if (receiveDateTo) p.set("receive_date_to", receiveDateTo);
      if (grnType && grnType !== "all") p.set("grn_type", grnType);
      if (challanNo.trim()) p.set("challan_no", challanNo.trim());
      if (supplierId) p.set("supplier_id", supplierId);
      return apiClient.get<GrnRow[]>(`/stock/grn?${p.toString()}`);
    },
    refetchOnWindowFocus: true,
  });

  const pickSearchText = useCallback(
    (row: GrnRow) =>
      [
        row.grn_number,
        row.challan_no,
        row.supplier_name,
        row.location_name,
        row.po_number,
        row.invoice_number,
        row.grn_type,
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
    grnType,
    challanNo,
    supplierId,
  ]);

  const submitMut = useMutation({
    mutationFn: (id: string) => apiClient.post(`/stock/grn/${id}/submit`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["grns"] });
      toast.success("GRN submitted for approval");
    },
    onError: (e: Error) => toast.error(e.message || "Submit failed"),
  });

  const approveMut = useMutation({
    mutationFn: (id: string) => apiClient.post(`/stock/grn/${id}/approve`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["grns"] });
      queryClient.invalidateQueries({ queryKey: ["grns-approve"] });
      toast.success("GRN approved — stock updated");
      refetch();
    },
    onError: (e: Error) => toast.error(e.message || "Approve failed"),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/stock/grn/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["grns"] });
      toast.success("GRN deleted");
      setDeleteId(null);
    },
    onError: (e: Error) => toast.error(e.message || "Delete failed"),
  });

  const handleReset = () => {
    setStatus("draft");
    setReceiveDateFrom("");
    setReceiveDateTo("");
    setGrnType("all");
    setChallanNo("");
    setSupplierId("");
    setSearch("");
  };

  const openListPrint = () => {
    window.open("/receive-list/print", "_blank");
  };

  return (
    <MainLayout
      title="Receive List (GRN)"
      subtitle="View and manage goods receipt notes"
    >
      <WorkflowFilterPanel
        filterFields={
          <>
            <WorkflowFilterField label="Challan No.">
              <Input
                className="os-input"
                placeholder="Challan number"
                value={challanNo}
                onChange={(e) => setChallanNo(e.target.value)}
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
            <WorkflowFilterField label="GRN Type">
              <Select value={grnType} onValueChange={setGrnType}>
                <SelectTrigger className="os-input">
                  <SelectValue placeholder="All types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  {GRN_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </WorkflowFilterField>
            <WorkflowFilterField label="Supplier">
              <Select
                value={supplierId || "all"}
                onValueChange={(v) => setSupplierId(v === "all" ? "" : v)}
              >
                <SelectTrigger className="os-input">
                  <SelectValue placeholder="All suppliers" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Suppliers</SelectItem>
                  {(suppliers as { id: string; company_name?: string; name?: string }[]).map(
                    (s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.company_name || s.name}
                      </SelectItem>
                    )
                  )}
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
            onClick={() => navigate("/receive-entry")}
          >
            <Plus className="h-4 w-4 mr-1" />
            New GRN
          </Button>
        }
        statusRadios={
          <WorkflowStatusRadioGroup
            mode="list"
            namePrefix="grn-list"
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
        emptyColSpan={12}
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
            <TableHead>GRN No.</TableHead>
            <TableHead>Challan No.</TableHead>
            <TableHead>Receive Date</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Supplier</TableHead>
            <TableHead>Location</TableHead>
            <TableHead>PO No.</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            <TableHead>Status</TableHead>
            <WorkflowActionsHead />
          </>
        }
      >
        {pageItems.map((row, idx) => (
          <TableRow key={row.id} className="os-table-row">
            <TableCell>{(currentPage - 1) * itemsPerPage + idx + 1}</TableCell>
            <TableCell>{fiscalYearFromDate(row.created_at)}</TableCell>
            <TableCell className="font-medium">{row.grn_number}</TableCell>
            <TableCell>{row.challan_no?.trim() || "—"}</TableCell>
            <TableCell>{formatWorkflowDisplayDate(row.created_at)}</TableCell>
            <TableCell>{row.grn_type || "General Purchase"}</TableCell>
            <TableCell>{row.supplier_name || "—"}</TableCell>
            <TableCell>{row.location_name || "—"}</TableCell>
            <TableCell>{row.po_number?.trim() || "—"}</TableCell>
            <TableCell className="text-right">
              ৳{Number(row.total_amount || 0).toFixed(2)}
            </TableCell>
            <TableCell className="text-sm">{workflowStatusLabel(row.status)}</TableCell>
            <TableCell className="text-center">
              <WorkflowRowActions>
                {canEditWorkflowRow(row.status) && (
                  <WorkflowRowAction
                    kind="edit"
                    title="Edit GRN"
                    onClick={() => navigate(`/receive-entry?edit=${row.id}`)}
                  />
                )}
                {canDeleteWorkflowRow(row.status) && (
                  <WorkflowRowAction
                    kind="delete"
                    title="Delete GRN"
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
                    title="Approve and post stock"
                    loading={approveMut.isPending}
                    onClick={() => approveMut.mutate(row.id)}
                  />
                )}
                <WorkflowRowAction
                  kind="print"
                  title="Print GRN"
                  onClick={() =>
                    window.open(`/receive-list/print?id=${row.id}`, "_blank")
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
        title="Delete this GRN?"
        description="This removes the draft goods receipt note. Only pending GRNs can be deleted."
        isPending={deleteMut.isPending}
        onConfirm={() => deleteId && deleteMut.mutate(deleteId)}
      />
    </MainLayout>
  );
}
