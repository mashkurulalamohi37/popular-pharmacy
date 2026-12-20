import { Fragment, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MainLayout } from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TablePaginationBar } from '@/components/ui/table-pagination-bar';
import { useListPagination } from '@/hooks/useListPagination';
import { Badge } from '@/components/ui/badge';
import { apiClient } from '@/lib/api-client';
import { CheckCircle, Search, RefreshCw, Plus, Trash2, Eye, FileText } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { useNavigate } from 'react-router-dom';
import { WorkflowApproveDialog } from '@/components/workflow/WorkflowApproveDialog';

const ProductionOutListPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const [approveOrderId, setApproveOrderId] = useState<string | null>(null);

  const { data: productionOuts = [], isLoading, refetch } = useQuery({
    queryKey: ['productionOuts'],
    queryFn: () => apiClient.getProductionOuts(),
  });

  const filtered = useMemo(
    () =>
      productionOuts.filter(
        (order: any) =>
          order.po_number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          order.production_order?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          order.status?.toLowerCase().includes(searchTerm.toLowerCase())
      ),
    [productionOuts, searchTerm]
  );

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: paginatedRows,
    totalCount: listCount,
    showingFrom,
    showingTo,
  } = useListPagination(filtered, 10, [searchTerm, productionOuts.length]);

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiClient.approveProductionOut(id),
    onSuccess: () => {
      toast.success('Production out approved and stock updated!');
      queryClient.invalidateQueries({ queryKey: ['productionOuts'] });
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to approve production out');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.deleteProductionOut(id),
    onSuccess: () => {
      toast.success('Production out deleted successfully!');
      queryClient.invalidateQueries({ queryKey: ['productionOuts'] });
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to delete production out');
    },
  });

  const handleApprove = (orderId: string) => {
    setApproveOrderId(orderId);
  };

  const handleDelete = (orderId: string) => {
    deleteMutation.mutate(orderId);
  };

  const handleView = async (orderId: string) => {
    try {
      const order = await apiClient.getProductionOut(orderId);
      setSelectedOrder(order);
      setIsViewDialogOpen(true);
    } catch (error: any) {
      toast.error(error.message || 'Failed to load order details');
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return <Badge variant="secondary" className="bg-yellow-100 text-yellow-800">Pending</Badge>;
      case 'approved':
        return <Badge variant="default" className="bg-green-100 text-green-800">Approved</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <MainLayout title="Production Out List" subtitle="View and manage production out orders">
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by PO number, production order, or status..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Button 
              variant="outline" 
              onClick={() => window.open('/stock/production-outs/list/print', '_blank')}
            >
              <FileText className="h-4 w-4 mr-2" />
              Report
            </Button>
            <Button onClick={() => navigate('/stock/production-outs')}>
              <Plus className="h-4 w-4 mr-2" />
              New Production Out
            </Button>
          </div>
        </div>

        <div className="border rounded-lg">
          <Fragment>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>PO Number</TableHead>
                <TableHead>Production Order</TableHead>
                <TableHead>Total Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created At</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                  </TableRow>
                ))
              ) : filtered.length > 0 ? (
                paginatedRows.map((order: any) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-medium">{order.po_number}</TableCell>
                    <TableCell>{order.production_order || 'N/A'}</TableCell>
                    <TableCell>৳{Number(order.total_amount || 0).toFixed(2)}</TableCell>
                    <TableCell>{getStatusBadge(order.status)}</TableCell>
                    <TableCell>
                      {order.created_at ? format(new Date(order.created_at), 'dd MMM yyyy HH:mm') : 'N/A'}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleView(order.id)}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {order.status === 'pending' && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleApprove(order.id)}
                            disabled={approveMutation.isPending}
                          >
                            <CheckCircle className="h-4 w-4 mr-2" />
                            Approve
                          </Button>
                        )}
                        {order.status === 'approved' && (
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="outline"
                                size="sm"
                                className="text-red-600 hover:text-red-700"
                                disabled={deleteMutation.isPending}
                              >
                                <Trash2 className="h-4 w-4 mr-2" />
                                Delete
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete Production Out?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Are you sure you want to delete this production out order? This will reverse all stock changes and permanently delete the order. This action cannot be undone.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleDelete(order.id)}
                                  className="bg-red-600 hover:bg-red-700"
                                >
                                  Delete
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    No production out orders found.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {!isLoading && listCount > 0 && (
            <TablePaginationBar
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              showingFrom={showingFrom}
              showingTo={showingTo}
              totalCount={listCount}
            />
          )}
          </Fragment>
        </div>

        {/* View Order Dialog */}
        <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col p-0">
            <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30 flex-shrink-0">
              <DialogTitle className="text-xl font-semibold">Production Out Details - {selectedOrder?.po_number}</DialogTitle>
            </DialogHeader>
            {selectedOrder && (
              <div className="px-6 py-4 overflow-y-auto flex-1 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium text-muted-foreground">PO Number</label>
                    <p className="font-medium">{selectedOrder.po_number}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-muted-foreground">Production Order</label>
                    <p className="font-medium">{selectedOrder.production_order || 'N/A'}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-muted-foreground">Status</label>
                    <p>{getStatusBadge(selectedOrder.status)}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-muted-foreground">Total Amount</label>
                    <p className="font-medium">৳{Number(selectedOrder.total_amount || 0).toFixed(2)}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-muted-foreground">Created At</label>
                    <p>{format(new Date(selectedOrder.created_at), 'dd MMM yyyy HH:mm')}</p>
                  </div>
                  {selectedOrder.notes && (
                    <div className="col-span-2">
                      <label className="text-sm font-medium text-muted-foreground">Notes</label>
                      <p>{selectedOrder.notes}</p>
                    </div>
                  )}
                </div>
                {selectedOrder.items && selectedOrder.items.length > 0 && (
                  <div>
                    <label className="text-sm font-medium text-muted-foreground mb-2 block">Items</label>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Medicine</TableHead>
                          <TableHead>Production Order</TableHead>
                          <TableHead className="text-right">Quantity</TableHead>
                          <TableHead className="text-right">Unit Price</TableHead>
                          <TableHead className="text-right">Total Price</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedOrder.items.map((item: any, idx: number) => (
                          <TableRow key={idx}>
                            <TableCell>{item.medicine_name || item.medicine_id}</TableCell>
                            <TableCell>{item.production_order || 'N/A'}</TableCell>
                            <TableCell className="text-right">{item.quantity}</TableCell>
                            <TableCell className="text-right">৳{Number(item.unit_price || 0).toFixed(2)}</TableCell>
                            <TableCell className="text-right">৳{Number(item.total_price || 0).toFixed(2)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            )}
            <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20 flex-shrink-0">
              <Button variant="outline" onClick={() => setIsViewDialogOpen(false)} className="h-11 text-base">
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <WorkflowApproveDialog
        open={!!approveOrderId}
        onOpenChange={(open) => !open && setApproveOrderId(null)}
        title="Approve production out?"
        description="Approving will apply production consumption to stock."
        onConfirm={() => {
          if (approveOrderId) approveMutation.mutate(approveOrderId);
          setApproveOrderId(null);
        }}
        isPending={approveMutation.isPending}
      />
    </MainLayout>
  );
};

export default ProductionOutListPage;
