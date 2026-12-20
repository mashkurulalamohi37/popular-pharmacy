import { Fragment, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { CheckCircle2, XCircle, Search, CheckCircle, Loader2 } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";
import { useNavigate } from "react-router-dom";
import { useActionConfirm } from "@/hooks/useActionConfirm";

interface MiscItem {
  id: string;
  item_code: string | null;
  barcode: string | null;
  name: string;
  uom_name: string | null;
  unit: string | null;
  unit_price: number | null;
  re_order_qty: number | null;
  reorder_level: number | null;
  supplier_id: string | null;
  manufacturer: string | null;
  category: string | null;
  is_active: boolean;
  approved: boolean;
  created_at: string;
  updated_at: string;
}

export default function MiscItemsList() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { request: requestConfirm, dialog: confirmDialog } = useActionConfirm();
  const [searchTerm, setSearchTerm] = useState("");
  const [approvalFilter, setApprovalFilter] = useState<"all" | "approved" | "pending">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  // Fetch all misc items (category != 'MEDICINE')
  const { data: items, isLoading } = useQuery<MiscItem[]>({
    queryKey: ["misc-items-list", searchTerm, approvalFilter, categoryFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.append("active_only", "false"); // Get all for list view
      
      if (approvalFilter === "approved") {
        params.append("approved_only", "true");
      } else if (approvalFilter === "pending") {
        params.append("approved_only", "false");
      }
      
      if (searchTerm) params.append("search", searchTerm);
      
      params.append("category_type", "misc");

      const queryString = params.toString();
      let filtered = await apiClient.get<any[]>(`/inventory/medicines?${queryString}`);

      if (categoryFilter !== "all") {
        filtered = filtered.filter((item: any) => item.category === categoryFilter);
      }

      return filtered.map((item: any) => ({
        id: item.id,
        item_code: item.barcode || null,
        barcode: item.barcode || null,
        name: item.name || "",
        uom_name: item.unit || null,
        unit: item.unit || null,
        unit_price: null, // Not in backend model
        re_order_qty: item.reorder_level || null,
        reorder_level: item.reorder_level || null,
        supplier_id: null, // Not in backend model
        manufacturer: item.manufacturer || null,
        category: item.category || "MISC",
        is_active: item.is_active ?? true,
        approved: item.approved ?? false,
        created_at: item.created_at || new Date().toISOString(),
        updated_at: item.updated_at || new Date().toISOString(),
      })) as MiscItem[];
    },
  });

  const miscList = items ?? [];
  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: pagedMiscItems,
    totalCount: miscListCount,
    showingFrom,
    showingTo,
  } = useListPagination(miscList, 10, [
    searchTerm,
    approvalFilter,
    categoryFilter,
    items?.length,
  ]);

  // Approve misc item mutation
  const approveMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiClient.patch<MiscItem>(`/inventory/medicines/${id}/approve`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["misc-items-list"] });
      queryClient.invalidateQueries({ queryKey: ["misc-items"] });
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      queryClient.invalidateQueries({ queryKey: ["approved-medicines"] });
      toast.success("Misc item approved successfully");
    },
    onError: (error: any) => {
      toast.error(`Failed to approve misc item: ${error.message || "Unknown error"}`);
    },
  });

  const handleApprove = (item: MiscItem) => {
    requestConfirm({
      title: "Approve misc item?",
      description: `Approve "${item.name}"? It will become available throughout the application.`,
      confirmLabel: "Approve",
      variant: "success",
      onConfirm: () => approveMutation.mutate(item.id),
    });
  };

  const handleEdit = (item: MiscItem) => {
    navigate(`/master-data/misc-items?edit=${item.id}`);
  };

  const approvedCount = items?.filter((m) => m.approved).length || 0;
  const pendingCount = items?.filter((m) => !m.approved).length || 0;
  const totalCount = items?.length || 0;

  const { data: miscCategoryOptions = [] } = useQuery({
    queryKey: ["misc-categories"],
    queryFn: () => apiClient.getMiscCategories(),
  });

  const categories = useMemo(
    () => [
      { value: "all", label: "All Categories" },
      ...miscCategoryOptions.map((c) => ({ value: c.id, label: c.name })),
    ],
    [miscCategoryOptions]
  );

  const getCategoryBadgeColor = (category: string | null) => {
    const cat = category || "MISC";
    const colors: Record<string, string> = {
      MISC: "bg-blue-100 text-blue-800",
      EQUIPMENT: "bg-purple-100 text-purple-800",
      DEVICE: "bg-green-100 text-green-800",
      INSTRUMENT: "bg-orange-100 text-orange-800",
      SUPPLY: "bg-pink-100 text-pink-800",
      OTHER: "bg-gray-100 text-gray-800",
    };
    return colors[cat] || colors.MISC;
  };

  return (
    <MainLayout title="Misc Items List" subtitle="View all miscellaneous items (pending and approved)">
      {confirmDialog}
      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-4 mb-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Items</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Approved</CardTitle>
            <CheckCircle2 className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{approvedCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending Approval</CardTitle>
            <XCircle className="h-4 w-4 text-orange-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">{pendingCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Items</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {items?.filter((m) => m.is_active).length || 0}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, barcode, or manufacturer..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={approvalFilter} onValueChange={(v) => setApprovalFilter(v as any)}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Filter by approval" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Items</SelectItem>
                <SelectItem value="approved">Approved Only</SelectItem>
                <SelectItem value="pending">Pending Only</SelectItem>
              </SelectContent>
            </Select>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Filter by category" />
              </SelectTrigger>
              <SelectContent>
                {categories.map((cat) => (
                  <SelectItem key={cat.value} value={cat.value}>
                    {cat.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              onClick={() => {
                setSearchTerm("");
                setApprovalFilter("all");
                setCategoryFilter("all");
              }}
            >
              Clear Filters
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Items Table */}
      <Card>
        <CardHeader>
          <CardTitle>Misc Items</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : items && items.length > 0 ? (
            <Fragment>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead>Manufacturer</TableHead>
                    <TableHead>Re-order Level</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Approval</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedMiscItems.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-mono text-sm">
                        {item.item_code || item.barcode || "-"}
                      </TableCell>
                      <TableCell className="font-medium">{item.name}</TableCell>
                      <TableCell>
                        <Badge className={getCategoryBadgeColor(item.category)}>
                          {item.category || "MISC"}
                        </Badge>
                      </TableCell>
                      <TableCell>{item.uom_name || item.unit || "-"}</TableCell>
                      <TableCell>{item.manufacturer || "-"}</TableCell>
                      <TableCell>{item.re_order_qty || item.reorder_level || "-"}</TableCell>
                      <TableCell>
                        {item.is_active ? (
                          <Badge variant="default" className="bg-green-600">
                            Active
                          </Badge>
                        ) : (
                          <Badge variant="secondary">Inactive</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {item.approved ? (
                          <Badge variant="default" className="bg-green-600">
                            <CheckCircle className="mr-1 h-3 w-3" />
                            Approved
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="border-orange-500 text-orange-600">
                            Pending
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {format(new Date(item.created_at), "MMM d, yyyy")}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          {!item.approved && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleApprove(item)}
                              disabled={approveMutation.isPending}
                              title="Approve Item"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleEdit(item)}
                            title="Edit Item"
                          >
                            Edit
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {miscListCount > 0 && (
              <TablePaginationBar
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                showingFrom={showingFrom}
                showingTo={showingTo}
                totalCount={miscListCount}
              />
            )}
            </Fragment>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              {searchTerm || approvalFilter !== "all" || categoryFilter !== "all"
                ? "No misc items found matching your filters."
                : "No misc items found. Add your first misc item in Misc Items Setup."}
            </div>
          )}
        </CardContent>
      </Card>
    </MainLayout>
  );
}
