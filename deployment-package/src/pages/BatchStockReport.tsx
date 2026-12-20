import { Fragment, useMemo, useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TablePaginationBar } from "@/components/ui/table-pagination-bar";
import { useListPagination } from "@/hooks/useListPagination";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Search, RefreshCw, Printer, FileText, Download, ChevronRight, ChevronDown } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface Location {
  id: string;
  name: string;
}

interface BatchStockItem {
  sl: number;
  batch: string;
  /** Original batch number from DB (may differ from normalized `batch`) */
  rawBatch?: string;
  itemCode: string;
  dosageForm: string; // Renamed from packType
  itemName: string;
  au: string;
  expiryDate: string;
  itemCategory: string;
  balanceQty: number;
  batchId: string;
  medicineId: string;
  reorderLevel?: number;
}

interface MedicineBatchGroup {
  medicineId: string;
  itemCode: string;
  dosageForm: string;
  itemName: string;
  au: string;
  itemCategory: string;
  batches: BatchStockItem[];
  totalQty: number;
}

export default function BatchStockReport() {
  const [departmentId, setDepartmentId] = useState("");
  const [itemCode, setItemCode] = useState("");
  const [itemName, setItemName] = useState("");
  const [itemCategory, setItemCategory] = useState("");
  const [dosageForm, setDosageForm] = useState("");
  const [expFrom, setExpFrom] = useState("");
  const [expTo, setExpTo] = useState("");
  const [tableSearch, setTableSearch] = useState("");
  const [selectedBatches, setSelectedBatches] = useState<Set<string>>(new Set());
  const [expandedMedicines, setExpandedMedicines] = useState<Set<string>>(new Set());

  const { data: locations = [], isLoading: loadingLocations, error: locationsError } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.get<Location[]>("/inventory/locations"),
  });

  const { data: stockData = [], isLoading, refetch, error } = useQuery<BatchStockItem[]>({
    queryKey: ["batch-stock", departmentId, itemCode, itemName, itemCategory, dosageForm, expFrom, expTo],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (departmentId) params.append("location_id", departmentId);
      if (itemCode && itemCode.length >= 3) params.append("item_code", itemCode);
      if (itemName && itemName.length >= 3) params.append("item_name", itemName);
      if (itemCategory && itemCategory !== "all") params.append("category", itemCategory);
      if (dosageForm && dosageForm !== "all") params.append("dosage_form", dosageForm);
      if (expFrom) params.append("exp_from", expFrom);
      if (expTo) params.append("exp_to", expTo);
      
      const url = `/inventory/batch-stock-report${params.toString() ? `?${params.toString()}` : ''}`;
      console.log('Fetching batch stock report from:', url);
      try {
        const result = await apiClient.get<BatchStockItem[]>(url);
        console.log('Batch stock report result:', result, 'Count:', result?.length || 0);
        return result || [];
      } catch (err: any) {
        console.error('Batch stock report API error:', err);
        throw err;
      }
    },
    enabled: true, // Always enabled, but will filter by department if provided
    retry: 1,
    refetchOnWindowFocus: false,
    staleTime: 0, // Always consider data stale to ensure fresh fetch
  });

  useEffect(() => {
    if (error) {
      console.error('Batch stock report error:', error);
    }
  }, [error]);

  // Auto-select first location and trigger initial load
  useEffect(() => {
    if (!departmentId && locations.length > 0) {
      const firstLocationId = locations[0].id;
      setDepartmentId(firstLocationId);
      // Immediately trigger query after setting department
      setTimeout(() => {
        refetch();
      }, 300);
    }
  }, [departmentId, locations, refetch]);

  // Auto-refetch when department changes or when component mounts with department
  useEffect(() => {
    if (departmentId) {
      // Small delay to ensure state is set
      const timer = setTimeout(() => {
        refetch();
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [departmentId, refetch]);

  // Filter table data by search
  const filteredData = useMemo(() => {
    if (!tableSearch.trim()) return stockData;
    const term = tableSearch.toLowerCase();
    return stockData.filter(
      (item) =>
        item.batch.toLowerCase().includes(term) ||
        (item.rawBatch && item.rawBatch.toLowerCase().includes(term)) ||
        item.itemCode.toLowerCase().includes(term) ||
        item.itemName.toLowerCase().includes(term) ||
        item.itemCategory.toLowerCase().includes(term)
    );
  }, [stockData, tableSearch]);

  /** One row per medicine; batches nested under expand. */
  const medicineGroups = useMemo((): MedicineBatchGroup[] => {
    const map = new Map<string, BatchStockItem[]>();
    for (const row of filteredData) {
      const id = row.medicineId;
      if (!map.has(id)) map.set(id, []);
      map.get(id)!.push(row);
    }
    return Array.from(map.entries())
      .map(([, batches]) => {
        const first = batches[0];
        const totalQty = batches.reduce((s, b) => s + Number(b.balanceQty || 0), 0);
        return {
          medicineId: first.medicineId,
          itemCode: first.itemCode,
          dosageForm: first.dosageForm,
          itemName: first.itemName,
          au: first.au,
          itemCategory: first.itemCategory,
          batches,
          totalQty,
        };
      })
      .sort((a, b) => a.itemName.localeCompare(b.itemName));
  }, [filteredData]);

  const {
    currentPage,
    setCurrentPage,
    itemsPerPage,
    totalPages,
    pageItems: paginatedGroups,
    totalCount: medicineGroupCount,
    showingFrom,
    showingTo,
  } = useListPagination(medicineGroups, 10, [
    filteredData.length,
    departmentId,
    tableSearch,
    itemCode,
    itemName,
    itemCategory,
    dosageForm,
    expFrom,
    expTo,
    stockData.length,
  ]);

  const categories = useMemo(() => {
    const cats = new Set<string>();
    stockData.forEach((item) => {
      if (item.itemCategory) cats.add(item.itemCategory);
    });
    return Array.from(cats).sort();
  }, [stockData]);

  const flatPaginatedBatches = useMemo(
    () => paginatedGroups.flatMap((g) => g.batches),
    [paginatedGroups]
  );
  const allSelected =
    flatPaginatedBatches.length > 0 && flatPaginatedBatches.every((b) => selectedBatches.has(b.batchId));
  const someSelected = flatPaginatedBatches.some((b) => selectedBatches.has(b.batchId));

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      const allBatchIds = new Set(paginatedGroups.flatMap((g) => g.batches.map((b) => b.batchId)));
      setSelectedBatches(allBatchIds);
    } else {
      setSelectedBatches(new Set());
    }
  };

  const handleSearch = () => {
    refetch();
  };

  const handleClear = () => {
    setItemCode("");
    setItemName("");
    setItemCategory("");
    setDosageForm("");
    setExpFrom("");
    setExpTo("");
    if (locations.length > 0) {
      setDepartmentId(locations[0].id);
    }
    setTableSearch("");
    setSelectedBatches(new Set());
    setExpandedMedicines(new Set());
    setCurrentPage(1);
  };

  const handlePrint = () => {
    const params = buildReportQueryParams();
    window.open(`/batch-stock-report/print?${params.toString()}`, "_blank");
  };

  const handleReorderLevelReport = () => {
    if (!departmentId) {
      toast.error("Please select a department first.");
      return;
    }
    const params = buildReportQueryParams();
    params.set("reorder_only", "1");
    window.open(`/batch-stock-report/print?${params.toString()}`, "_blank");
  };

  function csvEscape(value: string | number | null | undefined): string {
    const s = value == null ? "" : String(value);
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  const handleDownloadCsv = () => {
    if (!departmentId) {
      toast.error("Please select a department first.");
      return;
    }
    if (filteredData.length === 0) {
      toast.error("No rows to download. Try Search or adjust filters.");
      return;
    }
    const sorted = [...filteredData].sort((a, b) => {
      const n = a.itemName.localeCompare(b.itemName);
      if (n !== 0) return n;
      return String(a.batch).localeCompare(String(b.batch));
    });
    const headers = [
      "SL",
      "Batch",
      "Item Code",
      "Dosage Form",
      "Item Name",
      "A/U",
      "Expiry",
      "Item Category",
      "Balance Qty",
      "Reorder Level",
    ];
    const lines = [
      headers.map(csvEscape).join(","),
      ...sorted.map((item, i) =>
        [
          i + 1,
          item.batch,
          item.itemCode,
          item.dosageForm,
          item.itemName,
          item.au,
          item.expiryDate ? format(new Date(item.expiryDate), "yyyy-MM-dd") : "",
          item.itemCategory,
          Number(item.balanceQty ?? 0).toFixed(1),
          item.reorderLevel != null ? Number(item.reorderLevel).toFixed(1) : "",
        ]
          .map(csvEscape)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `batch-stock-report-${departmentId.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Download started.");
  };

  function buildReportQueryParams(): URLSearchParams {
    const params = new URLSearchParams();
    if (departmentId) params.append("location_id", departmentId);
    if (itemCode && itemCode.length >= 3) params.append("item_code", itemCode);
    if (itemName && itemName.length >= 3) params.append("item_name", itemName);
    if (itemCategory) params.append("category", itemCategory);
    if (dosageForm) params.append("dosage_form", dosageForm);
    if (expFrom) params.append("exp_from", expFrom);
    if (expTo) params.append("exp_to", expTo);
    return params;
  }

  const handleSelectBatch = (batchId: string, checked: boolean) => {
    const newSelected = new Set(selectedBatches);
    if (checked) {
      newSelected.add(batchId);
    } else {
      newSelected.delete(batchId);
    }
    setSelectedBatches(newSelected);
  };

  const toggleMedicineExpand = (medicineId: string) => {
    setExpandedMedicines((prev) => {
      const next = new Set(prev);
      if (next.has(medicineId)) next.delete(medicineId);
      else next.add(medicineId);
      return next;
    });
  };

  const toggleGroupBatches = (group: MedicineBatchGroup, checked: boolean) => {
    setSelectedBatches((prev) => {
      const next = new Set(prev);
      for (const b of group.batches) {
        if (checked) next.add(b.batchId);
        else next.delete(b.batchId);
      }
      return next;
    });
  };

  const groupBatchSelectionState = (group: MedicineBatchGroup) => {
    const n = group.batches.length;
    const sel = group.batches.filter((b) => selectedBatches.has(b.batchId)).length;
    if (sel === 0) return { checked: false as const, indeterminate: false };
    if (sel === n) return { checked: true as const, indeterminate: false };
    return { checked: false as const, indeterminate: true };
  };

  return (
    <MainLayout title="Batch Wise Stock Work List" subtitle="View and manage batch stock items">
      <div className="grid gap-6">
        {/* Filter Section */}
        <div className="os-panel p-4">
          {locationsError && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
              Error loading locations: {locationsError instanceof Error ? locationsError.message : 'Unknown error'}
            </div>
          )}
          {!loadingLocations && locations.length === 0 && !locationsError && (
            <div className="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded text-yellow-700 text-sm">
              No locations found. Please add locations first.
            </div>
          )}
          <div className="grid gap-4 md:grid-cols-7 items-end">
            <div className="space-y-1">
              <Label className="os-label">Department*</Label>
              <Select
                value={departmentId}
                onValueChange={(value) => {
                  setDepartmentId(value);
                  // Trigger search immediately when department changes
                  setTimeout(() => refetch(), 100);
                }}
                disabled={loadingLocations || locations.length === 0}
              >
                <SelectTrigger className="os-input">
                  <SelectValue placeholder={loadingLocations ? "Loading..." : "Select department"} />
                </SelectTrigger>
                <SelectContent>
                  {locations.map((loc) => (
                    <SelectItem key={loc.id} value={loc.id}>
                      {loc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="os-label">Item Category</Label>
              <Select value={itemCategory || "all"} onValueChange={(v) => setItemCategory(v === "all" ? "" : v)}>
                <SelectTrigger className="os-input">
                  <SelectValue placeholder="Select Item Category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="os-label">Item Name</Label>
              <Input
                className="os-input"
                placeholder="Min. 3 letters"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                minLength={3}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Item Code</Label>
              <Input
                className="os-input"
                placeholder="Min. 3 letters"
                value={itemCode}
                onChange={(e) => setItemCode(e.target.value)}
                minLength={3}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Dosage Form</Label>
              <Select value={dosageForm || "all"} onValueChange={(v) => setDosageForm(v === "all" ? "" : v)}>
                <SelectTrigger className="os-input">
                  <SelectValue placeholder="Select Dosage Form" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="Tab">Tab</SelectItem>
                  <SelectItem value="Capsule">Capsule</SelectItem>
                  <SelectItem value="Syrup">Syrup</SelectItem>
                  <SelectItem value="Injection">Injection</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="os-label">Exp. From</Label>
              <Input
                type="date"
                className="os-input"
                value={expFrom}
                onChange={(e) => setExpFrom(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Exp. To</Label>
              <Input
                type="date"
                className="os-input"
                value={expTo}
                onChange={(e) => setExpTo(e.target.value)}
              />
            </div>
          </div>
          <div className="flex gap-2 mt-4">
            <Button className="os-btn-primary" onClick={handleSearch} disabled={isLoading}>
              <Search className="h-4 w-4 mr-2" />
              {isLoading ? 'Loading...' : 'Search'}
            </Button>
            <Button className="os-btn-secondary" onClick={handleClear} disabled={isLoading}>
              <RefreshCw className="h-4 w-4 mr-2" />
              Clear
            </Button>
            <Button className="os-btn-secondary" onClick={handlePrint} disabled={isLoading}>
              <Printer className="h-4 w-4 mr-2" />
              Print
            </Button>
            <Button
              className="os-btn-secondary"
              onClick={handleReorderLevelReport}
              disabled={isLoading || !departmentId}
            >
              <FileText className="h-4 w-4 mr-2" />
              Re-Order Level Report
            </Button>
            <Button
              className="os-btn-secondary"
              onClick={handleDownloadCsv}
              disabled={isLoading || !departmentId || filteredData.length === 0}
            >
              <Download className="h-4 w-4 mr-2" />
              Download
            </Button>
          </div>
        </div>

        {/* Table Section */}
        <div className="os-panel p-0">
          <div className="p-4 flex justify-between items-center border-b">
            <h3 className="text-sm font-semibold text-foreground">Batch Stock Items</h3>
            <div className="flex items-center gap-2">
              <Input
                className="os-input w-64"
                placeholder="Item batch/code/name"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
              />
              <Button variant="ghost" size="icon" className="h-10 w-10">
                <Search className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="os-table-head">
                  <TableHead className="w-12">
                    <Checkbox
                      checked={allSelected ? true : someSelected ? "indeterminate" : false}
                      onCheckedChange={(v) => handleSelectAll(v === true)}
                      aria-label="Select all batches on this page"
                    />
                  </TableHead>
                  <TableHead className="w-12">SL</TableHead>
                  <TableHead className="w-10 px-1" aria-label="Expand batches" />
                  <TableHead>Batch</TableHead>
                  <TableHead>Item Code</TableHead>
                  <TableHead>Dosage Form</TableHead>
                  <TableHead>Item Name</TableHead>
                  <TableHead>A/U</TableHead>
                  <TableHead>Expiry Date</TableHead>
                  <TableHead>Item Category</TableHead>
                  <TableHead>Balance Qty</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!departmentId ? (
                  <TableRow>
                    <TableCell colSpan={11} className="text-center py-4 text-muted-foreground">
                      Please select a department to view batch stock report.
                    </TableCell>
                  </TableRow>
                ) : isLoading ? (
                  <TableRow>
                    <TableCell colSpan={11} className="text-center py-4">
                      Loading...
                    </TableCell>
                  </TableRow>
                ) : error ? (
                  <TableRow>
                    <TableCell colSpan={11} className="text-center py-4 text-red-600">
                      Error loading data: {error instanceof Error ? error.message : 'Unknown error'}
                    </TableCell>
                  </TableRow>
                ) : paginatedGroups.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={11} className="text-center py-4 text-muted-foreground">
                      {isLoading ? 'Loading...' : stockData.length === 0 ? (
                        <>
                          No stock batches found for this store. Try Search or another department.
                        </>
                      ) : (
                        'No rows match the table search. Try adjusting filters or the search box.'
                      )}
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedGroups.map((group, idx) => {
                    const open = expandedMedicines.has(group.medicineId);
                    const gSel = groupBatchSelectionState(group);
                    const sl = (currentPage - 1) * itemsPerPage + idx + 1;
                    return (
                      <Fragment key={group.medicineId}>
                        <TableRow className="os-table-row bg-muted/20 font-medium">
                          <TableCell>
                            <Checkbox
                              checked={
                                gSel.indeterminate ? 'indeterminate' : gSel.checked
                              }
                              onCheckedChange={(c) => toggleGroupBatches(group, c === true)}
                              aria-label={`Select all batches for ${group.itemName}`}
                            />
                          </TableCell>
                          <TableCell className="tabular-nums">{sl}</TableCell>
                          <TableCell className="px-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 shrink-0"
                              onClick={() => toggleMedicineExpand(group.medicineId)}
                              aria-expanded={open}
                              aria-label={open ? 'Hide batches' : 'Show batches'}
                            >
                              {open ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )}
                            </Button>
                          </TableCell>
                          <TableCell>
                            <span className="text-muted-foreground font-normal">
                              {group.batches.length} batch{group.batches.length !== 1 ? 'es' : ''}{' '}
                              <span className="sr-only">— expand to view</span>
                            </span>
                          </TableCell>
                          <TableCell>{group.itemCode}</TableCell>
                          <TableCell>{group.dosageForm}</TableCell>
                          <TableCell className="max-w-[220px] truncate" title={group.itemName}>
                            {group.itemName}
                          </TableCell>
                          <TableCell>{group.au}</TableCell>
                          <TableCell className="text-muted-foreground font-normal">—</TableCell>
                          <TableCell>{group.itemCategory}</TableCell>
                          <TableCell className="tabular-nums">{group.totalQty}</TableCell>
                        </TableRow>
                        {open &&
                          group.batches.map((item) => (
                            <TableRow key={item.batchId} className={cn('os-table-row', 'bg-background')}>
                              <TableCell>
                                <Checkbox
                                  checked={selectedBatches.has(item.batchId)}
                                  onCheckedChange={(checked) =>
                                    handleSelectBatch(item.batchId, checked === true)
                                  }
                                  aria-label={`Select batch ${item.batch}`}
                                />
                              </TableCell>
                              <TableCell />
                              <TableCell />
                              <TableCell className="pl-6">
                                <span
                                  className="font-mono text-sm"
                                  title={
                                    item.rawBatch && item.rawBatch !== item.batch
                                      ? `Stored: ${item.rawBatch}`
                                      : undefined
                                  }
                                >
                                  {item.batch}
                                </span>
                              </TableCell>
                              <TableCell className="text-muted-foreground">{group.itemCode}</TableCell>
                              <TableCell className="text-muted-foreground">{group.dosageForm}</TableCell>
                              <TableCell className="max-w-[220px] truncate text-muted-foreground">
                                {group.itemName}
                              </TableCell>
                              <TableCell className="text-muted-foreground">{group.au}</TableCell>
                              <TableCell>
                                {item.expiryDate
                                  ? format(new Date(item.expiryDate), 'yyyy-MM-dd')
                                  : ''}
                              </TableCell>
                              <TableCell className="text-muted-foreground">{group.itemCategory}</TableCell>
                              <TableCell className="tabular-nums">{item.balanceQty}</TableCell>
                            </TableRow>
                          ))}
                      </Fragment>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
          {/* Pagination */}
          <TablePaginationBar
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            showingFrom={showingFrom}
            showingTo={showingTo}
            totalCount={medicineGroupCount}
            summarySuffix={`items · ${filteredData.length} batch lines`}
          />
        </div>
      </div>
    </MainLayout>
  );
}
