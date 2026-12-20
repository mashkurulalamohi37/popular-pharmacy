import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { Receipt, FileText, Search, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { RecordReportDialog } from '@/components/reports/RecordReportDialog';

interface Sale {
  id: string;
  sale_number?: string;
  amount_paid?: number;
  amount_due?: number;
  total_overall_due?: number;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  payment_method: string;
  payment_status: string;
  total_amount?: number;
  gross_amount?: number;
  discount?: number;
  discount_amount?: number;
  tax?: number;
  tax_amount?: number;
  net_amount: number;
  emi_enabled?: boolean;
  emi_months?: number | null;
  emi_amount?: number | null;
  created_at: string;
  total_quantity?: number; // Will be calculated from sale items
  average_rate?: number; // Will be calculated from sale items
}

const SalesListPage = () => {
  const navigate = useNavigate();
  const [sales, setSales] = useState<Sale[]>([]);
  const [filteredSales, setFilteredSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [saleItemsMap, setSaleItemsMap] = useState<Record<string, { quantity: number; rate: number }>>({});
  const itemsPerPage = 10;
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollContentRef = useRef<HTMLDivElement | null>(null);
  const externalScrollbarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchSales();
  }, []);

  useEffect(() => {
    const searchLower = searchTerm.toLowerCase();
    const filtered = sales.filter(sale =>
      sale.customer_name.toLowerCase().includes(searchLower) ||
      (sale.customer_phone ?? '').toLowerCase().includes(searchLower) ||
      (sale.sale_number ?? '').toLowerCase().includes(searchLower) ||
      sale.id.toLowerCase().includes(searchLower) ||
      sale.payment_method.toLowerCase().includes(searchLower)
    );
    setFilteredSales(filtered);
    setCurrentPage(1); // Reset to first page when search changes
  }, [sales, searchTerm]);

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
        const contentWidth = Math.max(content.scrollWidth, 1600); // Ensure minimum width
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
  }, [filteredSales]);

  // Calculate pagination
  const totalPages = Math.ceil(filteredSales.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentSales = filteredSales.slice(startIndex, endIndex);

  const fetchSales = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getSales();
      // Backend already returns latest first; keep as-is
      setSales(data || []);
      
      // Fetch sale items for each sale to calculate quantity and rate (in parallel for better performance)
      const itemsMap: Record<string, { quantity: number; rate: number }> = {};
      const itemPromises = (data || []).map(async (sale) => {
        try {
          const items = await apiClient.getSaleItems(sale.id);
          const totalQty = items.reduce((sum, item) => sum + item.quantity, 0);
          const totalAmount = items.reduce((sum, item) => sum + item.total_price, 0);
          const avgRate = totalQty > 0 ? totalAmount / totalQty : 0;
          return { saleId: sale.id, quantity: totalQty, rate: avgRate };
        } catch (err) {
          console.error(`Error fetching items for sale ${sale.id}:`, err);
          return { saleId: sale.id, quantity: 0, rate: 0 };
        }
      });
      
      const results = await Promise.all(itemPromises);
      results.forEach(({ saleId, quantity, rate }) => {
        itemsMap[saleId] = { quantity, rate };
      });
      setSaleItemsMap(itemsMap);
    } catch (error) {
      console.error('Error fetching sales:', error);
      toast.error('Failed to load sales');
    } finally {
      setLoading(false);
    }
  };

  const openReport = async (sale: Sale) => {
    try {
      // Fetch sale items before opening the report
      const items = await apiClient.getSaleItems(sale.id);
      // Add items to the sale record
      const saleWithItems = {
        ...sale,
        items: items.map(item => ({
          product_id: item.product_id,
          quantity: item.quantity,
          unit_price: item.unit_price,
          total_price: item.total_price,
        })),
      };
      setSelectedSale(saleWithItems as any);
      setReportOpen(true);
    } catch (error) {
      console.error('Error fetching sale items:', error);
      toast.error('Failed to load sale items');
      // Still open the report even if items fail to load
      setSelectedSale(sale);
      setReportOpen(true);
    }
  };

  const getPaymentMethodBadge = (method: string) => {
    switch (method) {
      case 'cash':
        return <Badge variant="default" className="bg-green-100 text-green-800">Cash</Badge>;
      case 'card':
        return <Badge variant="default" className="bg-blue-100 text-blue-800">Card</Badge>;
      case 'upi':
        return <Badge variant="default" className="bg-purple-100 text-purple-800">UPI</Badge>;
      case 'bank_transfer':
        return <Badge variant="default" className="bg-orange-100 text-orange-800">Bank Transfer</Badge>;
      default:
        return <Badge variant="outline">{method}</Badge>;
    }
  };

  const getPaymentStatusBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return <Badge variant="default" className="bg-green-100 text-green-800">Completed</Badge>;
      case 'pending':
        return <Badge variant="secondary" className="bg-yellow-100 text-yellow-800">Pending</Badge>;
      case 'failed':
        return <Badge variant="destructive" className="bg-red-100 text-red-800">Failed</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-8 p-8">
      <style>{`
        /* Hide the native scrollbar on the table container but allow scrolling */
        .sales-table-scroll {
          overflow-x: auto !important;
          overflow-y: hidden;
          scrollbar-width: none; /* Firefox - hide scrollbar */
          -ms-overflow-style: none; /* IE and Edge - hide scrollbar */
        }
        .sales-table-scroll::-webkit-scrollbar {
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
          <Receipt className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Sales List</h1>
          <p className="text-muted-foreground">View and manage all sales transactions</p>
        </div>
        <Button
          onClick={fetchSales}
          disabled={loading}
          variant="outline"
          className="ml-auto flex items-center gap-2"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <div className="flex items-center gap-4">
        <Input
          placeholder="Search by customer name, phone, sale number, sale ID, or payment method..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="max-w-sm"
        />
        <Search className="h-4 w-4 text-muted-foreground" />
      </div>

      {/* Sales Table */}
      <div
        className="bg-white border rounded-lg w-full sales-table-scroll"
        ref={scrollContainerRef}
      >
        <div ref={scrollContentRef} className="min-w-[1800px] inline-block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-[120px]">Sale Number</TableHead>
                <TableHead className="min-w-[150px]">Customer</TableHead>
                <TableHead className="min-w-[120px]">Phone</TableHead>
                <TableHead className="min-w-[70px] text-center">Qty</TableHead>
                <TableHead className="min-w-[100px] text-right">Rate</TableHead>
                <TableHead className="min-w-[130px]">Payment Method</TableHead>
                <TableHead className="min-w-[130px]">Payment Status</TableHead>
                <TableHead className="min-w-[120px] text-right">Gross Amount</TableHead>
                <TableHead className="min-w-[100px] text-right">Discount</TableHead>
                <TableHead className="min-w-[100px] text-right">Tax</TableHead>
                <TableHead className="min-w-[120px] text-right font-semibold">Net Amount</TableHead>
                <TableHead className="min-w-[120px] text-right">Amount Paid</TableHead>
                <TableHead className="min-w-[130px] text-right">Remaining Due</TableHead>
                <TableHead className="min-w-[150px] text-right">Total Overall Due</TableHead>
                <TableHead className="min-w-[130px]">Date</TableHead>
                <TableHead className="min-w-[130px]">Actions</TableHead>
              </TableRow>
            </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={16} className="text-center py-8">
                  Loading sales...
                </TableCell>
              </TableRow>
            ) : filteredSales.length === 0 ? (
              <TableRow>
                <TableCell colSpan={16} className="text-center py-8">
                  No sales found.
                </TableCell>
              </TableRow>
            ) : (
              currentSales.map((sale) => {
                const items = saleItemsMap[sale.id] || { quantity: 0, rate: 0 };
                return (
                  <TableRow key={sale.id}>
                    <TableCell className="font-medium">{sale.sale_number ?? `${sale.id.substring(0, 8)}...`}</TableCell>
                    <TableCell>{sale.customer_name}</TableCell>
                    <TableCell>{sale.customer_phone || 'N/A'}</TableCell>
                    <TableCell className="font-medium text-center">{items.quantity}</TableCell>
                    <TableCell className="text-right">৳{items.rate.toFixed(2)}</TableCell>
                    <TableCell>{getPaymentMethodBadge(sale.payment_method)}</TableCell>
                    <TableCell>{getPaymentStatusBadge(sale.payment_status)}</TableCell>
                    <TableCell className="text-right">৳{((sale.total_amount ?? sale.gross_amount) || 0).toFixed(2)}</TableCell>
                    <TableCell className="text-right">৳{((sale.discount ?? sale.discount_amount) || 0).toFixed(2)}</TableCell>
                    <TableCell className="text-right">৳{((sale.tax ?? sale.tax_amount) || 0).toFixed(2)}</TableCell>
                    <TableCell className="font-semibold text-right">৳{(sale.net_amount || 0).toFixed(2)}</TableCell>
                    <TableCell className="text-right">৳{(sale.amount_paid ?? sale.net_amount ?? 0).toFixed(2)}</TableCell>
                    <TableCell className={`text-right ${((sale.amount_due ?? 0) > 0) ? 'text-red-600 font-semibold' : ''}`}>
                      ৳{(sale.amount_due ?? 0).toFixed(2)}
                    </TableCell>
                    <TableCell className={`text-right ${((sale.total_overall_due ?? sale.amount_due ?? 0) > 0) ? 'text-red-700 font-semibold' : ''}`}>
                      ৳{(sale.total_overall_due ?? sale.amount_due ?? 0).toFixed(2)}
                    </TableCell>
                    <TableCell>{format(new Date(sale.created_at), 'PPP')}</TableCell>
                    <TableCell>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openReport(sale)}
                        className="whitespace-nowrap"
                      >
                        <FileText className="h-4 w-4 mr-1" /> Report
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
        </div>
      </div>

      {/* External Scrollbar */}
      <div
        ref={externalScrollbarRef}
        className="external-h-scroll"
        style={{ display: 'block', visibility: 'visible', opacity: 1 }}
      >
        <div style={{ width: '1800px', height: '1px' }}></div>
      </div>

      {filteredSales.length > 0 && totalPages > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            Showing {startIndex + 1} to {Math.min(endIndex, filteredSales.length)} of {filteredSales.length} sales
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
        title="Sale Report"
        subtitle={selectedSale ? `Sale reference: ${selectedSale.sale_number ?? selectedSale.id}` : undefined}
        record={selectedSale}
        open={reportOpen}
        onOpenChange={(open) => {
          setReportOpen(open);
          if (!open) {
            setSelectedSale(null);
          }
        }}
      />
    </div>
  );
};

export default SalesListPage;

