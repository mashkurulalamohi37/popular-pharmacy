import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { MainLayout } from "@/components/layout/MainLayout";
import { useStockAlerts } from "@/hooks/useStockAlerts";
import { useStockAlertsAck } from "@/hooks/useStockAlertsAck";
import { Button } from "@/components/ui/button";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertTriangle,
  PackageX,
  Clock,
  TrendingDown,
  Search,
  Bell,
  RefreshCw,
  Building2,
} from "lucide-react";
import { format, differenceInDays } from "date-fns";

export default function StockAlerts() {
  const [searchQuery, setSearchQuery] = useState("");
  const [locationFilter, setLocationFilter] = useState<string>("all");
  const [expiryDays, setExpiryDays] = useState<string>("30");

  // Fetch locations
  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  // Single source of truth -- the same hook drives the sidebar badge and the
  // bell-icon popover, so the four tab counts on this page are GUARANTEED to
  // add up to the number shown in the sidebar.
  const {
    alerts,
    expiredBatches,
    expiringSoonBatches,
    outOfStockBatches,
    lowStockMedicines,
    stockByMedicineId,
    isLoading,
    refetch,
  } = useStockAlerts({ expiryDays: parseInt(expiryDays, 10) || 30 });

  const { acknowledge } = useStockAlertsAck();

  useEffect(() => {
    if (!isLoading) {
      acknowledge(alerts);
    }
  }, [isLoading, alerts, acknowledge]);

  const today = new Date();

  // After migration 079 batches come from /inventory/batches which returns
  // { batch_number, quantity, mrp, medicines: { name, ... } }.
  // For low-stock rows, items are MedicineWithReorder with a top-level `name`.
  const filterBySearch = <T extends { medicines?: { name?: string | null } | null; name?: string | null }>(
    items: T[],
  ): T[] => {
    if (!searchQuery) return items;
    const q = searchQuery.toLowerCase();
    return items.filter((item) => {
      const medName = item.medicines?.name || item.name || "";
      return medName.toLowerCase().includes(q);
    });
  };

  const getDaysUntilExpiry = (expiryDate: string) => {
    return differenceInDays(new Date(expiryDate), today);
  };

  const getExpiryBadge = (days: number) => {
    if (days < 0) {
      return <Badge variant="destructive">Expired</Badge>;
    } else if (days <= 7) {
      return <Badge variant="destructive">{days} days</Badge>;
    } else if (days <= 30) {
      return <Badge className="bg-amber-500/10 text-amber-600 border-amber-500/30">{days} days</Badge>;
    } else if (days <= 90) {
      return <Badge className="bg-blue-500/10 text-blue-600 border-blue-500/30">{days} days</Badge>;
    }
    return <Badge variant="outline">{days} days</Badge>;
  };

  return (
    <MainLayout title="Stock Alerts" subtitle="Monitor low stock, expiring, and out-of-stock items">
      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4 mb-6">
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-destructive/10">
                <AlertTriangle className="h-5 w-5 text-destructive" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{expiredBatches.length}</p>
                <p className="text-sm text-muted-foreground">Expired Batches</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-amber-500/30 bg-amber-500/5">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-amber-500/10">
                <Clock className="h-5 w-5 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{expiringSoonBatches.length}</p>
                <p className="text-sm text-muted-foreground">Expiring Soon</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-blue-500/30 bg-blue-500/5">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-blue-500/10">
                <TrendingDown className="h-5 w-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{lowStockMedicines.length}</p>
                <p className="text-sm text-muted-foreground">Low Stock</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-muted">
                <PackageX className="h-5 w-5 text-muted-foreground" />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{outOfStockBatches.length}</p>
                <p className="text-sm text-muted-foreground">Out of Stock</p>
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
            placeholder="Search medicines..."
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
        <Select value={expiryDays} onValueChange={setExpiryDays}>
          <SelectTrigger className="w-40">
            <Clock className="h-4 w-4 mr-2" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="30">30 Days</SelectItem>
            <SelectItem value="60">60 Days</SelectItem>
            <SelectItem value="90">90 Days</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={() => refetch()}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </Button>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="expiring" className="space-y-4">
        <TabsList>
          <TabsTrigger value="expiring" className="gap-2">
            <Clock className="h-4 w-4" />
            Expiring Soon ({expiringSoonBatches.length})
          </TabsTrigger>
          <TabsTrigger value="expired" className="gap-2">
            <AlertTriangle className="h-4 w-4" />
            Expired ({expiredBatches.length})
          </TabsTrigger>
          <TabsTrigger value="low-stock" className="gap-2">
            <TrendingDown className="h-4 w-4" />
            Low Stock ({lowStockMedicines.length})
          </TabsTrigger>
          <TabsTrigger value="out-of-stock" className="gap-2">
            <PackageX className="h-4 w-4" />
            Out of Stock ({outOfStockBatches.length})
          </TabsTrigger>
        </TabsList>

        {/* Expiring Soon Tab */}
        <TabsContent value="expiring">
          <Card>
            <CardHeader>
              <CardTitle>Batches Expiring Within {expiryDays} Days</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Medicine</TableHead>
                    <TableHead>Batch</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Expiry Date</TableHead>
                    <TableHead>Days Left</TableHead>
                    <TableHead className="text-right">Quantity</TableHead>
                    <TableHead className="text-right">Value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                        Loading...
                      </TableCell>
                    </TableRow>
                  ) : filterBySearch(expiringSoonBatches).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                        No expiring batches found
                      </TableCell>
                    </TableRow>
                  ) : (
                    filterBySearch(expiringSoonBatches).map((batch) => (
                      <TableRow key={batch.id}>
                        <TableCell className="font-medium">{batch.medicines?.name ?? "-"}</TableCell>
                        <TableCell>{batch.batch_number || "-"}</TableCell>
                        <TableCell>-</TableCell>
                        <TableCell>{batch.expiry_date ? format(new Date(batch.expiry_date), "dd MMM yyyy") : "-"}</TableCell>
                        <TableCell>{batch.expiry_date ? getExpiryBadge(getDaysUntilExpiry(batch.expiry_date)) : "-"}</TableCell>
                        <TableCell className="text-right">{batch.quantity}</TableCell>
                        <TableCell className="text-right">৳{(batch.quantity * (batch.mrp ?? 0)).toLocaleString()}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Expired Tab */}
        <TabsContent value="expired">
          <Card>
            <CardHeader>
              <CardTitle>Expired Batches</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Medicine</TableHead>
                    <TableHead>Batch</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Expiry Date</TableHead>
                    <TableHead className="text-right">Quantity</TableHead>
                    <TableHead className="text-right">Loss Value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filterBySearch(expiredBatches).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                        No expired batches
                      </TableCell>
                    </TableRow>
                  ) : (
                    filterBySearch(expiredBatches).map((batch) => (
                      <TableRow key={batch.id} className="bg-destructive/5">
                        <TableCell className="font-medium">{batch.medicines?.name ?? "-"}</TableCell>
                        <TableCell>{batch.batch_number || "-"}</TableCell>
                        <TableCell>-</TableCell>
                        <TableCell>{batch.expiry_date ? format(new Date(batch.expiry_date), "dd MMM yyyy") : "-"}</TableCell>
                        <TableCell className="text-right">{batch.quantity}</TableCell>
                        <TableCell className="text-right text-destructive font-medium">
                          ৳{(batch.quantity * (batch.trade_price ?? 0)).toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Low Stock Tab */}
        <TabsContent value="low-stock">
          <Card>
            <CardHeader>
              <CardTitle>Low Stock Medicines</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Medicine</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Current Stock</TableHead>
                    <TableHead className="text-right">Reorder Level</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filterBySearch(lowStockMedicines).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                        No low stock items
                      </TableCell>
                    </TableRow>
                  ) : (
                    filterBySearch(lowStockMedicines).map((medicine) => {
                      const currentStock = stockByMedicineId[medicine.id] ?? 0;
                      const reorderLevel = medicine.reorder_level || 50;
                      const percentage = (currentStock / reorderLevel) * 100;

                      return (
                        <TableRow key={medicine.id}>
                          <TableCell className="font-medium">{medicine.name}</TableCell>
                          <TableCell>{medicine.category || "-"}</TableCell>
                          <TableCell className="text-right">{currentStock}</TableCell>
                          <TableCell className="text-right">{reorderLevel}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <div className="w-20 h-2 bg-muted rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    percentage <= 25 ? "bg-destructive" : percentage <= 50 ? "bg-amber-500" : "bg-blue-500"
                                  }`}
                                  style={{ width: `${Math.min(percentage, 100)}%` }}
                                />
                              </div>
                              <span className="text-xs text-muted-foreground">{Math.round(percentage)}%</span>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Out of Stock Tab */}
        <TabsContent value="out-of-stock">
          <Card>
            <CardHeader>
              <CardTitle>Out of Stock Batches</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Medicine</TableHead>
                    <TableHead>Batch</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Expiry Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filterBySearch(outOfStockBatches).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                        No out of stock batches
                      </TableCell>
                    </TableRow>
                  ) : (
                    filterBySearch(outOfStockBatches).map((batch) => (
                      <TableRow key={batch.id}>
                        <TableCell className="font-medium">{batch.medicines?.name ?? "-"}</TableCell>
                        <TableCell>{batch.batch_number || "-"}</TableCell>
                        <TableCell>-</TableCell>
                        <TableCell>{batch.expiry_date ? format(new Date(batch.expiry_date), "dd MMM yyyy") : "-"}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </MainLayout>
  );
}
