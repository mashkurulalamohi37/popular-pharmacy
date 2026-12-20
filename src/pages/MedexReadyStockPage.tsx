import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  Sparkles,
  Search,
  Package,
  CheckCircle2,
  Plus,
  Loader2,
  Building2,
  DollarSign,
  Layers,
  ArrowRight,
  Globe,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";

interface MedexItem {
  id: string;
  medex_id: string;
  brand_name: string;
  generic_name: string;
  strength: string;
  dosage_form: string;
  manufacturer: string;
  unit_price: number;
  strip_price: number;
  trade_price: number;
  pack_size?: string;
  category?: string;
  medex_url?: string;
  image_url?: string;
  item_code?: string;
  in_store: boolean;
  store_medicine_id?: string;
  current_stock: number;
}

interface Location {
  id: string;
  name: string;
}

export default function MedexReadyStockPage() {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedDosage, setSelectedDosage] = useState("ALL");
  const [page, setPage] = useState(1);
  const [limit] = useState(25);

  // Stock Modal State
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [selectedMedicine, setSelectedMedicine] = useState<MedexItem | null>(null);
  const [quantity, setQuantity] = useState("50");
  const [batchNumber, setBatchNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState("2028-12-31");
  const [sellPrice, setSellPrice] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [selectedLocation, setSelectedLocation] = useState("");

  // Live online MedEx search state
  const [liveSearchLoading, setLiveSearchLoading] = useState(false);
  const [liveSearchResults, setLiveSearchResults] = useState<MedexItem[] | null>(null);

  // Fetch store locations
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["locations-ready-stock"],
    queryFn: () => apiClient.get<Location[]>("/inventory/locations"),
  });

  // Fetch MedEx Catalog
  const {
    data: catalogResponse,
    isLoading: catalogLoading,
    refetch: refetchCatalog,
  } = useQuery<{
    success: boolean;
    data: MedexItem[];
    meta: { total: number; page: number; totalPages: number };
  }>({
    queryKey: ["medex-catalog", searchTerm, selectedDosage, page],
    queryFn: () => {
      const params = new URLSearchParams();
      if (searchTerm) params.append("search", searchTerm);
      if (selectedDosage !== "ALL") params.append("dosage_form", selectedDosage);
      params.append("page", String(page));
      params.append("limit", String(limit));
      return apiClient.get(`/inventory/medex-catalog?${params.toString()}`);
    },
  });

  const catalogItems = catalogResponse?.data || [];
  const totalItems = catalogResponse?.meta?.total || 0;
  const totalPages = catalogResponse?.meta?.totalPages || 1;

  // Mutation: Ready Stock (Add batch and stock)
  const readyStockMutation = useMutation({
    mutationFn: (payload: any) =>
      apiClient.post("/inventory/medex-catalog/ready-stock", payload),
    onSuccess: (data: any) => {
      toast.success(data?.message || "Stock successfully added to store!");
      setStockModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["medex-catalog"] });
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      queryClient.invalidateQueries({ queryKey: ["batches"] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Failed to add stock. Please try again.");
    },
  });

  // Mutation: Bulk Import Top 100
  const bulkImportMutation = useMutation({
    mutationFn: () =>
      apiClient.post("/inventory/medex-catalog/import", { select_all_top: true }),
    onSuccess: (data: any) => {
      toast.success(data?.message || "Top medicines imported to your store catalog!");
      refetchCatalog();
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Failed to bulk import medicines.");
    },
  });

  // Open modal to add stock
  const handleOpenStockModal = (item: MedexItem) => {
    setSelectedMedicine(item);
    setQuantity("50");
    setBatchNumber(`B-${Date.now().toString().slice(-6)}`);
    setExpiryDate("2028-12-31");
    setSellPrice(String(item.unit_price || "0"));
    setCostPrice(String(item.trade_price || Number(((item.unit_price || 0) * 0.892).toFixed(2))));
    if (locations.length > 0 && !selectedLocation) {
      setSelectedLocation(locations[0].id);
    }
    setStockModalOpen(true);
  };

  // Submit Stock
  const handleSaveStock = () => {
    if (!selectedMedicine) return;
    const qty = parseInt(quantity, 10);
    if (!qty || qty <= 0) {
      toast.error("Please enter a valid quantity greater than 0");
      return;
    }

    readyStockMutation.mutate({
      medex_id: selectedMedicine.medex_id,
      catalog_id: selectedMedicine.id,
      quantity: qty,
      batch_number: batchNumber,
      expiry_date: expiryDate,
      cost_price: parseFloat(costPrice) || selectedMedicine.trade_price,
      sell_price: parseFloat(sellPrice) || selectedMedicine.unit_price,
      location_id: selectedLocation || (locations[0]?.id ?? undefined),
    });
  };

  // Perform real-time live online search
  const handleLiveMedexSearch = async () => {
    if (!searchTerm || searchTerm.trim().length < 2) {
      toast.error("Please enter at least 2 characters to search online");
      return;
    }
    setLiveSearchLoading(true);
    try {
      const res = await apiClient.get<any>(
        `/inventory/medex-catalog/live-search?q=${encodeURIComponent(searchTerm.trim())}`
      );
      if (res?.data && res.data.length > 0) {
        setLiveSearchResults(res.data);
        toast.success(`Found ${res.data.length} online results!`);
      } else {
        toast.info("No matching brand found in online search.");
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Error connecting to online medicine lookup");
    } finally {
      setLiveSearchLoading(false);
    }
  };

  // Dosage filter pills
  const DOSAGE_FILTERS = [
    { label: "All Forms", value: "ALL" },
    { label: "Tablets", value: "Tab" },
    { label: "Capsules", value: "Cap" },
    { label: "Syrups", value: "Syr" },
    { label: "Injections", value: "Inj" },
    { label: "Drops", value: "Drops" },
  ];

  return (
    <MainLayout title="Quick Stock Setup" subtitle="Browse master medicines and ready store stock in seconds">
      <div className="space-y-6 pb-12">
        {/* Top Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight">National Medicine Catalog</h2>
            <p className="text-xs text-slate-500">
              Over {totalItems} verified medicines with standard retail MRP and trade prices. Click &quot;Add Stock&quot; to begin dispensing.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="text-xs h-9 font-medium border-slate-200 dark:border-slate-800"
              onClick={() => bulkImportMutation.mutate()}
              disabled={bulkImportMutation.isPending}
            >
              {bulkImportMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 mr-1.5" />
              )}
              <span>Import Top 100 Medicines</span>
            </Button>

            <Link to="/master-data/medicine-items">
              <Button size="sm" className="text-xs h-9 font-medium bg-blue-600 hover:bg-blue-700 text-white">
                <Plus className="h-3.5 w-3.5 mr-1.5" />
                <span>Manual Medicine Entry</span>
              </Button>
            </Link>
          </div>
        </div>

        {/* Filter and Search Controls */}
        <Card className="shadow-sm border-slate-200 dark:border-slate-800">
          <CardContent className="p-4 md:p-6 space-y-4">
            <div className="flex flex-col md:flex-row items-center gap-3">
              <div className="relative flex-1 w-full">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input
                  type="text"
                  placeholder="Search by brand name, generic molecule (e.g. Paracetamol), strength, or company..."
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setPage(1);
                    setLiveSearchResults(null);
                  }}
                  className="pl-10 h-11 text-base bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                />
              </div>

              <Button
                variant="outline"
                className="h-11 px-4 border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-900 dark:text-blue-300 shrink-0"
                onClick={handleLiveMedexSearch}
                disabled={liveSearchLoading}
              >
                {liveSearchLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Globe className="h-4 w-4 mr-2 text-blue-600" />
                )}
                <span>Live MedEx Search</span>
              </Button>
            </div>

            {/* Dosage Filter Buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-xs font-medium text-slate-500 mr-1">Filter by Form:</span>
              {DOSAGE_FILTERS.map((f) => (
                <button
                  key={f.value}
                  onClick={() => {
                    setSelectedDosage(f.value);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    selectedDosage === f.value
                      ? "bg-blue-600 text-white shadow-sm"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Live Search Notice if present */}
        {liveSearchResults && (
          <Card className="border-blue-200 bg-blue-50/50 dark:bg-blue-950/20">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base text-blue-900 dark:text-blue-100 flex items-center gap-2">
                  <Globe className="h-4 w-4 text-blue-600" />
                  Live MedEx Online Results for &quot;{searchTerm}&quot; ({liveSearchResults.length} found)
                </CardTitle>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs h-7"
                  onClick={() => setLiveSearchResults(null)}
                >
                  Clear Live Results
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {liveSearchResults.map((med) => (
                  <div
                    key={med.medex_id || med.brand_name}
                    className="p-3 rounded-lg border border-blue-100 dark:border-blue-900 bg-white dark:bg-slate-900 flex items-center justify-between shadow-sm"
                  >
                    <div>
                      <div className="font-bold text-sm text-slate-900 dark:text-slate-100">{med.brand_name}</div>
                      <div className="text-xs text-slate-500">{med.generic_name} • {med.dosage_form}</div>
                      <div className="text-xs font-semibold text-emerald-600 mt-1">MRP: ৳{med.unit_price}</div>
                    </div>
                    <Button
                      size="sm"
                      className="bg-blue-600 hover:bg-blue-700 text-xs h-8"
                      onClick={() => handleOpenStockModal(med)}
                    >
                      <Plus className="h-3 w-3 mr-1" />
                      Add
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Catalog Table */}
        <Card className="shadow-sm border-slate-200 dark:border-slate-800">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-lg font-bold">National Medicine Catalog</CardTitle>
              <CardDescription>
                Showing {catalogItems.length} of {totalItems} verified medicines
              </CardDescription>
            </div>
            <div className="text-xs text-slate-500">
              Page {page} of {totalPages}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {catalogLoading ? (
              <div className="flex flex-col items-center justify-center p-12 space-y-3">
                <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
                <p className="text-sm text-slate-500">Loading medicine catalog...</p>
              </div>
            ) : catalogItems.length === 0 ? (
              <div className="text-center p-12 space-y-3">
                <AlertCircle className="h-10 w-10 text-amber-500 mx-auto" />
                <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200">No medicines found</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Try adjusting your search query or click &quot;Live MedEx Search&quot; to look up additional medicines directly from MedEx.
                </p>
                <Button variant="outline" size="sm" onClick={handleLiveMedexSearch}>
                  Search Live on MedEx
                </Button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-slate-50 dark:bg-slate-900/50">
                    <TableRow>
                      <TableHead className="font-semibold text-xs">Medicine / Brand</TableHead>
                      <TableHead className="font-semibold text-xs">Generic Molecule</TableHead>
                      <TableHead className="font-semibold text-xs">Form / Strength</TableHead>
                      <TableHead className="font-semibold text-xs">Manufacturer</TableHead>
                      <TableHead className="font-semibold text-xs text-right">Trade Price (Cost)</TableHead>
                      <TableHead className="font-semibold text-xs text-right">MRP (Retail)</TableHead>
                      <TableHead className="font-semibold text-xs text-center">Status</TableHead>
                      <TableHead className="font-semibold text-xs text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {catalogItems.map((item) => (
                      <TableRow key={item.id || item.medex_id} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/50">
                        <TableCell className="font-semibold text-sm">
                          <div className="flex items-center gap-2">
                            <div className="h-8 w-8 rounded-lg bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center shrink-0 border border-blue-100 dark:border-blue-900">
                              <Package className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                            </div>
                            <div>
                              <div className="font-semibold text-slate-900 dark:text-slate-100">{item.brand_name}</div>
                              {item.item_code && (
                                <div className="text-[11px] font-mono text-slate-400">{item.item_code}</div>
                              )}
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="text-xs text-slate-600 dark:text-slate-300">
                          {item.generic_name}
                        </TableCell>

                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <Badge variant="outline" className="text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-none px-2 py-0.5">
                              {item.dosage_form || "Tab"}
                            </Badge>
                            {item.strength && (
                              <span className="text-xs text-slate-500 font-medium">{item.strength}</span>
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="text-xs text-slate-600 dark:text-slate-400 font-medium">
                          {item.manufacturer || "Pharmaceuticals Ltd."}
                        </TableCell>

                        <TableCell className="text-right text-xs font-medium text-slate-600 dark:text-slate-400">
                          ৳{Number(item.trade_price || (item.unit_price * 0.892)).toFixed(2)}
                        </TableCell>

                        <TableCell className="text-right text-sm font-bold text-emerald-600 dark:text-emerald-400">
                          ৳{Number(item.unit_price || 0).toFixed(2)}
                        </TableCell>

                        <TableCell className="text-center">
                          {item.in_store ? (
                            item.current_stock > 0 ? (
                              <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 text-[11px] px-2 py-0.5">
                                In Stock ({item.current_stock})
                              </Badge>
                            ) : (
                              <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 text-[11px] px-2 py-0.5">
                                In Catalog (0 Stock)
                              </Badge>
                            )
                          ) : (
                            <Badge variant="outline" className="text-slate-400 border-slate-200 text-[11px] px-2 py-0.5">
                              Ready to Stock
                            </Badge>
                          )}
                        </TableCell>

                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            className="bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs h-8 px-3 shadow-sm flex items-center gap-1.5 ml-auto"
                            onClick={() => handleOpenStockModal(item)}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Add Stock</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-800">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="text-xs"
                >
                  Previous
                </Button>
                <span className="text-xs text-slate-500">
                  Page {page} of {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="text-xs"
                >
                  Next
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Quick Add Stock Modal */}
      <Dialog open={stockModalOpen} onOpenChange={setStockModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Sparkles className="h-5 w-5 text-blue-600" />
              <span>Ready Stock in 1 Click</span>
            </DialogTitle>
            <DialogDescription>
              Add initial inventory batches directly for <strong>{selectedMedicine?.brand_name}</strong>.
            </DialogDescription>
          </DialogHeader>

          {selectedMedicine && (
            <div className="space-y-4 py-2">
              <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50 space-y-1">
                <div className="font-semibold text-sm text-blue-900 dark:text-blue-100">{selectedMedicine.brand_name}</div>
                <div className="text-xs text-blue-700 dark:text-blue-300">
                  {selectedMedicine.generic_name} • {selectedMedicine.dosage_form} • {selectedMedicine.manufacturer}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="stock-qty" className="text-xs font-semibold">Quantity (Pcs)</Label>
                  <Input
                    id="stock-qty"
                    type="number"
                    min="1"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="h-10 text-sm font-semibold"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="stock-batch" className="text-xs font-semibold">Batch Number</Label>
                  <Input
                    id="stock-batch"
                    value={batchNumber}
                    onChange={(e) => setBatchNumber(e.target.value)}
                    className="h-10 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="stock-exp" className="text-xs font-semibold">Expiry Date</Label>
                  <Input
                    id="stock-exp"
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="h-10 text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="stock-loc" className="text-xs font-semibold">Store / Rack</Label>
                  <Select value={selectedLocation} onValueChange={setSelectedLocation}>
                    <SelectTrigger className="h-10 text-sm">
                      <SelectValue placeholder="Select Store" />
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
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <Label htmlFor="stock-cost" className="text-xs font-semibold">Trade Price (Cost ৳)</Label>
                  <Input
                    id="stock-cost"
                    type="number"
                    step="0.01"
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    className="h-10 text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="stock-mrp" className="text-xs font-semibold">Selling MRP (৳)</Label>
                  <Input
                    id="stock-mrp"
                    type="number"
                    step="0.01"
                    value={sellPrice}
                    onChange={(e) => setSellPrice(e.target.value)}
                    className="h-10 text-sm font-semibold text-emerald-600"
                  />
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setStockModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              className="bg-blue-600 hover:bg-blue-700 text-white font-semibold"
              onClick={handleSaveStock}
              disabled={readyStockMutation.isPending}
            >
              {readyStockMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
              ) : (
                <CheckCircle2 className="h-4 w-4 mr-1.5" />
              )}
              <span>Confirm & Ready Stock</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
