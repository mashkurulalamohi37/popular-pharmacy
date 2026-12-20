import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { formatDbDateForDisplay } from "@/utils/formatDbDateForDisplay";
import { Loader2, FileText, Plus, Trash2 } from "lucide-react";

const BATCH_NONE = "__none__";

interface AvailableBatch {
  id: string;
  batch_number: string | null;
  expiry_date: string | null;
  balance_qty: number;
}

interface IssueLine {
  requisitiondtl_pk_no: number;
  medicine_id: string;
  item_code: string;
  item_name: string;
  dosage_form: string;
  au: string;
  category: string;
  requisition_qty: number;
  stock_at_issuer: number;
  available_batches?: AvailableBatch[] | null;
}

interface IssueData {
  id: string;
  requisition_number: string;
  requisition_date: string;
  requisition_from: string;
  requisition_to: string;
  issuing_location_id: string;
  requesting_location_id: string;
  requisition_from_location?: { name: string };
  requisition_to_location?: { name: string };
  lines: IssueLine[];
  can_issue?: boolean;
  issue_message?: string;
  status_label?: string;
  requisition_status?: number;
}

interface LineAllocationRow {
  uid: string;
  batchId: string;
  qty: string;
}

function parseAvailableBatches(raw: unknown): AvailableBatch[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw as AvailableBatch[];
  if (typeof raw === "string") {
    try {
      const p = JSON.parse(raw) as unknown;
      return Array.isArray(p) ? (p as AvailableBatch[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeIssueData(body: IssueData): IssueData {
  return {
    ...body,
    lines: (body.lines || []).map((ln) => ({
      ...ln,
      available_batches: parseAvailableBatches((ln as { available_batches?: unknown }).available_batches),
    })),
  };
}

function batchLabel(b: AvailableBatch): string {
  const bn = b.batch_number && String(b.batch_number).trim();
  if (bn) {
    return b.expiry_date
      ? `${bn} (${formatDbDateForDisplay(String(b.expiry_date))})`
      : bn;
  }
  return b.id.slice(0, 8);
}

export default function RequisitionIssueEntry() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [allocationsByDtl, setAllocationsByDtl] = useState<Record<number, LineAllocationRow[]>>({});
  const [issueSaved, setIssueSaved] = useState(false);

  const { data: rawData, isLoading, error } = useQuery<IssueData>({
    queryKey: ["requisition-issue-data", id],
    queryFn: async () => {
      const body = await apiClient.get<IssueData>(`/requisitions/${id}/issue-data`);
      return normalizeIssueData(body);
    },
    enabled: !!id,
  });

  const data = rawData;

  useEffect(() => {
    if (!data?.lines) return;
    const next: Record<number, LineAllocationRow[]> = {};
    for (const ln of data.lines) {
      next[ln.requisitiondtl_pk_no] = [{ uid: `row-${ln.requisitiondtl_pk_no}-0`, batchId: "", qty: "" }];
    }
    setAllocationsByDtl(next);
  }, [data?.id]);

  const fifoFillLine = (ln: IssueLine) => {
    const batches = [...(ln.available_batches || [])].sort((a, b) => {
      const ea = a.expiry_date ? String(a.expiry_date) : "";
      const eb = b.expiry_date ? String(b.expiry_date) : "";
      if (!ea && !eb) return 0;
      if (!ea) return 1;
      if (!eb) return -1;
      return ea.localeCompare(eb);
    });
    let need = Math.min(Number(ln.requisition_qty) || 0, Number(ln.stock_at_issuer) || 0);
    if (need <= 0) return;
    const rows: LineAllocationRow[] = [];
    let i = 0;
    for (const b of batches) {
      const avail = Number(b.balance_qty) || 0;
      if (avail <= 0) continue;
      const take = Math.min(need, avail);
      if (take <= 0) continue;
      rows.push({
        uid: `row-${ln.requisitiondtl_pk_no}-fifo-${i++}`,
        batchId: b.id,
        qty: String(take),
      });
      need -= take;
      if (need <= 0) break;
    }
    if (rows.length === 0) return;
    setAllocationsByDtl((prev) => ({ ...prev, [ln.requisitiondtl_pk_no]: rows }));
  };

  const addAllocationRow = (dtlPk: number) => {
    setAllocationsByDtl((prev) => ({
      ...prev,
      [dtlPk]: [
        ...(prev[dtlPk] || []),
        { uid: `row-${dtlPk}-${Date.now()}`, batchId: "", qty: "" },
      ],
    }));
  };

  const removeAllocationRow = (dtlPk: number, uid: string) => {
    setAllocationsByDtl((prev) => {
      const cur = (prev[dtlPk] || []).filter((r) => r.uid !== uid);
      return {
        ...prev,
        [dtlPk]: cur.length > 0 ? cur : [{ uid: `row-${dtlPk}-0`, batchId: "", qty: "" }],
      };
    });
  };

  const updateAllocation = (
    dtlPk: number,
    uid: string,
    patch: Partial<Pick<LineAllocationRow, "batchId" | "qty">>,
  ) => {
    setAllocationsByDtl((prev) => ({
      ...prev,
      [dtlPk]: (prev[dtlPk] || []).map((r) => (r.uid === uid ? { ...r, ...patch } : r)),
    }));
  };

  function selectableBatchesForRow(ln: IssueLine, rowUid: string, currentBatchId: string): AvailableBatch[] {
    const taken = new Set(
      (allocationsByDtl[ln.requisitiondtl_pk_no] || [])
        .filter((r) => r.uid !== rowUid && r.batchId)
        .map((r) => r.batchId),
    );
    return (ln.available_batches || []).filter((b) => !taken.has(b.id) || b.id === currentBatchId);
  }

  function lineIssueSum(ln: IssueLine): number {
    let sum = 0;
    for (const r of allocationsByDtl[ln.requisitiondtl_pk_no] || []) {
      const q = parseFloat(r.qty);
      if (Number.isFinite(q) && q > 0) sum += q;
    }
    return sum;
  }

  const issueMutation = useMutation({
    mutationFn: async () => {
      if (!data) throw new Error("No data");
      const lines: {
        requisitiondtl_pk_no: number;
        batches: { batch_id: string; issue_qty: number }[];
      }[] = [];

      for (const ln of data.lines) {
        const rows = allocationsByDtl[ln.requisitiondtl_pk_no] || [];
        const merged = new Map<string, number>();
        for (const r of rows) {
          if (!r.batchId) continue;
          const q = parseFloat(r.qty);
          if (!Number.isFinite(q) || q <= 0) continue;
          const b = (ln.available_batches || []).find((x) => x.id === r.batchId);
          if (!b) {
            throw new Error(`${ln.item_name}: invalid batch selection`);
          }
          const avail = Number(b.balance_qty) || 0;
          if (q > avail + 1e-6) {
            throw new Error(
              `${ln.item_name}: batch ${batchLabel(b)} — issue qty ${q} exceeds available ${avail}`,
            );
          }
          merged.set(r.batchId, (merged.get(r.batchId) || 0) + q);
        }
        const batches = [...merged.entries()].map(([batch_id, issue_qty]) => ({ batch_id, issue_qty }));
        if (batches.length === 0) continue;
        const sum = batches.reduce((s, x) => s + x.issue_qty, 0);
        const indent = Number(ln.requisition_qty) || 0;
        if (sum > indent + 1e-6) {
          throw new Error(`${ln.item_name}: total issue ${sum} exceeds indent ${indent}`);
        }
        lines.push({ requisitiondtl_pk_no: ln.requisitiondtl_pk_no, batches });
      }

      if (lines.length === 0) {
        throw new Error("Select a batch and enter issue quantity on at least one line.");
      }

      return apiClient.post(`/requisitions/${id}/issue`, {
        issue_date: issueDate,
        issuing_location_id: data.issuing_location_id,
        lines,
      });
    },
    onSuccess: () => {
      toast.success("Issue saved; stock deducted from selected batches");
      queryClient.invalidateQueries({ queryKey: ["requisitions"] });
      queryClient.invalidateQueries({ queryKey: ["requisition-issue-queue"] });
      queryClient.invalidateQueries({ queryKey: ["requisition-issue-history"] });
      setIssueSaved(true);
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to save issue");
    },
  });

  const title = useMemo(() => `Issue — ${data?.requisition_number ?? id}`, [data?.requisition_number, id]);

  if (isLoading) {
    return (
      <MainLayout title="Issue requisition" subtitle="Loading...">
        <div className="flex justify-center p-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </MainLayout>
    );
  }

  if (error || !data) {
    return (
      <MainLayout title="Issue requisition" subtitle="Error">
        <div className="os-panel p-6 text-destructive">{(error as Error)?.message || "Could not load requisition"}</div>
      </MainLayout>
    );
  }

  if (data.can_issue === false) {
    return (
      <MainLayout title={title} subtitle="Issue is not available for this requisition">
        <div className="os-panel p-6 space-y-4 border border-amber-200 bg-amber-50/80 rounded-lg">
          <p className="text-sm text-amber-950 whitespace-pre-wrap">{data.issue_message || "This requisition cannot be issued."}</p>
          <p className="text-xs text-muted-foreground">
            Status: <span className="font-medium">{data.status_label ?? String(data.requisition_status ?? "—")}</span>
            {data.requisition_number ? ` · ${data.requisition_number}` : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => navigate("/requisition-issue-list")}>
              Back to issue list
            </Button>
            <Button type="button" variant="outline" onClick={() => navigate("/requisition-list")}>
              Requisition list
            </Button>
            {Number(data.requisition_status) === 3 && (
              <Button type="button" className="os-btn-primary" onClick={() => navigate(`/requisitions/${id}/receive`)}>
                Open receive
              </Button>
            )}
          </div>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout
      title={title}
      subtitle="One row per batch: pick batch, enter issue qty, use + to split remaining indent across more batches."
    >
      <div className="os-panel p-4 mb-4 grid gap-3 md:grid-cols-4">
        <div className="space-y-1">
          <Label className="os-label">Issue date</Label>
          <Input className="os-input" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} disabled={issueSaved} />
        </div>
        <div className="space-y-1">
          <Label className="os-label">Fulfilling store</Label>
          <Input className="os-input" readOnly value={data.requisition_to_location?.name || "—"} />
        </div>
        <div className="space-y-1">
          <Label className="os-label">Requesting store</Label>
          <Input className="os-input" readOnly value={data.requisition_from_location?.name || "—"} />
        </div>
        <div className="space-y-1">
          <Label className="os-label">Requisition date</Label>
          <Input
            className="os-input"
            readOnly
            value={data.requisition_date ? formatDbDateForDisplay(data.requisition_date) : "—"}
          />
        </div>
      </div>

      {issueSaved && (
        <div className="os-panel p-4 mb-4 flex flex-wrap items-center gap-3 border border-emerald-200 bg-emerald-50/80">
          <p className="text-sm font-medium text-emerald-900">Issue recorded successfully.</p>
          <Button
            type="button"
            className="os-btn-primary"
            onClick={() =>
              window.open(
                `/requisition-issue-demand-summary/print?id=${encodeURIComponent(String(id))}`,
                "_blank",
                "noopener,noreferrer",
              )
            }
          >
            <FileText className="h-4 w-4 mr-2 inline" />
            Issue report
          </Button>
          <Button type="button" variant="outline" onClick={() => navigate("/requisition-issue-list")}>
            Back to issue list
          </Button>
        </div>
      )}

      <div className="os-panel p-0 overflow-x-auto border rounded-lg">
        <table className="w-full min-w-[960px] text-sm">
          <thead>
            <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
              <th className="font-medium px-2 py-2 w-[100px]">Item code</th>
              <th className="font-medium px-2 py-2 min-w-[140px]">Item name</th>
              <th className="font-medium px-2 py-2 min-w-[160px]">Batch</th>
              <th className="font-medium px-2 py-2 text-right w-24">Available</th>
              <th className="font-medium px-2 py-2 text-right w-20">Indent</th>
              <th className="font-medium px-2 py-2 text-right w-24">Issue qty</th>
              <th className="font-medium px-2 py-2 w-24 text-center">Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.lines.flatMap((ln) => {
              const batches = ln.available_batches || [];
              const indent = Number(ln.requisition_qty) || 0;
              const rows = allocationsByDtl[ln.requisitiondtl_pk_no] || [
                { uid: `row-${ln.requisitiondtl_pk_no}-0`, batchId: "", qty: "" },
              ];
              const lineSum = lineIssueSum(ln);
              const overIndent = lineSum > indent + 1e-6;
              const usedBatchIds = new Set(rows.map((r) => r.batchId).filter(Boolean));
              const canAddBatchRow = batches.some((b) => !usedBatchIds.has(b.id));
              const remainingIndent = Math.max(0, indent - lineSum);

              if (batches.length === 0) {
                return (
                  <tr key={`empty-${ln.requisitiondtl_pk_no}`} className="border-b border-border/50">
                    <td className="px-2 py-2 font-mono text-xs">{ln.item_code || "—"}</td>
                    <td className="px-2 py-2">{ln.item_name}</td>
                    <td colSpan={5} className="px-2 py-2 text-muted-foreground text-xs">
                      No batches with stock at fulfilling store
                    </td>
                  </tr>
                );
              }

              return rows.map((row, rowIdx) => {
                const options = selectableBatchesForRow(ln, row.uid, row.batchId);
                const selected = row.batchId ? batches.find((b) => b.id === row.batchId) : undefined;
                const available = selected != null ? Number(selected.balance_qty ?? 0) : null;
                const isLastRow = rowIdx === rows.length - 1;

                return (
                  <tr
                    key={row.uid}
                    className={`border-b border-border/50 hover:bg-muted/20 ${overIndent && lineSum > 0 ? "bg-destructive/5" : ""}`}
                  >
                    <td className="px-2 py-1.5 align-middle font-mono text-xs whitespace-nowrap">
                      {ln.item_code || "—"}
                    </td>
                    <td className="px-2 py-1.5 align-middle">
                      <span className="line-clamp-2 text-sm leading-tight">{ln.item_name}</span>
                    </td>
                    <td className="px-2 py-1.5 align-middle">
                      <Select
                        value={row.batchId || BATCH_NONE}
                        onValueChange={(v) => {
                          const nextId = v === BATCH_NONE ? "" : v;
                          updateAllocation(ln.requisitiondtl_pk_no, row.uid, { batchId: nextId });
                        }}
                        disabled={issueSaved}
                      >
                        <SelectTrigger className="os-input font-mono text-xs h-9 w-full">
                          <SelectValue placeholder="Select batch" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={BATCH_NONE}>Select batch…</SelectItem>
                          {options.map((b) => (
                            <SelectItem key={b.id} value={b.id}>
                              {batchLabel(b)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-2 py-1.5 align-middle text-right tabular-nums text-muted-foreground">
                      {row.batchId && available != null ? available.toFixed(1) : "—"}
                    </td>
                    <td className="px-2 py-1.5 align-middle text-right tabular-nums font-medium">
                      {indent.toFixed(1)}
                    </td>
                    <td className="px-2 py-1.5 align-middle">
                      <Input
                        className="os-input h-9 text-right tabular-nums text-sm"
                        inputMode="decimal"
                        placeholder={isLastRow && remainingIndent > 0 ? String(remainingIndent.toFixed(1)) : "0"}
                        value={row.qty}
                        onChange={(e) => updateAllocation(ln.requisitiondtl_pk_no, row.uid, { qty: e.target.value })}
                        disabled={issueSaved || !row.batchId}
                      />
                    </td>
                    <td className="px-2 py-1.5 align-middle">
                      <div className="flex items-center justify-center gap-0.5">
                        {rowIdx === 0 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-[10px]"
                            title="Fill by expiry (FIFO)"
                            disabled={issueSaved || batches.length === 0}
                            onClick={() => fifoFillLine(ln)}
                          >
                            FIFO
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-8 w-8 shrink-0"
                          title={
                            !canAddBatchRow
                              ? "All batches already used"
                              : `Add batch row (remaining indent ${remainingIndent.toFixed(1)})`
                          }
                          disabled={issueSaved || !canAddBatchRow || !isLastRow}
                          onClick={() => addAllocationRow(ln.requisitiondtl_pk_no)}
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground"
                          title="Remove batch row"
                          disabled={issueSaved || rows.length <= 1}
                          onClick={() => removeAllocationRow(ln.requisitiondtl_pk_no, row.uid)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              });
            })}
          </tbody>
        </table>
      </div>

      <div className="flex justify-end gap-2 mt-4">
        <Button variant="outline" onClick={() => navigate("/requisition-issue-list")} disabled={issueMutation.isPending}>
          Cancel
        </Button>
        <Button
          className="os-btn-primary"
          onClick={() => issueMutation.mutate()}
          disabled={issueMutation.isPending || issueSaved}
        >
          {issueMutation.isPending ? "Saving..." : issueSaved ? "Issue saved" : "Save issue"}
        </Button>
      </div>
    </MainLayout>
  );
}
