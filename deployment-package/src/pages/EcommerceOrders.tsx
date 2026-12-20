import { Fragment, useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { Loader2, Eye, RefreshCw } from "lucide-react";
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { format } from "date-fns";
import { Skeleton } from "@/components/ui/skeleton";

const orderStatusColors: Record<string, string> = {
  pending: "bg-yellow-100 text-yellow-800",
  confirmed: "bg-blue-100 text-blue-800",
  processing: "bg-purple-100 text-purple-800",
  ready: "bg-cyan-100 text-cyan-800",
  dispatched: "bg-orange-100 text-orange-800",
  delivered: "bg-green-100 text-green-800",
  cancelled: "bg-red-100 text-red-800",
};

const paymentStatusColors: Record<string, string> = {
  pending: "bg-yellow-100 text-yellow-800",
  paid: "bg-green-100 text-green-800",
  failed: "bg-red-100 text-red-800",
};

export default function EcommerceOrders() {
  const queryClient = useQueryClient();
  const [locationId, setLocationId] = useState<string>("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("all");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>("all");
  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const [statusUpdate, setStatusUpdate] = useState({
    order_status: "",
    payment_status: "",
    notes: "",
  });

  // Fetch locations
  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  useEffect(() => {
    const saved = localStorage.getItem("selected_location_id");
    if (saved && locations.some((loc: any) => loc.id === saved)) {
      setLocationId(saved);
    } else if (locations.length > 0) {
      setLocationId(locations[0].id);
    }
  }, [locations]);

  // Fetch orders
  const { data: orders = [], isLoading, error, refetch } = useQuery({
    queryKey: ["ecommerce-orders", locationId, orderStatusFilter, paymentStatusFilter],
    queryFn: async () => {
      try {
        const result = await apiClient.getEcommerceOrders(locationId, {
          order_status: orderStatusFilter !== "all" ? orderStatusFilter : undefined,
          payment_status: paymentStatusFilter !== "all" ? paymentStatusFilter : undefined,
        });
        console.log("Fetched orders:", result);
        return result || [];
      } catch (err: any) {
        console.error("Error fetching e-commerce orders:", err);
        toast.error(err.message || "Failed to load orders");
        return [];
      }
    },
    enabled: !!locationId,
    retry: 1,
  });

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: pageOrders,
    totalCount: orderListCount,
    showingFrom,
    showingTo,
  } = useListPagination(orders, 10, [
    locationId,
    orderStatusFilter,
    paymentStatusFilter,
    orders.length,
  ]);

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) =>
      apiClient.updateEcommerceOrderStatus(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ecommerce-orders"] });
      toast.success("Order status updated successfully");
      setIsViewDialogOpen(false);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to update order status");
    },
  });

  const handleViewOrder = async (order: any) => {
    setSelectedOrder(order);
    setStatusUpdate({
      order_status: order.order_status || "",
      payment_status: order.payment_status || "",
      notes: order.notes || "",
    });
    setIsViewDialogOpen(true);
  };

  const handleUpdateStatus = () => {
    if (!selectedOrder) return;
    updateStatusMutation.mutate({
      id: selectedOrder.id,
      data: {
        order_status: statusUpdate.order_status || undefined,
        payment_status: statusUpdate.payment_status || undefined,
        notes: statusUpdate.notes || undefined,
      },
    });
  };

  return (
    <MainLayout>
      <div className="container mx-auto p-6 space-y-6">
        <div>
          <h1 className="text-3xl font-bold">E-commerce Orders</h1>
          <p className="text-muted-foreground mt-2">
            View and manage online orders from customers
          </p>
        </div>

        <Card>
          <CardHeader>
            <div className="flex justify-between items-center">
              <div>
                <CardTitle>Orders</CardTitle>
                <CardDescription>
                  {orders.length} order{orders.length !== 1 ? "s" : ""} found
                </CardDescription>
              </div>
              <Select value={locationId} onValueChange={setLocationId}>
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="Select location" />
                </SelectTrigger>
                <SelectContent>
                  {locations.map((loc: any) => (
                    <SelectItem key={loc.id} value={loc.id}>
                      {loc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex gap-4 mb-4">
              <Select value={orderStatusFilter} onValueChange={setOrderStatusFilter}>
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="confirmed">Confirmed</SelectItem>
                  <SelectItem value="processing">Processing</SelectItem>
                  <SelectItem value="ready">Ready</SelectItem>
                  <SelectItem value="dispatched">Dispatched</SelectItem>
                  <SelectItem value="delivered">Delivered</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>

              <Select value={paymentStatusFilter} onValueChange={setPaymentStatusFilter}>
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Payment Status</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="paid">Paid</SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : error ? (
              <div className="text-center py-8">
                <p className="text-destructive mb-4">Failed to load orders</p>
                <Button onClick={() => refetch()} variant="outline">
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Retry
                </Button>
              </div>
            ) : (
              <Fragment>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order Number</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Order Status</TableHead>
                    <TableHead>Payment Status</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orders.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                        No orders found
                      </TableCell>
                    </TableRow>
                  ) : (
                    pageOrders.map((order: any) => (
                      <TableRow key={order.id}>
                        <TableCell className="font-medium">{order.order_number}</TableCell>
                        <TableCell>
                          <div>
                            <div>{order.customer?.name || order.customer_phone}</div>
                            <div className="text-sm text-muted-foreground">
                              {order.customer_phone}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>৳{Number(order.final_amount || 0).toFixed(2)}</TableCell>
                        <TableCell>
                          <Badge
                            className={
                              orderStatusColors[order.order_status] || "bg-gray-100 text-gray-800"
                            }
                          >
                            {order.order_status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge
                            className={
                              paymentStatusColors[order.payment_status] ||
                              "bg-gray-100 text-gray-800"
                            }
                          >
                            {order.payment_status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {format(new Date(order.created_at), "MMM dd, yyyy HH:mm")}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleViewOrder(order)}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
              {orderListCount > 0 && (
                <TablePaginationBar
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={setCurrentPage}
                  showingFrom={showingFrom}
                  showingTo={showingTo}
                  totalCount={orderListCount}
                />
              )}
              </Fragment>
            )}
          </CardContent>
        </Card>

        {/* View Order Dialog */}
        <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
          <DialogContent className="max-w-4xl max-h-[85vh] overflow-hidden flex flex-col p-0">
            <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30">
              <DialogTitle>Order Details - {selectedOrder?.order_number}</DialogTitle>
            </DialogHeader>
            <div className="px-6 py-4 overflow-y-auto flex-1">
              {selectedOrder && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="text-muted-foreground">Customer</Label>
                      <p className="font-medium">
                        {selectedOrder.customer?.name || selectedOrder.customer_phone}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {selectedOrder.customer_phone}
                      </p>
                      {selectedOrder.customer_email && (
                        <p className="text-sm text-muted-foreground">
                          {selectedOrder.customer_email}
                        </p>
                      )}
                    </div>
                    <div>
                      <Label className="text-muted-foreground">Delivery Address</Label>
                      <p>{selectedOrder.delivery_address}</p>
                    </div>
                    <div>
                      <Label className="text-muted-foreground">Payment Method</Label>
                      <p className="uppercase">{selectedOrder.payment_method}</p>
                    </div>
                    <div>
                      <Label className="text-muted-foreground">Order Date</Label>
                      <p>{format(new Date(selectedOrder.created_at), "MMM dd, yyyy HH:mm")}</p>
                    </div>
                  </div>

                  <div>
                    <Label className="text-muted-foreground mb-2 block">Order Items</Label>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Product</TableHead>
                          <TableHead>Quantity</TableHead>
                          <TableHead>Unit Price</TableHead>
                          <TableHead>Total</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedOrder.items?.map((item: any, idx: number) => (
                          <TableRow key={idx}>
                            <TableCell>{item.product_name || "N/A"}</TableCell>
                            <TableCell>{item.quantity}</TableCell>
                            <TableCell>৳{Number(item.unit_price || 0).toFixed(2)}</TableCell>
                            <TableCell>৳{Number(item.total_price || 0).toFixed(2)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  <div className="grid grid-cols-2 gap-4 border-t pt-4">
                    <div className="space-y-2">
                      <div className="flex justify-between">
                        <span>Subtotal:</span>
                        <span>৳{Number(selectedOrder.total_amount || 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Delivery Charge:</span>
                        <span>৳{Number(selectedOrder.delivery_charge || 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Discount:</span>
                        <span>-৳{Number(selectedOrder.discount_amount || 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-lg border-t pt-2">
                        <span>Total:</span>
                        <span>৳{Number(selectedOrder.final_amount || 0).toFixed(2)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4 border-t pt-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Order Status</Label>
                        <Select
                          value={statusUpdate.order_status}
                          onValueChange={(value) =>
                            setStatusUpdate({ ...statusUpdate, order_status: value })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="pending">Pending</SelectItem>
                            <SelectItem value="confirmed">Confirmed</SelectItem>
                            <SelectItem value="processing">Processing</SelectItem>
                            <SelectItem value="ready">Ready</SelectItem>
                            <SelectItem value="dispatched">Dispatched</SelectItem>
                            <SelectItem value="delivered">Delivered</SelectItem>
                            <SelectItem value="cancelled">Cancelled</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label>Payment Status</Label>
                        <Select
                          value={statusUpdate.payment_status}
                          onValueChange={(value) =>
                            setStatusUpdate({ ...statusUpdate, payment_status: value })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="pending">Pending</SelectItem>
                            <SelectItem value="paid">Paid</SelectItem>
                            <SelectItem value="failed">Failed</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label>Notes</Label>
                      <textarea
                        className="w-full min-h-[100px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                        value={statusUpdate.notes}
                        onChange={(e) =>
                          setStatusUpdate({ ...statusUpdate, notes: e.target.value })
                        }
                        placeholder="Add notes..."
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
            <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20 flex-shrink-0 flex gap-3">
              <Button variant="outline" onClick={() => setIsViewDialogOpen(false)} className="h-11 text-base">
                Close
              </Button>
              <Button
                onClick={handleUpdateStatus}
                disabled={updateStatusMutation.isPending}
                className="h-11 text-base"
              >
                {updateStatusMutation.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Update Status
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
}
