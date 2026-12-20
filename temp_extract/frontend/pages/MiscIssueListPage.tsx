import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { Package2, Pencil, CheckCircle, Search, RefreshCw, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { apiClient, type MiscIssue } from '@/integrations/api/client';
import { RecordReportDialog } from '@/components/reports/RecordReportDialog';

const MiscIssueListPage = () => {
  const navigate = useNavigate();
  const [issues, setIssues] = useState<MiscIssue[]>([]);
  const [filteredIssues, setFilteredIssues] = useState<MiscIssue[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedIssue, setSelectedIssue] = useState<MiscIssue | null>(null);
  const itemsPerPage = 20;

  const fetchIssues = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getMiscIssues();
      setIssues(data || []);
    } catch (error: any) {
      console.error('Error fetching misc issues:', error);
      toast.error(error?.message || 'Failed to load misc issues');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIssues();
  }, []);

  useEffect(() => {
    if (!searchTerm) {
      setFilteredIssues(issues);
      return;
    }
    const lower = searchTerm.toLowerCase();
    const filtered = issues.filter((item) =>
      item.mi_number?.toLowerCase().includes(lower) ||
      item.status.toLowerCase().includes(lower)
    );
    setFilteredIssues(filtered);
    setCurrentPage(1); // Reset to first page when search changes
  }, [searchTerm, issues]);

  const handleApprove = async (issueId: string) => {
    if (!confirm('Approve this misc issue? Stock will be deducted.')) {
      return;
    }
    try {
      setLoading(true);
      await apiClient.approveMiscIssue(issueId);
      toast.success('Misc issue approved');
      fetchIssues();
    } catch (error: any) {
      console.error('Error approving misc issue:', error);
      toast.error(error?.message || 'Failed to approve misc issue');
      setLoading(false);
    }
  };

  const openReport = async (issue: MiscIssue) => {
    // If items are missing or empty, fetch the full record with items
    if (!issue.items || issue.items.length === 0) {
      try {
        const fullRecord = await apiClient.getMiscIssue(issue.id);
        setSelectedIssue(fullRecord);
        setReportOpen(true);
      } catch (error) {
        console.error('Error fetching misc issue details:', error);
        toast.error('Failed to load misc issue details');
        setSelectedIssue(issue);
        setReportOpen(true);
      }
    } else {
      setSelectedIssue(issue);
      setReportOpen(true);
    }
  };

  // Pagination
  const totalPages = Math.ceil(filteredIssues.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedIssues = filteredIssues.slice(startIndex, endIndex);

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-full bg-primary/10">
          <Package2 className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Misc Issue List</h1>
          <p className="text-muted-foreground">View and manage miscellaneous issue orders</p>
        </div>
        <Button
          onClick={fetchIssues}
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
          placeholder="Search by issue number or status..."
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
              <TableHead>Issue Number</TableHead>
              <TableHead>Total Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created At</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8">Loading misc issues...</TableCell>
              </TableRow>
            ) : paginatedIssues.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8">
                  No misc issue orders found.
                </TableCell>
              </TableRow>
            ) : (
              paginatedIssues.map((item) => {
                const statusBadge =
                  item.status === 'approved'
                    ? <Badge variant="default" className="bg-green-100 text-green-800">Approved</Badge>
                    : <Badge variant="secondary" className="bg-yellow-100 text-yellow-800">Pending</Badge>;

                return (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">{item.mi_number}</TableCell>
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
      {filteredIssues.length > 0 && totalPages > 0 && (
        <div className="flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            Showing {startIndex + 1} to {Math.min(endIndex, filteredIssues.length)} of {filteredIssues.length} misc issues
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
        title="Misc Issue Report"
        subtitle={selectedIssue ? `Issue number: ${selectedIssue.mi_number}` : undefined}
        record={selectedIssue}
        open={reportOpen}
        onOpenChange={(open) => {
          setReportOpen(open);
          if (!open) {
            setSelectedIssue(null);
          }
        }}
      />
    </div>
  );
};

export default MiscIssueListPage;
