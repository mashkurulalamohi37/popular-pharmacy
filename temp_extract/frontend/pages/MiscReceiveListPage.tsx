import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, type MiscReceive } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { Package2, Pencil, CheckCircle, FileText, Search, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { RecordReportDialog } from '@/components/reports/RecordReportDialog';

const MiscReceiveListPage = () => {
  const navigate = useNavigate();
  const [miscReceives, setMiscReceives] = useState<MiscReceive[]>([]);
  const [filteredReceives, setFilteredReceives] = useState<MiscReceive[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<MiscReceive | null>(null);
  const itemsPerPage = 10;

  useEffect(() => {
    fetchMiscReceives();
  }, []);

  useEffect(() => {
    const filtered = miscReceives.filter(order =>
      order.mr_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.source?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.status.toLowerCase().includes(searchTerm.toLowerCase())
    );
    setFilteredReceives(filtered);
    setCurrentPage(1);
  }, [miscReceives, searchTerm]);

  const totalPages = Math.ceil(filteredReceives.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentReceives = filteredReceives.slice(startIndex, endIndex);

  const fetchMiscReceives = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getMiscReceives();
      setMiscReceives(data || []);
    } catch (error) {
      console.error('Error fetching misc receives:', error);
      toast.error('Failed to load misc receives');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (order: MiscReceive) => {
    navigate(`/inventory/stock-in/misc-receive?edit=${order.id}`);
  };

  const handleApprove = async (orderId: string) => {
    if (!confirm('Are you sure you want to approve this misc receive? This will update the stock.')) {
      return;
    }

    try {
      await apiClient.approveMiscReceive(orderId);
      toast.success('Misc receive approved and stock updated!');
      fetchMiscReceives();
    } catch (error: any) {
      console.error('Error approving misc receive:', error);
      toast.error(error.message || 'Failed to approve misc receive');
    }
  };

  const openReport = async (order: MiscReceive) => {
    // If items are missing or empty, fetch the full record with items
    if (!order.items || order.items.length === 0) {
      try {
        const fullRecord = await apiClient.getMiscReceive(order.id);
        setSelectedRecord(fullRecord);
        setReportOpen(true);
      } catch (error) {
        console.error('Error fetching misc receive details:', error);
        toast.error('Failed to load misc receive details');
        setSelectedRecord(order);
        setReportOpen(true);
      }
    } else {
      setSelectedRecord(order);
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
          <Package2 className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Misc Receive List</h1>
          <p className="text-muted-foreground">Manage and approve miscellaneous receive orders</p>
        </div>
        <Button
          onClick={fetchMiscReceives}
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
          placeholder="Search by MR number, source, or status..."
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
              <TableHead>MR Number</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Quantity</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created At</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">Loading misc receives...</TableCell>
              </TableRow>
            ) : filteredReceives.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">No misc receives found.</TableCell>
              </TableRow>
            ) : (
              currentReceives.map((order) => (
                <TableRow key={order.id}>
                  <TableCell className="font-medium">{order.mr_number}</TableCell>
                  <TableCell>{order.source || 'N/A'}</TableCell>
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

      {filteredReceives.length > 0 && totalPages > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            Showing {startIndex + 1} to {Math.min(endIndex, filteredReceives.length)} of {filteredReceives.length} receives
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
        title="Misc Receive Report"
        subtitle={selectedRecord ? `MR number: ${selectedRecord.mr_number}` : undefined}
        record={selectedRecord}
        open={reportOpen}
        onOpenChange={(open) => {
          setReportOpen(open);
          if (!open) {
            setSelectedRecord(null);
          }
        }}
      />
    </div>
  );
};

export default MiscReceiveListPage;

