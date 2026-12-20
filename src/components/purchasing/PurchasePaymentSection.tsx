import { useMemo } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface PurchasePaymentState {
  paymentMethod: string;
  amountPaid: string;
}

interface PurchasePaymentSectionProps {
  totalAmount: number;
  payment: PurchasePaymentState;
  onChange: (next: PurchasePaymentState) => void;
  supplierOverallDue?: number | null;
  disabled?: boolean;
}

function formatBdt(amount: number) {
  const n = Number(amount) || 0;
  return `৳${n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}

export function PurchasePaymentSection({
  totalAmount,
  payment,
  onChange,
  supplierOverallDue,
  disabled,
}: PurchasePaymentSectionProps) {
  const paid = Math.max(0, parseFloat(String(payment.amountPaid).replace(/,/g, "")) || 0);
  const total = Math.max(0, Number(totalAmount) || 0);
  const amountDue = Math.max(0, Number((total - paid).toFixed(2)));

  const overallHint = useMemo(() => {
    if (supplierOverallDue == null || !Number.isFinite(supplierOverallDue)) return null;
    return supplierOverallDue;
  }, [supplierOverallDue]);

  return (
    <div className="os-panel p-4 space-y-4">
      <h3 className="text-base font-semibold text-foreground">Payment Information</h3>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-2">
          <Label className="os-label">
            Payment Method <span className="text-destructive">*</span>
          </Label>
          <Select
            value={payment.paymentMethod}
            onValueChange={(v) => onChange({ ...payment, paymentMethod: v })}
            disabled={disabled}
          >
            <SelectTrigger className="os-input">
              <SelectValue placeholder="Select method" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="cash">Cash</SelectItem>
              <SelectItem value="card">Card</SelectItem>
              <SelectItem value="mobile">Mobile banking</SelectItem>
              <SelectItem value="bank">Bank transfer</SelectItem>
              <SelectItem value="cheque">Cheque</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label className="os-label" htmlFor="po-amount-paid">
            Amount Paid
          </Label>
          <Input
            id="po-amount-paid"
            className="os-input"
            type="number"
            min={0}
            step="0.01"
            placeholder="0"
            value={payment.amountPaid}
            disabled={disabled}
            onChange={(e) => onChange({ ...payment, amountPaid: e.target.value })}
          />
          <p className="text-xs text-muted-foreground">Leave 0 for full payment later</p>
        </div>

        <div className="space-y-2">
          <Label className="os-label">Amount Due (Auto-calculated)</Label>
          <Input className="os-input bg-muted/60" readOnly value={formatBdt(amountDue)} />
          <p className="text-xs text-muted-foreground">
            Total: {formatBdt(total)}
            {overallHint != null && overallHint > 0 ? (
              <span className="block text-red-600/90 mt-0.5">
                Supplier overall due (incl. other POs): {formatBdt(overallHint)}
              </span>
            ) : null}
          </p>
        </div>
      </div>
    </div>
  );
}


