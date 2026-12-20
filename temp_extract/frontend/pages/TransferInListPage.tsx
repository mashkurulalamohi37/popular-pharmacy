import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, type TransferIn } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { ArrowRightLeft, Pencil, CheckCircle, FileText, Search, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { RecordReportDialog } from '@/components/reports/RecordReportDialog';

const TransferInListPage = () => {
  const navigate = useNavigate();
  const [transferIns, setTransferIns] = useState<TransferIn[]>([]);
  const [filteredTransfers, setFilteredTransfers] = useState<TransferIn[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedTransfer, setSelectedTransfer] = useState<TransferIn | null>(null);
  const itemsPerPage = 10;

  useEffect(() => {
    fetchTransferIns();
  }, []);

  useEffect(() => {
    const filtered = transferIns.filter(order =>
      order.ti_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.from_store.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.status.toLowerCase().includes(searchTerm.toLowerCase())
    );
    setFilteredTransfers(filtered);
    setCurrentPage(1);
  }, [transferIns, searchTerm]);

  const totalPages = Math.ceil(filteredTransfers.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentTransfers = filteredTransfers.slice(startIndex, endIndex);

  const fetchTransferIns = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getTransferIns();
      setTransferIns(data || []);
    } catch (error) {
      console.error('Error fetching transfer ins:', error);
      toast.error('Failed to load transfer ins');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (order: TransferIn) => {
    navigate(`/inventory/stock-in/transfer-in?edit=${order.id}`);
  };

  const handleApprove = async (orderId: string) => {
    if (!confirm('Are you sure you want to approve this transfer in? This will update the stock.')) {
      return;
    }

    try {
      await apiClient.approveTransferIn(orderId);
      toast.success('Transfer in approved and stock updated!');
      fetchTransferIns();
    } catch (error: any) {
      console.error('Error approving transfer in:', error);
      toast.error(error.message || 'Failed to approve transfer in');
    }
  };

  const openReport = async (order: TransferIn) => {
    // If items are missing or empty, fetch the full record with items
    if (!order.items || order.items.length === 0) {
      try {
        const fullRecord = await apiClient.getTransferIn(order.id);
        setSelectedTransfer(fullRecord);
        setReportOpen(true);
      } catch (error) {
        console.error('Error fetching transfer in details:', error);
        toast.error('Failed to load transfer details');
        setSelectedTransfer(order);
        setReportOpen(true);
      }
    } else {
      setSelectedTransfer(order);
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
          <ArrowRightLeft className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Transfer In List</h1>
          <p className="text-muted-foreground">Manage and approve transfer in orders</p>
        </div>
        <Button
          onClick={fetchTransferIns}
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
          placeholder="Search by TI number, store, or status..."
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
              <TableHead>TI Number</TableHead>
              <TableHead>From Store</TableHead>
              <TableHead>Total Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created At</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">Loading transfer ins...</TableCell>
              </TableRow>
            ) : filteredTransfers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">No transfer ins found.</TableCell>
              </TableRow>
            ) : (
              currentTransfers.map((order) => (
                <TableRow key={order.id}>
                  <TableCell className="font-medium">{order.ti_number}</TableCell>
                  <TableCell>{order.from_store}</TableCell>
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

      {filteredTransfers.length > 0 && totalPages > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            Showing {startIndex + 1} to {Math.min(endIndex, filteredTransfers.length)} of {filteredTransfers.length} transfers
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
        title="Transfer In Report"
        subtitle={selectedTransfer ? `TI number: ${selectedTransfer.ti_number}` : undefined}
        record={selectedTransfer}
        open={reportOpen}
        onOpenChange={(open) => {
          setReportOpen(open);
          if (!open) {
            setSelectedTransfer(null);
          }
        }}
      />
    </div>
  );
};

export default TransferInListPage;

