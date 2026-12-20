import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { runFilterReset } from "@/lib/run-filter-reset";
import { format } from "date-fns";
import { Loader2, Printer, CheckCircle, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { workflowStatusLabel } from "@/lib/document-workflow";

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
  expected_date?: string | null;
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

export default function PurchaseOrderApprove() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<"submitted" | "approved">("submitted");
  const [poNumber, setPoNumber] = useState("");
  const [locationId, setLocationId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data = [], isLoading, isFetching, refetch } = useQuery<PurchaseOrder[]>({
    queryKey: ["purchase-orders-approve", status, poNumber, locationId, dateFrom, dateTo],
    queryFn: () =>
      apiClient.getPurchaseOrders({
        status,
        po_number: poNumber || undefined,
        location_id: locationId || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      }),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiClient.approvePurchaseOrder(id),
    onSuccess: () => {
      toast.success("Purchase order approved");
      queryClient.invalidateQueries({ queryKey: ["purchase-orders-approve"] });
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
    },
    onError: (err: Error) => toast.error(err.message || "Approve failed"),
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => apiClient.rejectPurchaseOrder(id),
    onSuccess: () => {
      toast.success("Purchase order returned to pending");
      queryClient.invalidateQueries({ queryKey: ["purchase-orders-approve"] });
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
    },
    onError: (err: Error) => toast.error(err.message || "Disapprove failed"),
  });

  const handleReset = () => {
    setStatus("submitted");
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

  const openListPrint = () => {
    const params = new URLSearchParams();
    params.append("status", status);
    if (poNumber) params.append("po_number", poNumber);
    if (locationId) params.append("location_id", locationId);
    if (dateFrom) params.append("date_from", dateFrom);
    if (dateTo) params.append("date_to", dateTo);
    window.open(`/purchasing/purchase-orders/approve/print?${params.toString()}`, "_blank");
  };

  return (
    <MainLayout title="Purchase Order Approve" subtitle="Approve or disapprove purchase orders">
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
            <Button type="button" className="os-btn-secondary" variant="outline" onClick={openListPrint}>
              Print
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-2">
              <input
                type="radio"
                id="po-approve-pending"
                name="po-approve-status"
                className="h-4 w-4"
                checked={status === "submitted"}
                onChange={() => setStatus("submitted")}
              />
              <Label htmlFor="po-approve-pending" className="text-sm font-medium">
                Pending
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="radio"
                id="po-approve-approved"
                name="po-approve-status"
                className="h-4 w-4"
                checked={status === "approved"}
                onChange={() => setStatus("approved")}
              />
              <Label htmlFor="po-approve-approved" className="text-sm font-medium">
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
              <TableHead>Status</TableHead>
              <TableHead className="text-center">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
                </TableCell>
              </TableRow>
            ) : (
              visibleRows.map((row, idx) => (
                <TableRow key={row.id} className="os-table-row">
                  <TableCell>{idx + 1}</TableCell>
                  <TableCell>{getFiscalYear(row.created_at)}</TableCell>
                  <TableCell>{row.po_number || "—"}</TableCell>
                  <TableCell>{poDisplayDate(row)}</TableCell>
                  <TableCell>{row.supplier_name || "—"}</TableCell>
                  <TableCell>{row.location_name || "—"}</TableCell>
                  <TableCell className="text-right">
                    ৳{Number(row.total_amount || 0).toFixed(2)}
                  </TableCell>
                  <TableCell className="text-sm">{workflowStatusLabel(row.status)}</TableCell>
                  <TableCell className="text-center">
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {status === "submitted" && (
                        <>
                          <Button
                            size="icon"
                            type="button"
                            variant="outline"
                            className="list-doc-action-btn list-doc-action-btn--approve"
                            title="Approve purchase order"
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
      </div>
    </MainLayout>
  );
}
