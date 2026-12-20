import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { Settings, Pencil, CheckCircle, Search, RefreshCw, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { apiClient, type ProductionOut } from '@/integrations/api/client';
import { RecordReportDialog } from '@/components/reports/RecordReportDialog';

const ProductionOutListPage = () => {
  const navigate = useNavigate();
  const [productions, setProductions] = useState<ProductionOut[]>([]);
  const [filteredProductions, setFilteredProductions] = useState<ProductionOut[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedProduction, setSelectedProduction] = useState<ProductionOut | null>(null);
  const itemsPerPage = 20;

  const fetchProductions = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getProductionOuts();
      setProductions(data || []);
    } catch (error: any) {
      console.error('Error fetching production outs:', error);
      toast.error(error?.message || 'Failed to load production outs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProductions();
  }, []);

  useEffect(() => {
    if (!searchTerm) {
      setFilteredProductions(productions);
      return;
    }
    const lower = searchTerm.toLowerCase();
    const filtered = productions.filter((item) =>
      item.po_number?.toLowerCase().includes(lower) ||
      item.production_order?.toLowerCase().includes(lower) ||
      item.status.toLowerCase().includes(lower)
    );
    setFilteredProductions(filtered);
    setCurrentPage(1); // Reset to first page when search changes
  }, [searchTerm, productions]);

  const handleApprove = async (productionId: string) => {
    if (!confirm('Approve this production out? Stock will be deducted.')) {
      return;
    }
    try {
      setLoading(true);
      await apiClient.approveProductionOut(productionId);
      toast.success('Production out approved');
      fetchProductions();
    } catch (error: any) {
      console.error('Error approving production out:', error);
      toast.error(error?.message || 'Failed to approve production out');
      setLoading(false);
    }
  };

  const openReport = async (production: ProductionOut) => {
    // If items are missing or empty, fetch the full record with items
    if (!production.items || production.items.length === 0) {
      try {
        const fullRecord = await apiClient.getProductionOut(production.id);
        setSelectedProduction(fullRecord);
        setReportOpen(true);
      } catch (error) {
        console.error('Error fetching production out details:', error);
        toast.error('Failed to load production out details');
        setSelectedProduction(production);
        setReportOpen(true);
      }
    } else {
      setSelectedProduction(production);
      setReportOpen(true);
    }
  };

  // Pagination
  const totalPages = Math.ceil(filteredProductions.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedProductions = filteredProductions.slice(startIndex, endIndex);

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-full bg-primary/10">
          <Settings className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Production Out List</h1>
          <p className="text-muted-foreground">View and manage production out/consume orders</p>
        </div>
        <Button
          onClick={fetchProductions}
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
          placeholder="Search by PO number, production order, or status..."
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
              <TableHead>PO Number</TableHead>
              <TableHead>Production Order</TableHead>
              <TableHead>Total Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created At</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">Loading production outs...</TableCell>
              </TableRow>
            ) : paginatedProductions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">
                  No production out orders found.
                </TableCell>
              </TableRow>
            ) : (
              paginatedProductions.map((item) => {
                const statusBadge =
                  item.status === 'approved'
                    ? <Badge variant="default" className="bg-green-100 text-green-800">Approved</Badge>
                    : <Badge variant="secondary" className="bg-yellow-100 text-yellow-800">Pending</Badge>;

                return (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">{item.po_number}</TableCell>
                    <TableCell>{item.production_order || '-'}</TableCell>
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
      {filteredProductions.length > 0 && totalPages > 0 && (
        <div className="flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            Showing {startIndex + 1} to {Math.min(endIndex, filteredProductions.length)} of {filteredProductions.length} production outs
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
        title="Production Out Report"
        subtitle={selectedProduction ? `Production number: ${selectedProduction.po_number}` : undefined}
        record={selectedProduction}
        open={reportOpen}
        onOpenChange={(open) => {
          setReportOpen(open);
          if (!open) {
            setSelectedProduction(null);
          }
        }}
      />
    </div>
  );
};

export default ProductionOutListPage;
