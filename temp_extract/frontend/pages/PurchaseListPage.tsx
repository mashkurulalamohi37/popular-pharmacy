import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, type PurchaseOrder, type User } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { ShoppingCart, Pencil, CheckCircle, FileText, Search, RefreshCw, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { RecordReportDialog } from '@/components/reports/RecordReportDialog';
import { ConfirmationDialog } from '@/components/common/ConfirmationDialog';
import { SuccessDialog } from '@/components/common/SuccessDialog';
import { ErrorMessages, formatErrorMessage } from '@/utils/messages';

const PurchaseListPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [filteredOrders, setFilteredOrders] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<PurchaseOrder | null>(null);
  const [userIdToName, setUserIdToName] = useState<Record<string, string>>({});
  const [approveConfirmOpen, setApproveConfirmOpen] = useState(false);
  const [approveSuccessOpen, setApproveSuccessOpen] = useState(false);
  const [orderToApprove, setOrderToApprove] = useState<PurchaseOrder | null>(null);
  const [approving, setApproving] = useState(false);
  const itemsPerPage = 10;
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollContentRef = useRef<HTMLDivElement | null>(null);
  const externalScrollbarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    const filtered = purchaseOrders.filter(order =>
      order.po_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.supplier_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.status.toLowerCase().includes(searchTerm.toLowerCase())
    );
    setFilteredOrders(filtered);
    setCurrentPage(1); // Reset to first page when search changes
  }, [purchaseOrders, searchTerm]);

  // Sync external scrollbar with the internal container
  useEffect(() => {
    const container = scrollContainerRef.current;
    const bar = externalScrollbarRef.current;
    const content = scrollContentRef.current;
    if (!container || !bar || !content) return;

    // Ensure external spacer width matches content width
    const spacer = bar.firstElementChild as HTMLDivElement | null;
    const setSpacer = () => {
      if (spacer && content && container) {
        // Use the actual scroll width of the content
        const contentWidth = Math.max(content.scrollWidth, 2600); // Ensure minimum width
        const containerWidth = container.clientWidth;
        
        // Set spacer to match content width so scrollbar shows correct proportions
        spacer.style.width = `${contentWidth}px`;
        spacer.style.minWidth = `${contentWidth}px`;
        
        // ALWAYS show scrollbar - make it visible
        bar.style.overflowX = 'scroll'; // Use 'scroll' instead of 'auto' to always show
        bar.style.display = 'block';
        bar.style.visibility = 'visible';
        bar.style.opacity = '1';
        
        // Force scrollbar to be visible
        if (contentWidth > containerWidth) {
          // Content is wider, scrollbar will be functional
          bar.style.pointerEvents = 'auto';
        } else {
          // Content fits, but still show scrollbar (it will just be at the end)
          bar.style.pointerEvents = 'auto';
        }
      }
    };
    
    // Initial setup - call multiple times to ensure it works
    setSpacer();
    setTimeout(() => {
      setSpacer();
    }, 50);
    setTimeout(() => {
      setSpacer();
    }, 200);

    // Sync scroll positions
    const onContainerScroll = () => { 
      if (bar) bar.scrollLeft = container.scrollLeft; 
    };
    const onBarScroll = () => { 
      if (container) container.scrollLeft = bar.scrollLeft; 
    };

    container.addEventListener('scroll', onContainerScroll);
    bar.addEventListener('scroll', onBarScroll);
    window.addEventListener('resize', setSpacer);

    // Track content width changes (more reliable than window resize alone)
    const ResizeObserverClass = (window as any).ResizeObserver;
    const observer = ResizeObserverClass ? new ResizeObserverClass(() => {
      setSpacer();
      // Small delay to ensure DOM is updated
      setTimeout(setSpacer, 10);
    }) : null;
    if (observer && content) observer.observe(content);

    return () => {
      container.removeEventListener('scroll', onContainerScroll);
      bar.removeEventListener('scroll', onBarScroll);
      window.removeEventListener('resize', setSpacer);
      if (observer) observer.disconnect();
    };
  }, [filteredOrders]);

  // Calculate pagination
  const totalPages = Math.ceil(filteredOrders.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentOrders = filteredOrders.slice(startIndex, endIndex);

  const fetchInitialData = async () => {
    try {
      setLoading(true);
      // Load orders, and only load users for admins (to avoid 403s for others)
      const [orders, users] = await Promise.all([
        (apiClient as any).getPurchaseOrders(),
        user?.role === 'admin'
          ? (apiClient as any).getUsers().catch(() => [] as User[])
          : Promise.resolve([] as User[]),
      ]);

      setPurchaseOrders(orders || []);

      const idToName: Record<string, string> = {};

      // Map current user id to name so at least self entries resolve without admin list
      if (user?.id) {
        idToName[user.id] = user.full_name || user.username || user.email || user.id;
      }

      // Admins: map all users
      if (Array.isArray(users) && users.length > 0) {
        const map: Record<string, string> = {};
        users.forEach((u) => {
          if (u?.id) {
            map[u.id] = u.full_name || u.username || u.email || u.id;
          }
        });
        Object.assign(idToName, map);
      }

      setUserIdToName(idToName);
    } catch (error) {
      console.error('Error loading purchase orders/users:', error);
      toast.error('Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  const fetchPurchaseOrders = async () => {
    try {
      setLoading(true);
      const data = await (apiClient as any).getPurchaseOrders();
      setPurchaseOrders(data || []);
    } catch (error) {
      console.error('Error fetching purchase orders:', error);
      toast.error('Failed to load purchase orders');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (order: PurchaseOrder) => {
    // Navigate to purchase form with order ID
    navigate(`/inventory/stock-in/purchase?edit=${order.id}`);
  };

  const handleApproveClick = (order: PurchaseOrder) => {
    setOrderToApprove(order);
    setApproveConfirmOpen(true);
  };

  const handleApprove = async () => {
    if (!orderToApprove) return;
    
    setApproving(true);
    try {
      await (apiClient as any).approvePurchaseOrder(orderToApprove.id);
      
      setApproveConfirmOpen(false);
      setApproveSuccessOpen(true);
      fetchPurchaseOrders();
    } catch (error: any) {
      console.error('Error approving purchase order:', error);
      toast.error(formatErrorMessage(error, 'An error occurred while approving the purchase order. Please try again.'));
      setApproving(false);
    }
  };

  const handleApproveSuccessContinue = () => {
    setApproveSuccessOpen(false);
    setOrderToApprove(null);
    setApproving(false);
  };

  const getDisplayName = (idOrName?: string): string | undefined => {
    if (!idOrName) return undefined;
    // If it's an exact id of current user
    if (idOrName === user?.id) return user?.full_name || user?.username || user?.email;
    // If it's an id found in the admin user map
    if (userIdToName[idOrName]) return userIdToName[idOrName];
    // Otherwise assume it's already a displayable name
    return idOrName;
  };

  const calculateAmountDue = (order: PurchaseOrder): number => {
    // If amount_due is explicitly provided and valid, use it
    if (order.amount_due !== undefined && order.amount_due !== null) {
      return Math.max(0, order.amount_due);
    }
    // Otherwise calculate: total_amount - amount_paid
    const amountPaid = order.amount_paid || 0;
    return Math.max(0, order.total_amount - amountPaid);
  };

  const calculateTotalOverallDue = (order: PurchaseOrder): number => {
    const backendValue = order.total_overall_due;
    if (backendValue !== undefined && backendValue !== null) {
      return Math.max(0, backendValue);
    }
    return calculateAmountDue(order);
  };

  const openReport = async (order: PurchaseOrder) => {
    // If items are missing or empty, fetch the full record with items
    let orderWithItems = order;
    if (!order.items || order.items.length === 0) {
      try {
        orderWithItems = await (apiClient as any).getPurchaseOrder(order.id);
      } catch (error) {
        console.error('Error fetching purchase order details:', error);
        toast.error('Failed to load purchase order details');
        // Continue with available data
      }
    }
    
    // Provide a view-friendly record with resolved names for report/preview/PDF
    const resolved: any = {
      ...orderWithItems,
      entry_by_name: (orderWithItems as any).entry_by_name || getDisplayName(orderWithItems.entry_by as string),
      created_by_name: (orderWithItems as any).created_by_name || getDisplayName(orderWithItems.created_by as string),
      approved_by_name: (orderWithItems as any).approved_by_name || getDisplayName((orderWithItems as any).approved_by as string),
    };
    setSelectedOrder(resolved);
    setReportOpen(true);
  };

  if (loading) {
    return (
      <div className="space-y-8 p-8">
        <div className="flex items-center justify-center h-64">
          <RefreshCw className="h-8 w-8 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 p-8">
      <style>{`
        /* Hide the native scrollbar on the table container but allow scrolling */
        .purchase-table-scroll {
          overflow-x: auto !important;
          overflow-y: hidden;
          scrollbar-width: none; /* Firefox - hide scrollbar */
          -ms-overflow-style: none; /* IE and Edge - hide scrollbar */
        }
        .purchase-table-scroll::-webkit-scrollbar {
          display: none; /* Chrome, Safari, Opera - hide scrollbar */
        }

        /* Large, visible external scrollbar - ALWAYS VISIBLE */
        .external-h-scroll {
          height: 24px !important;
          width: 100% !important;
          min-height: 24px !important;
          background: #f1f5f9 !important;
          border: 2px solid #94a3b8 !important;
          border-radius: 6px !important;
          overflow-x: scroll !important;
          overflow-y: hidden !important;
          position: relative !important;
          display: block !important;
          visibility: visible !important;
          opacity: 1 !important;
          margin-top: 12px !important;
          box-shadow: 0 1px 3px rgba(0,0,0,0.1) !important;
          /* Force scrollbar to always be visible */
          scrollbar-width: thin !important; /* Firefox */
          scrollbar-color: #64748b #f1f5f9 !important; /* Firefox */
          -ms-overflow-style: scrollbar !important; /* IE and Edge */
        }
        
        /* Webkit scrollbar styling (Chrome, Safari, Edge) - ALWAYS VISIBLE */
        .external-h-scroll::-webkit-scrollbar {
          height: 22px !important;
          display: block !important;
          -webkit-appearance: none !important;
        }
        .external-h-scroll::-webkit-scrollbar-track {
          background: #e2e8f0 !important;
          border-radius: 6px !important;
          border: 1px solid #cbd5e1 !important;
        }
        .external-h-scroll::-webkit-scrollbar-thumb {
          background: #64748b !important;
          border-radius: 6px !important;
          border: 2px solid #e2e8f0 !important;
          min-width: 40px !important;
        }
        .external-h-scroll::-webkit-scrollbar-thumb:hover {
          background: #475569 !important;
        }
        .external-h-scroll::-webkit-scrollbar-thumb:active {
          background: #334155 !important;
        }
        .external-h-scroll::-webkit-scrollbar-button {
          display: block !important;
        }
        
        /* Ensure the spacer div inside scrollbar is properly sized */
        .external-h-scroll > div {
          height: 1px;
        }
      `}</style>
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-full bg-primary/10">
          <ShoppingCart className="h-6 w-6 text-primary" />
        </div>
        <div className="flex-1">
          <h1 className="text-3xl font-bold">Purchase Orders</h1>
          <p className="text-muted-foreground">
            View and manage all purchase orders
          </p>
        </div>
        <Button
          onClick={fetchPurchaseOrders}
          variant="outline"
          className="flex items-center gap-2"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
        <Button
          onClick={() => navigate('/inventory/stock-in/purchase')}
          className="gap-2 bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90 text-white shadow-lg hover:shadow-xl transition-all"
        >
          <Plus className="h-4 w-4" />
          New Purchase
        </Button>
      </div>

      {/* Search */}
      <div className="bg-white border rounded-lg p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by PO number, supplier, or status..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>
      </div>

      {/* Purchase Orders Table */}
      <div
        className="bg-white border rounded-lg w-full purchase-table-scroll"
        ref={scrollContainerRef}
      >
        <div ref={scrollContentRef} className="min-w-[2600px] inline-block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-[140px] whitespace-nowrap">PO Number</TableHead>
                <TableHead className="min-w-[200px] whitespace-nowrap">Supplier</TableHead>
                <TableHead className="min-w-[140px] whitespace-nowrap">Date</TableHead>
                <TableHead className="min-w-[120px] whitespace-nowrap">NO of Items</TableHead>
                <TableHead className="min-w-[100px] text-center whitespace-nowrap">Qty</TableHead>
                <TableHead className="min-w-[160px] text-right whitespace-nowrap">Total Amount</TableHead>
                <TableHead className="min-w-[160px] text-right whitespace-nowrap">Amount Paid</TableHead>
                <TableHead className="min-w-[160px] text-right whitespace-nowrap">Amount Due</TableHead>
              <TableHead className="min-w-[180px] text-right whitespace-nowrap">Total Overall Due</TableHead>
                <TableHead className="min-w-[160px] whitespace-nowrap">Chalan No</TableHead>
                <TableHead className="min-w-[160px] whitespace-nowrap">Chalan Date</TableHead>
                <TableHead className="min-w-[180px] whitespace-nowrap">Entry By</TableHead>
                <TableHead className="min-w-[120px] whitespace-nowrap">Status</TableHead>
                <TableHead className="min-w-[140px] whitespace-nowrap">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredOrders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={13} className="text-center py-8 text-muted-foreground">
                    No purchase orders found
                  </TableCell>
                </TableRow>
              ) : (
                currentOrders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-medium whitespace-nowrap">{order.po_number}</TableCell>
                    <TableCell className="whitespace-nowrap">{order.supplier_name || 'N/A'}</TableCell>
                    <TableCell className="whitespace-nowrap">{format(new Date(order.created_at), 'dd MMM yyyy')}</TableCell>
                    <TableCell className="whitespace-nowrap">{order.items.length}</TableCell>
                    <TableCell className="font-medium text-center whitespace-nowrap">
                      {order.items.reduce((sum, item) => sum + item.quantity, 0)}
                    </TableCell>
                    <TableCell className="text-right font-semibold whitespace-nowrap">৳{order.total_amount.toFixed(2)}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">৳{(order.amount_paid || 0).toFixed(2)}</TableCell>
                    <TableCell className={`text-right whitespace-nowrap ${(() => {
                      const amountDue = calculateAmountDue(order);
                      return amountDue > 0 ? 'text-red-600 font-semibold' : '';
                    })()}`}>
                      ৳{calculateAmountDue(order).toFixed(2)}
                    </TableCell>
                <TableCell className={`text-right whitespace-nowrap ${calculateTotalOverallDue(order) > 0 ? 'text-red-700 font-semibold' : ''}`}>
                  ৳{calculateTotalOverallDue(order).toFixed(2)}
                </TableCell>
                    <TableCell className="whitespace-nowrap">{order.chalan_no || 'N/A'}</TableCell>
                    <TableCell className="whitespace-nowrap">{order.chalan_date ? format(new Date(order.chalan_date), 'dd MMM yyyy') : 'N/A'}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {
                        // Prefer explicit name fields if backend provides them
                        // @ts-expect-error tolerate untyped optional name fields from API
                        order.entry_by_name ||
                        // @ts-expect-error tolerate untyped optional name fields from API
                        order.created_by_name ||
                        // Resolve via known mappings (admin list or current user)
                        userIdToName[(order.entry_by as string) || (order.created_by as string)] ||
                        // If matches current user id, show own name
                        ((order.entry_by === user?.id || order.created_by === user?.id) ? (user?.full_name || user?.username || user?.email) : undefined) ||
                        order.entry_by ||
                        order.created_by ||
                        'N/A'
                      }
                    </TableCell>
                    <TableCell>
                      <Badge variant={order.status === 'approved' ? 'default' : 'secondary'}>
                        {order.status.toUpperCase()}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openReport(order)}
                          className="text-blue-600 hover:text-blue-700"
                        >
                          <FileText className="h-4 w-4" />
                        </Button>
                        {order.status === 'pending' && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEdit(order)}
                              className="text-orange-600 hover:text-orange-700"
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleApproveClick(order)}
                              className="text-green-600 hover:text-green-700"
                              disabled={approving}
                            >
                              <CheckCircle className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Large visible external scrollbar that controls the inner table scroll */}
      <div
        ref={externalScrollbarRef}
        className="external-h-scroll mt-3 w-full"
        style={{ 
          scrollbarWidth: 'thin',
          scrollbarColor: '#64748b #f1f5f9',
          WebkitOverflowScrolling: 'touch',
          display: 'block',
          visibility: 'visible',
          opacity: 1
        }}
        aria-label="Horizontal scrollbar for purchase list"
        role="scrollbar"
        tabIndex={0}
      >
        <div style={{ height: 1, width: '2600px', minWidth: '2600px', display: 'block' }} />
      </div>

      {filteredOrders.length > 0 && totalPages > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            Showing {startIndex + 1} to {Math.min(endIndex, filteredOrders.length)} of {filteredOrders.length} orders
          </div>
          <Pagination>
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious 
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  className={currentPage === 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                />
              </PaginationItem>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                <PaginationItem key={page}>
                  <PaginationLink
                    onClick={() => setCurrentPage(page)}
                    isActive={currentPage === page}
                    className="cursor-pointer"
                  >
                    {page}
                  </PaginationLink>
                </PaginationItem>
              ))}
              <PaginationItem>
                <PaginationNext 
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  className={currentPage === totalPages ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        </div>
      )}

      <RecordReportDialog
        title="Purchase Order Report"
        subtitle={selectedOrder ? `PO number: ${selectedOrder.po_number}` : undefined}
        record={selectedOrder as any}
        open={reportOpen}
        onOpenChange={(open) => {
          setReportOpen(open);
          if (!open) {
            setSelectedOrder(null);
          }
        }}
      />

      {/* Approval Confirmation Dialog */}
      {orderToApprove && (
        <ConfirmationDialog
          open={approveConfirmOpen}
          onOpenChange={setApproveConfirmOpen}
          onConfirm={handleApprove}
          title="Confirm Purchase Order Approval"
          description={`You are about to approve Purchase Order ${orderToApprove.po_number} with ${orderToApprove.items.length} item(s) totaling ৳${orderToApprove.total_amount.toFixed(2)}. This action will update the inventory stock and create account transactions if payment was made. This action cannot be undone.`}
          confirmText="Approve Order"
          cancelText="Cancel"
          variant="default"
          loading={approving}
        />
      )}

      {/* Approval Success Dialog */}
      {orderToApprove && (
        <SuccessDialog
          open={approveSuccessOpen}
          onOpenChange={setApproveSuccessOpen}
          title="Purchase Order Approved Successfully"
          message={`Purchase Order ${orderToApprove.po_number} has been approved successfully.`}
          details={[
            `PO Number: ${orderToApprove.po_number}`,
            `Total items: ${orderToApprove.items.length}`,
            `Total quantity: ${orderToApprove.items.reduce((sum, item) => sum + item.quantity, 0)} units`,
            `Total amount: ৳${orderToApprove.total_amount.toFixed(2)}`,
            'Inventory stock has been updated',
            orderToApprove.amount_paid > 0 ? 'Account transactions have been recorded' : 'No payment transactions recorded'
          ]}
          buttonText="Continue"
          onButtonClick={handleApproveSuccessContinue}
        />
      )}
    </div>
  );
};

export default PurchaseListPage;

