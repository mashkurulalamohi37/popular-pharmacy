import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TableCell, TableHead, TableRow } from "@/components/ui/table";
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
  fiscalYearFromDate,
  formatWorkflowDisplayDate,
} from "@/components/workflow";
import { workflowStatusLabel } from "@/lib/document-workflow";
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

export default function DirectPurchaseOrderApprove() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [status, setStatus] = useState<"submitted" | "approved">("submitted");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [dpoNumber, setDpoNumber] = useState("");
  const [locationId, setLocationId] = useState("");
  const [search, setSearch] = useState("");

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data = [], isLoading, refetch, isFetching } = useQuery<DpoRow[]>({
    queryKey: [
      "direct-purchase-orders-approve",
      status,
      dateFrom,
      dateTo,
      dpoNumber,
      locationId,
    ],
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

  const { visibleRows } = useWorkflowClientSearch(data, search, pickSearchText, 10, [
    status,
    dateFrom,
    dateTo,
    dpoNumber,
    locationId,
  ]);

  const approveMut = useMutation({
    mutationFn: (id: string) =>
      apiClient.post(`/purchasing/direct-purchase-orders/${id}/approve`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["direct-purchase-orders"] });
      queryClient.invalidateQueries({ queryKey: ["direct-purchase-orders-approve"] });
      toast.success("Approved — stock updated");
    },
    onError: (e: Error) => toast.error(e.message || "Approve failed"),
  });

  const rejectMut = useMutation({
    mutationFn: (id: string) =>
      apiClient.post(`/purchasing/direct-purchase-orders/${id}/reject`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["direct-purchase-orders"] });
      queryClient.invalidateQueries({ queryKey: ["direct-purchase-orders-approve"] });
      toast.success("Returned to pending");
    },
    onError: (e: Error) => toast.error(e.message || "Disapprove failed"),
  });

  const handleReset = () => {
    setStatus("submitted");
    setDpoNumber("");
    setLocationId("");
    setDateFrom("");
    setDateTo("");
    setSearch("");
  };

  return (
    <MainLayout
      title="Direct Purchase Order Approve"
      subtitle="Approve or disapprove submitted direct purchases"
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
        statusRadios={
          <WorkflowStatusRadioGroup
            mode="approve"
            namePrefix="direct-purchase-approve"
            value={status}
            onChange={(v) => setStatus(v as "submitted" | "approved")}
          />
        }
        searchValue={search}
        onSearchValueChange={setSearch}
      />

      <WorkflowListTableShell
        isLoading={isLoading}
        isEmpty={!isLoading && visibleRows.length === 0}
        emptyColSpan={9}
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
        {visibleRows.map((row, idx) => (
          <TableRow key={row.id} className="os-table-row">
            <TableCell>{idx + 1}</TableCell>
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
                {status === "submitted" && (
                  <>
                    <WorkflowRowAction
                      kind="edit"
                      title="Edit direct purchase"
                      onClick={() =>
                        navigate(`/purchasing/direct-purchase-order-entry?edit=${row.id}`)
                      }
                    />
                    <WorkflowRowAction
                      kind="approve"
                      title="Approve and receive stock"
                      loading={approveMut.isPending}
                      onClick={() => approveMut.mutate(row.id)}
                    />
                    <WorkflowRowAction
                      kind="reject"
                      title="Disapprove (return to pending)"
                      loading={rejectMut.isPending}
                      onClick={() => rejectMut.mutate(row.id)}
                    />
                  </>
                )}
              </WorkflowRowActions>
            </TableCell>
          </TableRow>
        ))}
      </WorkflowListTableShell>
    </MainLayout>
  );
}
