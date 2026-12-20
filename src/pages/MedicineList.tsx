import { Fragment, useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TablePaginationBar } from "@/components/ui/table-pagination-bar";
import { useListPagination } from "@/hooks/useListPagination";
import { Loader2, Search, Check, X, CheckCircle2, Clock, Edit } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { useActionConfirm } from "@/hooks/useActionConfirm";

interface MedicineItem {
  id: string | number;
  item_code: string | null;
  dosage_form: string | null;
  dosageForm?: string | null;
  name: string;
  uom_name: string | null;
  generic: string | null;
  manufacturer: string | null;
  manufacturer_id?: string | null;
  supplier_id?: string | null;
  rack_id?: string | null;
  demand_flag: boolean;
  expirable: boolean;
  approved: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  pharma_type?: string | null;
  strength?: string | null;
  dar?: string | null;
  rack_name?: string | null;
  rack_label?: string | null;
  min_qty?: number | null;
  max_qty?: number | null;
  vat_type?: string | null;
  vat_value?: number | null;
  discount_required?: boolean;
  medicine_description?: string | null;
  description?: string | null;
  other_attributes?: unknown;
  trade_price?: number | null;
  mrp?: number | null;
  sell_price?: number | null;
  no_of_strips?: number | null;
  free_strips?: number | null;
  formula?: string | null;
  re_order_qty?: number | null;
  is_vaccine?: boolean;
}

function formatVatDisplay(
  vat_type: string | null | undefined,
  vat_value: number | null | undefined
): string {
  if (vat_type !== "percentage" && vat_type !== "fixed") return "-";
  if (vat_value == null || Number.isNaN(Number(vat_value))) return "-";
  const n = Number(vat_value);
  if (vat_type === "percentage") return `${n}%`;
  return n.toFixed(2);
}

export default function MedicineList() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { request: requestConfirm, dialog: confirmDialog } = useActionConfirm();
  const [searchTerm, setSearchTerm] = useState("");
  const [approvalFilter, setApprovalFilter] = useState<"all" | "approved" | "pending">("all");

  // Fetch all medicines
  const { data: medicines, isLoading } = useQuery<MedicineItem[]>({
    queryKey: ["medicines-list", searchTerm, approvalFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.append("active_only", "false"); // Get all for list view
      
      if (approvalFilter === "approved") {
        params.append("approved_only", "true");
      } else if (approvalFilter === "pending") {
        params.append("approved_only", "false");
      }
      
      if (searchTerm) params.append("search", searchTerm);
      
      const queryString = params.toString();
      const data = await apiClient.get<any[]>(`/inventory/medicines?${queryString}`);

      return data.map((medicine: any) => ({
        id: medicine.id,
        item_code: medicine.item_code ?? medicine.barcode ?? null,
        dosage_form: medicine.dosage_form ?? null,
        dosageForm: medicine.dosage_form ?? null,
        name: medicine.name || "",
        uom_name: medicine.uom_name ?? medicine.unit ?? null,
        generic: medicine.generic_name ?? medicine.generic ?? null,
        manufacturer: medicine.manufacturer || null,
        manufacturer_id: medicine.manufacturer_id ?? null,
        supplier_id: medicine.supplier_id ?? null,
        rack_id: medicine.rack_id ?? null,
        demand_flag: medicine.demand_flag ?? false,
        expirable: medicine.expirable ?? false,
        approved: medicine.approved ?? false,
        is_active: medicine.is_active ?? true,
        created_at: medicine.created_at || new Date().toISOString(),
        updated_at: medicine.updated_at || new Date().toISOString(),
        pharma_type: medicine.pharma_type ?? null,
        strength: medicine.strength ?? null,
        dar: medicine.dar ?? null,
        rack_name: medicine.rack_name ?? null,
        rack_label: medicine.rack_label ?? medicine.rack_name ?? null,
        min_qty: medicine.min_qty != null ? Number(medicine.min_qty) : null,
        max_qty: medicine.max_qty != null ? Number(medicine.max_qty) : null,
        vat_type: medicine.vat_type ?? null,
        vat_value:
          medicine.vat_value != null && medicine.vat_value !== ""
            ? Number(medicine.vat_value)
            : null,
        discount_required: medicine.discount_required ?? false,
        medicine_description: medicine.medicine_description ?? null,
        description: medicine.medicine_description ?? null,
        other_attributes: medicine.other_attributes ?? null,
        trade_price: medicine.trade_price != null ? Number(medicine.trade_price) : null,
        mrp: medicine.mrp != null ? Number(medicine.mrp) : null,
        sell_price: medicine.sell_price != null ? Number(medicine.sell_price) : null,
        no_of_strips:
          medicine.no_of_strips != null ? Number(medicine.no_of_strips) : null,
        free_strips:
          medicine.free_strips != null ? Number(medicine.free_strips) : null,
        formula: medicine.formula ?? null,
        re_order_qty:
          medicine.re_order_qty != null
            ? Number(medicine.re_order_qty)
            : medicine.reorder_level != null
              ? Number(medicine.reorder_level)
              : null,
        is_vaccine: medicine.is_vaccine ?? false,
      })) as MedicineItem[];
    },
  });

  // Approve medicine mutation
  const approveMutation = useMutation({
    mutationFn: async (id: string | number) => {
      return apiClient.patch<MedicineItem>(`/inventory/medicines/${id}/approve`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["medicines-list"] });
      queryClient.invalidateQueries({ queryKey: ["medicines-all"] });
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      toast.success("Medicine approved successfully");
    },
    onError: (error: any) => {
      toast.error(`Failed to approve medicine: ${error.message || "Unknown error"}`);
    },
  });

  const handleApprove = (item: MedicineItem) => {
    requestConfirm({
      title: "Approve medicine?",
      description: `Approve "${item.name}"? It will become available throughout the application.`,
      confirmLabel: "Approve",
      variant: "success",
      onConfirm: () => approveMutation.mutate(item.id),
    });
  };

  const handleEdit = (item: MedicineItem) => {
    // Navigate to Medicine Item Setup with the item ID or open edit mode
    navigate("/master-data/medicine-items", { state: { editItem: item } });
    // Scroll to top after navigation
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Filter medicines by search term (client-side filtering for better UX)
  const filteredMedicines = useMemo(() => {
    if (!medicines) return [];
    if (!searchTerm) return medicines;
    
    const search = searchTerm.toLowerCase();
    return medicines.filter((medicine) =>
      medicine.name?.toLowerCase().includes(search) ||
      medicine.item_code?.toLowerCase().includes(search) ||
      medicine.generic?.toLowerCase().includes(search) ||
      medicine.dosage_form?.toLowerCase().includes(search)
    );
  }, [medicines, searchTerm]);

  const {
    currentPage,
    setCurrentPage,
    itemsPerPage,
    totalPages,
    pageItems: paginatedMedicines,
    totalCount: medicineListCount,
    showingFrom,
    showingTo,
  } = useListPagination(filteredMedicines, 10, [searchTerm, approvalFilter, medicines?.length ?? 0]);

  const approvedCount = medicines?.filter((m) => m.approved === true).length || 0;
  const pendingCount =
    medicines?.filter((m) => m.approved !== true).length || 0;
  const totalCount = medicines?.length || 0;

  return (
    <MainLayout title="Medicine List" subtitle="View all medicines (pending and approved)">
      {confirmDialog}
      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-3 mb-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Medicines</CardTitle>
            <Search className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Approved</CardTitle>
            <CheckCircle2 className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">{approvedCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-muted-foreground">{pendingCount}</div>
          </CardContent>
        </Card>
      </div>

      {/* Search and Filter */}
      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search medicines..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="flex gap-2">
              <Button
                variant={approvalFilter === "all" ? "default" : "outline"}
                size="sm"
                onClick={() => setApprovalFilter("all")}
              >
                All
              </Button>
              <Button
                variant={approvalFilter === "approved" ? "default" : "outline"}
                size="sm"
                onClick={() => setApprovalFilter("approved")}
              >
                Approved
              </Button>
              <Button
                variant={approvalFilter === "pending" ? "default" : "outline"}
                size="sm"
                onClick={() => setApprovalFilter("pending")}
              >
                Pending
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardHeader>
          <CardTitle>Medicine List</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredMedicines.length > 0 ? (
            <Fragment>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SL</TableHead>
                  <TableHead>Item Code</TableHead>
                  <TableHead>Dosage Form</TableHead>
                  <TableHead>Item Name</TableHead>
                  <TableHead>Pharma Type</TableHead>
                  <TableHead>Strength</TableHead>
                  <TableHead>Rack</TableHead>
                  <TableHead>A/U</TableHead>
                  <TableHead>Generic Name</TableHead>
                  <TableHead>Manufacturer</TableHead>
                  <TableHead>MRP</TableHead>
                  <TableHead>Sell</TableHead>
                  <TableHead>VAT</TableHead>
                  <TableHead>Vaccine</TableHead>
                  <TableHead>Demand Flag</TableHead>
                  <TableHead>Expiry Flag</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Approval</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedMedicines.map((item, index) => (
                  <TableRow key={item.id}>
                    <TableCell>{(currentPage - 1) * itemsPerPage + index + 1}</TableCell>
                    <TableCell className="font-medium">{item.item_code || "-"}</TableCell>
                    <TableCell>{item.dosageForm || item.dosage_form || "-"}</TableCell>
                    <TableCell className="font-medium">{item.name}</TableCell>
                    <TableCell>{item.pharma_type || "-"}</TableCell>
                    <TableCell>{item.strength || "-"}</TableCell>
                    <TableCell>{item.rack_label || item.rack_name || "-"}</TableCell>
                    <TableCell>{item.uom_name || "-"}</TableCell>
                    <TableCell>{item.generic || "-"}</TableCell>
                    <TableCell>{item.manufacturer || "-"}</TableCell>
                    <TableCell>
                      {item.mrp != null && item.mrp !== undefined
                        ? Number(item.mrp).toFixed(2)
                        : "-"}
                    </TableCell>
                    <TableCell>
                      {item.sell_price != null && item.sell_price !== undefined
                        ? Number(item.sell_price).toFixed(2)
                        : "-"}
                    </TableCell>
                    <TableCell>
                      {formatVatDisplay(item.vat_type, item.vat_value)}
                    </TableCell>
                    <TableCell>
                      {item.is_vaccine ? (
                        <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white">Yes</Badge>
                      ) : (
                        <span className="text-muted-foreground text-sm">No</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {item.demand_flag ? (
                        <Badge className="bg-green-500 hover:bg-green-600 text-white">
                          <Check className="h-3 w-3 mr-1" />
                          Yes
                        </Badge>
                      ) : (
                        <Badge variant="secondary">
                          <X className="h-3 w-3 mr-1" />
                          No
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {item.expirable ? (
                        <Badge className="bg-orange-500 hover:bg-orange-600 text-white">
                          <Check className="h-3 w-3 mr-1" />
                          Yes
                        </Badge>
                      ) : (
                        <Badge variant="secondary">
                          <X className="h-3 w-3 mr-1" />
                          No
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={item.is_active ? "default" : "secondary"}>
                        {item.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {item.approved ? (
                        <Badge className="bg-blue-500 hover:bg-blue-600 text-white">
                          <CheckCircle2 className="h-3 w-3 mr-1" />
                          Approved
                        </Badge>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleApprove(item)}
                          disabled={approveMutation.isPending}
                          className="text-xs"
                        >
                          {approveMutation.isPending ? (
                            <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                          ) : (
                            "Approve"
                          )}
                        </Button>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleEdit(item)}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <TablePaginationBar
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              showingFrom={showingFrom}
              showingTo={showingTo}
              totalCount={medicineListCount}
            />
            </Fragment>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              {searchTerm || approvalFilter !== "all" 
                ? "No medicines found matching your filters." 
                : "No medicines found. Add your first medicine in Medicine Item Setup."}
            </div>
          )}
        </CardContent>
      </Card>
    </MainLayout>
  );
}
