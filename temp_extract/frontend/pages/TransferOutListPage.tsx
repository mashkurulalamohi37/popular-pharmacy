import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { ArrowRightLeft, Pencil, CheckCircle, Search, RefreshCw, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { apiClient, type TransferOut } from '@/integrations/api/client';
import { RecordReportDialog } from '@/components/reports/RecordReportDialog';

const TransferOutListPage = () => {
  const navigate = useNavigate();
  const [transfers, setTransfers] = useState<TransferOut[]>([]);
  const [filteredTransfers, setFilteredTransfers] = useState<TransferOut[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedTransfer, setSelectedTransfer] = useState<TransferOut | null>(null);
  const itemsPerPage = 20;

  const fetchTransfers = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getTransferOuts();
      setTransfers(data || []);
    } catch (error: any) {
      console.error('Error fetching transfer outs:', error);
      toast.error(error?.message || 'Failed to load transfer outs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTransfers();
  }, []);

  useEffect(() => {
    if (!searchTerm) {
      setFilteredTransfers(transfers);
      return;
    }
    const lower = searchTerm.toLowerCase();
    const filtered = transfers.filter((item) =>
      item.to_number?.toLowerCase().includes(lower) ||
      item.to_store?.toLowerCase().includes(lower) ||
      item.status.toLowerCase().includes(lower)
    );
    setFilteredTransfers(filtered);
    setCurrentPage(1); // Reset to first page when search changes
  }, [searchTerm, transfers]);

  const handleApprove = async (transferId: string) => {
    if (!confirm('Approve this transfer out? Stock will be deducted.')) {
      return;
    }
    try {
      setLoading(true);
      await apiClient.approveTransferOut(transferId);
      toast.success('Transfer out approved');
      fetchTransfers();
    } catch (error: any) {
      console.error('Error approving transfer out:', error);
      toast.error(error?.message || 'Failed to approve transfer out');
      setLoading(false);
    }
  };

  const openReport = async (transfer: TransferOut) => {
    // If items are missing or empty, fetch the full record with items
    if (!transfer.items || transfer.items.length === 0) {
      try {
        const fullRecord = await apiClient.getTransferOut(transfer.id);
        setSelectedTransfer(fullRecord);
        setReportOpen(true);
      } catch (error) {
        console.error('Error fetching transfer out details:', error);
        toast.error('Failed to load transfer out details');
        setSelectedTransfer(transfer);
        setReportOpen(true);
      }
    } else {
      setSelectedTransfer(transfer);
      setReportOpen(true);
    }
  };

  // Pagination
  const totalPages = Math.ceil(filteredTransfers.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedTransfers = filteredTransfers.slice(startIndex, endIndex);

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-full bg-primary/10">
          <ArrowRightLeft className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Transfer Out List</h1>
          <p className="text-muted-foreground">View and manage transfer out orders</p>
        </div>
        <Button
          onClick={fetchTransfers}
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
          placeholder="Search by transfer number, to store, or status..."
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
              <TableHead>Transfer Number</TableHead>
              <TableHead>To Store</TableHead>
              <TableHead>Total Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created At</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">Loading transfer outs...</TableCell>
              </TableRow>
            ) : paginatedTransfers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">
                  No transfer out orders found.
                </TableCell>
              </TableRow>
            ) : (
              paginatedTransfers.map((item) => {
                const statusBadge =
                  item.status === 'approved'
                    ? <Badge variant="default" className="bg-green-100 text-green-800">Approved</Badge>
                    : <Badge variant="secondary" className="bg-yellow-100 text-yellow-800">Pending</Badge>;

                return (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">{item.to_number}</TableCell>
                    <TableCell>{item.to_store}</TableCell>
                    <TableCell>৳{(item.total_amount ?? 0).toFixed(2)}</TableCell>
                    <TableCell>{statusBadge}</TableCell>
                    <TableCell>{format(new Date(item.created_at), 'PPP')}</TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openReport(item)}
                        >
                          <FileText className="h-4 w-4 mr-2" /> Report
                        </Button>
                        {item.status !== 'approved' && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleApprove(item.id)}
                            className="text-green-600 hover:text-green-700"
                          >
                            <CheckCircle className="h-4 w-4 mr-2" /> Approve
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      {filteredTransfers.length > 0 && totalPages > 0 && (
        <div className="flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            Showing {startIndex + 1} to {Math.min(endIndex, filteredTransfers.length)} of {filteredTransfers.length} transfer outs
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
        title="Transfer Out Report"
        subtitle={selectedTransfer ? `Transfer number: ${selectedTransfer.to_number}` : undefined}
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

export default TransferOutListPage;
