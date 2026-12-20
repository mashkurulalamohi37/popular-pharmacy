import { useMemo, useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TablePaginationBar } from "@/components/ui/table-pagination-bar";
import { useListPagination } from "@/hooks/useListPagination";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Search, RefreshCw, Printer, FileText, Download } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";

interface Location {
  id: string;
  name: string;
}

interface StockItem {
  sl: number;
  itemCode: string;
  dosageForm: string; // Renamed from packType
  itemName: string;
  au: string;
  itemCategory: string;
  stockQty: number;
  reorderLevel?: number;
}

export default function ItemStockReport() {
  const [departmentId, setDepartmentId] = useState("");
  const [itemCode, setItemCode] = useState("");
  const [itemName, setItemName] = useState("");
  const [itemCategory, setItemCategory] = useState("");
  const [dosageForm, setDosageForm] = useState("");
  const [tableSearch, setTableSearch] = useState("");

  const { data: locations = [], isLoading: loadingLocations, error: locationsError } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.get<Location[]>("/inventory/locations"),
  });

  const { data: stockData = [], isLoading, refetch, error } = useQuery<StockItem[]>({
    queryKey: ["item-stock", departmentId, itemCode, itemName, itemCategory, dosageForm],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (departmentId) params.append("location_id", departmentId);
      if (itemCode && itemCode.length >= 3) params.append("item_code", itemCode);
      if (itemName && itemName.length >= 3) params.append("item_name", itemName);
      if (itemCategory && itemCategory !== "all") params.append("category", itemCategory);
      if (dosageForm && dosageForm !== "all") params.append("dosage_form", dosageForm);
      
      const url = `/inventory/stock-report${params.toString() ? `?${params.toString()}` : ''}`;
      console.log('Fetching stock report from:', url);
      try {
        const result = await apiClient.get<StockItem[]>(url);
        console.log('Stock report result:', result, 'Count:', result?.length || 0);
        return result || [];
      } catch (err: any) {
        console.error('Stock report API error:', err);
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
      console.error('Stock report error:', error);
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
        item.itemCode.toLowerCase().includes(term) ||
        item.itemName.toLowerCase().includes(term) ||
        item.itemCategory.toLowerCase().includes(term)
    );
  }, [stockData, tableSearch]);

  const {
    currentPage,
    setCurrentPage,
    itemsPerPage,
    totalPages,
    pageItems: paginatedData,
    totalCount: filteredCount,
    showingFrom,
    showingTo,
  } = useListPagination(filteredData, 10, [
    tableSearch,
    departmentId,
    itemCode,
    itemName,
    itemCategory,
    dosageForm,
    stockData.length,
  ]);

  const categories = useMemo(() => {
    const cats = new Set<string>();
    stockData.forEach((item) => {
      if (item.itemCategory) cats.add(item.itemCategory);
    });
    return Array.from(cats).sort();
  }, [stockData]);

  const handleSearch = () => {
    refetch();
  };

  const handleClear = () => {
    setItemCode("");
    setItemName("");
    setItemCategory("");
    setDosageForm("");
    if (locations.length > 0) {
      setDepartmentId(locations[0].id);
    }
    setTableSearch("");
    setCurrentPage(1);
  };

  const handlePrint = () => {
    const params = buildReportQueryParams();
    window.open(`/item-stock-report/print?${params.toString()}`, "_blank");
  };

  const handleReorderLevelReport = () => {
    if (!departmentId) {
      toast.error("Please select a department first.");
      return;
    }
    const params = buildReportQueryParams();
    params.set("reorder_only", "1");
    window.open(`/item-stock-report/print?${params.toString()}`, "_blank");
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
    const headers = [
      "SL",
      "Item Code",
      "Dosage Form",
      "Item Name",
      "A/U",
      "Item Category",
      "Stock Qty",
      "Reorder Level",
    ];
    const lines = [
      headers.map(csvEscape).join(","),
      ...filteredData.map((item, i) =>
        [
          i + 1,
          item.itemCode,
          item.dosageForm,
          item.itemName,
          item.au,
          item.itemCategory,
          Number(item.stockQty ?? 0).toFixed(1),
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
    a.download = `item-stock-report-${departmentId.slice(0, 8)}.csv`;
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
    return params;
  }

  return (
    <MainLayout title="Hospital Stock Work List" subtitle="View and manage stock items">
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
          <div className="grid gap-4 md:grid-cols-5 items-end">
            <div className="space-y-1">
              <Label className="os-label">Department</Label>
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
              <Label className="os-label">Item Category</Label>
              <Select value={itemCategory || "all"} onValueChange={(v) => setItemCategory(v === "all" ? "" : v)}>
                <SelectTrigger className="os-input">
                  <SelectValue placeholder="Select category" />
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
            <h3 className="text-sm font-semibold text-foreground">Stock Items</h3>
            <div className="flex items-center gap-2">
              <Input
                className="os-input w-64"
                placeholder="Search records..."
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
                  <TableHead className="w-12">SL</TableHead>
                  <TableHead>Item Code</TableHead>
                  <TableHead>Dosage Form</TableHead>
                  <TableHead>Item Name</TableHead>
                  <TableHead>A/U</TableHead>
                  <TableHead>Item Category</TableHead>
                  <TableHead>Stock Qty</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!departmentId ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-4 text-muted-foreground">
                      Please select a department to view stock report.
                    </TableCell>
                  </TableRow>
                ) : isLoading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-4">
                      Loading...
                    </TableCell>
                  </TableRow>
                ) : error ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-4 text-red-600">
                      Error loading data: {error instanceof Error ? error.message : 'Unknown error'}
                    </TableCell>
                  </TableRow>
                ) : filteredCount === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-4 text-muted-foreground">
                      {isLoading ? 'Loading...' : stockData.length === 0 ? (
                        <>
                          No items found. 
                          {error ? (
                            <div className="mt-2 text-red-600 text-xs">
                              Error: {error instanceof Error ? error.message : 'Unknown error'}
                            </div>
                          ) : (
                            <div className="mt-2 text-xs">
                              Try clicking Search button or check if there are medicines with stock in the selected department.
                              <br />
                              <span className="text-xs text-muted-foreground mt-1 block">
                                Debug: Total items loaded = {stockData.length}, Department = {departmentId || 'None'}
                              </span>
                            </div>
                          )}
                        </>
                      ) : 'Try adjusting your search filters.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedData.map((item, idx) => (
                    <TableRow key={item.itemCode || idx} className="os-table-row">
                      <TableCell>{(currentPage - 1) * itemsPerPage + idx + 1}</TableCell>
                      <TableCell>{item.itemCode}</TableCell>
                      <TableCell>{item.dosageForm}</TableCell>
                      <TableCell>{item.itemName}</TableCell>
                      <TableCell>{item.au}</TableCell>
                      <TableCell>{item.itemCategory}</TableCell>
                      <TableCell>{item.stockQty}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          <TablePaginationBar
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            showingFrom={showingFrom}
            showingTo={showingTo}
            totalCount={filteredCount}
          />
        </div>
      </div>
    </MainLayout>
  );
}

