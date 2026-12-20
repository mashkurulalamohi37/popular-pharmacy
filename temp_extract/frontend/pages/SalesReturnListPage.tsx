import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, type SalesReturn } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { RotateCcw, Pencil, CheckCircle, FileText, Search, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { RecordReportDialog } from '@/components/reports/RecordReportDialog';

const SalesReturnListPage = () => {
  const navigate = useNavigate();
  const [salesReturns, setSalesReturns] = useState<SalesReturn[]>([]);
  const [filteredReturns, setFilteredReturns] = useState<SalesReturn[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedReturn, setSelectedReturn] = useState<SalesReturn | null>(null);
  const itemsPerPage = 10;

  useEffect(() => {
    fetchSalesReturns();
  }, []);

  useEffect(() => {
    const filtered = salesReturns.filter(order =>
      order.sr_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.customer_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.status.toLowerCase().includes(searchTerm.toLowerCase())
    );
    setFilteredReturns(filtered);
    setCurrentPage(1);
  }, [salesReturns, searchTerm]);

  const totalPages = Math.ceil(filteredReturns.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentReturns = filteredReturns.slice(startIndex, endIndex);

  const fetchSalesReturns = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getSalesReturns();
      setSalesReturns(data || []);
    } catch (error) {
      console.error('Error fetching sales returns:', error);
      toast.error('Failed to load sales returns');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (order: SalesReturn) => {
    navigate(`/inventory/stock-in/sales-return?edit=${order.id}`);
  };

  const handleApprove = async (orderId: string) => {
    if (!confirm('Are you sure you want to approve this sales return? This will update the stock.')) {
      return;
    }

    try {
      await apiClient.approveSalesReturn(orderId);
      toast.success('Sales return approved and stock updated!');
      fetchSalesReturns();
    } catch (error: any) {
      console.error('Error approving sales return:', error);
      toast.error(error.message || 'Failed to approve sales return');
    }
  };

  const openReport = async (order: SalesReturn) => {
    // If items are missing or empty, fetch the full record with items
    if (!order.items || order.items.length === 0) {
      try {
        const fullRecord = await apiClient.getSalesReturn(order.id);
        setSelectedReturn(fullRecord);
        setReportOpen(true);
      } catch (error) {
        console.error('Error fetching sales return details:', error);
        toast.error('Failed to load sales return details');
        // Still open with available data
        setSelectedReturn(order);
        setReportOpen(true);
      }
    } else {
      setSelectedReturn(order);
      setReportOpen(true);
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
    <div className="space-y-8 p-8">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-full bg-primary/10">
          <RotateCcw className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Sales Return List</h1>
          <p className="text-muted-foreground">
            Manage and approve sales returns
          </p>
        </div>
        <Button
          onClick={fetchSalesReturns}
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
          placeholder="Search by SR number, customer, or status..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="max-w-sm"
        />
        <Search className="h-4 w-4 text-muted-foreground" />
      </div>

      <div className="bg-white border rounded-lg overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>SR Number</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Total Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created At</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">
                  Loading sales returns...
                </TableCell>
              </TableRow>
            ) : filteredReturns.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">
                  No sales returns found.
                </TableCell>
              </TableRow>
            ) : (
              currentReturns.map((order) => (
                <TableRow key={order.id}>
                  <TableCell className="font-medium">{order.sr_number}</TableCell>
                  <TableCell>{order.customer_name || 'N/A'}</TableCell>
                  <TableCell>৳{order.total_amount.toFixed(2)}</TableCell>
                  <TableCell>{getStatusBadge(order.status)}</TableCell>
                  <TableCell>{format(new Date(order.created_at), 'PPP')}</TableCell>
                  <TableCell>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleEdit(order)}
                        disabled={order.status === 'approved'}
                      >
                        <Pencil className="h-4 w-4 mr-2" /> Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openReport(order)}
                      >
                        <FileText className="h-4 w-4 mr-2" /> Report
                      </Button>
                      <Button
                        variant="default"
                        size="sm"
                        onClick={() => handleApprove(order.id)}
                        disabled={order.status === 'approved'}
                        className="bg-green-600 hover:bg-green-700 text-white"
                      >
                        <CheckCircle className="h-4 w-4 mr-2" /> Approve
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {filteredReturns.length > 0 && totalPages > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            Showing {startIndex + 1} to {Math.min(endIndex, filteredReturns.length)} of {filteredReturns.length} returns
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
        title="Sales Return Report"
        subtitle={selectedReturn ? `SR number: ${selectedReturn.sr_number}` : undefined}
        record={selectedReturn}
        open={reportOpen}
        onOpenChange={(open) => {
          setReportOpen(open);
          if (!open) {
            setSelectedReturn(null);
          }
        }}
      />
    </div>
  );
};

export default SalesReturnListPage;

