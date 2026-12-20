import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { ShoppingCart, Pencil, CheckCircle, FileText, Search, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { RecordReportDialog } from '@/components/reports/RecordReportDialog';

interface Sale {
  id: string;
  sale_number?: string;
  customer_name: string;
  net_amount: number;
  amount_due?: number;
  created_at: string;
}

const SalesListStockOutPage = () => {
  const navigate = useNavigate();
  const [sales, setSales] = useState<Sale[]>([]);
  const [filteredSales, setFilteredSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [reportOpen, setReportOpen] = useState(false);
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const itemsPerPage = 10;

  useEffect(() => {
    fetchSales();
  }, []);

  useEffect(() => {
    const searchLower = searchTerm.toLowerCase();
    const filtered = sales.filter(sale =>
      sale.customer_name.toLowerCase().includes(searchLower) ||
      (sale.sale_number ?? '').toLowerCase().includes(searchLower) ||
      sale.id.toLowerCase().includes(searchLower)
    );
    setFilteredSales(filtered);
    setCurrentPage(1);
  }, [sales, searchTerm]);

  const totalPages = Math.ceil(filteredSales.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentSales = filteredSales.slice(startIndex, endIndex);

  const fetchSales = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getSales();
      setSales(data || []);
    } catch (error) {
      console.error('Error fetching sales:', error);
      toast.error('Failed to load sales');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (sale: Sale) => {
    navigate(`/inventory/stock-out/sales?edit=${sale.id}`);
  };

  const openReport = (sale: Sale) => {
    // Fetch sale items before opening the report
    apiClient.getSaleItems(sale.id)
      .then(items => {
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
      })
      .catch(error => {
        console.error('Error fetching sale items:', error);
        toast.error('Failed to load sale items');
        // Still open the report even if items fail to load
        setSelectedSale(sale);
        setReportOpen(true);
      });
  };

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-full bg-primary/10">
          <ShoppingCart className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Sales List</h1>
          <p className="text-muted-foreground">View and manage sales transactions</p>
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
          placeholder="Search by customer name, sale number, or sale ID..."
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
              <TableHead>Sale Number</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Total Amount</TableHead>
              <TableHead>Amount Due</TableHead>
              <TableHead>Created At</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">Loading sales...</TableCell>
              </TableRow>
            ) : filteredSales.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">No sales found.</TableCell>
              </TableRow>
            ) : (
              currentSales.map((sale) => (
                <TableRow key={sale.id}>
                  <TableCell className="font-medium">{sale.sale_number ?? `${sale.id.substring(0, 8)}...`}</TableCell>
                  <TableCell>{sale.customer_name}</TableCell>
                  <TableCell>৳{sale.net_amount.toFixed(2)}</TableCell>
                  <TableCell className={(sale.amount_due ?? 0) > 0 ? 'text-red-600 font-semibold' : ''}>
                    ৳{(sale.amount_due ?? 0).toFixed(2)}
                  </TableCell>
                  <TableCell>{format(new Date(sale.created_at), 'PPP')}</TableCell>
                  <TableCell>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => openReport(sale)}>
                        <FileText className="h-4 w-4 mr-2" /> Report
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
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
        title="Sales Transaction Report"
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

export default SalesListStockOutPage;

