import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { MainLayout } from "@/components/layout/MainLayout";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  Search,
  ClipboardList,
  Package,
  ArrowRightLeft,
  Undo2,
  Trash2,
  TrendingUp,
  TrendingDown,
  ShoppingCart,
  Building2,
  Calendar,
} from "lucide-react";
import { format } from "date-fns";

const movementTypeConfig: Record<string, { label: string; icon: any; color: string }> = {
  purchase_in: { label: "Purchase In", icon: TrendingUp, color: "text-emerald-600" },
  dispense_out: { label: "Dispense Out", icon: ShoppingCart, color: "text-blue-600" },
  adjustment_positive: { label: "Adjustment (+)", icon: TrendingUp, color: "text-emerald-600" },
  adjustment_negative: { label: "Adjustment (-)", icon: TrendingDown, color: "text-amber-600" },
  transfer_in: { label: "Transfer In", icon: ArrowRightLeft, color: "text-purple-600" },
  transfer_out: { label: "Transfer Out", icon: ArrowRightLeft, color: "text-purple-600" },
  return_to_supplier: { label: "Return to Supplier", icon: Undo2, color: "text-orange-600" },
  damage_wastage: { label: "Damage/Wastage", icon: Trash2, color: "text-destructive" },
  opening_stock: { label: "Opening Stock", icon: Package, color: "text-primary" },
};

export default function AuditLogs() {
  const [searchQuery, setSearchQuery] = useState("");
  const [locationFilter, setLocationFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  // Fetch locations
  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data: movements = [], isLoading } = useQuery({
    queryKey: ["audit-logs", locationFilter, typeFilter],
    queryFn: () =>
      apiClient.getStockMovements({
        location_id: locationFilter !== "all" ? locationFilter : undefined,
        movement_type: typeFilter !== "all" ? typeFilter : undefined,
        limit: 500,
      }),
  });

  const filteredMovements = useMemo(
    () =>
      movements.filter((m: any) => {
        if (!searchQuery) return true;
        const medicineName = m.batch?.medicine?.name?.toLowerCase() || "";
        const batchNumber = m.batch?.batch_number?.toLowerCase() || "";
        const refNumber = m.reference_number?.toLowerCase() || "";
        const query = searchQuery.toLowerCase();
        return (
          medicineName.includes(query) ||
          batchNumber.includes(query) ||
          refNumber.includes(query)
        );
      }),
    [movements, searchQuery]
  );

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: paginatedMovements,
    totalCount: auditListCount,
    showingFrom,
    showingTo,
  } = useListPagination(filteredMovements, 10, [
    searchQuery,
    locationFilter,
    typeFilter,
    movements.length,
  ]);

  // Summary stats
  const todayMovements = movements.filter(
    (m) => new Date(m.created_at).toDateString() === new Date().toDateString()
  );
  const totalIn = movements
    .filter((m) => ["purchase_in", "adjustment_positive", "transfer_in", "opening_stock"].includes(m.movement_type))
    .reduce((sum, m) => sum + m.quantity, 0);
  const totalOut = movements
    .filter((m) => ["dispense_out", "adjustment_negative", "transfer_out", "return_to_supplier", "damage_wastage"].includes(m.movement_type))
    .reduce((sum, m) => sum + m.quantity, 0);

  return (
    <MainLayout title="Audit Logs" subtitle="Stock movement history and audit trail">
      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4 mb-6">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary/10">
                <ClipboardList className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{movements.length}</p>
                <p className="text-sm text-muted-foreground">Total Records</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-blue-500/10">
                <Calendar className="h-5 w-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{todayMovements.length}</p>
                <p className="text-sm text-muted-foreground">Today</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-emerald-500/10">
                <TrendingUp className="h-5 w-5 text-emerald-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{totalIn.toLocaleString()}</p>
                <p className="text-sm text-muted-foreground">Total Stock In</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-amber-500/10">
                <TrendingDown className="h-5 w-5 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{totalOut.toLocaleString()}</p>
                <p className="text-sm text-muted-foreground">Total Stock Out</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by medicine, batch, or reference..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select value={locationFilter} onValueChange={setLocationFilter}>
          <SelectTrigger className="w-44">
            <Building2 className="h-4 w-4 mr-2" />
            <SelectValue placeholder="Location" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Locations</SelectItem>
            {locations.map((loc) => (
              <SelectItem key={loc.id} value={loc.id}>{loc.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Movement Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            {Object.entries(movementTypeConfig).map(([key, config]) => (
              <SelectItem key={key} value={key}>{config.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Audit Log Table */}
      <Card>
        <CardHeader>
          <CardTitle>Movement History</CardTitle>
        </CardHeader>
        <CardContent>
          <Fragment>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date & Time</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Medicine</TableHead>
                <TableHead>Batch</TableHead>
                <TableHead>Location</TableHead>
                <TableHead className="text-right">Quantity</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead>Notes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    Loading...
                  </TableCell>
                </TableRow>
              ) : filteredMovements.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    No audit records found
                  </TableCell>
                </TableRow>
              ) : (
                paginatedMovements.map((movement: any) => {
                  const config = movementTypeConfig[movement.movement_type] || {
                    label: movement.movement_type,
                    icon: Package,
                    color: "text-muted-foreground",
                  };
                  const Icon = config.icon;

                  return (
                    <TableRow key={movement.id}>
                      <TableCell className="whitespace-nowrap">
                        <div>
                          <p className="text-sm font-medium">
                            {format(new Date(movement.created_at), "dd MMM yyyy")}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {format(new Date(movement.created_at), "hh:mm a")}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Icon className={`h-4 w-4 ${config.color}`} />
                          <span className="text-sm">{config.label}</span>
                        </div>
                      </TableCell>
                      <TableCell className="font-medium">
                        {movement.medicine_name || movement.batch?.medicine?.name || "-"}
                      </TableCell>
                      <TableCell>{movement.batch_number || movement.batch?.batch_number || "-"}</TableCell>
                      <TableCell>{movement.location_name || movement.location?.name || "-"}</TableCell>
                      <TableCell className="text-right">
                        <span className={
                          ["purchase_in", "adjustment_positive", "transfer_in", "opening_stock"].includes(movement.movement_type)
                            ? "text-emerald-600 font-medium"
                            : "text-destructive font-medium"
                        }>
                          {["purchase_in", "adjustment_positive", "transfer_in", "opening_stock"].includes(movement.movement_type) ? "+" : "-"}
                          {movement.quantity}
                        </span>
                      </TableCell>
                      <TableCell>
                        {movement.reference_number ? (
                          <Badge variant="outline" className="text-xs">{movement.reference_number}</Badge>
                        ) : "-"}
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate text-sm text-muted-foreground">
                        {movement.notes || "-"}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
          {!isLoading && auditListCount > 0 && (
            <TablePaginationBar
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              showingFrom={showingFrom}
              showingTo={showingTo}
              totalCount={auditListCount}
            />
          )}
          </Fragment>
        </CardContent>
      </Card>
    </MainLayout>
  );
}
