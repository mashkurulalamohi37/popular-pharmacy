import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, type OpeningStock } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { Warehouse, Pencil, CheckCircle, FileText, Search, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { RecordReportDialog } from '@/components/reports/RecordReportDialog';

const OpeningStockListPage = () => {
  const navigate = useNavigate();
  const [openingStocks, setOpeningStocks] = useState<OpeningStock[]>([]);
  const [filteredStocks, setFilteredStocks] = useState<OpeningStock[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedStock, setSelectedStock] = useState<OpeningStock | null>(null);
  const itemsPerPage = 10;

  useEffect(() => {
    fetchOpeningStocks();
  }, []);

  useEffect(() => {
    const filtered = openingStocks.filter(order =>
      order.os_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.status.toLowerCase().includes(searchTerm.toLowerCase())
    );
    setFilteredStocks(filtered);
    setCurrentPage(1);
  }, [openingStocks, searchTerm]);

  const totalPages = Math.ceil(filteredStocks.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentStocks = filteredStocks.slice(startIndex, endIndex);

  const fetchOpeningStocks = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getOpeningStocks();
      setOpeningStocks(data || []);
    } catch (error) {
      console.error('Error fetching opening stocks:', error);
      toast.error('Failed to load opening stocks');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (order: OpeningStock) => {
    navigate(`/inventory/stock-in/opening-stock?edit=${order.id}`);
  };

  const handleApprove = async (orderId: string) => {
    if (!confirm('Are you sure you want to approve this opening stock? This will update the stock.')) {
      return;
    }

    try {
      await apiClient.approveOpeningStock(orderId);
      toast.success('Opening stock approved and stock updated!');
      fetchOpeningStocks();
    } catch (error: any) {
      console.error('Error approving opening stock:', error);
      toast.error(error.message || 'Failed to approve opening stock');
    }
  };

  const openReport = async (order: OpeningStock) => {
    // If items are missing or empty, fetch the full record with items
    if (!order.items || order.items.length === 0) {
      try {
        const fullRecord = await apiClient.getOpeningStock(order.id);
        setSelectedStock(fullRecord);
        setReportOpen(true);
      } catch (error) {
        console.error('Error fetching opening stock details:', error);
        toast.error('Failed to load opening stock details');
        setSelectedStock(order);
        setReportOpen(true);
      }
    } else {
      setSelectedStock(order);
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
          <Warehouse className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Opening Stock List</h1>
          <p className="text-muted-foreground">Manage and approve opening stock entries</p>
        </div>
        <Button
          onClick={fetchOpeningStocks}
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
          placeholder="Search by OS number or status..."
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
              <TableHead>OS Number</TableHead>
              <TableHead>Total Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created At</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8">Loading opening stocks...</TableCell>
              </TableRow>
            ) : filteredStocks.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8">No opening stocks found.</TableCell>
              </TableRow>
            ) : (
              currentStocks.map((order) => (
                <TableRow key={order.id}>
                  <TableCell className="font-medium">{order.os_number}</TableCell>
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
                      <Button variant="outline" size="sm" onClick={() => openReport(order)}>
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

      {filteredStocks.length > 0 && totalPages > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            Showing {startIndex + 1} to {Math.min(endIndex, filteredStocks.length)} of {filteredStocks.length} orders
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
        title="Opening Stock Report"
        subtitle={selectedStock ? `OS number: ${selectedStock.os_number}` : undefined}
        record={selectedStock}
        open={reportOpen}
        onOpenChange={(open) => {
          setReportOpen(open);
          if (!open) {
            setSelectedStock(null);
          }
        }}
      />
    </div>
  );
};

export default OpeningStockListPage;

