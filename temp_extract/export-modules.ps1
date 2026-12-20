# Export Script for Stock In/Out, Accounts, and Reports Modules
# This script copies all relevant files to the export-modules directory

$ErrorActionPreference = "Stop"
$rootDir = Split-Path -Parent $PSScriptRoot

Write-Host "Starting module export..." -ForegroundColor Green

# Frontend Pages - Stock In/Out
$stockPages = @(
    "src\pages\Purchase.tsx",
    "src\pages\PurchasePage.tsx",
    "src\pages\PurchaseListPage.tsx",
    "src\pages\PurchaseReturnPage.tsx",
    "src\pages\PurchaseReturnListPage.tsx",
    "src\pages\Sales.tsx",
    "src\pages\SalesPage.tsx",
    "src\pages\SalesPOSNew.tsx",
    "src\pages\SalesListPage.tsx",
    "src\pages\SalesListStockOutPage.tsx",
    "src\pages\SalesReturnPage.tsx",
    "src\pages\SalesReturnPageNew.tsx",
    "src\pages\SalesReturnListPage.tsx",
    "src\pages\OpeningStockPage.tsx",
    "src\pages\OpeningStockPageNew.tsx",
    "src\pages\OpeningStockListPage.tsx",
    "src\pages\TransferInPage.tsx",
    "src\pages\TransferInPageNew.tsx",
    "src\pages\TransferInListPage.tsx",
    "src\pages\TransferOutPage.tsx",
    "src\pages\TransferOutListPage.tsx",
    "src\pages\MiscReceivePage.tsx",
    "src\pages\MiscReceivePageNew.tsx",
    "src\pages\MiscReceiveListPage.tsx",
    "src\pages\MiscIssuePage.tsx",
    "src\pages\MiscIssueListPage.tsx",
    "src\pages\StockAdjustmentPage.tsx",
    "src\pages\StockAdjustmentPageNew.tsx",
    "src\pages\StockAdjustmentListPage.tsx",
    "src\pages\StockAdjustmentOutPage.tsx",
    "src\pages\StockAdjustmentOutListPage.tsx",
    "src\pages\ProductionOutPage.tsx",
    "src\pages\ProductionOutListPage.tsx",
    "src\pages\SupplierReturnPage.tsx",
    "src\pages\SupplierReturnListPage.tsx"
)

# Frontend Pages - Accounts
$accountsPages = @(
    "src\pages\AccountsDashboard.tsx",
    "src\pages\AccountsCustomerDuesPage.tsx",
    "src\pages\AccountsPaymentTrackingPage.tsx",
    "src\pages\AccountsRecordPaymentPage.tsx",
    "src\pages\AccountsTransactionsPage.tsx",
    "src\pages\AccountsExpensesPage.tsx",
    "src\pages\AccountsCashAdjustmentPage.tsx",
    "src\pages\AccountsProfitLossPage.tsx",
    "src\pages\SupplierAccountManagementPage.tsx",
    "src\pages\AccountManagementPage.tsx"
)

# Frontend Pages - Reports
$reportsPages = @(
    "src\pages\Reports.tsx"
)

# Frontend Components
$components = @(
    "src\components\inventory\StockTransactionDialog.tsx",
    "src\components\accounts\PaymentForm.tsx"
)

# Copy Frontend Pages
Write-Host "Copying frontend pages..." -ForegroundColor Yellow
foreach ($page in $stockPages + $accountsPages + $reportsPages) {
    $source = Join-Path $rootDir $page
    if (Test-Path $source) {
        $destDir = Join-Path $rootDir "export-modules\frontend\pages"
        $dest = Join-Path $destDir (Split-Path -Leaf $page)
        Copy-Item $source $dest -Force
        Write-Host "  Copied: $page" -ForegroundColor Gray
    } else {
        Write-Host "  Warning: $page not found" -ForegroundColor DarkYellow
    }
}

# Copy Frontend Components
Write-Host "Copying frontend components..." -ForegroundColor Yellow
foreach ($component in $components) {
    $source = Join-Path $rootDir $component
    if (Test-Path $source) {
        $relativePath = (Split-Path -Parent $component).Replace("src\components\", "")
        $destDir = Join-Path $rootDir "export-modules\frontend\components"
        if ($relativePath) {
            $destDir = Join-Path $destDir $relativePath
        }
        if (-not (Test-Path $destDir)) {
            New-Item -ItemType Directory -Path $destDir -Force | Out-Null
        }
        $dest = Join-Path $destDir (Split-Path -Leaf $component)
        Copy-Item $source $dest -Force
        Write-Host "  Copied: $component" -ForegroundColor Gray
    } else {
        Write-Host "  Warning: $component not found" -ForegroundColor DarkYellow
    }
}

# Copy API Client (we'll extract relevant parts)
Write-Host "Copying API client..." -ForegroundColor Yellow
$apiClientSource = Join-Path $rootDir "src\integrations\api\client.ts"
if (Test-Path $apiClientSource) {
    Copy-Item $apiClientSource (Join-Path $rootDir "export-modules\frontend\integrations\api-client.ts") -Force
    Write-Host "  Copied: API client" -ForegroundColor Gray
}

# Copy Backend main.py (we'll extract relevant parts)
Write-Host "Copying backend files..." -ForegroundColor Yellow
$backendSource = Join-Path $rootDir "backend\main.py"
if (Test-Path $backendSource) {
    Copy-Item $backendSource (Join-Path $rootDir "export-modules\backend\main.py") -Force
    Write-Host "  Copied: backend\main.py" -ForegroundColor Gray
}

# Copy Database Migrations
Write-Host "Copying database migrations..." -ForegroundColor Yellow
$migrationsDir = Join-Path $rootDir "backend\migrations"
if (Test-Path $migrationsDir) {
    Copy-Item $migrationsDir (Join-Path $rootDir "export-modules\database\migrations") -Recurse -Force
    Write-Host "  Copied: database migrations" -ForegroundColor Gray
}

Write-Host "`nExport completed successfully!" -ForegroundColor Green

