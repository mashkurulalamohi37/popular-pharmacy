import { useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Printer, X, Download } from "lucide-react";

interface SaleItem {
  name: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  total: number;
  batchNo?: string;
}

export interface ReceiptData {
  invoiceNumber: string;
  date: Date;
  customerName?: string;
  customerPhone?: string;
  items: SaleItem[];
  subtotal: number;
  discountAmount: number;
  taxableBeforeVat?: number;
  taxAmount?: number;
  grandTotal: number;
  paymentMethod: string;
  amountReceived?: number;
  changeAmount?: number;
  dueAmount?: number;
  /** Linked customer — enables total due line */
  customerId?: string | null;
  /** Sum of amount_due across all unpaid sales for this customer (after this sale is saved) */
  customerTotalDue?: number | null;
  /** Prepaid advance applied to this invoice */
  advanceApplied?: number;
  /** Overpayment credited to prepaid pool (after older dues, per policy) */
  advanceSaved?: number;
  remainingCustomerAdvance?: number | null;
  paymentStatus?: string;
}

interface ReceiptDialogProps {
  isOpen: boolean;
  onClose: () => void;
  receiptData: ReceiptData | null;
}

export function ReceiptDialog({ isOpen, onClose, receiptData }: ReceiptDialogProps) {
  const receiptRef = useRef<HTMLDivElement>(null);

  if (!receiptData) return null;

  const handlePrint = () => {
    const printContent = receiptRef.current;
    if (!printContent) return;

    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Receipt - ${receiptData.invoiceNumber}</title>
          <style>
            * {
              margin: 0;
              padding: 0;
              box-sizing: border-box;
            }
            body {
              font-family: 'Courier New', monospace;
              font-size: 12px;
              line-height: 1.4;
              padding: 10px;
              max-width: 300px;
              margin: 0 auto;
            }
            .header {
              text-align: center;
              margin-bottom: 15px;
              border-bottom: 1px dashed #000;
              padding-bottom: 10px;
            }
            .header h1 {
              font-size: 16px;
              margin-bottom: 5px;
            }
            .header p {
              font-size: 10px;
              color: #666;
            }
            .info {
              margin-bottom: 15px;
              font-size: 11px;
            }
            .info div {
              display: flex;
              justify-content: space-between;
            }
            .items {
              border-top: 1px dashed #000;
              border-bottom: 1px dashed #000;
              padding: 10px 0;
              margin-bottom: 10px;
            }
            .item {
              margin-bottom: 8px;
            }
            .item-name {
              font-weight: bold;
            }
            .item-details {
              display: flex;
              justify-content: space-between;
              font-size: 11px;
              padding-left: 10px;
            }
            .totals {
              margin-bottom: 15px;
            }
            .totals div {
              display: flex;
              justify-content: space-between;
              margin-bottom: 3px;
            }
            .grand-total {
              font-size: 14px;
              font-weight: bold;
              border-top: 1px solid #000;
              padding-top: 5px;
              margin-top: 5px;
            }
            .payment {
              border-top: 1px dashed #000;
              padding-top: 10px;
              margin-bottom: 15px;
            }
            .footer {
              text-align: center;
              border-top: 1px dashed #000;
              padding-top: 10px;
              font-size: 10px;
            }
            @media print {
              body {
                max-width: none;
                padding: 5mm;
              }
            }
          </style>
        </head>
        <body>
          ${printContent.innerHTML}
        </body>
      </html>
    `);
    
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 250);
  };

  const formatDate = (date: Date) => {
    return new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  };

  const paymentMethodLabel = {
    cash: "Cash",
    card: "Card",
    bank_transfer: "Bank transfer",
    bkash: "bKash",
    nagad: "Nagad",
    rocket: "Rocket",
    other_mobile: "Other Mobile Banking",
    upi: "Mobile Banking", // Legacy support
    insurance: "Insurance",
  }[receiptData.paymentMethod] || receiptData.paymentMethod;

  const isMobileBanking = ["bkash", "nagad", "rocket", "other_mobile", "upi"].includes(receiptData.paymentMethod);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md max-h-[90vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="flex-shrink-0 px-6 pt-6 pb-4 border-b border-border/50">
          <DialogTitle className="flex items-center gap-2 text-xl">
            <Printer className="h-5 w-5 text-primary" />
            Receipt
          </DialogTitle>
        </DialogHeader>

        {/* Receipt Preview */}
        <div className="flex-1 overflow-y-auto px-6 py-6">
          <div 
            ref={receiptRef}
            className="bg-white text-black p-6 rounded-lg font-mono text-xs border shadow-sm"
          >
          {/* Header */}
          <div className="header text-center border-b border-dashed border-gray-400 pb-3 mb-3">
            <h1 className="text-base font-bold">PHARMACY</h1>
            <p className="text-[10px] text-gray-600">Your Health, Our Priority</p>
            <p className="text-[10px] text-gray-600">Tel: +91 XXXXXXXXXX</p>
          </div>

          {/* Invoice Info */}
          <div className="info mb-3 text-[11px]">
            <div className="flex justify-between">
              <span>Invoice:</span>
              <span className="font-bold">{receiptData.invoiceNumber}</span>
            </div>
            <div className="flex justify-between">
              <span>Date:</span>
              <span>{formatDate(receiptData.date)}</span>
            </div>
            {receiptData.customerName && (
              <div className="flex justify-between">
                <span>Customer:</span>
                <span>{receiptData.customerName}</span>
              </div>
            )}
            {receiptData.customerPhone && (
              <div className="flex justify-between">
                <span>Phone:</span>
                <span>{receiptData.customerPhone}</span>
              </div>
            )}
          </div>

          {/* Items */}
          <div className="items border-t border-b border-dashed border-gray-400 py-2 mb-2">
            {receiptData.items.map((item, index) => (
              <div key={index} className="item mb-2">
                <div className="item-name font-bold text-[11px]">{item.name}</div>
                <div className="item-details flex justify-between text-[10px] pl-2">
                  <span>
                    {item.quantity} x ৳{Number(item.unitPrice || 0).toFixed(2)}
                    {item.discount > 0 && ` (-${item.discount}%)`}
                  </span>
                  <span>৳{Number(item.total || 0).toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Totals */}
          <div className="totals mb-3">
            <div className="flex justify-between text-[11px]">
              <span>Subtotal:</span>
              <span>৳{Number(receiptData.subtotal || 0).toFixed(2)}</span>
            </div>
            {receiptData.discountAmount > 0 && (
              <div className="flex justify-between text-[11px] text-green-600">
                <span>Discount:</span>
                <span>-৳{Number(receiptData.discountAmount || 0).toFixed(2)}</span>
              </div>
            )}
            {(receiptData.taxAmount ?? 0) > 0 && (
              <div className="flex justify-between text-[11px]">
                <span>VAT:</span>
                <span>+৳{Number(receiptData.taxAmount || 0).toFixed(2)}</span>
              </div>
            )}
            <div className="grand-total flex justify-between text-sm font-bold border-t border-gray-400 pt-1 mt-1">
              <span>NET TOTAL:</span>
              <span>৳{Number(receiptData.grandTotal || 0).toFixed(2)}</span>
            </div>
            {(receiptData.advanceApplied ?? 0) > 0 && (
              <div className="flex justify-between text-[11px] text-primary font-medium mt-1">
                <span>Advance applied:</span>
                <span>-৳{Number(receiptData.advanceApplied || 0).toFixed(2)}</span>
              </div>
            )}
            {(receiptData.advanceSaved ?? 0) > 0 && (
              <div className="flex justify-between text-[11px] text-muted-foreground mt-1">
                <span>Saved as advance:</span>
                <span>৳{Number(receiptData.advanceSaved || 0).toFixed(2)}</span>
              </div>
            )}
            {receiptData.paymentStatus && (
              <div className="text-[10px] text-gray-600 mt-1">
                Payment: {receiptData.paymentStatus === "partial" ? "Partial" : "Completed"}
              </div>
            )}
          </div>

          {/* Payment */}
          <div className="payment border-t border-dashed border-gray-400 pt-2 mb-3">
            <div className="flex justify-between text-[11px]">
              <span>Payment:</span>
              <span>{paymentMethodLabel}</span>
            </div>
            {receiptData.paymentMethod === "cash" && (
              <>
                <div className="flex justify-between text-[11px] mt-1">
                  <span>Received:</span>
                  <span>৳{Number(receiptData.amountReceived ?? 0).toFixed(2)}</span>
                </div>
                {(receiptData.changeAmount ?? 0) > 0 && (
                  <div className="flex justify-between text-[11px] font-bold">
                    <span>Change:</span>
                    <span>৳{Number(receiptData.changeAmount || 0).toFixed(2)}</span>
                  </div>
                )}
              </>
            )}
            {(isMobileBanking || receiptData.paymentMethod === "bank_transfer") && (
              <div className="flex justify-between text-[11px] mt-1">
                <span>Amount paid:</span>
                <span>৳{Number(receiptData.amountReceived ?? 0).toFixed(2)}</span>
              </div>
            )}
            {receiptData.remainingCustomerAdvance != null && receiptData.customerId && (
              <div className="flex justify-between text-[10px] text-gray-600 mt-1">
                <span>Remaining advance:</span>
                <span>৳{Number(receiptData.remainingCustomerAdvance).toFixed(2)}</span>
              </div>
            )}
            {(receiptData.dueAmount ?? 0) > 0 && (
              <div className="flex justify-between text-[11px] font-bold text-orange-700 mt-2 pt-2 border-t border-dashed border-orange-300">
                <span>Due (this sale):</span>
                <span>৳{Number(receiptData.dueAmount || 0).toFixed(2)}</span>
              </div>
            )}
            {receiptData.customerId &&
              receiptData.customerTotalDue != null &&
              receiptData.customerTotalDue > 0 && (
                <div className="mt-3 pt-2 border-t border-dashed border-amber-400">
                  <div className="flex justify-between text-[11px] font-bold text-amber-900">
                    <span>Customer total due:</span>
                    <span>৳{Number(receiptData.customerTotalDue).toFixed(2)}</span>
                  </div>
                  <p className="text-[10px] text-gray-600 mt-1 leading-snug">
                    Total outstanding on account (unpaid portions of all invoices).
                  </p>
                </div>
              )}
          </div>

          {/* Footer */}
          <div className="footer text-center border-t border-dashed border-gray-400 pt-2 text-[10px] text-gray-600">
            <p>Thank you for your purchase!</p>
            <p>Get well soon!</p>
          </div>
        </div>
        </div>

        <DialogFooter className="flex-shrink-0 border-t border-border/50 px-6 py-4 bg-muted/30 gap-3">
          <Button variant="outline" onClick={onClose} className="h-11 px-6">
            <X className="h-4 w-4 mr-2" />
            Close
          </Button>
          <Button onClick={handlePrint} className="h-11 px-6">
            <Printer className="h-4 w-4 mr-2" />
            Print Receipt
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
