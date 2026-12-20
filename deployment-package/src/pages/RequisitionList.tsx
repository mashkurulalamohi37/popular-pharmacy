import { Fragment, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TablePaginationBar } from "@/components/ui/table-pagination-bar";
import { useListPagination } from "@/hooks/useListPagination";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiClient } from "@/lib/api-client";
import { formatDbDateForDisplay } from "@/utils/formatDbDateForDisplay";
import { entryByUserLabel } from "@/utils/entryByUserLabel";
import { Label } from "@/components/ui/label";
import { Printer, Trash2, Edit, Send, Inbox } from "lucide-react";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { WorkflowSubmitDialog } from "@/components/workflow/WorkflowSubmitDialog";

interface Location {
  id: string;
  name: string;
}

interface Requisition {
  id: string;
  requisition_number: string;
  requisition_date: string;
  requisition_from: string;
  requisition_to: string;
  status: string;
  issue_number?: string;
  issue_date?: string;
  entry_by?: string;
  requisition_from_location?: { name: string };
  requisition_to_location?: { name: string };
  entry_by_user?: { email?: string; username?: string };
}

export default function RequisitionList() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [reqFrom, setReqFrom] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [submitReqId, setSubmitReqId] = useState<string | null>(null);

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.get<Location[]>("/inventory/locations"),
  });

  const { data = [], isLoading, refetch } = useQuery<Requisition[]>({
    queryKey: ["requisitions", reqFrom, dateFrom, dateTo, status],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (reqFrom) params.append("req_from", reqFrom);
      if (dateFrom) params.append("from_date", dateFrom);
      if (dateTo) params.append("to_date", dateTo);
      if (status) params.append("status", status);
      const result = await apiClient.get<Requisition[]>(`/requisitions?${params.toString()}`);
      // Sanitize dates - ensure empty strings are converted to null/undefined
      return result.map((req) => ({
        ...req,
        requisition_date: req.requisition_date && req.requisition_date.trim() !== "" ? req.requisition_date : "",
        issue_date: req.issue_date && req.issue_date.trim() !== "" ? req.issue_date : undefined,
      }));
    },
  });

  const submitMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiClient.patch(`/requisitions/${id}/status`, { status: "submitted" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["requisitions"] });
      toast.success("Requisition submitted successfully");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to submit requisition");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiClient.delete(`/requisitions/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["requisitions"] });
      toast.success("Requisition deleted successfully");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to delete requisition");
    },
  });

  const handleSearch = () => {
    refetch();
  };

  const handleClear = () => {
    setReqFrom("");
    setDateFrom("");
    setDateTo("");
    setStatus("");
    setSearch("");
    refetch();
  };

  const visibleRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return data;
    return data.filter((row) => {
      const haystack = [
        row.requisition_number,
        row.requisition_from_location?.name,
        row.requisition_to_location?.name,
        entryByUserLabel(row.entry_by_user),
        row.issue_number,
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
    totalPages,
    itemsPerPage,
    pageItems: pageRows,
    totalCount: reqListCount,
    showingFrom,
    showingTo,
  } = useListPagination(visibleRows, 10, [
    search,
    reqFrom,
    dateFrom,
    dateTo,
    status,
    data.length,
  ]);

  const formatDate = (dateStr: string | null | undefined) => formatDbDateForDisplay(dateStr);

  return (
    <MainLayout title="Requisition Worklist For Store">
      {/* Filter bar */}
      <div className="bg-slate-50 p-4 mb-4 space-y-3 rounded-lg">
        <div className="grid gap-3 md:grid-cols-6 items-end">
          <div className="space-y-1">
            <Label>Req. from (requesting store)</Label>
            <Select value={reqFrom || "all"} onValueChange={(v) => setReqFrom(v === "all" ? "" : v)}>
              <SelectTrigger>
                <SelectValue placeholder="-- Select Store" />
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
          <div className="space-y-1">
            <Label>From</Label>
            <Input
              type="date"
              placeholder="DD-MM-YYYY"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>To</Label>
            <Input
              type="date"
              placeholder="DD-MM-YYYY"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>Status</Label>
            <Select value={status || "all"} onValueChange={(v) => setStatus(v === "all" ? "" : v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="submitted">Submitted</SelectItem>
                <SelectItem value="issued">Issued (awaiting receive)</SelectItem>
                <SelectItem value="received">Received</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex gap-2">
            <Button onClick={handleSearch} className="flex-1">
              Search
            </Button>
            <Button variant="outline" onClick={handleClear}>
              Clear
            </Button>
          </div>
        </div>
      </div>

      {/* Search bar */}
      <div className="flex justify-end mb-4">
        <div className="relative w-64">
          <Input
            placeholder="Search records..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pr-10"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
            🔍
          </span>
        </div>
      </div>

      {/* Table */}
      <div className="border rounded-lg overflow-hidden">
        <Fragment>
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-100">
              <TableHead>Sl.</TableHead>
              <TableHead>Requisition No</TableHead>
              <TableHead>Requisition Date</TableHead>
              <TableHead>Req. from (requesting)</TableHead>
              <TableHead>Req. to (fulfilling)</TableHead>
              <TableHead>Issue No</TableHead>
              <TableHead>Entry By</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-8">
                  Loading...
                </TableCell>
              </TableRow>
            ) : visibleRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                  No requisitions found
                </TableCell>
              </TableRow>
            ) : (
              pageRows.map((row, index) => (
                <TableRow key={row.id}>
                  <TableCell>{(currentPage - 1) * itemsPerPage + index + 1}</TableCell>
                  <TableCell className="font-medium">{row.requisition_number}</TableCell>
                  <TableCell>{formatDate(row.requisition_date)}</TableCell>
                  <TableCell>{row.requisition_from_location?.name || "—"}</TableCell>
                  <TableCell>{row.requisition_to_location?.name || "—"}</TableCell>
                  <TableCell>{row.issue_number || "—"}</TableCell>
                  <TableCell>{entryByUserLabel(row.entry_by_user)}</TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          navigate(`/requisitions/${row.id}/print`);
                        }}
                        title="Print"
                      >
                        <Printer className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => deleteMutation.mutate(row.id)}
                        disabled={deleteMutation.isPending || row.status !== "draft"}
                        title={row.status === "draft" ? "Delete" : "Only drafts can be deleted"}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          navigate(`/requisitions/${row.id}/edit`);
                        }}
                        disabled={row.status === "issued" || row.status === "received"}
                        title={
                          row.status === "draft"
                            ? "Edit"
                            : row.status === "issued"
                              ? "Issued chalan cannot be edited"
                              : row.status === "received"
                                ? "Received — cannot be edited"
                                : "View (read-only)"
                        }
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      {row.status === "draft" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSubmitReqId(row.id)}
                          disabled={
                            submitMutation.isPending ||
                            Boolean(
                              row.requisition_from &&
                                row.requisition_to &&
                                row.requisition_from === row.requisition_to,
                            )
                          }
                          title={
                            row.requisition_from === row.requisition_to
                              ? "Req From and Req To must be different stores"
                              : "Submit"
                          }
                        >
                          <Send className="h-4 w-4 text-green-600" />
                        </Button>
                      )}
                      {row.status === "issued" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate(`/requisitions/${row.id}/receive`)}
                          title="Receive stock"
                        >
                          <Inbox className="h-4 w-4 text-blue-600" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        {!isLoading && reqListCount > 0 && (
          <TablePaginationBar
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            showingFrom={showingFrom}
            showingTo={showingTo}
            totalCount={reqListCount}
          />
        )}
        </Fragment>
      </div>
      <WorkflowSubmitDialog
        open={!!submitReqId}
        onOpenChange={(open) => !open && setSubmitReqId(null)}
        title="Submit requisition?"
        description="The requisition will be submitted for issue from the store. You cannot edit it after submission."
        onConfirm={() => {
          if (submitReqId) submitMutation.mutate(submitReqId);
          setSubmitReqId(null);
        }}
        isPending={submitMutation.isPending}
      />
    </MainLayout>
  );
}

