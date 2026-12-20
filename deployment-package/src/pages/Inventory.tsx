import { useState, useMemo, useEffect, Fragment } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Package, Search, Loader2, Trash2, ChevronRight, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { format, differenceInDays, parseISO, startOfDay } from "date-fns";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { TablePaginationBar } from "@/components/ui/table-pagination-bar";
import { useListPagination } from "@/hooks/useListPagination";
import {
  readSelectedLocationId,
} from "@/lib/selected-location";

interface BatchData {
  id: string;
  batch_number: string;
  expiry_date: string;
  mrp: number | null;
  quantity: number;
  medicine_id: string;
  location_id: string;
  trade_price?: number | null;
  medicines: {
    id: string;
    name: string;
    generic_name: string | null;
    barcode: string | null;
    category: string | null;
    reorder_level?: number | null;
    manufacturer?: string | null;
    approved?: boolean;
  };
}

interface BatchRow {
  id: string;
  barcode: string;
  name: string;
  generic: string;
  batchNo: string;
  expiry: string;
  expiryDays: number;
  mrp: number;
  tradePrice: number;
  stock: number;
  reorderLevel: number;
  supplier: string;
  category: string;
  medicineId: string;
  /** True for synthetic “no batch” rows from the medicine master */
  isPlaceholder: boolean;
}

interface MedicineGroup {
  medicineId: string;
  name: string;
  generic: string;
  barcode: string;
  category: string;
  supplier: string;
  reorderLevel: number;
  batches: BatchRow[];
  totalStock: number;
  realBatchCount: number;
  minMrp: number;
  maxMrp: number;
  minCost: number;
  maxCost: number;
  worstExpiryDays: number;
  expiryLabel: string;
}

function getExpiryStatus(days: number): { label: string; className: string } {
  if (days <= 0) return { label: "Expired", className: "text-destructive font-medium" };
  if (days <= 30) return { label: "Critical", className: "text-destructive font-medium" };
  if (days <= 90) return { label: "Warning", className: "text-amber-700 dark:text-amber-400 font-medium" };
  return { label: "OK", className: "text-emerald-700 dark:text-emerald-400 font-medium" };
}

function getStockStatus(stock: number, reorderLevel: number): { label: string; className: string } {
  if (stock === 0) return { label: "Out of stock", className: "bg-red-500/15 text-red-800 dark:text-red-300" };
  if (stock <= reorderLevel)
    return { label: "Low stock", className: "bg-amber-500/15 text-amber-900 dark:text-amber-200" };
  return { label: "In stock", className: "bg-emerald-500/15 text-emerald-900 dark:text-emerald-200" };
}

interface MedicineData {
  id: string;
  name: string;
  generic_name: string | null;
  barcode: string | null;
  category: string | null;
  reorder_level: number | null;
  manufacturer: string | null;
  unit: string | null;
  approved: boolean;
}

function num(v: unknown, fallback = 0): number {
  if (typeof v === "number" && !Number.isNaN(v)) return v;
  const p = parseFloat(String(v ?? ""));
  return Number.isFinite(p) ? p : fallback;
}

function int(v: unknown, fallback = 0): number {
  if (typeof v === "number" && !Number.isNaN(v)) return Math.trunc(v);
  const p = parseInt(String(v ?? ""), 10);
  return Number.isFinite(p) ? p : fallback;
}

function batchRowFromApi(batch: BatchData): BatchRow {
  const expiryDate = parseISO(batch.expiry_date);
  const today = startOfDay(new Date());
  const expiryDays = differenceInDays(startOfDay(expiryDate), today);
  const expiryFormatted = format(expiryDate, "MMM yyyy");

  return {
    id: batch.id,
    barcode: batch.medicines.barcode || "",
    name: batch.medicines.name,
    generic: batch.medicines.generic_name || "",
    batchNo: batch.batch_number,
    expiry: expiryFormatted,
    expiryDays,
    mrp: num(batch.mrp, 0),
    tradePrice: num(batch.trade_price, 0),
    stock: int(batch.quantity, 0),
    reorderLevel: int(batch.medicines.reorder_level, 50) || 50,
    supplier: batch.medicines.manufacturer || "N/A",
    category: batch.medicines.category || "MEDICINE",
    medicineId: batch.medicine_id,
    isPlaceholder: false,
  };
}

export default function Inventory() {
  const [searchQuery, setSearchQuery] = useState("");
  const [inventoryLocationId, setInventoryLocationId] = useState<string>(() => readSelectedLocationId());
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [medicineToDelete, setMedicineToDelete] = useState<{ id: string; name: string } | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const sync = () => setInventoryLocationId(readSelectedLocationId());
    window.addEventListener("mediflow:selected-location-changed", sync);
    return () => window.removeEventListener("mediflow:selected-location-changed", sync);
  }, []);

  const { data: approvedMedicines = [], isLoading: loadingMedicines, refetch: refetchMedicines } = useQuery<
    MedicineData[]
  >({
    queryKey: ["approved-medicines"],
    queryFn: async () => {
      try {
        const params = new URLSearchParams();
        params.append("approved_only", "true");
        params.append("active_only", "true");
        return await apiClient.get<MedicineData[]>(`/inventory/medicines?${params.toString()}`);
      } catch {
        return [];
      }
    },
    retry: 2,
    retryDelay: 1000,
  });

  const {
    data: batches = [],
    isLoading: loadingBatches,
    error,
    refetch: refetchBatches,
  } = useQuery<BatchData[]>({
    queryKey: ["inventory-batches", inventoryLocationId],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.append("approved_only", "true");
      if (inventoryLocationId) params.append("location_id", inventoryLocationId);
      return await apiClient.get<BatchData[]>(`/inventory/batches?${params.toString()}`);
    },
    retry: 2,
    retryDelay: 1000,
  });

  const isLoading = loadingMedicines || loadingBatches;

  const medicineGroups: MedicineGroup[] = useMemo(() => {
    const batchRows = batches.map(batchRowFromApi);
    const byMed = new Map<string, BatchRow[]>();
    for (const row of batchRows) {
      const list = byMed.get(row.medicineId) ?? [];
      list.push(row);
      byMed.set(row.medicineId, list);
    }

    const medicineIdsWithBatches = new Set(byMed.keys());

    for (const med of approvedMedicines) {
      if (medicineIdsWithBatches.has(med.id)) continue;
      const placeholder: BatchRow = {
        id: `medicine-${med.id}`,
        barcode: med.barcode || "",
        name: med.name,
        generic: med.generic_name || "",
        batchNo: "—",
        expiry: "—",
        expiryDays: 99999,
        mrp: 0,
        tradePrice: 0,
        stock: 0,
        reorderLevel: int(med.reorder_level, 50) || 50,
        supplier: med.manufacturer || "N/A",
        category: med.category || "MEDICINE",
        medicineId: med.id,
        isPlaceholder: true,
      };
      byMed.set(med.id, [placeholder]);
    }

    const groups: MedicineGroup[] = [];
    for (const [medicineId, rows] of byMed) {
      const real = rows.filter((r) => !r.isPlaceholder);
      const totalStock = rows.reduce((s, r) => s + r.stock, 0);
      const reorderLevel = rows[0]?.reorderLevel ?? 50;

      let minMrp = Infinity;
      let maxMrp = -Infinity;
      let minCost = Infinity;
      let maxCost = -Infinity;
      let worstExpiryDays = Infinity;
      for (const r of real) {
        minMrp = Math.min(minMrp, r.mrp);
        maxMrp = Math.max(maxMrp, r.mrp);
        minCost = Math.min(minCost, r.tradePrice);
        maxCost = Math.max(maxCost, r.tradePrice);
        worstExpiryDays = Math.min(worstExpiryDays, r.expiryDays);
      }
      if (!Number.isFinite(minMrp)) minMrp = 0;
      if (!Number.isFinite(maxMrp)) maxMrp = 0;
      if (!Number.isFinite(minCost)) minCost = 0;
      if (!Number.isFinite(maxCost)) maxCost = 0;
      if (!Number.isFinite(worstExpiryDays)) worstExpiryDays = 99999;

      const first = rows[0];
      let expiryLabel = "—";
      if (real.length === 1) {
        expiryLabel = real[0].expiry;
      } else if (real.length > 1) {
        const worst = real.reduce((a, b) => (a.expiryDays <= b.expiryDays ? a : b));
        expiryLabel = `${worst.expiry} (earliest)`;
      }

      groups.push({
        medicineId,
        name: first.name,
        generic: first.generic,
        barcode: first.barcode,
        category: first.category,
        supplier: first.supplier,
        reorderLevel,
        batches: rows.sort((a, b) => a.batchNo.localeCompare(b.batchNo)),
        totalStock,
        realBatchCount: real.length,
        minMrp,
        maxMrp,
        minCost,
        maxCost,
        worstExpiryDays,
        expiryLabel,
      });
    }

    return groups.sort((a, b) => a.name.localeCompare(b.name));
  }, [batches, approvedMedicines]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return medicineGroups;
    return medicineGroups.filter((g) => {
      if (
        g.name.toLowerCase().includes(q) ||
        g.barcode.toLowerCase().includes(q) ||
        g.generic.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q)
      ) {
        return true;
      }
      return g.batches.some((b) => b.batchNo.toLowerCase().includes(q));
    });
  }, [medicineGroups, searchQuery]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: paginatedGroups,
    totalCount: productListCount,
    showingFrom,
    showingTo,
  } = useListPagination(filteredGroups, 15, [
    searchQuery,
    medicineGroups.length,
    batches.length,
    inventoryLocationId,
  ]);

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => apiClient.deleteMedicine(id),
    onSuccess: async () => {
      toast.success("Medicine deleted successfully");
      setDeleteDialogOpen(false);
      setMedicineToDelete(null);
      await Promise.all([refetchMedicines(), refetchBatches()]);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to delete medicine");
    },
  });

  const handleDeleteClick = (g: MedicineGroup) => {
    if (g.totalStock > 0) {
      toast.error(
        `Cannot delete "${g.name}" — ${g.totalStock} unit(s) in stock across ${g.realBatchCount || 0} batch(es).`,
        { duration: 5000 },
      );
      return;
    }
    setMedicineToDelete({ id: g.medicineId, name: g.name });
    setDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = () => {
    if (!medicineToDelete?.id) {
      toast.error("No medicine selected");
      return;
    }
    deleteMutation.mutate(medicineToDelete.id);
  };

  const toggleExpand = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  useEffect(() => {
    if (error) {
      toast.error(
        `Failed to load inventory: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }
  }, [error]);

  const formatMoneyRange = (min: number, max: number) => {
    if (min === 0 && max === 0) return "—";
    if (Math.abs(min - max) < 0.005) return `৳${min.toFixed(2)}`;
    return `৳${min.toFixed(2)}–${max.toFixed(2)}`;
  };

  return (
    <MainLayout
      title="Inventory"
      subtitle="One row per product — expand to see batches. Stock totals match the store selected in the header."
    >
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search name, barcode, generic, category, or batch #"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {productListCount} product{productListCount !== 1 ? "s" : ""} (filtered) ·{" "}
          {batches.length} batch line{batches.length !== 1 ? "s" : ""}
        </p>
      </div>

      <div className="card-elevated overflow-hidden rounded-xl border border-border/60">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            Loading inventory…
          </div>
        ) : filteredGroups.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Package className="mb-4 h-12 w-12 text-muted-foreground/30" />
            <p className="text-muted-foreground">No products match your search</p>
          </div>
        ) : (
          <>
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="w-10" />
                <TableHead className="min-w-[10rem]">Product</TableHead>
                <TableHead className="hidden md:table-cell min-w-[7rem]">Generic</TableHead>
                <TableHead className="hidden lg:table-cell">Category</TableHead>
                <TableHead className="text-center w-[4.5rem]">Batches</TableHead>
                <TableHead className="text-right">Stock</TableHead>
                <TableHead className="text-right hidden sm:table-cell">Cost</TableHead>
                <TableHead className="text-right">Sale</TableHead>
                <TableHead className="hidden xl:table-cell min-w-[9rem]">Expiry</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-12 text-right" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedGroups.map((g) => {
                const stockSt = getStockStatus(g.totalStock, g.reorderLevel);
                const expSt = getExpiryStatus(g.realBatchCount === 0 ? 99999 : g.worstExpiryDays);
                const open = expanded[g.medicineId];
                const realBatches = g.batches.filter((b) => !b.isPlaceholder);

                return (
                  <Fragment key={g.medicineId}>
                    <TableRow className="group">
                      <TableCell className="align-middle">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 shrink-0"
                          disabled={realBatches.length === 0}
                          onClick={() => realBatches.length && toggleExpand(g.medicineId)}
                          title={realBatches.length ? "Show batches" : "No batches"}
                        >
                          {realBatches.length === 0 ? (
                            <span className="w-4" />
                          ) : open ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </Button>
                      </TableCell>
                      <TableCell className="align-top">
                        <div className="font-semibold leading-snug text-foreground">{g.name}</div>
                        {g.barcode ? (
                          <div className="text-[11px] text-muted-foreground tabular-nums">{g.barcode}</div>
                        ) : null}
                      </TableCell>
                      <TableCell className="hidden md:table-cell align-top text-sm text-muted-foreground max-w-[8rem] truncate">
                        {g.generic || "—"}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell align-top">
                        <Badge variant="outline" className="font-normal text-xs">
                          {g.category}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-center align-middle">
                        <Badge variant="secondary" className="tabular-nums">
                          {g.realBatchCount}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right align-middle font-semibold tabular-nums">
                        {g.totalStock.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right align-middle tabular-nums text-sm hidden sm:table-cell">
                        {formatMoneyRange(g.minCost, g.maxCost)}
                      </TableCell>
                      <TableCell className="text-right align-middle tabular-nums text-sm font-medium">
                        {formatMoneyRange(g.minMrp, g.maxMrp)}
                      </TableCell>
                      <TableCell className="hidden xl:table-cell align-top text-xs text-muted-foreground">
                        {g.realBatchCount === 0 ? (
                          <span>—</span>
                        ) : (
                          <>
                            <span>{g.expiryLabel}</span>
                            <div className={cn("mt-0.5", expSt.className)}>{expSt.label}</div>
                          </>
                        )}
                      </TableCell>
                      <TableCell className="align-middle">
                        <Badge variant="outline" className={cn("text-xs font-normal", stockSt.className)}>
                          {stockSt.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right align-middle">
                        <Button
                          variant="ghost"
                          size="icon"
                          className={cn(
                            "text-destructive hover:bg-destructive/10",
                            g.totalStock > 0 && "pointer-events-none opacity-40",
                          )}
                          disabled={g.totalStock > 0}
                          title={g.totalStock > 0 ? "Clear all stock before delete" : "Delete product"}
                          onClick={() => handleDeleteClick(g)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                    {open && realBatches.length > 0 && (
                      <TableRow className="bg-muted/25 hover:bg-muted/30">
                        <TableCell colSpan={11} className="p-0">
                          <div className="border-t border-border/60 px-4 py-3">
                            <p className="mb-2 text-xs font-medium text-muted-foreground">Batch breakdown</p>
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead className="h-8 text-xs">Batch</TableHead>
                                  <TableHead className="h-8 text-xs">Expiry</TableHead>
                                  <TableHead className="h-8 text-xs text-right">Cost</TableHead>
                                  <TableHead className="h-8 text-xs text-right">Sale</TableHead>
                                  <TableHead className="h-8 text-xs text-right">Qty</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {realBatches.map((b) => {
                                  const es = getExpiryStatus(b.expiryDays);
                                  return (
                                    <TableRow key={b.id}>
                                      <TableCell className="py-2 text-xs font-mono">{b.batchNo}</TableCell>
                                      <TableCell className="py-2 text-xs">
                                        {b.expiry}{" "}
                                        <span className={es.className}>({es.label})</span>
                                      </TableCell>
                                      <TableCell className="py-2 text-right text-xs tabular-nums">
                                        ৳{b.tradePrice.toFixed(2)}
                                      </TableCell>
                                      <TableCell className="py-2 text-right text-xs tabular-nums">
                                        ৳{b.mrp.toFixed(2)}
                                      </TableCell>
                                      <TableCell className="py-2 text-right text-xs tabular-nums font-medium">
                                        {b.stock}
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                              </TableBody>
                            </Table>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
          <TablePaginationBar
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            showingFrom={showingFrom}
            showingTo={showingTo}
            totalCount={productListCount}
          />
          </>
        )}
      </div>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete medicine</AlertDialogTitle>
            <AlertDialogDescription>
              Delete &quot;{medicineToDelete?.name}&quot;? This cannot be undone. The item will be removed from
              the catalog when it has no stock.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MainLayout>
  );
}
