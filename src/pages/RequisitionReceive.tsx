import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { formatDbDateForDisplay } from "@/utils/formatDbDateForDisplay";
import { Loader2 } from "lucide-react";

interface ReceiveLine {
  issue_line_id: string;
  medicine_id: string;
  batch_id: string;
  issue_qty: number;
  received_qty: number;
  remaining_qty: number;
  requisition_qty: number;
  item_code: string;
  item_name: string;
  dosage_form: string;
  au: string;
  category: string;
  source_batch_no?: string | null;
  source_expiry_date?: string | null;
}

interface ReceiveData {
  id: string;
  requisition_number: string;
  requisition_date: string;
  issue_number: string;
  issue_date: string;
  requesting_location_id: string;
  issuing_location_id: string;
  requisition_from_location?: { name: string };
  requisition_to_location?: { name: string };
  lines: ReceiveLine[];
  receive_complete?: boolean;
}

export default function RequisitionReceive() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [recvQty, setRecvQty] = useState<Record<string, string>>({});

  const { data, isLoading, error } = useQuery<ReceiveData>({
    queryKey: ["requisition-receive-data", id],
    queryFn: () => apiClient.get<ReceiveData>(`/requisitions/${id}/receive-data`),
    enabled: !!id,
  });

  useEffect(() => {
    if (!data?.lines || data.receive_complete) return;
    const sel: Record<string, boolean> = {};
    const q: Record<string, string> = {};
    for (const ln of data.lines) {
      const rem = Number(ln.remaining_qty ?? 0);
      if (rem > 0) {
        sel[ln.issue_line_id] = true;
        q[ln.issue_line_id] = String(rem);
      }
    }
    setSelected(sel);
    setRecvQty(q);
  }, [data?.lines, data?.id, data?.receive_complete]);

  const toggleAll = (checked: boolean) => {
    if (!data) return;
    const next: Record<string, boolean> = {};
    for (const ln of data.lines) {
      if (Number(ln.remaining_qty) > 0) next[ln.issue_line_id] = checked;
    }
    setSelected(next);
  };

  const allSelectable = useMemo(
    () => (data?.lines || []).filter((l) => Number(l.remaining_qty) > 0),
    [data?.lines],
  );
  const allOn = allSelectable.length > 0 && allSelectable.every((l) => selected[l.issue_line_id]);
  const someOn = allSelectable.some((l) => selected[l.issue_line_id]);
  const headerChecked: boolean | "indeterminate" =
    allSelectable.length === 0 ? false : allOn ? true : someOn ? "indeterminate" : false;

  const receiveMutation = useMutation({
    mutationFn: async () => {
      if (!data) throw new Error("No data");
      const lines = data.lines
        .filter((ln) => selected[ln.issue_line_id] && Number(ln.remaining_qty) > 0)
        .map((ln) => ({
          issue_line_id: ln.issue_line_id,
          receive_qty: parseFloat(recvQty[ln.issue_line_id] || "0"),
        }))
        .filter((x) => x.receive_qty > 0);
      if (lines.length === 0) throw new Error("Select lines and enter receive quantities");
      return apiClient.post(`/requisitions/${id}/receive`, {
        requesting_location_id: data.requesting_location_id,
        lines,
      });
    },
    onSuccess: (res: { completed?: boolean }) => {
      toast.success(res.completed ? "Receive complete — requisition closed" : "Partial receive saved");
      queryClient.invalidateQueries({ queryKey: ["requisitions"] });
      if (res.completed) {
        queryClient.removeQueries({ queryKey: ["requisition-receive-data", id] });
        navigate("/requisition-list");
      } else {
        queryClient.invalidateQueries({ queryKey: ["requisition-receive-data", id] });
      }
    },
    onError: (e: Error) => {
      toast.error(e.message || "Receive failed");
    },
  });

  if (isLoading) {
    return (
      <MainLayout title="Receive requisition" subtitle="Loading...">
        <div className="flex justify-center p-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </MainLayout>
    );
  }

  if (error || !data) {
    return (
      <MainLayout title="Receive" subtitle="Error">
        <div className="os-panel p-6 text-destructive">{(error as Error)?.message || "Could not load"}</div>
      </MainLayout>
    );
  }

  if (data.receive_complete) {
    return (
      <MainLayout title={`Receive — ${data.requisition_number}`} subtitle="This requisition is fully received">
        <div className="os-panel p-8 text-center space-y-4">
          <p className="text-muted-foreground">
            Stock has been booked at the requesting store using the same batch numbers and expiry dates as issued.
          </p>
          <Button className="os-btn-primary" onClick={() => navigate("/requisition-list")}>
            Back to requisition list
          </Button>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout
      title={`Receive — ${data.requisition_number}`}
      subtitle="Each row is one issued batch — stock is received with the same batch no. and expiry into your store."
    >
      <div className="os-panel p-4 mb-4 grid gap-3 md:grid-cols-3">
        <div className="space-y-1">
          <Label className="os-label">Issue no.</Label>
          <Input className="os-input" readOnly value={data.issue_number || "—"} />
        </div>
        <div className="space-y-1">
          <Label className="os-label">Issue date</Label>
          <Input
            className="os-input"
            readOnly
            value={data.issue_date ? formatDbDateForDisplay(data.issue_date) : "—"}
          />
        </div>
        <div className="space-y-1">
          <Label className="os-label">Requesting store</Label>
          <Input className="os-input" readOnly value={data.requisition_from_location?.name || "—"} />
        </div>
      </div>

      <div className="flex items-center gap-2 mb-3">
        <Checkbox checked={headerChecked} onCheckedChange={(v) => toggleAll(v === true)} id="recv-all" />
        <Label htmlFor="recv-all" className="text-sm cursor-pointer">
          Select all lines with remaining qty
        </Label>
      </div>

      <div className="os-panel p-0 overflow-x-auto border rounded-lg">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
              <th className="w-10 px-2 py-2" />
              <th className="font-medium px-2 py-2 w-10">SL</th>
              <th className="font-medium px-2 py-2 w-[100px]">Item code</th>
              <th className="font-medium px-2 py-2 min-w-[140px]">Item name</th>
              <th className="font-medium px-2 py-2 min-w-[120px]">Batch</th>
              <th className="font-medium px-2 py-2 w-24">Expiry</th>
              <th className="font-medium px-2 py-2 text-right w-16">Indent</th>
              <th className="font-medium px-2 py-2 text-right w-16">Issued</th>
              <th className="font-medium px-2 py-2 text-right w-16">Received</th>
              <th className="font-medium px-2 py-2 text-right w-20">Remaining</th>
              <th className="font-medium px-2 py-2 text-right w-24">Receive qty</th>
            </tr>
          </thead>
          <tbody>
            {data.lines.map((ln, i) => {
              const rem = Number(ln.remaining_qty);
              const disabled = rem <= 0;
              const exp = ln.source_expiry_date ? formatDbDateForDisplay(String(ln.source_expiry_date)) : "—";
              const issuedBn =
                ln.source_batch_no && String(ln.source_batch_no).trim() ? String(ln.source_batch_no) : "—";

              return (
                <tr
                  key={ln.issue_line_id}
                  className={`border-b border-border/50 hover:bg-muted/20 ${disabled ? "opacity-60" : ""}`}
                >
                  <td className="px-2 py-1.5 align-middle">
                    <Checkbox
                      checked={!!selected[ln.issue_line_id]}
                      disabled={disabled}
                      onCheckedChange={(v) => setSelected((p) => ({ ...p, [ln.issue_line_id]: v === true }))}
                    />
                  </td>
                  <td className="px-2 py-1.5 align-middle text-muted-foreground">{i + 1}</td>
                  <td className="px-2 py-1.5 align-middle font-mono text-xs whitespace-nowrap">
                    {ln.item_code || "—"}
                  </td>
                  <td className="px-2 py-1.5 align-middle">
                    <span className="line-clamp-2 text-sm leading-tight">{ln.item_name}</span>
                  </td>
                  <td className="px-2 py-1.5 align-middle font-mono text-xs">{issuedBn}</td>
                  <td className="px-2 py-1.5 align-middle text-xs whitespace-nowrap">{exp}</td>
                  <td className="px-2 py-1.5 align-middle text-right tabular-nums">
                    {Number(ln.requisition_qty).toFixed(1)}
                  </td>
                  <td className="px-2 py-1.5 align-middle text-right tabular-nums">
                    {Number(ln.issue_qty).toFixed(1)}
                  </td>
                  <td className="px-2 py-1.5 align-middle text-right tabular-nums text-muted-foreground">
                    {Number(ln.received_qty).toFixed(1)}
                  </td>
                  <td className="px-2 py-1.5 align-middle text-right tabular-nums font-medium">
                    {rem.toFixed(1)}
                  </td>
                  <td className="px-2 py-1.5 align-middle">
                    <Input
                      className="os-input h-9 text-right tabular-nums text-sm"
                      disabled={disabled || !selected[ln.issue_line_id]}
                      inputMode="decimal"
                      placeholder={rem > 0 ? rem.toFixed(1) : "0"}
                      value={recvQty[ln.issue_line_id] ?? ""}
                      onChange={(e) => setRecvQty((p) => ({ ...p, [ln.issue_line_id]: e.target.value }))}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-muted-foreground mt-2">
        Inventory at your store will be updated with the issued batch number and expiry date shown above.
      </p>

      <div className="flex justify-end gap-2 mt-4">
        <Button variant="outline" onClick={() => navigate("/requisition-list")}>
          Back to list
        </Button>
        <Button className="os-btn-primary" onClick={() => receiveMutation.mutate()} disabled={receiveMutation.isPending}>
          {receiveMutation.isPending ? "Saving..." : "Save receive"}
        </Button>
      </div>
    </MainLayout>
  );
}
