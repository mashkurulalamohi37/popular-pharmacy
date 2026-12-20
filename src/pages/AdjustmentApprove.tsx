import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { runFilterReset } from "@/lib/run-filter-reset";
import { format } from "date-fns";
import { Loader2, Pencil, Printer, CheckCircle, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { workflowStatusLabel } from "@/lib/document-workflow";

interface AdjustmentItem {
  id: string;
  medicine_name: string;
  adjusted_qty: number;
  adjust_type: string;
  lot_number: string | null;
}

interface AdjustmentEntry {
  id: string;
  chalan_no: string | null;
  entry_date: string;
  store_name: string;
  status: string;
  created_by_email: string;
  items: AdjustmentItem[];
}

interface Location {
  id: string;
  name: string;
}

export default function AdjustmentApprove() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [status, setStatus] = useState<"submitted" | "approved">("submitted");
  const [chalan, setChalan] = useState("");
  const [storeId, setStoreId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.get<Location[]>("/inventory/locations"),
  });

  const { data = [], isLoading, isFetching, refetch } = useQuery<AdjustmentEntry[]>({
    queryKey: ["adjustment-approve", status, chalan, storeId, dateFrom, dateTo],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.append("status", status);
      if (chalan) params.append("chalanNo", chalan);
      if (storeId) params.append("storeId", storeId);
      if (dateFrom) params.append("dateFrom", dateFrom);
      if (dateTo) params.append("dateTo", dateTo);
      return apiClient.get<AdjustmentEntry[]>(`/stock/adjustment?${params.toString()}`);
    },
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/stock/adjustment/${id}/approve`, {}),
    onSuccess: () => {
      toast.success("Adjustment approved");
      queryClient.invalidateQueries({ queryKey: ["adjustment-approve"] });
      queryClient.invalidateQueries({ queryKey: ["adjustment"] });
    },
    onError: (err: any) => toast.error(err?.message || "Approve failed"),
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/stock/adjustment/${id}/reject`, {}),
    onSuccess: () => {
      toast.success("Adjustment disapproved — returned to pending");
      queryClient.invalidateQueries({ queryKey: ["adjustment-approve"] });
      queryClient.invalidateQueries({ queryKey: ["adjustment"] });
    },
    onError: (err: any) => toast.error(err?.message || "Reject failed"),
  });

  const handleReset = () => {
    setStatus("submitted");
    setChalan("");
    setStoreId("");
    setDateFrom("");
    setDateTo("");
    setSearch("");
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

  const getFiscalYear = (dateStr: string) => {
    const d = new Date(dateStr);
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    if (month >= 7) {
      return `${year}-${year + 1}`;
    }
    return `${year - 1}-${year}`;
  };

  return (
    <MainLayout title="Adjust Stock Approve" subtitle="Approve or reject adjustment chalan">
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
                const p = new URLSearchParams();
                p.set("status", status);
                if (chalan) p.set("chalanNo", chalan);
                if (storeId) p.set("storeId", storeId);
                if (dateFrom) p.set("dateFrom", dateFrom);
                if (dateTo) p.set("dateTo", dateTo);
                window.open(`/adjustment/list/print?${p.toString()}`, "_blank");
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
                name="approve-status"
                className="h-4 w-4"
                checked={status === "submitted"}
                onChange={() => setStatus("submitted")}
              />
              <Label htmlFor="pending" className="text-sm font-medium">
                Pending
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="radio"
                id="approved"
                name="approve-status"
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

      <div className="os-panel p-0 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="os-table-head">
              <TableHead>Sl.</TableHead>
              <TableHead>Fiscal Year</TableHead>
              <TableHead>Chalan No.</TableHead>
              <TableHead>Chalan Date</TableHead>
              <TableHead>Store Name</TableHead>
              <TableHead>Entry By</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-center">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleRows.map((row, idx) => (
              <TableRow key={row.id} className="os-table-row">
                <TableCell>{idx + 1}</TableCell>
                <TableCell>{getFiscalYear(row.entry_date)}</TableCell>
                <TableCell>{row.chalan_no || "-"}</TableCell>
                <TableCell>{format(new Date(row.entry_date), "dd/MM/yyyy")}</TableCell>
                <TableCell>{row.store_name}</TableCell>
                <TableCell>{row.created_by_email || ""}</TableCell>
                <TableCell className="text-sm">{workflowStatusLabel(row.status)}</TableCell>
                <TableCell className="text-center">
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {status === "submitted" && (
                      <>
                        <Button
                          size="icon"
                          type="button"
                          variant="outline"
                          className="list-doc-action-btn list-doc-action-btn--edit"
                          title="Edit chalan"
                          onClick={() => navigate(`/adjustment/entry?edit=${row.id}`)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          type="button"
                          variant="outline"
                          className="list-doc-action-btn list-doc-action-btn--approve"
                          title="Approve chalan"
                          disabled={approveMutation.isPending}
                          onClick={() => approveMutation.mutate(row.id)}
                        >
                          {approveMutation.isPending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <CheckCircle className="h-4 w-4" />
                          )}
                        </Button>
                        <Button
                          size="icon"
                          type="button"
                          variant="outline"
                          className="list-doc-action-btn list-doc-action-btn--reject"
                          title="Disapprove (return to pending)"
                          disabled={rejectMutation.isPending}
                          onClick={() => rejectMutation.mutate(row.id)}
                        >
                          {rejectMutation.isPending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <XCircle className="h-4 w-4" />
                          )}
                        </Button>
                      </>
                    )}
                    <Button
                      size="icon"
                      type="button"
                      variant="outline"
                      className="list-doc-action-btn list-doc-action-btn--print"
                      title="Print"
                      onClick={() => window.open(`/adjustment/print/${row.id}`, "_blank")}
                    >
                      <Printer className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!isLoading && visibleRows.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-sm text-muted-foreground py-4">
                  No records found
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </MainLayout>
  );
}

