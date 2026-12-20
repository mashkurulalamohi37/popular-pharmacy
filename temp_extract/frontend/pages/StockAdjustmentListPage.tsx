import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, type StockAdjustment } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { Settings, Pencil, CheckCircle, FileText, Search, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { RecordReportDialog } from '@/components/reports/RecordReportDialog';

const StockAdjustmentListPage = () => {
  const navigate = useNavigate();
  const [adjustments, setAdjustments] = useState<StockAdjustment[]>([]);
  const [filteredAdjustments, setFilteredAdjustments] = useState<StockAdjustment[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedAdjustment, setSelectedAdjustment] = useState<StockAdjustment | null>(null);
  const itemsPerPage = 10;

  useEffect(() => {
    fetchStockAdjustments();
  }, []);

  useEffect(() => {
    const filtered = adjustments.filter(order =>
      order.sa_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.adjustment_type.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.status.toLowerCase().includes(searchTerm.toLowerCase())
    );
    setFilteredAdjustments(filtered);
    setCurrentPage(1);
  }, [adjustments, searchTerm]);

  const totalPages = Math.ceil(filteredAdjustments.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentAdjustments = filteredAdjustments.slice(startIndex, endIndex);

  const fetchStockAdjustments = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getStockAdjustments();
      setAdjustments(data || []);
    } catch (error) {
      console.error('Error fetching stock adjustments:', error);
      toast.error('Failed to load stock adjustments');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (order: StockAdjustment) => {
    navigate(`/inventory/stock-in/stock-adjustment?edit=${order.id}`);
  };

  const handleApprove = async (orderId: string) => {
    if (!confirm('Are you sure you want to approve this stock adjustment? This will update the stock.')) {
      return;
    }

    try {
      await apiClient.approveStockAdjustment(orderId);
      toast.success('Stock adjustment approved and stock updated!');
      fetchStockAdjustments();
    } catch (error: any) {
      console.error('Error approving stock adjustment:', error);
      toast.error(error.message || 'Failed to approve stock adjustment');
    }
  };

  const openReport = async (order: StockAdjustment) => {
    // If items are missing or empty, fetch the full record with items
    if (!order.items || order.items.length === 0) {
      try {
        const fullRecord = await apiClient.getStockAdjustment(order.id);
        setSelectedAdjustment(fullRecord);
        setReportOpen(true);
      } catch (error) {
        console.error('Error fetching stock adjustment details:', error);
        toast.error('Failed to load stock adjustment details');
        setSelectedAdjustment(order);
        setReportOpen(true);
      }
    } else {
      setSelectedAdjustment(order);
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

  const getTypeBadge = (type: string) => {
    switch (type) {
      case 'increase':
        return <Badge variant="default" className="bg-blue-100 text-blue-800">Increase</Badge>;
      case 'decrease':
        return <Badge variant="destructive" className="bg-red-100 text-red-800">Decrease</Badge>;
      default:
        return <Badge variant="outline">{type}</Badge>;
    }
  };

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-full bg-primary/10">
          <Settings className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Stock Adjustment List</h1>
          <p className="text-muted-foreground">Manage and approve stock adjustments</p>
        </div>
        <Button
          onClick={fetchStockAdjustments}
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
          placeholder="Search by SA number, type, or status..."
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
              <TableHead>SA Number</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Quantity</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created At</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">Loading stock adjustments...</TableCell>
              </TableRow>
            ) : filteredAdjustments.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">No stock adjustments found.</TableCell>
              </TableRow>
            ) : (
              currentAdjustments.map((order) => (
                <TableRow key={order.id}>
                  <TableCell className="font-medium">{order.sa_number}</TableCell>
                  <TableCell>{getTypeBadge(order.adjustment_type)}</TableCell>
                  <TableCell>{order.items?.reduce((sum, item) => sum + item.quantity, 0) || 0}</TableCell>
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

      {filteredAdjustments.length > 0 && totalPages > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            Showing {startIndex + 1} to {Math.min(endIndex, filteredAdjustments.length)} of {filteredAdjustments.length} adjustments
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
        title="Stock Adjustment Report"
        subtitle={selectedAdjustment ? `SA number: ${selectedAdjustment.sa_number}` : undefined}
        record={selectedAdjustment}
        open={reportOpen}
        onOpenChange={(open) => {
          setReportOpen(open);
          if (!open) {
            setSelectedAdjustment(null);
          }
        }}
      />
    </div>
  );
};

export default StockAdjustmentListPage;

