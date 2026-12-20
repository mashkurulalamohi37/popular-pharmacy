import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { RotateCcw, Pencil, CheckCircle, FileText, Search, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { apiClient, type SupplierReturn } from '@/integrations/api/client';
import { RecordReportDialog } from '@/components/reports/RecordReportDialog';

const SupplierReturnListPage = () => {
  const navigate = useNavigate();
  const [returns, setReturns] = useState<SupplierReturn[]>([]);
  const [filteredReturns, setFilteredReturns] = useState<SupplierReturn[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedReturn, setSelectedReturn] = useState<SupplierReturn | null>(null);
  const itemsPerPage = 20;

  const fetchReturns = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getSupplierReturns();
      setReturns(data || []);
    } catch (error: any) {
      console.error('Error fetching supplier returns:', error);
      toast.error(error?.message || 'Failed to load supplier returns');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReturns();
  }, []);

  useEffect(() => {
    if (!searchTerm) {
      setFilteredReturns(returns);
      return;
    }
    const lower = searchTerm.toLowerCase();
    const filtered = returns.filter((item) =>
      item.return_number.toLowerCase().includes(lower) ||
      item.supplier_name?.toLowerCase().includes(lower) ||
      item.status.toLowerCase().includes(lower)
    );
    setFilteredReturns(filtered);
    setCurrentPage(1); // Reset to first page when search changes
  }, [searchTerm, returns]);

  // Pagination
  const totalPages = Math.ceil(filteredReturns.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedReturns = filteredReturns.slice(startIndex, endIndex);

  const handleApprove = async (returnId: string) => {
    if (!confirm('Approve this supplier return? Stock will be deducted.')) {
      return;
    }
    try {
      setLoading(true);
      await apiClient.approveSupplierReturn(returnId);
      toast.success('Supplier return approved');
      fetchReturns();
    } catch (error: any) {
      console.error('Error approving supplier return:', error);
      toast.error(error?.message || 'Failed to approve supplier return');
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-full bg-primary/10">
          <RotateCcw className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Supplier Return List</h1>
          <p className="text-muted-foreground">View and manage supplier returns</p>
        </div>
        <Button
          onClick={fetchReturns}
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
          placeholder="Search by return number, supplier, or status..."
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
              <TableHead>Return Number</TableHead>
              <TableHead>Supplier</TableHead>
              <TableHead>Total Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created At</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">Loading supplier returns...</TableCell>
              </TableRow>
            ) : paginatedReturns.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">
                  No supplier returns found.
                </TableCell>
              </TableRow>
            ) : (
              paginatedReturns.map((item) => {
                const statusBadge =
                  item.status === 'approved'
                    ? <Badge variant="default" className="bg-green-100 text-green-800">Approved</Badge>
                    : <Badge variant="secondary" className="bg-yellow-100 text-yellow-800">Pending</Badge>;

                return (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">{item.return_number}</TableCell>
                    <TableCell>{item.supplier_name}</TableCell>
                    <TableCell>৳{(item.total_amount ?? 0).toFixed(2)}</TableCell>
                    <TableCell>{statusBadge}</TableCell>
                    <TableCell>{format(new Date(item.created_at), 'PPP')}</TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/inventory/stock-out/supplier-return?edit=${item.id}`)}
                        >
                          <Pencil className="h-4 w-4 mr-2" /> Edit
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={async () => {
                            // If items are missing or empty, fetch the full record with items
                            if (!item.items || item.items.length === 0) {
                              try {
                                const fullRecord = await apiClient.getSupplierReturn(item.id);
                                setSelectedReturn(fullRecord);
                                setReportOpen(true);
                              } catch (error) {
                                console.error('Error fetching supplier return details:', error);
                                toast.error('Failed to load supplier return details');
                                // Still open with available data
                                setSelectedReturn(item);
                                setReportOpen(true);
                              }
                            } else {
                              setSelectedReturn(item);
                              setReportOpen(true);
                            }
                          }}
                        >
                          <FileText className="h-4 w-4 mr-2" /> Report
                        </Button>
                        <Button
                          variant="default"
                          size="sm"
                          className="bg-green-600 hover:bg-green-700 text-white"
                          disabled={item.status === 'approved'}
                          onClick={() => handleApprove(item.id)}
                        >
                          <CheckCircle className="h-4 w-4 mr-2" /> Approve
                        </Button>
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
      {filteredReturns.length > 0 && totalPages > 0 && (
        <div className="flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            Showing {startIndex + 1} to {Math.min(endIndex, filteredReturns.length)} of {filteredReturns.length} supplier returns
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
        title="Supplier Return Report"
        subtitle={selectedReturn ? `Return number: ${selectedReturn.return_number}` : undefined}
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

export default SupplierReturnListPage;

