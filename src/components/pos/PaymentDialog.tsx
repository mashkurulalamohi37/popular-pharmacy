import { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { CreditCard, Banknote, Smartphone, FileText, CheckCircle2, Landmark } from "lucide-react";
import { cn } from "@/lib/utils";

export type PaymentMethod =
  | "cash"
  | "card"
  | "bkash"
  | "nagad"
  | "rocket"
  | "other_mobile"
  | "insurance"
  | "bank_transfer";

export interface PaymentCompleteMeta {
  /** Prepaid customer advance applied to this sale */
  advanceApplied: number;
  /** When customer pays more than the balance: give change vs save as advance (per Sarkar spec) */
  excessPaymentOption?: "change" | "advance";
}

interface PaymentDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete: (
    method: PaymentMethod,
    amountReceived?: number,
    dueAmount?: number,
    meta?: PaymentCompleteMeta
  ) => void;
  grandTotal: number;
  customerName: string;
  /** Required to offer “save overpayment as advance” */
  customerId?: string | null;
  /** When set and > 0, user can apply up to this much toward the bill before other tender */
  customerAdvanceBalance?: number | null;
}

const paymentMethods = [
  { id: "cash" as const, label: "Cash", icon: Banknote },
  { id: "card" as const, label: "Card", icon: CreditCard },
  { id: "bank_transfer" as const, label: "Bank", icon: Landmark },
  { id: "bkash" as const, label: "bKash", icon: Smartphone },
  { id: "nagad" as const, label: "Nagad", icon: Smartphone },
  { id: "rocket" as const, label: "Rocket", icon: Smartphone },
  { id: "other_mobile" as const, label: "Other Mobile", icon: Smartphone },
  { id: "insurance" as const, label: "Insurance", icon: FileText },
];

const mobileBankingMethods = ["bkash", "nagad", "rocket", "other_mobile"];

function roundMoney2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Parse user money input (2 decimal places). */
function parseMoney2dp(raw: string): number {
  const t = raw.trim().replace(/,/g, "");
  if (t === "") return NaN;
  const n = parseFloat(t);
  if (!Number.isFinite(n) || n < 0) return NaN;
  return roundMoney2(n);
}

export function PaymentDialog({
  isOpen,
  onClose,
  onComplete,
  grandTotal,
  customerName,
  customerId = null,
  customerAdvanceBalance = null,
}: PaymentDialogProps) {
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>("cash");
  const [amountReceived, setAmountReceived] = useState("");
  const [mobileBankingAmount, setMobileBankingAmount] = useState("");
  const [bankTransferAmount, setBankTransferAmount] = useState("");
  const [advanceApplyInput, setAdvanceApplyInput] = useState("");
  const [excessOption, setExcessOption] = useState<"change" | "advance">("change");
  const [isProcessing, setIsProcessing] = useState(false);

  const maxAdvanceApplicable = useMemo(() => {
    const bal = customerAdvanceBalance != null ? Math.max(0, customerAdvanceBalance) : 0;
    return roundMoney2(Math.min(bal, Math.max(0, grandTotal)));
  }, [customerAdvanceBalance, grandTotal]);

  useEffect(() => {
    if (!isOpen) return;
    if (maxAdvanceApplicable > 0) {
      setAdvanceApplyInput(String(maxAdvanceApplicable.toFixed(2)));
    } else {
      setAdvanceApplyInput("0");
    }
    setExcessOption("change");
  }, [isOpen, maxAdvanceApplicable]);

  const advanceAppliedPreview = useMemo(() => {
    const n = parseMoney2dp(advanceApplyInput);
    if (!Number.isFinite(n) || n < 0) return 0;
    return roundMoney2(Math.min(n, maxAdvanceApplicable));
  }, [advanceApplyInput, maxAdvanceApplicable]);

  const balanceAfterAdvance = roundMoney2(Math.max(0, grandTotal - advanceAppliedPreview));

  const parseCashReceived = (): number => {
    if (amountReceived.trim() === "") return balanceAfterAdvance;
    const n = parseMoney2dp(amountReceived);
    if (!Number.isFinite(n)) return balanceAfterAdvance;
    return roundMoney2(n);
  };

  const parseMobileReceived = (): number => {
    if (mobileBankingAmount.trim() === "") return 0;
    const n = parseMoney2dp(mobileBankingAmount);
    if (!Number.isFinite(n)) return 0;
    return roundMoney2(n);
  };

  const parseBankReceived = (): number => {
    if (bankTransferAmount.trim() === "") return balanceAfterAdvance;
    const n = parseMoney2dp(bankTransferAmount);
    if (!Number.isFinite(n)) return balanceAfterAdvance;
    return roundMoney2(n);
  };

  const isMobileBanking = mobileBankingMethods.includes(selectedMethod);
  const isBankTransfer = selectedMethod === "bank_transfer";

  const mobileBankingReceived = parseMobileReceived();
  const bankTransferReceived = parseBankReceived();
  const cashReceivedPreview = selectedMethod === "cash" ? parseCashReceived() : 0;

  const tenderReceived =
    selectedMethod === "cash"
      ? cashReceivedPreview
      : isMobileBanking
        ? mobileBankingReceived
        : isBankTransfer
          ? bankTransferReceived
          : 0;

  const dueAmount =
    selectedMethod === "cash" || isMobileBanking || isBankTransfer
      ? roundMoney2(Math.max(0, balanceAfterAdvance - tenderReceived))
      : 0;

  const change =
    selectedMethod === "cash" || isMobileBanking || isBankTransfer
      ? roundMoney2(Math.max(0, tenderReceived - balanceAfterAdvance))
      : 0;

  const showExcessChoice =
    Boolean(customerId) &&
    change > 0 &&
    (selectedMethod === "cash" || isMobileBanking || isBankTransfer);

  const handleComplete = async () => {
    setIsProcessing(true);
    await new Promise((resolve) => setTimeout(resolve, 600));

    const advanceApplied = advanceAppliedPreview;
    const afterAdv = roundMoney2(Math.max(0, grandTotal - advanceApplied));

    let received = afterAdv;
    let due = 0;

    if (selectedMethod === "cash") {
      received = parseCashReceived();
      due = roundMoney2(Math.max(0, afterAdv - received));
    } else if (isMobileBanking) {
      received = mobileBankingAmount.trim() === "" ? 0 : parseMobileReceived();
      due = roundMoney2(Math.max(0, afterAdv - received));
    } else if (isBankTransfer) {
      received = parseBankReceived();
      due = roundMoney2(Math.max(0, afterAdv - received));
    } else if (selectedMethod === "card" || selectedMethod === "insurance") {
      received = afterAdv;
      due = 0;
    }

    const excessOpt =
      showExcessChoice && received > afterAdv ? excessOption : "change";

    onComplete(selectedMethod, received, due, {
      advanceApplied,
      excessPaymentOption: excessOpt,
    });

    setIsProcessing(false);
    setAmountReceived("");
    setMobileBankingAmount("");
    setBankTransferAmount("");
    setSelectedMethod("cash");
  };

  const canComplete =
    selectedMethod === "cash"
      ? Number.isFinite(cashReceivedPreview) && cashReceivedPreview >= 0
      : selectedMethod === "card" || selectedMethod === "insurance"
        ? true
        : isMobileBanking
          ? mobileBankingReceived >= 0 && Number.isFinite(mobileBankingReceived)
          : isBankTransfer
            ? bankTransferReceived >= 0 && Number.isFinite(bankTransferReceived)
            : true;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="flex-shrink-0 px-6 pt-6 pb-4 border-b border-border/50">
          <DialogTitle className="flex items-center gap-2 text-xl">
            <CreditCard className="h-5 w-5 text-primary" />
            Complete Payment
          </DialogTitle>
          <DialogDescription className="mt-1">
            Amounts use up to 2 decimal places. Prepaid advance is applied before cash, mobile, or bank
            transfer.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          <div className="p-6 rounded-lg bg-primary/5 border border-primary/10 text-center space-y-2">
            <p className="text-sm font-medium text-muted-foreground">Amount to Pay</p>
            <p className="text-4xl font-bold text-primary">৳{Number(grandTotal || 0).toFixed(2)}</p>
            {customerName && (
              <p className="text-sm text-muted-foreground mt-2">Customer: {customerName}</p>
            )}
            {maxAdvanceApplicable > 0 && (
              <p className="text-xs text-muted-foreground">
                Prepaid advance available: ৳{Number(customerAdvanceBalance ?? 0).toFixed(2)}
              </p>
            )}
          </div>

          {maxAdvanceApplicable > 0 && (
            <div className="space-y-3 p-4 rounded-lg border border-border bg-muted/20">
              <Label htmlFor="advance-apply" className="text-base font-semibold">
                Apply from advance (৳)
              </Label>
              <p className="text-xs text-muted-foreground">
                Up to ৳{maxAdvanceApplicable.toFixed(2)} can be applied. Remaining to pay: ৳
                {balanceAfterAdvance.toFixed(2)}.
              </p>
              <Input
                id="advance-apply"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={advanceApplyInput}
                onChange={(e) => setAdvanceApplyInput(e.target.value)}
                className="h-11 text-lg tabular-nums"
              />
            </div>
          )}

          <div className="space-y-3">
            <Label className="text-base font-semibold">Payment Method</Label>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {paymentMethods.map((method) => (
                <button
                  key={method.id}
                  type="button"
                  onClick={() => {
                    setSelectedMethod(method.id);
                    setAmountReceived("");
                    setMobileBankingAmount("");
                    setBankTransferAmount("");
                    if (maxAdvanceApplicable > 0) {
                      setAdvanceApplyInput(String(maxAdvanceApplicable.toFixed(2)));
                    } else {
                      setAdvanceApplyInput("0");
                    }
                    setExcessOption("change");
                  }}
                  className={cn(
                    "p-4 rounded-lg border-2 transition-all flex flex-col items-center gap-2 min-h-[80px]",
                    selectedMethod === method.id
                      ? "border-primary bg-primary/10 text-primary shadow-sm"
                      : "border-border hover:border-primary/50 hover:bg-muted/50"
                  )}
                >
                  <method.icon className="h-6 w-6" />
                  <span className="text-xs font-medium">{method.label}</span>
                </button>
              ))}
            </div>
          </div>

          {showExcessChoice && (
            <div className="space-y-3 p-4 rounded-lg border border-amber-500/30 bg-amber-500/5">
              <Label className="text-base font-semibold">Overpayment</Label>
              <p className="text-xs text-muted-foreground">
                Customer paid ৳{change.toFixed(2)} more than this bill. Choose how to handle the excess
                (oldest unpaid invoices are settled first if you save as advance).
              </p>
              <RadioGroup
                value={excessOption}
                onValueChange={(v) => setExcessOption(v as "change" | "advance")}
                className="flex flex-col gap-2"
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="change" id="excess-change" />
                  <Label htmlFor="excess-change" className="cursor-pointer font-normal">
                    Give change (cash drawer / refund)
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="advance" id="excess-advance" />
                  <Label htmlFor="excess-advance" className="cursor-pointer font-normal">
                    Save as customer advance (apply to older dues first, then prepaid balance)
                  </Label>
                </div>
              </RadioGroup>
            </div>
          )}

          {selectedMethod === "cash" && (
            <div className="space-y-5">
              <div className="space-y-3">
                <Label htmlFor="amount-received" className="text-base font-semibold">
                  Amount Received
                </Label>
                <p className="text-xs text-muted-foreground">Decimals allowed (e.g. 1250.50).</p>
                <Input
                  id="amount-received"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={`Leave empty for ৳${Number(balanceAfterAdvance || 0).toFixed(2)} (full)`}
                  value={amountReceived}
                  onChange={(e) => setAmountReceived(e.target.value)}
                  autoFocus
                  className="h-12 text-lg tabular-nums"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-sm text-muted-foreground">Quick Select</Label>
                <div className="flex flex-wrap gap-3">
                  {[
                    balanceAfterAdvance,
                    roundMoney2(balanceAfterAdvance / 2),
                    roundMoney2(balanceAfterAdvance / 4),
                    Math.ceil(balanceAfterAdvance / 10) * 10,
                    Math.ceil(balanceAfterAdvance / 50) * 50,
                    Math.ceil(balanceAfterAdvance / 100) * 100,
                  ]
                    .filter((v, i, arr) => arr.indexOf(v) === i && v > 0)
                    .slice(0, 6)
                    .map((amount) => (
                      <Button
                        key={amount}
                        variant="outline"
                        size="default"
                        type="button"
                        onClick={() => setAmountReceived(String(roundMoney2(Number(amount || 0))))}
                        className="h-10 px-4"
                      >
                        ৳{Number(amount || 0).toFixed(2)}
                      </Button>
                    ))}
                </div>
              </div>

              {dueAmount > 0 && (
                <div className="p-4 rounded-lg bg-warning/10 border border-warning/20 space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-semibold">Balance due</span>
                    <span className="text-2xl font-bold text-warning">৳{dueAmount.toFixed(2)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Recorded as customer due — visible under Accounts → Customer dues
                  </p>
                </div>
              )}

              {change > 0 && !showExcessChoice && (
                <div className="p-4 rounded-lg bg-success/10 border border-success/20">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-semibold">Change to Return</span>
                    <span className="text-2xl font-bold text-success">৳{change.toFixed(2)}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {isMobileBanking && (
            <div className="space-y-5">
              <div className="space-y-3">
                <Label htmlFor="mobile-banking-amount" className="text-base font-semibold">
                  Amount Paid (৳)
                </Label>
                <p className="text-xs text-muted-foreground">Decimals allowed.</p>
                <Input
                  id="mobile-banking-amount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Enter amount paid"
                  value={mobileBankingAmount}
                  onChange={(e) => setMobileBankingAmount(e.target.value)}
                  autoFocus
                  className="h-12 text-lg tabular-nums"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-sm text-muted-foreground">Quick Select</Label>
                <div className="flex flex-wrap gap-3">
                  {[
                    balanceAfterAdvance,
                    roundMoney2(balanceAfterAdvance / 2),
                    roundMoney2(balanceAfterAdvance / 4),
                    Math.ceil(balanceAfterAdvance / 10) * 10,
                  ]
                    .filter((v, i, arr) => arr.indexOf(v) === i && v > 0 && v <= balanceAfterAdvance)
                    .slice(0, 4)
                    .map((amount) => (
                      <Button
                        key={amount}
                        variant="outline"
                        size="default"
                        type="button"
                        onClick={() =>
                          setMobileBankingAmount(String(roundMoney2(Number(amount || 0))))
                        }
                        className="h-10 px-4"
                      >
                        ৳{Number(amount || 0).toFixed(2)}
                      </Button>
                    ))}
                </div>
              </div>

              {dueAmount > 0 && (
                <div className="p-4 rounded-lg bg-warning/10 border border-warning/20 space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-semibold">Due Amount</span>
                    <span className="text-2xl font-bold text-warning">৳{dueAmount.toFixed(2)}</span>
                  </div>
                </div>
              )}

              {mobileBankingReceived >= balanceAfterAdvance && mobileBankingReceived > 0 && change > 0 && !showExcessChoice && (
                <div className="p-4 rounded-lg bg-success/10 border border-success/20">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-semibold text-success">Overpay</span>
                    <span className="text-sm font-bold text-success">৳{change.toFixed(2)}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {isBankTransfer && (
            <div className="space-y-5">
              <div className="space-y-3">
                <Label htmlFor="bank-transfer-amount" className="text-base font-semibold">
                  Bank transfer amount (৳)
                </Label>
                <p className="text-xs text-muted-foreground">
                  Leave empty to record full amount due (৳{balanceAfterAdvance.toFixed(2)}).
                </p>
                <Input
                  id="bank-transfer-amount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={bankTransferAmount}
                  onChange={(e) => setBankTransferAmount(e.target.value)}
                  autoFocus
                  className="h-12 text-lg tabular-nums"
                />
              </div>
              {dueAmount > 0 && (
                <div className="p-4 rounded-lg bg-warning/10 border border-warning/20 space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-semibold">Due Amount</span>
                    <span className="text-2xl font-bold text-warning">৳{dueAmount.toFixed(2)}</span>
                  </div>
                </div>
              )}
              {change > 0 && !showExcessChoice && (
                <div className="p-4 rounded-lg bg-success/10 border border-success/20 text-sm">
                  Overpay ৳{change.toFixed(2)} — link a registered customer to allocate as advance.
                </div>
              )}
            </div>
          )}

          {selectedMethod === "card" && (
            <div className="p-5 rounded-lg bg-muted/50 text-center border border-border">
              <p className="text-sm text-muted-foreground">
                Please swipe or insert card on terminal
              </p>
            </div>
          )}

          {selectedMethod === "insurance" && (
            <div className="p-5 rounded-lg bg-muted/50 text-center border border-border">
              <p className="text-sm text-muted-foreground">
                Insurance claim will be processed. Patient may have co-pay.
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="flex-shrink-0 border-t border-border/50 px-6 py-4 bg-muted/30 gap-3">
          <Button variant="outline" onClick={onClose} disabled={isProcessing} className="h-11 px-6">
            Cancel
          </Button>
          <Button
            onClick={handleComplete}
            disabled={!canComplete || isProcessing}
            className="gap-2 h-11 px-6"
          >
            {isProcessing ? (
              <>Processing...</>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" />
                Complete Sale
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
