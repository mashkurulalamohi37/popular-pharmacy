import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { TenantProvider } from "@/contexts/TenantContext";
import RegisterOrganization from "./pages/RegisterOrganization";
import OrganizationSettings from "./pages/OrganizationSettings";
import PlatformTenants from "./pages/PlatformTenants";
import Auth from "./pages/Auth";
import SaasControlPlane from "./pages/SaasControlPlane";
import PlatformAdminConsole from "./pages/PlatformAdminConsole";
import TenantSubscriptionPage from "./pages/accounts/TenantSubscriptionPage";
import TenantBillingHistoryPage from "./pages/accounts/TenantBillingHistoryPage";
import TenantPlatformNotificationsPage from "./pages/accounts/TenantPlatformNotificationsPage";
import TenantPendingPaymentsPage from "./pages/accounts/TenantPendingPaymentsPage";
import TenantInvoicesPage from "./pages/accounts/TenantInvoicesPage";
import OrganizationPendingApproval from "./pages/OrganizationPendingApproval";
import OrganizationChoosePlanPage from "./pages/OrganizationChoosePlanPage";
import {
  TenantApprovedGuard,
  MotherAccountGuard,
  StaffMembershipGuard,
  CustomerPortalGuard,
} from "./components/auth/TenantAccessGuards";
import MembershipPendingApproval from "./pages/MembershipPendingApproval";
import CustomerPortalPending from "./pages/CustomerPortalPending";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppShell } from "@/components/layout/AppShell";
import Index from "./pages/Index";
import Inventory from "./pages/Inventory";
import POS from "./pages/POS";
import SalesHistory from "./pages/SalesHistory";
import SalesHistoryPrint from "./pages/SalesHistoryPrint";
import Reports from "./pages/Reports";
import PharmacyReportsExplorer from "./pages/PharmacyReportsExplorer";
import StockReconciliation from "./pages/StockReconciliation";
import ItemReturnList from "./pages/ItemReturnList";
import StockListView from "./pages/StockListView";
import CashPointSetup from "./pages/CashPointSetup";
import InventoryAuditPage from "./pages/InventoryAuditPage";
import BatchExpireUpdate from "./pages/BatchExpireUpdate";
import StoreSupplierDiscountSetup from "./pages/StoreSupplierDiscountSetup";
import StockAlerts from "./pages/StockAlerts";
import AuditLogs from "./pages/AuditLogs";
import Settings from "./pages/Settings";
import UserManagement from "./pages/UserManagement";
import NotFound from "./pages/NotFound";
import OpeningStockEntry from "./pages/OpeningStockEntry";
import OpeningStockList from "./pages/OpeningStockList";
import OpeningStockApprove from "./pages/OpeningStockApprove";
import OpeningStockPrint from "./pages/OpeningStockPrint";
import OpeningStockListPrint from "./pages/OpeningStockListPrint";
import AdjustmentEntry from "./pages/AdjustmentEntry";
import AdjustmentList from "./pages/AdjustmentList";
import AdjustmentApprove from "./pages/AdjustmentApprove";
import AdjustmentPrint from "./pages/AdjustmentPrint";
import AdjustmentListPrint from "./pages/AdjustmentListPrint";
import ItemStockReport from "./pages/ItemStockReport";
import ItemStockReportPrint from "./pages/ItemStockReportPrint";
import BatchStockReport from "./pages/BatchStockReport";
import BatchStockReportPrint from "./pages/BatchStockReportPrint";
import RequisitionEntry from "./pages/RequisitionEntry";
import RequisitionList from "./pages/RequisitionList";
import RequisitionPrint from "./pages/RequisitionPrint";
import RequisitionIssueListPrint from "./pages/RequisitionIssueListPrint";
import RequisitionIssueDemandSummaryPrint from "./pages/RequisitionIssueDemandSummaryPrint";
import RequisitionIssueList from "./pages/RequisitionIssueList";
import RequisitionIssueEntry from "./pages/RequisitionIssueEntry";
import RequisitionReceive from "./pages/RequisitionReceive";
import MasterData from "./pages/MasterData";
import MedicineItemSetup from "./pages/MedicineItemSetup";
import MiscItemSetup from "./pages/MiscItemSetup";
import MiscItemsList from "./pages/MiscItemsList";
import MedicineList from "./pages/MedicineList";
import MedexReadyStockPage from "./pages/MedexReadyStockPage";
import CustomerSetup from "./pages/CustomerSetup";
import SupplierSetup from "./pages/SupplierSetup";
import DosageFormSetup from "./pages/DosageFormSetup";
import ProductClassificationSetup from "./pages/ProductClassificationSetup";
import UOMSetup from "./pages/UOMSetup";
import RackSetup from "./pages/RackSetup";
import ManufacturerSetup from "./pages/ManufacturerSetup";
import AccountsDashboard from "./pages/AccountsDashboard";
import AccountsCustomerDuesPage from "./pages/AccountsCustomerDuesPage";
import AccountsRecordPaymentPage from "./pages/AccountsRecordPaymentPage";
import AccountsTransactionsPage from "./pages/AccountsTransactionsPage";
import AccountsExpensesPage from "./pages/AccountsExpensesPage";
import AccountsProfitLossPage from "./pages/AccountsProfitLossPage";
import AccountsCashAdjustmentPage from "./pages/AccountsCashAdjustmentPage";
import AccountsCustomerAdvancePage from "./pages/AccountsCustomerAdvancePage";
import AccountsPaymentTrackingPage from "./pages/AccountsPaymentTrackingPage";
import SupplierAccountManagementPage from "./pages/SupplierAccountManagementPage";
import TransferInPage from "./pages/TransferInPage";
import TransferInListPage from "./pages/TransferInListPage";
import TransferOutPage from "./pages/TransferOutPage";
import TransferOutListPage from "./pages/TransferOutListPage";
import MiscReceivePage from "./pages/MiscReceivePage";
import MiscReceiveListPage from "./pages/MiscReceiveListPage";
import MiscIssuePage from "./pages/MiscIssuePage";
import MiscIssueListPage from "./pages/MiscIssueListPage";
import ProductionOutPage from "./pages/ProductionOutPage";
import ProductionOutListPage from "./pages/ProductionOutListPage";
import SalesReturnPage from "./pages/SalesReturnPage";
import SalesReturnListPage from "./pages/SalesReturnListPage";
import PurchaseReturnPage from "./pages/PurchaseReturnPage";
import PurchaseReturnListPage from "./pages/PurchaseReturnListPage";
import CustomerReminders from "./pages/CustomerReminders";
import CustomerNotificationsPage from "./pages/CustomerNotificationsPage";
import TransferInListPrint from "./pages/TransferInListPrint";
import TransferOutListPrint from "./pages/TransferOutListPrint";
import MiscReceiveListPrint from "./pages/MiscReceiveListPrint";
import MiscIssueListPrint from "./pages/MiscIssueListPrint";
import ProductionOutListPrint from "./pages/ProductionOutListPrint";
import SalesReturnPrint from "./pages/SalesReturnPrint";
import PurchaseReturnPrint from "./pages/PurchaseReturnPrint";
import ReceiveEntry from "./pages/ReceiveEntry";
import ReceiveList from "./pages/ReceiveList";
import ReceiveListPrint from "./pages/ReceiveListPrint";
import SupplierReturnEntry from "./pages/SupplierReturnEntry";
import SupplierReturnList from "./pages/SupplierReturnList";
import SupplierReturnPrint from "./pages/SupplierReturnPrint";
import StockReturnReceiveEntry from "./pages/StockReturnReceiveEntry";
import StockReturnReceiveList from "./pages/StockReturnReceiveList";
import StockReturnReceivePrint from "./pages/StockReturnReceivePrint";
import Prescriptions from "./pages/Prescriptions";
import Patients from "./pages/Patients";
import Dispensing from "./pages/Dispensing";
import PurchaseOrderEntry from "./pages/PurchaseOrderEntry";
import PurchaseOrderList from "./pages/PurchaseOrderList";
import PurchaseOrderApprove from "./pages/PurchaseOrderApprove";
import PurchaseOrderApprovePrint from "./pages/PurchaseOrderApprovePrint";
import DirectPurchaseOrderEntry from "./pages/DirectPurchaseOrderEntry";
import DirectPurchaseOrderList from "./pages/DirectPurchaseOrderList";
import DirectPurchaseOrderApprove from "./pages/DirectPurchaseOrderApprove";
import ReceiveApprove from "./pages/ReceiveApprove";
import ReceiveApprovePrint from "./pages/ReceiveApprovePrint";
import EcommerceSettings from "./pages/EcommerceSettings";
import EcommerceProducts from "./pages/EcommerceProducts";
import EcommerceOrders from "./pages/EcommerceOrders";
import EcommerceReviews from "./pages/EcommerceReviews";
import EcommerceDeliveryExecutives from "./pages/EcommerceDeliveryExecutives";
import EcommerceAnalytics from "./pages/EcommerceAnalytics";
import EcommerceStore from "./pages/EcommerceStore";

const queryClient = new QueryClient();

console.log("📦 App component loading...");

const App = () => {
  console.log("🎨 App component rendering...");

  return (
    <QueryClientProvider client={queryClient}>
      <Toaster />
      <Sonner />
        <BrowserRouter
          future={{
            v7_startTransition: true,
            v7_relativeSplatPath: true,
          }}
        >
          <AuthProvider>
            <TenantProvider>
              <StaffMembershipGuard>
                <CustomerPortalGuard>
                  <TenantApprovedGuard>
                    <MotherAccountGuard>
                      <Routes>
                        {/* Public / auth routes — no sidebar */}
                        <Route path="/auth" element={<Auth />} />
                        <Route path="/membership-pending" element={<MembershipPendingApproval />} />
                        <Route path="/customer-portal-pending" element={<CustomerPortalPending />} />
                        <Route path="/login" element={<Navigate to="/auth" replace />} />
                        <Route path="/auth/register" element={<RegisterOrganization />} />

                        {/*
                         * AppShell layout route — Sidebar renders ONCE here and
                         * never unmounts as the user navigates between child routes.
                         * This eliminates all sidebar position-shifting on navigation.
                         */}
                        <Route element={<AppShell />}>
                          <Route path="/" element={<ProtectedRoute><Index /></ProtectedRoute>} />
                          <Route path="/dashboard" element={<Navigate to="/" replace />} />
                          <Route path="/module/dashboard/pharmacy" element={<Navigate to="/" replace />} />
                          <Route path="/inventory/audit" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><InventoryAuditPage /></ProtectedRoute>} />
                          <Route path="/module/pharmacy/inventory-audit" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><InventoryAuditPage /></ProtectedRoute>} />
                          <Route path="/inventory/batch-expire-update" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><BatchExpireUpdate /></ProtectedRoute>} />
                          <Route path="/module/pharmacy/batch-expire-update" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><BatchExpireUpdate /></ProtectedRoute>} />
                          <Route path="/settings/supplier-discounts" element={<ProtectedRoute requiredRoles={["admin"]}><StoreSupplierDiscountSetup /></ProtectedRoute>} />
                          <Route path="/module/setting/store-wise-supplier-discount" element={<ProtectedRoute requiredRoles={["admin"]}><StoreSupplierDiscountSetup /></ProtectedRoute>} />
                          <Route path="/pos" element={<ProtectedRoute requiredRoles={["cashier", "pharmacist", "admin"]}><POS /></ProtectedRoute>} />
                          <Route path="/module/pharmacy/sales-pos" element={<ProtectedRoute requiredRoles={["cashier", "pharmacist", "admin"]}><POS /></ProtectedRoute>} />
                          <Route path="/sales-history" element={<ProtectedRoute requiredRoles={["cashier", "pharmacist", "admin"]}><SalesHistory /></ProtectedRoute>} />
                          <Route path="/module/pharmacy/invoice-details" element={<ProtectedRoute requiredRoles={["cashier", "pharmacist", "admin"]}><SalesHistory /></ProtectedRoute>} />
                          <Route path="/module/pharmacy/prescription-grid-list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><Prescriptions /></ProtectedRoute>} />
                          <Route path="/module/pharmacy/item-return" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><SalesReturnPage /></ProtectedRoute>} />
                          <Route path="/pharmacy/item-return-list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><ItemReturnList /></ProtectedRoute>} />
                          <Route path="/module/pharmacy/item-return-list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><ItemReturnList /></ProtectedRoute>} />
                          <Route path="/reports/pharmacy" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><PharmacyReportsExplorer /></ProtectedRoute>} />
                          <Route path="/module/pharmacy/pharmacy-reports" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><PharmacyReportsExplorer /></ProtectedRoute>} />
                          <Route path="/inventory/reconciliation" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><StockReconciliation /></ProtectedRoute>} />
                          <Route path="/module/pharmacy/stock-reconciliation" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><StockReconciliation /></ProtectedRoute>} />
                          <Route path="/stock-list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><StockListView /></ProtectedRoute>} />
                          <Route path="/inventory/stock-list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><StockListView /></ProtectedRoute>} />
                          <Route path="/module/pharmacy/stock-list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><StockListView /></ProtectedRoute>} />
                          <Route path="/settings/cash-points" element={<ProtectedRoute requiredRoles={["admin"]}><CashPointSetup /></ProtectedRoute>} />
                          <Route path="/module/setting/cash-point-setup" element={<ProtectedRoute requiredRoles={["admin"]}><CashPointSetup /></ProtectedRoute>} />
                          <Route path="/sales-history/print" element={<ProtectedRoute requiredRoles={["cashier", "pharmacist", "admin"]}><SalesHistoryPrint /></ProtectedRoute>} />
                          <Route path="/inventory" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><Inventory /></ProtectedRoute>} />
                          <Route path="/inventory/ready-stock" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><MedexReadyStockPage /></ProtectedRoute>} />
                          <Route path="/reports" element={<Navigate to="/reports/pharmacy" replace />} />
                          <Route path="/opening-stock/entry" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><OpeningStockEntry /></ProtectedRoute>} />
                          <Route path="/opening-stock/list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><OpeningStockList /></ProtectedRoute>} />
                          <Route path="/opening-stock/list/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><OpeningStockListPrint /></ProtectedRoute>} />
                          <Route path="/opening-stock/print/:id" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><OpeningStockPrint /></ProtectedRoute>} />
                          <Route path="/opening-stock/approve" element={<ProtectedRoute requiredRoles={["admin"]}><OpeningStockApprove /></ProtectedRoute>} />
                          <Route path="/adjustment/entry" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><AdjustmentEntry /></ProtectedRoute>} />
                          <Route path="/adjustment/list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><AdjustmentList /></ProtectedRoute>} />
                          <Route path="/adjustment/list/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><AdjustmentListPrint /></ProtectedRoute>} />
                          <Route path="/adjustment/print/:id" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><AdjustmentPrint /></ProtectedRoute>} />
                          <Route path="/adjustment/approve" element={<ProtectedRoute requiredRoles={["admin"]}><AdjustmentApprove /></ProtectedRoute>} />
                          <Route path="/item-stock-report" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><ItemStockReport /></ProtectedRoute>} />
                          <Route path="/item-stock-report/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><ItemStockReportPrint /></ProtectedRoute>} />
                          <Route path="/batch-stock-report" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><BatchStockReport /></ProtectedRoute>} />
                          <Route path="/batch-stock-report/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><BatchStockReportPrint /></ProtectedRoute>} />
                          <Route path="/requisition-entry" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><RequisitionEntry /></ProtectedRoute>} />
                          <Route path="/requisitions/:id/issue" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><RequisitionIssueEntry /></ProtectedRoute>} />
                          <Route path="/requisitions/:id/receive" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><RequisitionReceive /></ProtectedRoute>} />
                          <Route path="/requisitions/:id/edit" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><RequisitionEntry /></ProtectedRoute>} />
                          <Route path="/requisitions/:id/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><RequisitionPrint /></ProtectedRoute>} />
                          <Route path="/requisition-list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><RequisitionList /></ProtectedRoute>} />
                          <Route path="/requisition-issue-list/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><RequisitionIssueListPrint /></ProtectedRoute>} />
                          <Route path="/requisition-issue-demand-summary/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><RequisitionIssueDemandSummaryPrint /></ProtectedRoute>} />
                          <Route path="/requisition-issue-list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><RequisitionIssueList /></ProtectedRoute>} />
                          <Route path="/purchasing/purchase-order-entry" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><PurchaseOrderEntry /></ProtectedRoute>} />
                          <Route path="/purchasing/purchase-orders" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><PurchaseOrderList /></ProtectedRoute>} />
                          <Route path="/purchasing/purchase-orders/:id" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><PurchaseOrderEntry /></ProtectedRoute>} />
                          <Route path="/purchasing/purchase-orders/approve" element={<ProtectedRoute requiredRoles={["admin"]}><PurchaseOrderApprove /></ProtectedRoute>} />
                          <Route path="/purchasing/purchase-orders/approve/print" element={<ProtectedRoute requiredRoles={["admin"]}><PurchaseOrderApprovePrint /></ProtectedRoute>} />
                          <Route path="/purchasing/direct-purchase-order-entry" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><DirectPurchaseOrderEntry /></ProtectedRoute>} />
                          <Route path="/purchasing/direct-purchase-orders/approve" element={<ProtectedRoute requiredRoles={["admin"]}><DirectPurchaseOrderApprove /></ProtectedRoute>} />
                          <Route path="/purchasing/direct-purchase-orders" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><DirectPurchaseOrderList /></ProtectedRoute>} />
                          <Route path="/master-data/stores" element={<ProtectedRoute requiredRoles={["admin"]}><MasterData /></ProtectedRoute>} />
                          <Route path="/master-data/customers" element={<ProtectedRoute requiredRoles={["admin"]}><CustomerSetup /></ProtectedRoute>} />
                          <Route path="/master-data/suppliers" element={<ProtectedRoute requiredRoles={["admin"]}><SupplierSetup /></ProtectedRoute>} />
                          <Route path="/master-data/medicine-items" element={<ProtectedRoute requiredRoles={["admin"]}><MedicineItemSetup /></ProtectedRoute>} />
                          <Route path="/master-data/misc-items" element={<ProtectedRoute requiredRoles={["admin"]}><MiscItemSetup /></ProtectedRoute>} />
                          <Route path="/master-data/misc-items-list" element={<ProtectedRoute requiredRoles={["admin"]}><MiscItemsList /></ProtectedRoute>} />
                          <Route path="/master-data/medicine-list" element={<ProtectedRoute requiredRoles={["admin"]}><MedicineList /></ProtectedRoute>} />
                          <Route path="/master-data/product-classification" element={<ProtectedRoute requiredRoles={["admin"]}><ProductClassificationSetup /></ProtectedRoute>} />
                          <Route path="/master-data/dosage-forms" element={<ProtectedRoute requiredRoles={["admin"]}><DosageFormSetup /></ProtectedRoute>} />
                          <Route path="/master-data/uom" element={<ProtectedRoute requiredRoles={["admin"]}><UOMSetup /></ProtectedRoute>} />
                          <Route path="/master-data/racks" element={<ProtectedRoute requiredRoles={["admin"]}><RackSetup /></ProtectedRoute>} />
                          <Route path="/master-data/manufacturers" element={<ProtectedRoute requiredRoles={["admin"]}><ManufacturerSetup /></ProtectedRoute>} />
                          <Route path="/accounts" element={<ProtectedRoute requiredRoles={["admin"]}><AccountsDashboard /></ProtectedRoute>} />
                          <Route path="/accounts/customer-dues" element={<ProtectedRoute requiredRoles={["admin"]}><AccountsCustomerDuesPage /></ProtectedRoute>} />
                          <Route path="/accounts/record-payment" element={<ProtectedRoute requiredRoles={["admin"]}><AccountsRecordPaymentPage /></ProtectedRoute>} />
                          <Route path="/accounts/transactions" element={<ProtectedRoute requiredRoles={["admin"]}><AccountsTransactionsPage /></ProtectedRoute>} />
                          <Route path="/accounts/expenses" element={<ProtectedRoute requiredRoles={["admin"]}><AccountsExpensesPage /></ProtectedRoute>} />
                          <Route path="/accounts/profit-loss" element={<ProtectedRoute requiredRoles={["admin"]}><AccountsProfitLossPage /></ProtectedRoute>} />
                          <Route path="/accounts/cash-adjustment" element={<ProtectedRoute requiredRoles={["admin"]}><AccountsCashAdjustmentPage /></ProtectedRoute>} />
                          <Route path="/accounts/customer-advance" element={<ProtectedRoute requiredRoles={["admin"]}><AccountsCustomerAdvancePage /></ProtectedRoute>} />
                          <Route path="/accounts/supplier-accounts" element={<ProtectedRoute requiredRoles={["admin"]}><SupplierAccountManagementPage /></ProtectedRoute>} />
                          <Route path="/accounts/payment-tracking" element={<ProtectedRoute requiredRoles={["admin"]}><AccountsPaymentTrackingPage /></ProtectedRoute>} />
                          <Route path="/onboarding/choose-plan" element={<ProtectedRoute requiredRoles={["admin"]}><OrganizationChoosePlanPage /></ProtectedRoute>} />
                          <Route path="/pending-approval" element={<ProtectedRoute requiredRoles={["admin"]}><OrganizationPendingApproval /></ProtectedRoute>} />
                          <Route path="/accounts/subscription" element={<ProtectedRoute requiredRoles={["admin"]}><TenantSubscriptionPage /></ProtectedRoute>} />
                          <Route path="/accounts/billing-history" element={<ProtectedRoute requiredRoles={["admin"]}><TenantBillingHistoryPage /></ProtectedRoute>} />
                          <Route path="/accounts/platform-notifications" element={<ProtectedRoute requiredRoles={["admin"]}><TenantPlatformNotificationsPage /></ProtectedRoute>} />
                          <Route path="/accounts/pending-payments" element={<ProtectedRoute requiredRoles={["admin"]}><TenantPendingPaymentsPage /></ProtectedRoute>} />
                          <Route path="/accounts/invoices" element={<ProtectedRoute requiredRoles={["admin"]}><TenantInvoicesPage /></ProtectedRoute>} />
                          <Route path="/receive-entry" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><ReceiveEntry /></ProtectedRoute>} />
                          <Route path="/receive-list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><ReceiveList /></ProtectedRoute>} />
                          <Route path="/receive-list/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><ReceiveListPrint /></ProtectedRoute>} />
                          <Route path="/receive-list/approve" element={<ProtectedRoute requiredRoles={["admin"]}><ReceiveApprove /></ProtectedRoute>} />
                          <Route path="/receive-list/approve/print" element={<ProtectedRoute requiredRoles={["admin"]}><ReceiveApprovePrint /></ProtectedRoute>} />
                                                    <Route path="/stock/supplier-returns" element={<Navigate to="/stock/supplier-returns/list" replace />} />
                          <Route path="/purchasing/orders/new" element={<Navigate to="/purchasing/purchase-order-entry" replace />} />
                          <Route path="/purchasing/orders" element={<Navigate to="/purchasing/purchase-orders" replace />} />
                          <Route path="/stock/goods-receipts" element={<Navigate to="/receive-entry" replace />} />
                          <Route path="/stock/supplier-returns/entry" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><SupplierReturnEntry /></ProtectedRoute>} />
                          <Route path="/stock/supplier-returns/list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><SupplierReturnList /></ProtectedRoute>} />
                          <Route path="/stock/supplier-returns/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><SupplierReturnPrint /></ProtectedRoute>} />
                          <Route path="/stock/stock-return-receives/entry" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><StockReturnReceiveEntry /></ProtectedRoute>} />
                          <Route path="/stock/stock-return-receives/list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><StockReturnReceiveList /></ProtectedRoute>} />
                          <Route path="/stock/stock-return-receives/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><StockReturnReceivePrint /></ProtectedRoute>} />
                          <Route path="/stock/transfer-ins" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><TransferInPage /></ProtectedRoute>} />
                          <Route path="/stock/transfer-ins/list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><TransferInListPage /></ProtectedRoute>} />
                          <Route path="/stock/transfer-outs" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><TransferOutPage /></ProtectedRoute>} />
                          <Route path="/stock/misc-receives" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><MiscReceivePage /></ProtectedRoute>} />
                          <Route path="/stock/misc-receives/list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><MiscReceiveListPage /></ProtectedRoute>} />
                          <Route path="/stock/misc-issues" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><MiscIssuePage /></ProtectedRoute>} />
                          <Route path="/stock/misc-issues/list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><MiscIssueListPage /></ProtectedRoute>} />
                          <Route path="/stock/misc-issues/list/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><MiscIssueListPrint /></ProtectedRoute>} />
                          <Route path="/stock/production-outs" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><ProductionOutPage /></ProtectedRoute>} />
                          <Route path="/stock/production-outs/list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><ProductionOutListPage /></ProtectedRoute>} />
                          <Route path="/stock/production-outs/list/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><ProductionOutListPrint /></ProtectedRoute>} />
                          <Route path="/stock/sales-returns" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><SalesReturnPage /></ProtectedRoute>} />
                          <Route path="/stock/sales-returns/list" element={<Navigate to="/pharmacy/item-return-list" replace />} />
                          <Route path="/stock/sales-returns/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><SalesReturnPrint /></ProtectedRoute>} />
                          <Route path="/stock/sales-returns/list/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><SalesReturnPrint /></ProtectedRoute>} />
                          <Route path="/stock/purchase-returns" element={<ProtectedRoute requiredRoles={["admin"]}><PurchaseReturnPage /></ProtectedRoute>} />
                          <Route path="/stock/purchase-returns/list" element={<ProtectedRoute requiredRoles={["admin"]}><PurchaseReturnListPage /></ProtectedRoute>} />
                          <Route path="/stock/purchase-returns/print" element={<ProtectedRoute requiredRoles={["admin"]}><PurchaseReturnPrint /></ProtectedRoute>} />
                          <Route path="/stock/purchase-returns/list/print" element={<ProtectedRoute requiredRoles={["admin"]}><PurchaseReturnPrint /></ProtectedRoute>} />
                          <Route path="/stock/transfer-ins/list/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><TransferInListPrint /></ProtectedRoute>} />
                          <Route path="/stock/transfer-outs/list" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><TransferOutListPage /></ProtectedRoute>} />
                          <Route path="/stock/transfer-outs/list/print" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><TransferOutListPrint /></ProtectedRoute>} />
                          <Route path="/prescriptions" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><Prescriptions /></ProtectedRoute>} />
                          <Route path="/dispensing" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><Dispensing /></ProtectedRoute>} />
                          <Route path="/patients" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><Patients /></ProtectedRoute>} />
                          <Route path="/customer-reminders" element={<ProtectedRoute requiredRoles={["admin"]}><CustomerReminders /></ProtectedRoute>} />
                          <Route path="/customer/notifications" element={<ProtectedRoute requiredRoles={["customer"]}><CustomerNotificationsPage /></ProtectedRoute>} />
                          <Route path="/alerts" element={<ProtectedRoute requiredRoles={["pharmacist", "admin"]}><StockAlerts /></ProtectedRoute>} />
                          <Route path="/audit" element={<ProtectedRoute requiredRoles={["admin"]}><AuditLogs /></ProtectedRoute>} />
                          <Route path="/settings" element={<ProtectedRoute requiredRoles={["admin"]}><Settings /></ProtectedRoute>} />
                          <Route path="/settings/organization" element={<ProtectedRoute requiredRoles={["admin"]}><OrganizationSettings /></ProtectedRoute>} />
                          <Route path="/platform/admin" element={<ProtectedRoute requiredRoles={["platform_admin"]}><Navigate to="/platform/admin/companies" replace /></ProtectedRoute>} />
                          <Route path="/platform/admin/:section" element={<ProtectedRoute requiredRoles={["platform_admin"]}><PlatformAdminConsole /></ProtectedRoute>} />
                          <Route path="/platform/tenants" element={<ProtectedRoute requiredRoles={["platform_admin"]}><Navigate to="/platform/admin/companies" replace /></ProtectedRoute>} />
                          <Route path="/platform/tenants/legacy" element={<ProtectedRoute requiredRoles={["platform_admin"]}><PlatformTenants /></ProtectedRoute>} />
                          <Route path="/users" element={<ProtectedRoute requiredRoles={["admin"]}><UserManagement /></ProtectedRoute>} />
                          {/* E-commerce routes */}
                          <Route path="/ecommerce/settings" element={<ProtectedRoute requiredRoles={["admin"]}><EcommerceSettings /></ProtectedRoute>} />
                          <Route path="/ecommerce/products" element={<ProtectedRoute requiredRoles={["admin"]}><EcommerceProducts /></ProtectedRoute>} />
                          <Route path="/ecommerce/orders" element={<ProtectedRoute requiredRoles={["admin"]}><EcommerceOrders /></ProtectedRoute>} />
                          <Route path="/ecommerce/reviews" element={<ProtectedRoute requiredRoles={["admin"]}><EcommerceReviews /></ProtectedRoute>} />
                          <Route path="/ecommerce/delivery-executives" element={<ProtectedRoute requiredRoles={["admin"]}><EcommerceDeliveryExecutives /></ProtectedRoute>} />
                          <Route path="/ecommerce/analytics" element={<ProtectedRoute requiredRoles={["admin"]}><EcommerceAnalytics /></ProtectedRoute>} />
                          <Route path="/ecommerce/store" element={<ProtectedRoute requiredRoles={["admin"]}><EcommerceStore /></ProtectedRoute>} />
                          {/* Catch-all */}
                          <Route path="*" element={<NotFound />} />
                        </Route>
                      </Routes>
                    </MotherAccountGuard>
                  </TenantApprovedGuard>
                </CustomerPortalGuard>
              </StaffMembershipGuard>
            </TenantProvider>
          </AuthProvider>
        </BrowserRouter>
    </QueryClientProvider>
  );
};

export default App;
