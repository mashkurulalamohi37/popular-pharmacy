import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiClient } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { FileText, Calendar, Package, ShoppingCart, TrendingUp, AlertTriangle, BarChart3, PieChart, LineChart, ChevronRight, RefreshCw, Download, TrendingDown, DollarSign, Activity, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { format } from 'date-fns';
import jsPDF from 'jspdf';
// @ts-ignore - jspdf-autotable extends jsPDF
import autoTable from 'jspdf-autotable';

const Reports = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reportData, setReportData] = useState<any[]>([]);
  const [filteredReportData, setFilteredReportData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<any>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const itemsPerPage = 10;
  
  // Lookup maps for IDs to names
  const [productsMap, setProductsMap] = useState<Map<string, any>>(new Map());
  const [customersMap, setCustomersMap] = useState<Map<string, any>>(new Map());
  const [suppliersMap, setSuppliersMap] = useState<Map<string, any>>(new Map());
  const [storesMap, setStoresMap] = useState<Map<string, any>>(new Map());
  const [categoriesMap, setCategoriesMap] = useState<Map<string, any>>(new Map());

  // Determine active view based on current path
  const getActiveView = () => {
    if (location.pathname === '/reports') {
      navigate('/reports/inventory', { replace: true });
      return 'inventory';
    }
    if (location.pathname.startsWith('/reports/')) {
      return location.pathname.split('/')[2] || 'inventory';
    }
    return 'inventory';
  };

  const [activeView, setActiveView] = useState<string>(getActiveView());

  useEffect(() => {
    setActiveView(getActiveView());
  }, [location.pathname]);

  // Set default dates to today
  useEffect(() => {
    const today = new Date().toISOString().split('T')[0];
    setStartDate(today);
    setEndDate(today);
  }, []);

  // Load lookup data for ID to name conversion
  useEffect(() => {
    const loadLookupData = async () => {
      try {
        // Load products
        const products = await apiClient.getProducts();
        const productsMap = new Map(products.map((p: any) => [p.id, p]));
        setProductsMap(productsMap);

        // Load customers
        const customers = await apiClient.getCustomers();
        const customersMap = new Map(customers.map((c: any) => [c.id, c]));
        setCustomersMap(customersMap);

        // Load suppliers
        const suppliers = await apiClient.getSuppliers();
        const suppliersMap = new Map(suppliers.map((s: any) => [s.id, s]));
        setSuppliersMap(suppliersMap);

        // Load stores/companies
        const companies = await apiClient.getCompanies();
        const storesMap = new Map(companies.map((c: any) => [c.id, c]));
        setStoresMap(storesMap);

        // Load categories
        const categories = await apiClient.getCategories();
        const categoriesMap = new Map(categories.map((c: any) => [c.id, c]));
        setCategoriesMap(categoriesMap);
      } catch (error) {
        console.error('Error loading lookup data:', error);
      }
    };
    loadLookupData();
  }, []);

  // Filter report data based on search query
  useEffect(() => {
    if (!searchQuery.trim()) {
      setFilteredReportData(reportData);
      setCurrentPage(1);
      return;
    }

    const query = searchQuery.toLowerCase();
    const filtered = reportData.filter((row) => {
      return Object.values(row).some((value) => {
        if (value === null || value === undefined) return false;
        const strValue = String(value).toLowerCase();
        return strValue.includes(query);
      });
    });
    setFilteredReportData(filtered);
    setCurrentPage(1);
  }, [searchQuery, reportData]);

  const reportTypes = [
    { value: 'inventory', label: 'Inventory Report', description: 'Complete inventory overview with stock levels', icon: Package, hasChevron: true, color: 'bg-green-500' },
    { value: 'sales', label: 'Sales Report', description: 'Sales performance and revenue analysis', icon: ShoppingCart, hasChevron: true, color: 'bg-blue-500' },
    { value: 'stock-movement', label: 'Stock Movement Report', description: 'Track all stock in and out transactions', icon: TrendingUp, hasChevron: true, color: 'bg-purple-500' },
    { value: 'low-stock', label: 'Low Stock Alert Report', description: 'Products below minimum stock levels', icon: AlertTriangle, hasChevron: true, color: 'bg-red-500' },
    { value: 'profit-loss', label: 'Profit & Loss Report', description: 'Financial performance analysis', icon: BarChart3, hasChevron: false, color: 'bg-indigo-500' },
    { value: 'category-analysis', label: 'Category Analysis', description: 'Performance by product categories', icon: PieChart, hasChevron: false, color: 'bg-cyan-500' },
    { value: 'trend-analysis', label: 'Trend Analysis', description: 'Sales and inventory trends over time', icon: LineChart, hasChevron: false, color: 'bg-orange-500' },
  ];

  // Function to replace IDs with names
  const replaceIdsWithNames = async (data: any[]): Promise<any[]> => {
    return data.map((row: any) => {
      const processedRow = { ...row };
      
      // Replace product_id with product name
      if (row.product_id && productsMap.has(row.product_id)) {
        const product = productsMap.get(row.product_id);
        processedRow.product_name = product.name || product.sku || 'Unknown Product';
        delete processedRow.product_id;
      }
      
      // Replace customer_id with customer name
      if (row.customer_id && customersMap.has(row.customer_id)) {
        const customer = customersMap.get(row.customer_id);
        processedRow.customer_name = customer.name || customer.full_name || 'Unknown Customer';
        processedRow.customer_phone = customer.phone || '';
        processedRow.customer_email = customer.email || '';
        delete processedRow.customer_id;
      }
      
      // Replace supplier_id with supplier name
      if (row.supplier_id && suppliersMap.has(row.supplier_id)) {
        const supplier = suppliersMap.get(row.supplier_id);
        processedRow.supplier_name = supplier.name || 'Unknown Supplier';
        processedRow.supplier_phone = supplier.phone || '';
        delete processedRow.supplier_id;
      }
      
      // Replace store_id with store name
      if (row.store_id && storesMap.has(row.store_id)) {
        const store = storesMap.get(row.store_id);
        processedRow.store_name = store.name || 'Unknown Store';
        delete processedRow.store_id;
      }
      
      // Replace category_id with category name
      if (row.category_id && categoriesMap.has(row.category_id)) {
        const category = categoriesMap.get(row.category_id);
        processedRow.category_name = category.name || 'Unknown Category';
        delete processedRow.category_id;
      }
      
      // Remove other ID fields that shouldn't be shown
      delete processedRow.id;
      delete processedRow.created_by;
      delete processedRow.updated_by;
      
      return processedRow;
    });
  };

  const generateReport = async () => {
    setLoading(true);
    try {
      let data;
      let summaryData: any = {};
      
      switch (activeView) {
        case 'inventory':
          data = await apiClient.getProducts();
          summaryData = {
            totalProducts: data.length,
            totalStock: data.reduce((sum: number, p: any) => sum + (p.stock_quantity || 0), 0),
            totalValue: data.reduce((sum: number, p: any) => sum + ((p.stock_quantity || 0) * (p.cost_price || 0)), 0),
            lowStockItems: data.filter((p: any) => p.stock_quantity <= (p.min_stock_level || 0)).length
          };
          break;
          
        case 'sales':
          const salesReport = await apiClient.getSalesReport({
            startDate: startDate || undefined,
            endDate: endDate || undefined,
          });
          data = salesReport.records || [];
          summaryData = {
            totalSales: salesReport.summary.total_sales,
            totalRevenue: salesReport.summary.total_revenue,
            totalTransactions: salesReport.summary.total_sales,
            totalPaid: salesReport.summary.total_paid,
            totalDue: salesReport.summary.total_due,
            totalDiscount: salesReport.summary.total_discount,
            totalTax: salesReport.summary.total_tax,
            averageSale: salesReport.summary.average_sale,
            periodStart: salesReport.summary.earliest_sale
              ? format(new Date(salesReport.summary.earliest_sale), 'PPP')
              : 'N/A',
            periodEnd: salesReport.summary.latest_sale
              ? format(new Date(salesReport.summary.latest_sale), 'PPP')
              : 'N/A',
          };
          break;
          
        case 'stock-movement':
          data = await apiClient.getStockTransactions();
          summaryData = {
            totalTransactions: data.length,
            stockIn: data.filter((t: any) => t.transaction_type === 'purchase' || t.transaction_type === 'sales_return').length,
            stockOut: data.filter((t: any) => t.transaction_type === 'sale' || t.transaction_type === 'supplier_return').length,
            adjustments: data.filter((t: any) => t.transaction_type === 'adjustment').length
          };
          break;
          
        case 'low-stock':
          const products = await apiClient.getProducts();
          data = products.filter((p: any) => p.stock_quantity <= (p.min_stock_level || 0));
          summaryData = {
            lowStockItems: data.length,
            totalValue: data.reduce((sum: number, p: any) => sum + ((p.stock_quantity || 0) * (p.cost_price || 0)), 0),
            criticalItems: data.filter((p: any) => p.stock_quantity <= ((p.min_stock_level || 0) * 0.5)).length
          };
          break;
          
        case 'profit-loss':
          data = await apiClient.getSales();
          summaryData = {
            totalRevenue: data.reduce((sum: number, s: any) => sum + (s.net_amount || s.total_amount || 0), 0),
            totalSales: data.length,
            averageProfit: data.length > 0 ? data.reduce((sum: number, s: any) => sum + ((s.net_amount || s.total_amount || 0) * 0.2), 0) / data.length : 0
          };
          break;
          
        case 'category-analysis':
          data = await apiClient.getCategories();
          summaryData = {
            totalCategories: data.length,
            activeCategories: data.length
          };
          break;
          
        case 'trend-analysis':
          data = await apiClient.getSales();
          summaryData = {
            totalSales: data.length,
            totalRevenue: data.reduce((sum: number, s: any) => sum + (s.net_amount || s.total_amount || 0), 0),
            period: startDate && endDate ? `${startDate} to ${endDate}` : 'All time'
          };
          break;
          
        default:
          data = [];
      }
      
      // Replace IDs with names
      const processedData = await replaceIdsWithNames(data || []);
      const dataWithTotals = activeView === 'sales'
        ? processedData.map((row: any) => ({
            ...row,
            // Ensure total_overall_due is present for display/export; fallback to amount_due
            total_overall_due: typeof row.total_overall_due === 'number'
              ? row.total_overall_due
              : (row.amount_due ?? 0)
          }))
        : processedData;

      setReportData(dataWithTotals);
      setFilteredReportData(dataWithTotals);
      setSummary(summaryData);
      setCurrentPage(1); // Reset to first page when new report is generated
      setSearchQuery(''); // Reset search
      toast.success('Report generated successfully');
    } catch (error) {
      console.error('Error generating report:', error);
      toast.error('Failed to generate report');
    } finally {
      setLoading(false);
    }
  };


  const exportToPDF = async () => {
    if (reportData.length === 0) {
      toast.error('No data to export');
      return;
    }

    try {
      console.log('Starting PDF export...', { reportDataLength: reportData.length });
      // Ensure we use the same processed data as the view
      const dataToExport = searchQuery ? filteredReportData : reportData;
      const doc = new jsPDF();
      
      // autoTable is imported and available
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      let yPosition = 20;

      // Define colors - Eye-catching blue-cyan-teal gradients
      const primaryBlue = [14, 116, 199]; // #0E74C7
      const cyanBlue = [6, 182, 212]; // #06B6D4
      const tealGreen = [20, 184, 166]; // #14B8A6
      const lightBlue = [219, 234, 254]; // #DBEAFE
      const darkGray = [31, 41, 55]; // #1F2937
      const white = [255, 255, 255];

      // Header with gradient effect (simulated with colored rectangles)
      doc.setFillColor(...primaryBlue);
      doc.rect(0, 0, pageWidth, 45, 'F');
      
      // Add gradient effect with multiple rectangles
      doc.setFillColor(...cyanBlue);
      doc.rect(0, 0, pageWidth, 40, 'F');
      
      doc.setFillColor(...tealGreen);
      doc.rect(0, 0, pageWidth, 35, 'F');

      // Report Title
      doc.setTextColor(...white);
      doc.setFontSize(24);
      doc.setFont('helvetica', 'bold');
      doc.text(currentReport?.label || 'Report', 15, 25);
      
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text(currentReport?.description || 'Pharmacy Data Report', 15, 33);
      
      // Date Range
      if (startDate || endDate) {
        doc.setFontSize(9);
        doc.text(`Period: ${startDate || 'N/A'} to ${endDate || 'N/A'}`, 15, 40);
      }
      
      doc.text(`Generated: ${format(new Date(), 'PPP')}`, pageWidth - 15, 40, { align: 'right' });
      
      yPosition = 55;

      // Summary Section
      if (summary && Object.keys(summary).length > 0) {
        doc.setFillColor(...lightBlue);
        doc.roundedRect(10, yPosition - 5, pageWidth - 20, 35, 3, 3, 'F');
        
        doc.setTextColor(...darkGray);
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.text('Summary', 15, yPosition + 5);
        
        yPosition += 15;
        const summaryKeys = Object.keys(summary);
        const colsPerRow = 2;
        const boxWidth = (pageWidth - 30) / colsPerRow;
        const boxHeight = 15;
        
        summaryKeys.slice(0, 4).forEach((key, index) => {
          const col = index % colsPerRow;
          const row = Math.floor(index / colsPerRow);
          const x = 15 + col * (boxWidth + 10);
          const y = yPosition + row * (boxHeight + 5);
          
          // Colorful border
          const colors = [
            primaryBlue,
            cyanBlue,
            tealGreen,
            [251, 146, 60] // Orange
          ];
          doc.setDrawColor(...colors[index % colors.length]);
          doc.setLineWidth(2);
          doc.roundedRect(x, y, boxWidth, boxHeight, 2, 2, 'S');
          
          // Label
          doc.setTextColor(...darkGray);
          doc.setFontSize(8);
          doc.setFont('helvetica', 'normal');
          const label = key.replace(/([A-Z])/g, ' $1').trim();
          doc.text(label.substring(0, 20), x + 3, y + 5);
          
          // Value
          doc.setFontSize(10);
          doc.setFont('helvetica', 'bold');
          const value = summary[key];
          let valueStr: string;
          
          if (typeof value === 'number') {
            // Check if it's a currency field
            const isCurrency = key.toLowerCase().includes('value') || 
                              key.toLowerCase().includes('revenue') || 
                              key.toLowerCase().includes('profit') ||
                              key.toLowerCase().includes('amount') ||
                              key.toLowerCase().includes('price') ||
                              key.toLowerCase().includes('cost') ||
                              key.toLowerCase().includes('paid') ||
                              key.toLowerCase().includes('due') ||
                              key.toLowerCase().includes('discount') ||
                              key.toLowerCase().includes('tax') ||
                              key.toLowerCase().includes('average');
            
            if (isCurrency) {
              // Format as simple number WITHOUT commas to avoid encoding issues
              const num = Number(value);
              if (isNaN(num)) {
                valueStr = '0.00';
              } else {
                // Format with 2 decimal places ONLY - no commas
                valueStr = num.toFixed(2);
              }
            } else {
              // For non-currency numbers, use simple formatting
              const num = Number(value);
              if (isNaN(num)) {
                valueStr = '0';
              } else {
                valueStr = num.toString();
              }
            }
          } else {
            valueStr = String(value);
          }
          
          // Ensure value fits in the box
          const maxWidth = boxWidth - 6;
          if (doc.getTextWidth(valueStr) > maxWidth) {
            // Truncate if too long
            let truncated = valueStr;
            while (doc.getTextWidth(truncated) > maxWidth && truncated.length > 0) {
              truncated = truncated.slice(0, -1);
            }
            valueStr = truncated;
          }
          
          doc.text(valueStr, x + 3, y + 11);
        });
        
        yPosition += 35;
      }

      // Table Data - Get headers and filter out unnecessary columns
      let headers: string[] = [];
      
      if (activeView === 'profit-loss') {
        // For Profit & Loss, show only relevant columns
        headers = [
          'sale_number',
          'customer_name',
          'customer_phone',
          'created_at',
          'total_amount',
          'discount',
          'tax',
          'net_amount',
          'amount_paid',
          'amount_due',
          'payment_status'
        ].filter(key => {
          // Only include if at least one record has this field
          return dataForExport.some((item: any) => item[key] !== undefined);
        });
      } else if (activeView === 'sales') {
        // For Sales report, show only relevant columns
        headers = [
          'sale_number',
          'customer_name',
          'customer_phone',
          'customer_email',
          'created_at',
          'total_amount',
          'discount',
          'tax',
          'net_amount',
          'amount_paid',
          'amount_due',
          'total_overall_due',
          'payment_status',
          'payment_method'
        ].filter(key => {
          return reportData.some((item: any) => item[key] !== undefined);
        });
      } else if (activeView === 'inventory') {
        // For Inventory report, show relevant columns
        headers = [
          'sku',
          'name',
          'category',
          'stock_quantity',
          'cost_price',
          'selling_price',
          'min_stock_level',
          'unit'
        ].filter(key => {
          return dataForExport.some((item: any) => item[key] !== undefined);
        });
      } else if (activeView === 'low-stock') {
        // For Low Stock report
        headers = [
          'sku',
          'name',
          'category',
          'stock_quantity',
          'min_stock_level',
          'cost_price',
          'selling_price'
        ].filter(key => {
          return dataForExport.some((item: any) => item[key] !== undefined);
        });
      } else {
        // For other reports, get all unique keys but exclude unnecessary ones
        const allKeys = Array.from(
          new Set(dataForExport.flatMap((item: any) => Object.keys(item)))
        );
        
        // Exclude system/internal fields
        headers = allKeys.filter((key: string) => {
          // Exclude system/internal fields
          if (['id', 'store_id', 'created_by', 'updated_by', 'product_id', 'customer_id', 'supplier_id', 'category_id'].includes(key)) {
            return false;
          }
          
          // Exclude nested objects
          const firstItem = dataForExport.find((item: any) => item[key] !== undefined);
          if (!firstItem) return false;
          const value = firstItem[key];
          return !(typeof value === 'object' && value !== null && !Array.isArray(value));
        }) as string[];
      }
      
      // Use filtered data for PDF export - use the same processed data as the view
      const tableData = dataToExport.map((row, rowIndex) => 
        headers.map(header => {
          const value = row[header];
          if (value === null || value === undefined) {
            return 'N/A';
          }
          if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
            const jsonStr = JSON.stringify(value);
            return jsonStr.length > 50 ? jsonStr.substring(0, 50) + '...' : jsonStr;
          } else if (Array.isArray(value)) {
            return value.length > 0 ? `${value.length} items` : '0 items';
          } else if (typeof value === 'string' && value.includes('T') && value.includes('Z')) {
            try {
              return format(new Date(value), 'dd MMM yyyy');
            } catch {
              return value;
            }
          } else if (typeof value === 'number') {
            // Check if it's a currency field based on header name
            const isCurrency = header.includes('amount') || 
                              header.includes('price') || 
                              header.includes('cost') || 
                              header.includes('revenue') || 
                              header.includes('profit') ||
                              header.includes('discount') ||
                              header.includes('tax') ||
                              header.includes('due') ||
                              header.includes('paid') ||
                              header.includes('value');
            
            if (isCurrency) {
              // Format as simple number WITHOUT commas to avoid encoding issues
              const num = Number(value);
              if (isNaN(num)) return '0.00';
              // Format with 2 decimal places ONLY - no commas
              return num.toFixed(2);
            } else {
              // For non-currency numbers, use simple formatting
              const num = Number(value);
              if (isNaN(num)) return '0';
              return num.toString();
            }
          }
          const strValue = String(value);
          return strValue.length > 100 ? strValue.substring(0, 100) + '...' : strValue;
        })
      );

      // Define column styles based on data types with proper widths
      const columnStyles: any = {};
      
      // Calculate column widths based on content type
      headers.forEach((header, index) => {
        const firstValue = dataForExport[0]?.[header];
        const headerName = header.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
        
        // Currency columns (amount, price, total, etc.)
        if (typeof firstValue === 'number' && (
          header.includes('amount') || 
          header.includes('price') || 
          header.includes('cost') || 
          header.includes('revenue') || 
          header.includes('profit') ||
          header.includes('discount') ||
          header.includes('tax') ||
          header.includes('due') ||
          header.includes('paid')
        )) {
          // Wider columns for currency to prevent wrapping - ensure enough width for "BDT 999,999.99"
          const currencyWidth = header.includes('net_amount') || header.includes('total_amount') ? 40 : 
                               header === 'tax' || header === 'discount' ? 35 : 30;
          columnStyles[index] = { 
            halign: 'right', 
            cellWidth: currencyWidth,
            font: 'helvetica',
            textColor: [16, 185, 129], // Emerald green for currency
            overflow: 'linebreak', // Allow linebreak but with sufficient width it shouldn't wrap
            cellPadding: { left: 4, right: 4, top: 2, bottom: 2 }
          };
        }
        // Date columns
        else if (header.includes('date') || header.includes('created') || header.includes('updated')) {
          columnStyles[index] = { 
            halign: 'center',
            cellWidth: 25,
            fontSize: 8,
            overflow: 'linebreak',
            cellPadding: { left: 2, right: 2, top: 2, bottom: 2 }
          };
        }
        // Status columns
        else if (header.includes('status')) {
          columnStyles[index] = { 
            halign: 'center',
            cellWidth: 20,
            overflow: 'linebreak',
            cellPadding: { left: 2, right: 2, top: 2, bottom: 2 }
          };
        }
        // ID/Number columns
        else if (header.includes('id') || header.includes('number') || header === 'sl') {
          columnStyles[index] = { 
            halign: 'center',
            cellWidth: 25,
            fontSize: 8,
            overflow: 'linebreak',
            cellPadding: { left: 2, right: 2, top: 2, bottom: 2 }
          };
        }
        // Customer name/email - wider for text
        else if (header.includes('customer') || header.includes('name')) {
          columnStyles[index] = { 
            halign: 'left',
            cellWidth: 40,
            overflow: 'linebreak',
            cellPadding: { left: 3, right: 3, top: 2, bottom: 2 }
          };
        }
        // Phone/Email - medium width
        else if (header.includes('phone') || header.includes('email')) {
          columnStyles[index] = { 
            halign: 'left',
            cellWidth: 30,
            overflow: 'linebreak',
            cellPadding: { left: 2, right: 2, top: 2, bottom: 2 }
          };
        }
        // SKU/Code - medium width
        else if (header.includes('sku') || header.includes('code')) {
          columnStyles[index] = { 
            halign: 'left',
            cellWidth: 25,
            overflow: 'linebreak',
            cellPadding: { left: 2, right: 2, top: 2, bottom: 2 }
          };
        }
        // Default left align - flexible width
        else {
          columnStyles[index] = { 
            halign: 'left',
            cellWidth: 'auto',
            overflow: 'linebreak',
            cellPadding: { left: 3, right: 3, top: 2, bottom: 2 }
          };
        }
      });

      // Table styling with eye-catching colors
      // @ts-ignore - jspdf-autotable extends jsPDF
      autoTable(doc, {
        head: [[...headers.map((h, idx) => {
          // Format header names nicely
          const headerName = h
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (l) => l.toUpperCase())
            .replace('Id', 'ID')
            .replace('Cogs', 'COGS');
          
          // Apply same alignment as column content
          return headerName;
        })]],
        body: tableData,
        startY: yPosition + 10,
        theme: 'striped',
        // Apply header alignment based on column type
        headStyles: Object.fromEntries(
          headers.map((header, index) => {
            const isCurrency = typeof dataForExport[0]?.[header] === 'number' && (
              header.includes('amount') || 
              header.includes('price') || 
              header.includes('cost') || 
              header.includes('revenue') || 
              header.includes('profit') ||
              header.includes('discount') ||
              header.includes('tax') ||
              header.includes('due') ||
              header.includes('paid')
            );
            const isDate = header.includes('date') || header.includes('created') || header.includes('updated');
            const isStatus = header.includes('status');
            const isId = header.includes('id') || header.includes('number');
            
            return [index, {
              fillColor: primaryBlue,
              textColor: white,
              fontStyle: 'bold',
              fontSize: 9,
              halign: isCurrency ? 'right' : (isDate || isStatus || isId ? 'center' : 'left'),
              lineColor: cyanBlue,
              lineWidth: 0.1,
              cellPadding: { left: 3, right: 3, top: 3, bottom: 3 },
              overflow: 'linebreak',
            }];
          })
        ),
        alternateRowStyles: {
          fillColor: lightBlue,
        },
        bodyStyles: {
          textColor: darkGray,
          fontSize: 8,
          halign: 'left',
          font: 'helvetica',
          cellPadding: { left: 2, right: 2, top: 2, bottom: 2 },
          overflow: 'linebreak',
        },
        columnStyles: columnStyles,
        margin: { top: yPosition + 10, left: 10, right: 10 },
        styles: {
          font: 'helvetica',
          lineColor: [209, 213, 219], // Light gray borders
          lineWidth: 0.1,
          overflow: 'linebreak',
        },
        tableWidth: 'auto',
        didDrawPage: function (data: any) {
          // Add footer with gradient
          doc.setFillColor(...primaryBlue);
          doc.rect(0, pageHeight - 15, pageWidth, 15, 'F');
          
          doc.setTextColor(...white);
          doc.setFontSize(8);
          doc.text(`Page ${data.pageNumber}`, pageWidth / 2, pageHeight - 8, { align: 'center' });
          doc.text('Sarkar Pharmacy Management System', pageWidth - 15, pageHeight - 8, { align: 'right' });
        },
      });

      // Save PDF
      const fileName = `${activeView}-report-${new Date().toISOString().split('T')[0]}.pdf`;
      console.log('Saving PDF:', fileName);
      doc.save(fileName);
      
      toast.success('PDF report exported successfully');
      console.log('PDF export completed successfully');
    } catch (error) {
      console.error('Error exporting PDF:', error);
      toast.error(`Failed to export PDF report: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  const currentReport = reportTypes.find(type => type.value === activeView);

  return (
    <>
      {/* Print styles */}
      <style>{`
        @media print {
          @page {
            size: A4;
            margin: 15mm;
          }
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: white !important;
            height: auto !important;
            overflow: visible !important;
          }
          body * {
            visibility: hidden;
          }
          .print-content, .print-content * {
            visibility: visible !important;
          }
          .print-content {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            background: white !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          .no-print {
            display: none !important;
            visibility: hidden !important;
          }
          .print-content table {
            page-break-inside: auto;
            width: 100% !important;
          }
          .print-content tbody tr {
            page-break-inside: avoid;
            page-break-after: auto;
          }
          .print-content tbody tr[data-row-index] {
            display: table-row !important;
          }
          .print-content thead {
            display: table-header-group !important;
          }
          .print-content tfoot {
            display: table-footer-group !important;
          }
          .print-content .overflow-x-auto {
            overflow: visible !important;
          }
        }
      `}</style>
      <div className="space-y-6 p-6">
        <div className="print-content">
          {/* Header with Icon */}
          <div className="flex items-center gap-4 p-6 bg-gradient-to-r from-blue-600 via-cyan-500 to-teal-500 rounded-xl shadow-xl text-white">
            {currentReport && (
              <div className="p-4 rounded-xl bg-white/20 backdrop-blur-sm border border-white/30 shadow-lg">
                <currentReport.icon className="h-8 w-8 text-white" />
              </div>
            )}
            <div className="flex-1">
              <h2 className="text-3xl font-extrabold text-white drop-shadow-lg">
                {currentReport?.label || 'Reports'}
              </h2>
              <p className="text-sm text-blue-50 mt-1 font-medium">
                {currentReport?.description || 'View and analyze your pharmacy data'}
              </p>
            </div>
          </div>

          {/* Report Filters Card */}
          <Card className="border-0 shadow-xl bg-gradient-to-br from-white via-blue-50/30 to-cyan-50/30 no-print">
            <CardHeader className="bg-gradient-to-r from-blue-600 via-cyan-500 to-teal-500 text-white border-b-0 rounded-t-lg">
              <CardTitle className="flex items-center gap-2 text-white">
                <Calendar className="h-5 w-5" />
                Report Filters & Options
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="startDate" className="text-sm font-semibold">Start Date</Label>
                  <Input
                    id="startDate"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="h-11"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="endDate" className="text-sm font-semibold">End Date</Label>
                  <Input
                    id="endDate"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="h-11"
                  />
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <Button 
                  onClick={generateReport} 
                  disabled={loading}
                  className="bg-gradient-to-r from-blue-600 via-cyan-500 to-teal-500 hover:from-blue-700 hover:via-cyan-600 hover:to-teal-600 text-white px-6 h-11 shadow-lg hover:shadow-xl transition-all"
                  size="lg"
                >
                  {loading ? (
                    <>
                      <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    <>
                      <Activity className="h-4 w-4 mr-2" />
                      Generate Report
                    </>
                  )}
                </Button>
                {reportData.length > 0 && (
                  <>
                    <Button 
                      variant="outline" 
                      onClick={exportToPDF} 
                      className="h-11 bg-gradient-to-r from-blue-600 via-cyan-500 to-teal-500 hover:from-blue-700 hover:via-cyan-600 hover:to-teal-600 text-white border-0 shadow-lg hover:shadow-xl transition-all"
                      title="Export report as PDF"
                    >
                      <FileText className="h-4 w-4 mr-2" />
                      Export PDF
                    </Button>
                  </>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Summary Cards */}
          {summary && Object.keys(summary).length > 0 && (
            <div className="no-print">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {Object.entries(summary).map(([key, value], index) => {
            const colorGradients = [
              'bg-gradient-to-br from-blue-500 via-blue-600 to-cyan-500',
              'bg-gradient-to-br from-emerald-500 via-green-600 to-teal-500',
              'bg-gradient-to-br from-purple-500 via-indigo-600 to-blue-500',
              'bg-gradient-to-br from-orange-500 via-red-500 to-pink-500',
              'bg-gradient-to-br from-amber-500 via-yellow-500 to-orange-500',
              'bg-gradient-to-br from-rose-500 via-pink-600 to-fuchsia-500',
            ];
            const gradient = colorGradients[index % colorGradients.length];
            
            return (
              <Card key={key} className="border-0 shadow-xl hover:shadow-2xl transition-all hover:scale-105 overflow-hidden">
                <div className={`${gradient} p-1`}>
                  <CardContent className="bg-white p-6">
                    <div className="flex items-center justify-between">
                      <div className="flex-1">
                        <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1">
                          {key.replace(/([A-Z])/g, ' $1').trim()}
                        </p>
                        <p className="text-3xl font-extrabold bg-gradient-to-r from-blue-600 to-cyan-600 bg-clip-text text-transparent">
                          {typeof value === 'number' 
                            ? (key.toLowerCase().includes('value') || key.toLowerCase().includes('revenue') || key.toLowerCase().includes('profit') || key.toLowerCase().includes('sale') && !key.toLowerCase().includes('total'))
                              ? `৳${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                              : value.toLocaleString()
                            : String(value)}
                        </p>
                      </div>
                      <div className={`p-4 rounded-xl ${gradient} shadow-lg ml-4`}>
                        <TrendingUp className="h-6 w-6 text-white" />
                      </div>
                    </div>
                  </CardContent>
                </div>
              </Card>
                );
              })}
              </div>
            </div>
          )}

          {/* Report Data Display */}
          {reportData.length > 0 && (
            <Card className="border-0 shadow-xl bg-gradient-to-br from-white via-blue-50/30 to-cyan-50/30">
              <CardHeader className="bg-gradient-to-r from-blue-600 via-cyan-500 to-teal-500 text-white border-b-0 rounded-t-lg">
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-white">
                    <BarChart3 className="h-5 w-5" />
                    {currentReport?.label} Data
                  </CardTitle>
                  <Badge className="text-sm bg-white/20 text-white border-white/30 hover:bg-white/30">
                    {filteredReportData.length} {filteredReportData.length === 1 ? 'record' : 'records'}
                    {searchQuery && ` (filtered from ${reportData.length})`}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="pt-6">
                {/* Search/Filter */}
                <div className="mb-4 no-print">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search in report data..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-10 h-11"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto rounded-lg border-2 border-blue-100">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-gradient-to-r from-blue-600 via-cyan-500 to-teal-500 hover:from-blue-700 hover:via-cyan-600 hover:to-teal-600">
                        {Object.keys(filteredReportData[0] || reportData[0] || {}).map((key) => (
                          <TableHead key={key} className="font-bold capitalize whitespace-nowrap text-white">
                            {key.replace(/_/g, ' ')}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredReportData.map((row, index) => {
                        const totalPages = Math.ceil(filteredReportData.length / itemsPerPage);
                        const startIndex = (currentPage - 1) * itemsPerPage;
                        const endIndex = startIndex + itemsPerPage;
                        const isOnCurrentPage = index >= startIndex && index < endIndex;
                        
                        return (
                          <TableRow 
                            key={`row-${index}`}
                            className={`hover:bg-blue-50/50 transition-colors print:table-row ${
                              index % 2 === 0 ? 'bg-white' : 'bg-blue-50/20'
                            }`}
                            style={{ display: isOnCurrentPage ? 'table-row' : 'none' }}
                            data-row-index={index}
                          >
                            {Object.values(row).map((value, cellIndex) => (
                              <TableCell key={cellIndex} className="whitespace-nowrap font-medium">
                                {typeof value === 'object' && value !== null ? (
                                  <span className="text-gray-600">{JSON.stringify(value)}</span>
                                ) : typeof value === 'string' && value.includes('T') && value.includes('Z') ? (
                                  <span className="text-blue-700">{format(new Date(value), 'PPP')}</span>
                                ) : typeof value === 'number' && String(value).includes('.') ? (
                                  <span className="text-emerald-600 font-semibold">৳{value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                ) : (
                                  <span className="text-gray-700">{String(value)}</span>
                                )}
                              </TableCell>
                            ))}
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                
                {filteredReportData.length > itemsPerPage && (() => {
                  const totalPages = Math.ceil(filteredReportData.length / itemsPerPage);
                  return (
                    <div className="mt-4 no-print">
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
                  );
                })()}
              </CardContent>
            </Card>
          )}

          {/* Empty State */}
          {reportData.length === 0 && !loading && (
            <div className="no-print">
              <Card className="border-0 shadow-xl bg-gradient-to-br from-white via-blue-50/30 to-cyan-50/30">
                <CardContent className="p-12 text-center">
                  <div className="mx-auto w-20 h-20 rounded-full bg-gradient-to-br from-blue-500 via-cyan-500 to-teal-500 flex items-center justify-center mb-4 shadow-lg">
                    {currentReport && (
                      <currentReport.icon className="h-10 w-10 text-white" />
                    )}
                  </div>
                  <h3 className="text-2xl font-bold text-gray-800 mb-2">No Report Data</h3>
                  <p className="text-gray-600 mb-6 text-lg">
                    Generate a report to view detailed analytics and insights
                  </p>
                  <Button 
                    onClick={generateReport} 
                    className="mt-4 bg-gradient-to-r from-blue-600 via-cyan-500 to-teal-500 hover:from-blue-700 hover:via-cyan-600 hover:to-teal-600 text-white shadow-lg hover:shadow-xl px-8 py-6 text-lg"
                  >
                    <Activity className="h-5 w-5 mr-2" />
                    Generate Report
                  </Button>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>
    </>
  );
};

export default Reports;
