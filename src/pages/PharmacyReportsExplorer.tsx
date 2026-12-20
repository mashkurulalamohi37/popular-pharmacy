import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { useActiveLocation } from "@/hooks/useActiveLocation";
import { useTenantContext } from "@/contexts/TenantContext";
import { apiClient } from "@/lib/api-client";
import {
  FileText,
  Search,
  RotateCcw,
  Printer,
  Download,
  Calendar,
  Layers,
  CheckCircle,
  AlertTriangle,
  Loader2,
  Package,
} from "lucide-react";
import { format } from "date-fns";

interface ReportItem {
  id: string;
  name: string;
  category: string;
  description: string;
}

const REPORT_MENU: ReportItem[] = [
  { id: "item-list", name: "Item List", category: "Stock", description: "Comprehensive master list of active pharmaceutical items" },
  { id: "item-revenue", name: "Item Revenue", category: "Revenue", description: "Gross and net sales revenue breakdown by medicine" },
  { id: "item-history-bin-card", name: "Item History / Bin Card", category: "Audit", description: "Chronological transaction card showing all receipts, issues and balances" },
  { id: "item-backdated-stock", name: "Item Backdated Stock", category: "Stock", description: "Historical snapshot of medicine stock at any previous calendar date" },
  { id: "employee-ledger", name: "Employee Ledger", category: "Staff", description: "Staff dispense records, doctor referrals, and operator billing ledger" },
  { id: "item-wise-profit", name: "Item Wise Profit", category: "Revenue", description: "Gross margin and net profit calculation per medicine unit" },
  { id: "list-of-non-moving-items", name: "List of Non Moving Items", category: "Stock", description: "Medicines with zero dispense transactions during the specified period" },
  { id: "month-wise-income-statement", name: "Month Wise Income Statement", category: "Revenue", description: "Monthly consolidated sales, cost of goods sold, and gross margin" },
  { id: "medicine-reorder-level", name: "Medicine Reorder Level", category: "Stock", description: "Items at or below safe reorder thresholds requiring purchase" },
  { id: "income-statement", name: "Income Statement", category: "Revenue", description: "Overall financial statement of revenue, discounts, returns, and profits" },
  { id: "doctor-wise-income", name: "Doctor Wise Income", category: "Revenue", description: "Prescription revenue generated per consultant and attending physician" },
  { id: "top-n-item-sales", name: "Top n Item Sales", category: "Revenue", description: "Highest velocity medicines ranked by revenue and units dispensed" },
  { id: "item-wise-current-stock", name: "Item Wise Current Stock", category: "Stock", description: "Real-time physical stock units in store" },
  { id: "stock-value-report", name: "Stock Value Report", category: "Valuation", description: "Total inventory valuation at Cost Price and Maximum Retail Price" },
  { id: "zero-stock", name: "Zero Stock Report", category: "Stock", description: "All active medicines with zero physical inventory" },
  { id: "store-wise-reconciliation-report", name: "Store Wise Reconciliation Report", category: "Audit", description: "Audit adjustments, shortages, and excesses by store" },
  { id: "opening-balance", name: "Opening Balance Report", category: "Stock", description: "Master inventory initial balances and valuations" },
  { id: "expired-item", name: "Expired Item Report", category: "Clinical", description: "Batches past expiration date requiring quarantine or return" },
  { id: "supplier-wise-medicine-stock-position", name: "Supplier Wise Medicine Stock Position", category: "Supplier", description: "Current inventory valuation segmented by pharmaceutical distributor" },
  { id: "cp-medicine-stock-position", name: "CP Medicine Stock Position", category: "Valuation", description: "Medicine stock position evaluated purely at Cost Price" },
  { id: "mrp-medicine-stock-position", name: "MRP Medicine Stock Position", category: "Valuation", description: "Medicine stock position evaluated purely at Retail Price" },
  { id: "cp-mrp-ob-medicine-stock-position", name: "CP & MRP OB Medicine Stock Position", category: "Valuation", description: "Opening balance valuation by Cost Price and MRP" },
  { id: "cp-ob-medicine-stock-position", name: "CP OB Medicine Stock Position", category: "Valuation", description: "Opening balance evaluated at Cost Price" },
  { id: "mrp-ob-medicine-stock-position", name: "MRP OB Medicine Stock Position", category: "Valuation", description: "Opening balance evaluated at MRP" },
  { id: "cp-mrp-ob-short-date", name: "CP & MRP OB Short Date", category: "Clinical", description: "Short-date batches evaluated by Cost and Retail values" },
  { id: "cp-mrp-ob-expired", name: "CP & MRP OB Expired", category: "Clinical", description: "Expired batches evaluated by Cost and Retail values" },
  { id: "mrp-ob-short-date", name: "MRP OB Short Date", category: "Clinical", description: "Short-date batches evaluated at Retail Price" },
  { id: "inventory-audit-reports", name: "Inventory Audit Reports", category: "Audit", description: "Comprehensive discrepancy audit between physical and system counts" },
  { id: "activity-log", name: "Activity Log", category: "Audit", description: "Chronological log of all inventory movements and dispenses" },
];

export default function PharmacyReportsExplorer() {
  const [selectedReportId, setSelectedReportId] = useState<string>("zero-stock");
  const [menuSearch, setMenuSearch] = useState<string>("");
  const { tenant } = useTenantContext();
  const { locations, activeBranchName } = useActiveLocation();

  // Criteria Filters matching eGHealth
  const [reportDate, setReportDate] = useState<string>(format(new Date(), "yyyy-MM-dd"));
  const [branch, setBranch] = useState<string>("All");
  const [store, setStore] = useState<string>("Medicine Store BGHD");
  const [supplier, setSupplier] = useState<string>("");
  const [itemSearch, setItemSearch] = useState<string>("");

  const activeReport = useMemo(
    () => REPORT_MENU.find((r) => r.id === selectedReportId) || REPORT_MENU[0],
    [selectedReportId]
  );

  const filteredMenu = useMemo(() => {
    if (!menuSearch.trim()) return REPORT_MENU;
    return REPORT_MENU.filter((r) =>
      r.name.toLowerCase().includes(menuSearch.toLowerCase())
    );
  }, [menuSearch]);

  // Fetch report data
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["pharmacy-report", selectedReportId, branch, store, supplier, itemSearch, reportDate],
    queryFn: async () => {
      const q = new URLSearchParams({
        reportType: selectedReportId,
        branch,
        storeId: store,
        date: reportDate,
      });
      if (supplier) q.set("supplierId", supplier);
      if (itemSearch) q.set("itemId", itemSearch);
      return apiClient.get<{
        reportType: string;
        summary: Record<string, any>;
        items: any[];
        count: number;
        generatedAt: string;
      }>(`/pharmacy-reports/run?${q.toString()}`);
    },
    staleTime: 60_000,
  });

  const handlePrint = () => {
    const companyName = tenant?.name?.trim() || "MediFlow Pharmacy";
    const reportTitle = activeReport?.name || selectedReportId;
    const rows = data?.items || [];
    const summaryEntries = data?.summary ? Object.entries(data.summary) : [];
    const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
    const logoHtml = tenant?.logo_url
      ? `<img src="${tenant.logo_url}" alt="${companyName}" style="max-height:48px;max-width:160px;object-fit:contain;margin-bottom:6px;" />`
      : "";
    const metaLine = [tenant?.address, tenant?.phone ? `Tel: ${tenant.phone}` : null]
      .filter(Boolean)
      .join(" · ");

    const formatHeader = (k: string) =>
      k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

    const summaryHtml = summaryEntries.length
      ? `<div class="summary">${summaryEntries
          .map(
            ([k, v]) =>
              `<div class="summary-card"><div class="label">${formatHeader(k)}</div><div class="val">${String(v ?? "—")}</div></div>`
          )
          .join("")}</div>`
      : "";

    const tableHtml =
      rows.length > 0
        ? `<table>
            <thead><tr>${columns.map((c) => `<th>${formatHeader(c)}</th>`).join("")}</tr></thead>
            <tbody>${rows
              .map(
                (r) =>
                  `<tr>${columns
                    .map((c) => `<td>${String(r[c] ?? "—").replace(/</g, "&lt;")}</td>`)
                    .join("")}</tr>`
              )
              .join("")}</tbody>
          </table>`
        : `<p style="text-align:center;color:#64748b;padding:24px 0;">No records found for the selected criteria.</p>`;

    const w = window.open("", "_blank");
    if (!w) {
      window.print();
      return;
    }
    w.document.write(`<!DOCTYPE html>
      <html>
        <head>
          <title>${reportTitle} — ${companyName}</title>
          <style>
            * { box-sizing: border-box; margin: 0; padding: 0; }
            body { font-family: 'Inter', -apple-system, Arial, sans-serif; color: #0f172a; padding: 24px; font-size: 12px; }
            .report-header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #3484bf; padding-bottom: 12px; margin-bottom: 16px; }
            .brand h1 { font-size: 18px; color: #0f172a; margin-bottom: 2px; }
            .brand p { font-size: 11px; color: #475569; }
            .meta { text-align: right; font-size: 11px; color: #334155; }
            .meta .title { font-size: 15px; font-weight: 700; color: #3484bf; margin-bottom: 4px; }
            .summary { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 16px; }
            .summary-card { flex: 1 1 130px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
            .summary-card .label { font-size: 10px; color: #64748b; text-transform: uppercase; }
            .summary-card .val { font-size: 14px; font-weight: 700; color: #0f172a; margin-top: 2px; }
            table { width: 100%; border-collapse: collapse; margin-top: 8px; }
            th { background: #3484bf; color: #fff; text-align: left; padding: 7px 8px; font-size: 11px; font-weight: 600; border: 1px solid #2b6ea1; }
            td { padding: 6px 8px; border: 1px solid #e2e8f0; font-size: 11px; }
            tbody tr:nth-child(even) { background: #f8fafc; }
            .footer { margin-top: 18px; padding-top: 8px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; font-size: 10px; color: #64748b; }
            @media print { body { padding: 10mm; } @page { size: A4 landscape; margin: 10mm; } }
          </style>
        </head>
        <body>
          <div class="report-header">
            <div class="brand">
              ${logoHtml}
              <h1>${companyName}</h1>
              ${metaLine ? `<p>${metaLine}</p>` : ""}
            </div>
            <div class="meta">
              <div class="title">${reportTitle}</div>
              <div>Branch: ${activeBranchName}</div>
              <div>Report Date: ${reportDate}</div>
              <div>Generated: ${format(new Date(), "dd MMM yyyy, h:mm a")}</div>
            </div>
          </div>
          ${summaryHtml}
          ${tableHtml}
          <div class="footer">
            <span>${companyName} — Multi-Tenant Pharmacy ERP</span>
            <span>Total Records: ${rows.length}</span>
          </div>
        </body>
      </html>`);
    w.document.close();
    w.focus();
    setTimeout(() => {
      w.print();
    }, 250);
  };

  const handleExportCSV = () => {
    if (!data?.items || data.items.length === 0) return;
    const headers = Object.keys(data.items[0]).join(",");
    const rows = data.items.map((row) =>
      Object.values(row)
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(",")
    );
    const csvContent = "data:text/csv;charset=utf-8," + [headers, ...rows].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `${selectedReportId}_${format(new Date(), "yyyyMMdd")}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <MainLayout
      title="Pharmacy Reports"
      subtitle={`${tenant?.name || "MediFlow Pharmacy"} (${activeBranchName}) Pharmacy & Inventory Reports`}
    >
      <div className="flex flex-col lg:flex-row gap-3 pb-8">
        {/* Left Pane: Searchable Reports Menu */}
        <div className="w-full lg:w-80 bg-white border border-slate-200 rounded-md shadow-2xs overflow-hidden shrink-0">
          <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">Reports Menu</span>
            <div className="relative w-40">
              <input
                type="text"
                placeholder="Search..."
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                className="w-full h-7 pl-6 pr-2 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              />
              <Search className="absolute left-1.5 top-1.5 h-3.5 w-3.5 text-slate-400" />
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[700px] overflow-y-auto">
            {filteredMenu.map((report) => {
              const isSelected = selectedReportId === report.id;
              return (
                <button
                  key={report.id}
                  type="button"
                  onClick={() => setSelectedReportId(report.id)}
                  className={`w-full text-left px-3 py-2.5 text-xs transition-colors flex items-center justify-between ${
                    isSelected
                      ? "bg-[#daf5fc] text-[#1c6499] font-bold border-l-4 border-[#3484bf]"
                      : "text-slate-700 hover:bg-slate-50 font-medium"
                  }`}
                >
                  <span className="truncate">{report.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Pane: Dynamic Criteria Panel & Results */}
        <div className="flex-1 space-y-3">
          {/* Ice-blue Header Criteria Box */}
          <div className="bg-white border border-slate-200 rounded-md shadow-2xs overflow-hidden">
            <div className="bg-[#daf5fc] border-b border-[#bce3f7] px-3 py-2 font-bold text-xs text-slate-800 flex items-center justify-between">
              <span>{activeReport.name}</span>
              <span className="text-[11px] font-normal text-slate-600">
                {activeReport.description}
              </span>
            </div>

            <div className="p-3 bg-[#f8fafc]/50">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                {/* Report Type */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                    Report Type *
                  </label>
                  <select
                    value={selectedReportId}
                    onChange={(e) => setSelectedReportId(e.target.value)}
                    className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
                  >
                    {REPORT_MENU.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Audit / Report Date */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                    Audit Date *
                  </label>
                  <input
                    type="date"
                    value={reportDate}
                    onChange={(e) => setReportDate(e.target.value)}
                    className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
                  />
                </div>

                {/* Branch */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                    Branch *
                  </label>
                  <select
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
                  >
                    <option value="All">All Branches</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.name}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Store */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                    Store *
                  </label>
                  <select
                    value={store}
                    onChange={(e) => setStore(e.target.value)}
                    className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
                  >
                    <option value="Medicine Store BGHD">Medicine Store BGHD</option>
                    <option value="Main Pharmacy Outlet">Main Pharmacy Outlet</option>
                    <option value="Emergency Pharmacy Store">Emergency Pharmacy Store</option>
                  </select>
                </div>
              </div>

              {/* Action Buttons Row */}
              <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-200">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => refetch()}
                    className="h-8 bg-[#3484bf] hover:bg-[#276e9f] text-white font-bold text-xs rounded px-3 flex items-center gap-1.5 shadow-2xs transition-colors"
                  >
                    <Search className="h-3.5 w-3.5" />
                    Show Report
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setBranch("All");
                      setStore("Medicine Store BGHD");
                      setSupplier("");
                      setItemSearch("");
                      refetch();
                    }}
                    className="h-8 border border-amber-500 text-amber-700 hover:bg-amber-50 font-bold text-xs rounded px-3 flex items-center gap-1.5 shadow-2xs transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportCSV}
                    disabled={!data?.items?.length}
                    className="h-8 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded px-2.5 flex items-center gap-1 border border-slate-300 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export CSV
                  </button>

                  <button
                    type="button"
                    onClick={handlePrint}
                    disabled={!data?.items?.length}
                    className="h-8 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded px-2.5 flex items-center gap-1 disabled:opacity-50"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print Report
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Report Results Data Grid */}
          <div className="bg-white border border-slate-200 rounded-md shadow-2xs overflow-hidden">
            {isLoading ? (
              <div className="py-20 flex flex-col items-center justify-center text-slate-500">
                <Loader2 className="h-7 w-7 animate-spin text-[#3484bf] mb-2" />
                <span className="text-xs font-semibold">Generating clinical report...</span>
              </div>
            ) : data?.items && data.items.length > 0 ? (
              <div>
                {/* Summary Strip */}
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>
                    Total Records: <strong className="font-mono text-slate-900">{data.count}</strong>
                  </span>
                  {data.summary?.totalCpVal !== undefined && (
                    <div className="flex items-center gap-3">
                      <span>
                        Total CP:{" "}
                        <strong className="font-mono text-[#3484bf]">
                          ৳{data.summary.totalCpVal.toLocaleString()}
                        </strong>
                      </span>
                      <span>
                        Total MRP:{" "}
                        <strong className="font-mono text-emerald-700">
                          ৳{data.summary.totalMrpVal.toLocaleString()}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto max-h-[550px]">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#f1f5f9] text-slate-800 font-bold border-b border-slate-200 sticky top-0 shadow-2xs">
                      <tr>
                        {Object.keys(data.items[0]).map((col) => (
                          <th key={col} className="py-2 px-2.5 capitalize whitespace-nowrap">
                            {col.replace(/([A-Z])/g, " $1")}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.items.map((row, idx) => (
                        <tr key={idx} className="hover:bg-blue-50/40">
                          {Object.entries(row).map(([key, val], cellIdx) => (
                            <td key={cellIdx} className="py-2 px-2.5 font-medium whitespace-nowrap">
                              {typeof val === "number" && (key.includes("cp") || key.includes("mrp") || key.includes("Total") || key.includes("Val")) ? (
                                <span className="font-mono font-bold">৳{val.toFixed(2)}</span>
                              ) : (
                                String(val ?? "-")
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="py-16 text-center text-slate-400 text-xs">
                <FileText className="h-8 w-8 mx-auto mb-2 text-slate-300" />
                No data records match the selected report criteria. Click [Show Report] to run.
              </div>
            )}
          </div>
        </div>
      </div>
    </MainLayout>
  );
}
