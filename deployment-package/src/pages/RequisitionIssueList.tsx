import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TablePaginationBar } from "@/components/ui/table-pagination-bar";
import { useListPagination } from "@/hooks/useListPagination";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";
import { formatDbDateForDisplay } from "@/utils/formatDbDateForDisplay";
import { entryByUserLabel } from "@/utils/entryByUserLabel";
import { Printer, ScrollText, Truck } from "lucide-react";

interface Location {
  id: string;
  name: string;
}

interface QueueRow {
  id: string;
  requisition_number: string;
  requisition_date: string;
  requisition_from: string;
  requisition_to: string;
  requisition_from_location?: { name: string };
  requisition_to_location?: { name: string };
  entry_by_user?: { email?: string; username?: string };
}

interface HistoryRow extends QueueRow {
  issue_number: string;
  issue_date: string;
  status: string;
  issuedQtyTotal?: number;
}

function formatDate(dateStr: string | null | undefined) {
  return formatDbDateForDisplay(dateStr);
}

export default function RequisitionIssueList() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<"pending" | "history">("pending");
  const [locationId, setLocationId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");

  const { data: locations = [], isLoading: loadingLocs } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.get<Location[]>("/inventory/locations"),
  });

  const { data: queue = [], isLoading: loadingQ, refetch: refetchQ } = useQuery<QueueRow[]>({
    queryKey: ["requisition-issue-queue", locationId, dateFrom, dateTo],
    queryFn: async () => {
      const p = new URLSearchParams();
      if (locationId) p.set("location_id", locationId);
      if (dateFrom) p.append("from_date", dateFrom);
      if (dateTo) p.append("to_date", dateTo);
      const q = p.toString();
      return apiClient.get<QueueRow[]>(q ? `/requisitions/issue-queue?${q}` : "/requisitions/issue-queue");
    },
    enabled: tab === "pending",
  });

  const { data: history = [], isLoading: loadingH, refetch: refetchH } = useQuery<HistoryRow[]>({
    queryKey: ["requisition-issue-history", locationId, dateFrom, dateTo],
    queryFn: async () => {
      const p = new URLSearchParams();
      if (locationId) p.set("location_id", locationId);
      if (dateFrom) p.append("from_date", dateFrom);
      if (dateTo) p.append("to_date", dateTo);
      const q = p.toString();
      return apiClient.get<HistoryRow[]>(q ? `/requisitions/issue-history?${q}` : "/requisitions/issue-history");
    },
    enabled: tab === "history",
  });

  const rows = tab === "pending" ? queue : history;
  const isLoading = tab === "pending" ? loadingQ : loadingH;

  const visible = useMemo(() => {
    const t = search.trim().toLowerCase();
    if (!t) return rows;
    return rows.filter((r) =>
      [
        r.requisition_number,
        r.requisition_from_location?.name,
        r.requisition_to_location?.name,
        (r as HistoryRow).issue_number,
        entryByUserLabel(r.entry_by_user),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(t)
    );
  }, [rows, search]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    itemsPerPage,
    pageItems,
    totalCount,
    showingFrom,
    showingTo,
  } = useListPagination(visible, 10, [search, tab, locationId, dateFrom, dateTo, rows.length]);

  const handleSearch = () => {
    if (tab === "pending") refetchQ();
    else refetchH();
  };

  const fulfillingStoreName = locationId ? locations.find((l) => l.id === locationId)?.name || "" : "";

  const printListHref = () => {
    const p = new URLSearchParams();
    p.set("tab", tab);
    if (locationId) p.set("location_id", locationId);
    if (fulfillingStoreName) p.set("location_name", fulfillingStoreName);
    if (dateFrom) p.set("from_date", dateFrom);
    if (dateTo) p.set("to_date", dateTo);
    return `/requisition-issue-list/print?${p.toString()}`;
  };

  const demandSummaryPrintHref = (requisitionPk?: string) => {
    const p = new URLSearchParams();
    if (locationId) p.set("location_id", locationId);
    if (fulfillingStoreName) p.set("location_name", fulfillingStoreName);
    if (dateFrom) p.set("from_date", dateFrom);
    if (dateTo) p.set("to_date", dateTo);
    if (requisitionPk) p.set("id", requisitionPk);
    return `/requisition-issue-demand-summary/print?${p.toString()}`;
  };

  return (
    <MainLayout title="Requisition Issue (Store)" subtitle="Fulfill submitted requisitions from your store">
      <div className="flex gap-2 mb-4 border-b">
        <button
          type="button"
          className={`px-4 py-2 font-medium border-b-2 ${tab === "pending" ? "border-primary text-foreground" : "border-transparent text-muted-foreground"}`}
          onClick={() => {
            setTab("pending");
            setCurrentPage(1);
          }}
        >
          Pending issue
        </button>
        <button
          type="button"
          className={`px-4 py-2 font-medium border-b-2 ${tab === "history" ? "border-primary text-foreground" : "border-transparent text-muted-foreground"}`}
          onClick={() => {
            setTab("history");
            setCurrentPage(1);
          }}
        >
          Issued history
        </button>
      </div>

      <div className="os-panel p-4 mb-4 space-y-3">
        <div className="grid gap-3 md:grid-cols-6 items-end">
          <div className="space-y-1 md:col-span-2">
            <Label className="os-label">Fulfilling store (optional)</Label>
            <Select value={locationId || "none"} onValueChange={(v) => setLocationId(v === "none" ? "" : v)} disabled={loadingLocs}>
              <SelectTrigger className="os-input">
                <SelectValue placeholder="All stores" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">All stores</SelectItem>
                {locations.map((loc) => (
                  <SelectItem key={loc.id} value={loc.id}>
                    {loc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="os-label">From date</Label>
            <Input className="os-input" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="os-label">To date</Label>
            <Input className="os-input" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2 items-center justify-end md:col-span-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 border-amber-200/90 text-amber-950 transition-colors hover:border-amber-400 hover:bg-amber-50 hover:text-amber-950"
              onClick={() => window.open(printListHref(), "_blank", "noopener,noreferrer")}
              title="Print queue or history list (separate tab)"
            >
              <Printer className="h-4 w-4 mr-1 inline" />
              Print list
            </Button>
            {tab === "history" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 border-sky-200/90 text-sky-950 transition-colors hover:border-sky-400 hover:bg-sky-50 hover:text-sky-950"
                onClick={() => window.open(demandSummaryPrintHref(), "_blank", "noopener,noreferrer")}
                title="Demand issue summary with batches (separate tab)"
              >
                <ScrollText className="h-4 w-4 mr-1 inline" />
                Demand summary
              </Button>
            )}
            <Button type="button" className="os-btn-primary shrink-0 px-6" onClick={handleSearch}>
              Refresh
            </Button>
            <Button
              type="button"
              className="os-btn-secondary shrink-0"
              onClick={() => {
                setDateFrom("");
                setDateTo("");
                setSearch("");
                setCurrentPage(1);
              }}
            >
              Clear dates
            </Button>
          </div>
        </div>
      </div>

      <div className="flex justify-end mb-3">
        <Input className="os-input w-64" placeholder="Search records..." value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="os-panel p-0 overflow-hidden border rounded-lg">
        <Table>
          <TableHeader>
            <TableRow className="os-table-head">
              <TableHead className="w-10">Sl.</TableHead>
              <TableHead>Req. No</TableHead>
              <TableHead>Req. Date</TableHead>
              {tab === "history" && (
                <>
                  <TableHead>Issue No</TableHead>
                  <TableHead>Issue Date</TableHead>
                  <TableHead>Issued qty</TableHead>
                </>
              )}
              <TableHead>Requesting store</TableHead>
              <TableHead>Fulfilling store</TableHead>
              <TableHead>Submitted by</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={tab === "history" ? 10 : 7} className="text-center py-8">
                  Loading...
                </TableCell>
              </TableRow>
            ) : visible.length === 0 ? (
              <TableRow>
                <TableCell colSpan={tab === "history" ? 10 : 7} className="text-center py-8 text-muted-foreground">
                  No records
                </TableCell>
              </TableRow>
            ) : (
              pageItems.map((row, idx) => (
                <TableRow key={row.id} className="os-table-row">
                  <TableCell>{(currentPage - 1) * itemsPerPage + idx + 1}</TableCell>
                  <TableCell className="font-medium">{row.requisition_number}</TableCell>
                  <TableCell>{formatDate(row.requisition_date)}</TableCell>
                  {tab === "history" && (
                    <>
                      <TableCell>{(row as HistoryRow).issue_number || "—"}</TableCell>
                      <TableCell>{formatDate((row as HistoryRow).issue_date)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {(row as HistoryRow).issuedQtyTotal != null &&
                        Number((row as HistoryRow).issuedQtyTotal) > 0
                          ? Number((row as HistoryRow).issuedQtyTotal).toLocaleString()
                          : "—"}
                      </TableCell>
                    </>
                  )}
                  <TableCell>{row.requisition_from_location?.name || "—"}</TableCell>
                  <TableCell>{row.requisition_to_location?.name || "—"}</TableCell>
                  <TableCell>{entryByUserLabel(row.entry_by_user)}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-amber-900/90 hover:bg-amber-50 hover:text-amber-950"
                        onClick={() => window.open(`/requisitions/${row.id}/print`, "_blank", "noopener,noreferrer")}
                        title="Print requisition (separate tab)"
                      >
                        <Printer className="h-4 w-4" />
                      </Button>
                      {tab === "history" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-sky-900/90 hover:bg-sky-50 hover:text-sky-950"
                          onClick={() => window.open(demandSummaryPrintHref(String(row.id)), "_blank", "noopener,noreferrer")}
                          title="Demand issue summary for this row (separate tab)"
                        >
                          <ScrollText className="h-4 w-4" />
                        </Button>
                      )}
                      {tab === "pending" && (
                        <Button variant="ghost" size="sm" onClick={() => navigate(`/requisitions/${row.id}/issue`)} title="Issue from store">
                          <Truck className="h-4 w-4 text-emerald-600" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        {totalCount > 0 && (
          <TablePaginationBar
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            showingFrom={showingFrom}
            showingTo={showingTo}
            totalCount={totalCount}
          />
        )}
      </div>
    </MainLayout>
  );
}
