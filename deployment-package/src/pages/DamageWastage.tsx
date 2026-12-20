import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { MainLayout } from "@/components/layout/MainLayout";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Trash2, AlertTriangle, Search } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { format } from "date-fns";

const reasonOptions = [
  { value: "expired", label: "Expired" },
  { value: "damaged", label: "Damaged in Storage" },
  { value: "broken", label: "Broken/Crushed" },
  { value: "contaminated", label: "Contaminated" },
  { value: "recalled", label: "Product Recall" },
  { value: "spillage", label: "Spillage" },
  { value: "theft", label: "Theft/Loss" },
  { value: "other", label: "Other" },
];

export default function DamageWastage() {
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [locationFilter, setLocationFilter] = useState<string>("all");
  
  // Form state
  const [selectedLocation, setSelectedLocation] = useState("");
  const [selectedBatch, setSelectedBatch] = useState("");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");

  // Fetch locations
  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("locations")
        .select("*")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data;
    },
  });

  // Fetch batches with stock for selected location using EDI stock endpoints
  const { data: batches = [] } = useQuery({
    queryKey: ["batches-with-stock", selectedLocation],
    queryFn: async () => {
      if (!selectedLocation) return [];
      // Use the inventory/batches endpoint which uses edi_itemstock_dtl
      return apiClient.get<any[]>(`/inventory/batches?location_id=${selectedLocation}&quantity_gt=0`);
    },
    enabled: !!selectedLocation,
  });

  // Fetch damage/wastage records
  const { data: wastageRecords = [], isLoading } = useQuery({
    queryKey: ["damage-wastage-records"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_movements")
        .select(`
          *,
          batch:batches(
            batch_number,
            expiry_date,
            medicine:medicines(name)
          ),
          location:locations(name)
        `)
        .eq("movement_type", "damage_wastage")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  // Create wastage entry mutation
  const createWastageMutation = useMutation({
    mutationFn: async () => {
      const batch = batches.find((b) => b.id === selectedBatch);
      if (!batch) throw new Error("Batch not found");

      const qty = parseInt(quantity);
      if (qty <= 0) throw new Error("Quantity must be positive");
      if (qty > batch.quantity) throw new Error("Insufficient stock in batch");

      // Use stock adjustment endpoint which handles EDI stock updates
      const reasonLabel = reasonOptions.find((r) => r.value === reason)?.label || reason;
      
      await apiClient.post("/stock/adjustment", {
        storeId: selectedLocation,
        items: [{
          medicineId: batch.medicine_id,
          batchId: selectedBatch,
          adjustType: 'negative',
          adjustedQty: qty,
          adjustReason: `Damage/Wastage: ${reasonLabel}${notes ? ` - ${notes}` : ""}`,
        }],
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["damage-wastage-records"] });
      queryClient.invalidateQueries({ queryKey: ["batches-with-stock"] });
      toast({
        title: "Success",
        description: "Damage/wastage entry recorded successfully",
      });
      resetForm();
      setIsDialogOpen(false);
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const resetForm = () => {
    setSelectedLocation("");
    setSelectedBatch("");
    setQuantity("");
    setReason("");
    setNotes("");
  };

  const selectedBatchDetails = batches.find((b) => b.id === selectedBatch);

  // Filter records
  const filteredRecords = wastageRecords.filter((record: any) => {
    const matchesSearch =
      searchQuery === "" ||
      record.batch?.medicine?.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      record.batch?.batch_number?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      record.notes?.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesLocation =
      locationFilter === "all" || record.location_id === locationFilter;

    return matchesSearch && matchesLocation;
  });

  return (
    <MainLayout title="Damage & Wastage" subtitle="Record damaged, expired, or wasted stock with audit trail">
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Record Wastage
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Record Damage/Wastage</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label>Location *</Label>
                  <Select value={selectedLocation} onValueChange={setSelectedLocation}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select location" />
                    </SelectTrigger>
                    <SelectContent>
                      {locations.map((location) => (
                        <SelectItem key={location.id} value={location.id}>
                          {location.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Batch *</Label>
                  <Select
                    value={selectedBatch}
                    onValueChange={setSelectedBatch}
                    disabled={!selectedLocation}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select batch" />
                    </SelectTrigger>
                    <SelectContent>
                      {batches.map((batch: any) => (
                        <SelectItem key={batch.id} value={batch.id}>
                          {batch.medicine?.name} - {batch.batch_number} (Qty: {batch.quantity}, Exp: {format(new Date(batch.expiry_date), "MMM yyyy")})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {selectedBatchDetails && (
                  <Card className="bg-muted/50">
                    <CardContent className="pt-4">
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div>
                          <span className="text-muted-foreground">Medicine:</span>{" "}
                          {(selectedBatchDetails as any).medicine?.name}
                        </div>
                        <div>
                          <span className="text-muted-foreground">Available:</span>{" "}
                          {selectedBatchDetails.quantity}
                        </div>
                        <div>
                          <span className="text-muted-foreground">Expiry:</span>{" "}
                          {format(new Date(selectedBatchDetails.expiry_date), "dd MMM yyyy")}
                        </div>
                        <div>
                          <span className="text-muted-foreground">MRP:</span> ৳
                          {selectedBatchDetails.mrp}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}

                <div className="space-y-2">
                  <Label>Quantity to Write Off *</Label>
                  <Input
                    type="number"
                    min="1"
                    max={selectedBatchDetails?.quantity || 0}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="Enter quantity"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Reason *</Label>
                  <Select value={reason} onValueChange={setReason}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select reason" />
                    </SelectTrigger>
                    <SelectContent>
                      {reasonOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Additional Notes</Label>
                  <Textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Additional details about the damage/wastage..."
                    rows={3}
                  />
                </div>

                <Button
                  onClick={() => createWastageMutation.mutate()}
                  disabled={
                    !selectedLocation ||
                    !selectedBatch ||
                    !quantity ||
                    !reason ||
                    createWastageMutation.isPending
                  }
                  className="w-full"
                >
                  {createWastageMutation.isPending ? "Recording..." : "Record Wastage"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {/* Filters */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search by medicine, batch, or notes..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select value={locationFilter} onValueChange={setLocationFilter}>
                <SelectTrigger className="w-full md:w-[200px]">
                  <SelectValue placeholder="Filter by location" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Locations</SelectItem>
                  {locations.map((location) => (
                    <SelectItem key={location.id} value={location.id}>
                      {location.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Records Table */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Wastage Records
            </CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="flex items-center justify-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
              </div>
            ) : filteredRecords.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No wastage records found
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Medicine</TableHead>
                    <TableHead>Batch</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Quantity</TableHead>
                    <TableHead>Reason/Notes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRecords.map((record: any) => (
                    <TableRow key={record.id}>
                      <TableCell>
                        {format(new Date(record.created_at), "dd MMM yyyy HH:mm")}
                      </TableCell>
                      <TableCell className="font-medium">
                        {record.batch?.medicine?.name || "N/A"}
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <div>{record.batch?.batch_number}</div>
                          {record.batch?.expiry_date && (
                            <Badge variant="outline" className="text-xs">
                              Exp: {format(new Date(record.batch.expiry_date), "MMM yyyy")}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>{record.location?.name}</TableCell>
                      <TableCell>
                        <Badge variant="destructive">
                          {Math.abs(record.quantity)}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-xs truncate">
                        {record.notes || "-"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}
