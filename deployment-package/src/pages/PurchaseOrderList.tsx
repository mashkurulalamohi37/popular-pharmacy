import { Fragment, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TablePaginationBar } from "@/components/ui/table-pagination-bar";
import { useListPagination } from "@/hooks/useListPagination";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WorkflowDeleteDialog } from "@/components/workflow/WorkflowDeleteDialog";
import { WorkflowSubmitDialog } from "@/components/workflow/WorkflowSubmitDialog";
import { WorkflowApproveDialog } from "@/components/workflow/WorkflowApproveDialog";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";
import { runFilterReset } from "@/lib/run-filter-reset";
import { workflowStatusLabel } from "@/lib/document-workflow";
import { format } from "date-fns";
import { toast } from "sonner";
import { Pencil, Trash2, Printer, Send, CheckCircle, Loader2, Plus } from "lucide-react";

interface Location {
  id: string;
  name: string;
}

interface PurchaseOrder {
  id: string;
  po_number: string;
  status: string;
  created_at: string;
  supplier_id: string;
  location_id: string;
  supplier_name?: string;
  location_name?: string;
  total_amount?: number;
  amount_paid?: number;
  amount_due?: number;
  total_overall_due?: number;
  expected_date?: string | null;
}

function formatPoMoney(value: number | undefined | null) {
  return `৳${Number(value ?? 0).toFixed(2)}`;
}

function getFiscalYear(dateStr: string) {
  const d = new Date(dateStr);
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  if (month >= 7) {
    return `${year}-${year + 1}`;
  }
  return `${year - 1}-${year}`;
}

function poDisplayDate(row: PurchaseOrder) {
  const raw = row.expected_date || row.created_at;
  if (!raw) return "—";
  return format(new Date(raw), "dd/MM/yyyy");
}

export default function PurchaseOrderList() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<string>("draft");
  const [poNumber, setPoNumber] = useState("");
  const [locationId, setLocationId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [deleteOrderId, setDeleteOrderId] = useState<string | null>(null);
  const [submitOrderId, setSubmitOrderId] = useState<string | null>(null);
  const [approveOrderId, setApproveOrderId] = useState<string | null>(null);

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data = [], isLoading, refetch, isFetching } = useQuery<PurchaseOrder[]>({
    queryKey: ["purchase-orders", status, poNumber, locationId, dateFrom, dateTo],
    queryFn: () =>
      apiClient.getPurchaseOrders({
        status,
        po_number: poNumber || undefined,
        location_id: locationId || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      }),
  });

  const submitMutation = useMutation({
    mutationFn: (id: string) => apiClient.submitPurchaseOrder(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      toast.success("Purchase order submitted successfully");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to submit purchase order");
    },
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiClient.approvePurchaseOrder(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      queryClient.invalidateQueries({ queryKey: ["purchase-orders-approve"] });
      toast.success("Purchase order approved successfully");
      refetch();
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to approve purchase order");
      refetch();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.deletePurchaseOrder(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      toast.success("Purchase order deleted");
      setDeleteOrderId(null);
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to delete purchase order");
    },
  });

  const handleReset = () => {
    setStatus("draft");
    setPoNumber("");
    setLocationId("");
    setDateFrom("");
    setDateTo("");
    setSearch("");
  };

  const visibleRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return data;
    return data.filter((row) => {
      const haystack = [row.po_number, row.supplier_name, row.location_name]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [data, search]);

  const {
    currentPage,
    setCurrentPage,
    itemsPerPage,
    totalPages,
    pageItems: pageRows,
    totalCount: listCount,
    showingFrom,
    showingTo,
  } = useListPagination(visibleRows, 10, [
    search,
    status,
    poNumber,
    locationId,
    dateFrom,
    dateTo,
    data.length,
  ]);

  const openListPrint = () => {
    const params = new URLSearchParams();
    if (status) params.append("status", status);
    if (poNumber) params.append("po_number", poNumber);
    if (locationId) params.append("location_id", locationId);
    if (dateFrom) params.append("date_from", dateFrom);
    if (dateTo) params.append("date_to", dateTo);
    window.open(`/purchasing/purchase-orders/approve/print?${params.toString()}`, "_blank");
  };

  return (
    <MainLayout title="Purchase Order List" subtitle="Review and manage purchase orders">
      <div className="os-panel p-4 mb-4 space-y-3">
        <div className="grid gap-3 md:grid-cols-4 items-end">
          <div className="space-y-1">
            <Label className="os-label">PO No.</Label>
            <Input
              className="os-input"
              placeholder="PO number"
              value={poNumber}
              onChange={(e) => setPoNumber(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="os-label">PO Date From</Label>
            <Input
              className="os-input"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="os-label">PO Date To</Label>
            <Input
              className="os-input"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="os-label">Location</Label>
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
          </div>
        </div>

        <div className="flex flex-wrap gap-3 items-center justify-between mt-2">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="os-btn-primary"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              Search
            </Button>
            <Button
              type="button"
              className="os-btn-secondary"
              variant="outline"
              onClick={() => runFilterReset(handleReset)}
            >
              Reset
            </Button>
            <Button type="button" className="os-btn-secondary" variant="outline" onClick={openListPrint}>
              Print
            </Button>
            <Button
              type="button"
              className="os-btn-secondary"
              variant="outline"
              onClick={() => navigate("/purchasing/purchase-order-entry")}
            >
              <Plus className="h-4 w-4 mr-1" />
              New PO
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-2">
              <input
                type="radio"
                id="po-pending"
                name="po-status"
                className="h-4 w-4"
                checked={status === "draft"}
                onChange={() => setStatus("draft")}
              />
              <Label htmlFor="po-pending" className="text-sm font-medium">
                Pending
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="radio"
                id="po-submitted"
                name="po-status"
                className="h-4 w-4"
                checked={status === "submitted"}
                onChange={() => setStatus("submitted")}
              />
              <Label htmlFor="po-submitted" className="text-sm font-medium">
                Submitted
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="radio"
                id="po-approved"
                name="po-status"
                className="h-4 w-4"
                checked={status === "approved"}
                onChange={() => setStatus("approved")}
              />
              <Label htmlFor="po-approved" className="text-sm font-medium">
                Approved
              </Label>
            </div>

            <div className="relative min-w-[200px]">
              <Input
                className="os-input"
                placeholder="Search records..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="os-panel p-0 overflow-hidden">
        <Fragment>
          <Table>
            <TableHeader>
              <TableRow className="os-table-head">
                <TableHead>Sl.</TableHead>
                <TableHead>Fiscal Year</TableHead>
                <TableHead>PO No.</TableHead>
                <TableHead>PO Date</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Location</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Amount Paid</TableHead>
                <TableHead className="text-right">Amount Due</TableHead>
                <TableHead className="text-right">Total Overall Due</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-center">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={12} className="text-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ) : (
                pageRows.map((row, idx) => (
                  <TableRow key={row.id} className="os-table-row">
                    <TableCell>{(currentPage - 1) * itemsPerPage + idx + 1}</TableCell>
                    <TableCell>{getFiscalYear(row.created_at)}</TableCell>
                    <TableCell>{row.po_number || "—"}</TableCell>
                    <TableCell>{poDisplayDate(row)}</TableCell>
                    <TableCell>{row.supplier_name || "—"}</TableCell>
                    <TableCell>{row.location_name || "—"}</TableCell>
                    <TableCell className="text-right">{formatPoMoney(row.total_amount)}</TableCell>
                    <TableCell className="text-right">{formatPoMoney(row.amount_paid)}</TableCell>
                    <TableCell
                      className={`text-right ${
                        (row.amount_due ?? 0) > 0 ? "text-red-600 font-semibold" : ""
                      }`}
                    >
                      {formatPoMoney(row.amount_due)}
                    </TableCell>
                    <TableCell
                      className={`text-right ${
                        (row.total_overall_due ?? row.amount_due ?? 0) > 0
                          ? "text-red-700 font-semibold"
                          : ""
                      }`}
                    >
                      {formatPoMoney(row.total_overall_due ?? row.amount_due)}
                    </TableCell>
                    <TableCell className="text-sm">{workflowStatusLabel(row.status)}</TableCell>
                    <TableCell className="text-center">
                      <div className="flex flex-wrap justify-center gap-1.5">
                        {(row.status === "draft" || row.status === "submitted") && (
                          <Button
                            size="icon"
                            type="button"
                            variant="outline"
                            className="list-doc-action-btn list-doc-action-btn--edit"
                            title="Edit purchase order"
                            onClick={() =>
                              navigate(`/purchasing/purchase-order-entry?edit=${row.id}`)
                            }
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        )}
                        {row.status === "draft" && (
                          <>
                            <Button
                              size="icon"
                              type="button"
                              variant="outline"
                              className="list-doc-action-btn list-doc-action-btn--delete"
                              title="Delete purchase order"
                              disabled={deleteMutation.isPending}
                              onClick={() => setDeleteOrderId(row.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                            <Button
                              size="icon"
                              type="button"
                              variant="outline"
                              className="list-doc-action-btn list-doc-action-btn--submit"
                              title="Submit purchase order"
                              disabled={submitMutation.isPending}
                              onClick={() => setSubmitOrderId(row.id)}
                            >
                              {submitMutation.isPending ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Send className="h-4 w-4" />
                              )}
                            </Button>
                          </>
                        )}
                        {row.status === "submitted" && (
                          <Button
                            size="icon"
                            type="button"
                            variant="outline"
                            className="list-doc-action-btn list-doc-action-btn--approve"
                            title="Approve purchase order"
                            disabled={approveMutation.isPending}
                            onClick={() => setApproveOrderId(row.id)}
                          >
                            {approveMutation.isPending ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <CheckCircle className="h-4 w-4" />
                            )}
                          </Button>
                        )}
                        <Button
                          size="icon"
                          type="button"
                          variant="outline"
                          className="list-doc-action-btn list-doc-action-btn--print"
                          title="Print"
                          onClick={() =>
                            window.open(
                              `/purchasing/purchase-orders/approve/print?id=${row.id}`,
                              "_blank"
                            )
                          }
                        >
                          <Printer className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
              {!isLoading && visibleRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="text-center text-sm text-muted-foreground py-4">
                    No records found
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {!isLoading && listCount > 0 && (
            <TablePaginationBar
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              showingFrom={showingFrom}
              showingTo={showingTo}
              totalCount={listCount}
            />
          )}
        </Fragment>
      </div>

      <WorkflowDeleteDialog
        open={!!deleteOrderId}
        onOpenChange={(open) => !open && setDeleteOrderId(null)}
        title="Delete this purchase order?"
        description="This removes the draft purchase order and all its lines from the database. This cannot be undone."
        onConfirm={() => deleteOrderId && deleteMutation.mutate(deleteOrderId)}
        isPending={deleteMutation.isPending}
      />
      <WorkflowSubmitDialog
        open={!!submitOrderId}
        onOpenChange={(open) => !open && setSubmitOrderId(null)}
        title="Submit purchase order?"
        description="The PO will be submitted for approval. You cannot edit it while it is submitted."
        onConfirm={() => {
          if (submitOrderId) submitMutation.mutate(submitOrderId);
          setSubmitOrderId(null);
        }}
        isPending={submitMutation.isPending}
      />
      <WorkflowApproveDialog
        open={!!approveOrderId}
        onOpenChange={(open) => !open && setApproveOrderId(null)}
        title="Approve purchase order?"
        description="Approving confirms this PO for receiving and supplier commitment."
        onConfirm={() => {
          if (approveOrderId) approveMutation.mutate(approveOrderId);
          setApproveOrderId(null);
        }}
        isPending={approveMutation.isPending}
      />
    </MainLayout>
  );
}
