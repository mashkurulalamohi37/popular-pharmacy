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
import { apiClient } from "@/lib/api-client";
import { runFilterReset } from "@/lib/run-filter-reset";
import { workflowStatusLabel } from "@/lib/document-workflow";
import { format } from "date-fns";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Pencil, Trash2, Printer, Send, CheckCircle, Loader2 } from "lucide-react";

interface Location {
  id: string;
  name: string;
}

interface OpeningStockItem {
  id: string;
  medicine_name: string;
  quantity: number;
  batch_number: string | null;
}

interface OpeningStockEntry {
  id: string;
  chalan_no: string | null;
  entry_date: string;
  store_name: string;
  status: string;
  created_by_email: string;
  items: OpeningStockItem[];
}

export default function OpeningStockList() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [status, setStatus] = useState<string>("draft"); // pending by default
  const [chalan, setChalan] = useState("");
  const [storeId, setStoreId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [deleteEntryId, setDeleteEntryId] = useState<string | null>(null);
  const [submitEntryId, setSubmitEntryId] = useState<string | null>(null);
  const [approveEntryId, setApproveEntryId] = useState<string | null>(null);

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.get<Location[]>("/inventory/locations"),
  });

  const { data = [], isLoading, refetch, isFetching } = useQuery<OpeningStockEntry[]>({
    queryKey: ["opening-stock", status, chalan, storeId, dateFrom, dateTo],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (status) params.append("status", status);
      if (chalan) params.append("chalanNo", chalan);
      if (storeId) params.append("storeId", storeId);
      if (dateFrom) params.append("dateFrom", dateFrom);
      if (dateTo) params.append("dateTo", dateTo);
      return apiClient.get<OpeningStockEntry[]>(`/stock/opening?${params.toString()}`);
    },
  });

  const submitMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiClient.post(`/stock/opening/${id}/submit`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["opening-stock"] });
      toast.success("Opening stock submitted successfully");
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.error || err?.message || "Failed to submit opening stock");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/stock/opening/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["opening-stock"] });
      toast.success("Chalan deleted");
      setDeleteEntryId(null);
    },
    onError: (err: any) => {
      toast.error(err?.message || err?.response?.data?.error || "Failed to delete");
    },
  });

  const approveMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiClient.post(`/stock/opening/${id}/approve`, {});
      return response;
    },
    onSuccess: (data) => {
      console.log("Approve success:", data);
      queryClient.invalidateQueries({ queryKey: ["opening-stock"] });
      queryClient.invalidateQueries({ queryKey: ["opening-stock-approve"] });
      toast.success("Opening stock approved successfully");
      refetch();
    },
    onError: (err: any) => {
      console.error("Approve error:", err);
      console.error("Error details:", {
        message: err?.message,
        status: err?.status,
        name: err?.name,
        response: err?.response,
        data: err?.response?.data
      });
      // ApiError has message property directly
      const errorMessage = err?.message || err?.response?.data?.error || "Failed to approve opening stock";
      toast.error(errorMessage);
      refetch(); // Refresh the list even on error
    },
  });

  const handleReset = () => {
    setStatus("draft");
    setChalan("");
    setStoreId("");
    setDateFrom("");
    setDateTo("");
    setSearch("");
  };

  const getFiscalYear = (dateStr: string) => {
    const d = new Date(dateStr);
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    // Simple July-June fiscal year
    if (month >= 7) {
      return `${year}-${year + 1}`;
    }
    return `${year - 1}-${year}`;
  };

  const visibleRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return data;
    return data.filter((row) => {
      const haystack = [
        row.chalan_no,
        row.store_name,
        row.created_by_email,
      ]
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
  } = useListPagination(visibleRows, 10, [search, status, chalan, storeId, dateFrom, dateTo, data.length]);

  return (
    <MainLayout title="Opening Stock List" subtitle="Review and manage opening stock entries">
      {/* Top filter bar */}
      <div className="os-panel p-4 mb-4 space-y-3">
        <div className="grid gap-3 md:grid-cols-4 items-end">
          <div className="space-y-1">
            <Label className="os-label">Chalan No.</Label>
            <Input
              className="os-input"
              placeholder="Chalan no"
              value={chalan}
              onChange={(e) => setChalan(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="os-label">Chalan Date From</Label>
            <Input
              className="os-input"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="os-label">Chalan Date To</Label>
            <Input
              className="os-input"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="os-label">Store *</Label>
            <Select value={storeId || "all"} onValueChange={(v) => setStoreId(v === "all" ? "" : v)}>
              <SelectTrigger className="os-input">
                <SelectValue placeholder="Select store" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Stores</SelectItem>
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
          <div className="flex gap-2">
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
            <Button
              type="button"
              className="os-btn-secondary"
              onClick={() => {
                const params = new URLSearchParams();
                if (status) params.append("status", status);
                if (chalan) params.append("chalanNo", chalan);
                if (storeId) params.append("storeId", storeId);
                if (dateFrom) params.append("dateFrom", dateFrom);
                if (dateTo) params.append("dateTo", dateTo);
                window.open(`/opening-stock/list/print?${params.toString()}`, "_blank");
              }}
            >
              Print
            </Button>
          </div>
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <input
                type="radio"
                id="pending"
                name="os-status"
                className="h-4 w-4"
                checked={status === "draft"}
                onChange={() => setStatus("draft")}
              />
              <Label htmlFor="pending" className="text-sm font-medium">
                Pending
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="radio"
                id="submitted"
                name="os-status"
                className="h-4 w-4"
                checked={status === "submitted"}
                onChange={() => setStatus("submitted")}
              />
              <Label htmlFor="submitted" className="text-sm font-medium">
                Submitted
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="radio"
                id="approved"
                name="os-status"
                className="h-4 w-4"
                checked={status === "approved"}
                onChange={() => setStatus("approved")}
              />
              <Label htmlFor="approved" className="text-sm font-medium">
                Approved
              </Label>
            </div>

            <div className="relative">
              <Input
                className="os-input pl-3 pr-10"
                placeholder="Search records..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      {/* List table */}
      <div className="os-panel p-0 overflow-hidden">
        <Fragment>
        <Table>
          <TableHeader>
            <TableRow className="os-table-head">
              <TableHead>Sl.</TableHead>
              <TableHead>Chalan No.</TableHead>
              <TableHead>Chalan Date</TableHead>
              <TableHead>Store Name</TableHead>
              <TableHead>Entry By</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-center">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.map((row, idx) => (
              <TableRow key={row.id} className="os-table-row">
                <TableCell>{(currentPage - 1) * itemsPerPage + idx + 1}</TableCell>
                <TableCell>{row.chalan_no || "-"}</TableCell>
                <TableCell>{format(new Date(row.entry_date), "dd/MM/yyyy")}</TableCell>
                <TableCell>{row.store_name}</TableCell>
                <TableCell>{row.created_by_email || ""}</TableCell>
                <TableCell className="text-sm">{workflowStatusLabel(row.status)}</TableCell>
                <TableCell className="text-center">
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {(row.status === "draft" || row.status === "submitted") && (
                      <Button
                        size="icon"
                        type="button"
                        variant="outline"
                        className="list-doc-action-btn list-doc-action-btn--edit"
                        title="Edit chalan"
                        onClick={() => navigate(`/opening-stock/entry?edit=${row.id}`)}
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
                          title="Delete chalan"
                          disabled={deleteMutation.isPending}
                          onClick={() => setDeleteEntryId(row.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          type="button"
                          variant="outline"
                          className="list-doc-action-btn list-doc-action-btn--submit"
                          title="Submit chalan"
                          disabled={submitMutation.isPending}
                          onClick={() => setSubmitEntryId(row.id)}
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
                        title="Approve chalan"
                        disabled={approveMutation.isPending}
                        onClick={() => setApproveEntryId(row.id)}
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
                      onClick={() => window.open(`/opening-stock/print/${row.id}`, "_blank")}
                    >
                      <Printer className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!isLoading && visibleRows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-sm text-muted-foreground py-4">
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
        open={!!deleteEntryId}
        onOpenChange={(open) => !open && setDeleteEntryId(null)}
        title="Delete this chalan?"
        description="This removes the opening stock chalan and all its lines from the database. This cannot be undone."
        onConfirm={() => deleteEntryId && deleteMutation.mutate(deleteEntryId)}
        isPending={deleteMutation.isPending}
      />
      <WorkflowSubmitDialog
        open={!!submitEntryId}
        onOpenChange={(open) => !open && setSubmitEntryId(null)}
        title="Submit opening stock chalan?"
        description="The chalan will move to submitted status and await approval. You cannot edit it while it is submitted."
        onConfirm={() => {
          if (submitEntryId) submitMutation.mutate(submitEntryId);
          setSubmitEntryId(null);
        }}
        isPending={submitMutation.isPending}
      />
      <WorkflowApproveDialog
        open={!!approveEntryId}
        onOpenChange={(open) => !open && setApproveEntryId(null)}
        title="Approve opening stock chalan?"
        description="Approving will post stock quantities from this chalan into inventory."
        onConfirm={() => {
          if (approveEntryId) approveMutation.mutate(approveEntryId);
          setApproveEntryId(null);
        }}
        isPending={approveMutation.isPending}
      />
    </MainLayout>
  );
}

