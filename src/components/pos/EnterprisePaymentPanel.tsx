import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Trash2, Plus, X, CreditCard, Banknote, Smartphone, CheckSquare } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export type PaymentTabType = "cash" | "cheque" | "card" | "mobile";

export interface SplitPaymentRecord {
  id: string;
  method: "cash" | "cheque" | "card" | "mobile";
  cardType?: string;
  accountOrTrxNo?: string;
  amount: number;
  givenAmount?: number;
}

export interface EnterprisePaymentPanelProps {
  totalPayable: number;
  payments: SplitPaymentRecord[];
  onAddPayment: (payment: SplitPaymentRecord) => void;
  onRemovePayment: (id: string) => void;
  onClearAllPayments: () => void;
}

export const EnterprisePaymentPanel: React.FC<EnterprisePaymentPanelProps> = ({
  totalPayable,
  payments,
  onAddPayment,
  onRemovePayment,
  onClearAllPayments,
}) => {
  const [activeTab, setActiveTab] = useState<PaymentTabType>("cash");

  // Sum of currently added payments
  const totalReceived = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const remainingDue = Math.max(0, Math.round((totalPayable - totalReceived) * 100) / 100);

  // Cash Form State
  const [cashPaidAmount, setCashPaidAmount] = useState<string>("0");
  const [cashGivenAmount, setCashGivenAmount] = useState<string>("");
  const [cashChangeAmount, setCashChangeAmount] = useState<string>("0");

  // Card Form State
  const [cardType, setCardType] = useState<string>("Visa");
  const [cardNo, setCardNo] = useState<string>("");
  const [cardTrxNo, setCardTrxNo] = useState<string>("");
  const [cardAmount, setCardAmount] = useState<string>("");

  // Mobile Banking State
  const [mobileProvider, setMobileProvider] = useState<string>("bKash");
  const [mobileWalletNo, setMobileWalletNo] = useState<string>("");
  const [mobileTrxId, setMobileTrxId] = useState<string>("");
  const [mobileAmount, setMobileAmount] = useState<string>("");

  // Cheque Form State
  const [chequeBank, setChequeBank] = useState<string>("");
  const [chequeNo, setChequeNo] = useState<string>("");
  const [chequeDate, setChequeDate] = useState<string>("");
  const [chequeAmount, setChequeAmount] = useState<string>("");

  // When total payable or remaining due changes, auto-suggest paid amount if 0
  useEffect(() => {
    if (remainingDue > 0 && (cashPaidAmount === "0" || cashPaidAmount === "")) {
      setCashPaidAmount(remainingDue.toFixed(2));
      setCardAmount(remainingDue.toFixed(2));
      setMobileAmount(remainingDue.toFixed(2));
      setChequeAmount(remainingDue.toFixed(2));
    }
  }, [remainingDue]);

  // Recalculate Cash Change Amount whenever Paid or Given changes
  useEffect(() => {
    const paid = parseFloat(cashPaidAmount) || 0;
    const given = parseFloat(cashGivenAmount);
    if (!isNaN(given) && given >= paid) {
      setCashChangeAmount((given - paid).toFixed(2));
    } else {
      setCashChangeAmount("0.00");
    }
  }, [cashPaidAmount, cashGivenAmount]);

  // 1. Commit Cash Payment
  const handleAddCash = () => {
    const paid = parseFloat(cashPaidAmount);
    if (isNaN(paid) || paid <= 0) {
      toast.error("Please enter a valid cash paid amount");
      return;
    }
    const given = parseFloat(cashGivenAmount) || paid;

    onAddPayment({
      id: "cash_" + Date.now(),
      method: "cash",
      amount: paid,
      givenAmount: given,
    });

    toast.success(`Cash payment of ৳${paid.toFixed(2)} added`);
    setCashPaidAmount("0");
    setCashGivenAmount("");
    setCashChangeAmount("0");
  };

  // 2. Commit Card Payment
  const handleAddCard = () => {
    const amt = parseFloat(cardAmount);
    if (isNaN(amt) || amt <= 0) {
      toast.error("Please enter a valid card amount");
      return;
    }

    onAddPayment({
      id: "card_" + Date.now(),
      method: "card",
      cardType,
      accountOrTrxNo: [cardNo && `Ending ${cardNo}`, cardTrxNo && `Trx: ${cardTrxNo}`]
        .filter(Boolean)
        .join(" / ") || "Card Payment",
      amount: amt,
      givenAmount: amt,
    });

    toast.success(`Card payment (${cardType}) of ৳${amt.toFixed(2)} added`);
    setCardAmount("0");
    setCardNo("");
    setCardTrxNo("");
  };

  // 3. Commit Mobile Banking Payment
  const handleAddMobile = () => {
    const amt = parseFloat(mobileAmount);
    if (isNaN(amt) || amt <= 0) {
      toast.error("Please enter a valid mobile payment amount");
      return;
    }

    onAddPayment({
      id: "mobile_" + Date.now(),
      method: "mobile",
      cardType: mobileProvider,
      accountOrTrxNo: [mobileWalletNo && `Mob: ${mobileWalletNo}`, mobileTrxId && `TrxID: ${mobileTrxId}`]
        .filter(Boolean)
        .join(" / ") || `${mobileProvider} Payment`,
      amount: amt,
      givenAmount: amt,
    });

    toast.success(`${mobileProvider} payment of ৳${amt.toFixed(2)} added`);
    setMobileAmount("0");
    setMobileWalletNo("");
    setMobileTrxId("");
  };

  // 4. Commit Cheque Payment
  const handleAddCheque = () => {
    const amt = parseFloat(chequeAmount);
    if (isNaN(amt) || amt <= 0) {
      toast.error("Please enter a valid cheque amount");
      return;
    }

    onAddPayment({
      id: "cheque_" + Date.now(),
      method: "cheque",
      cardType: chequeBank || "Bank Cheque",
      accountOrTrxNo: [chequeNo && `Chq#: ${chequeNo}`, chequeDate && `Date: ${chequeDate}`]
        .filter(Boolean)
        .join(" / ") || "Cheque Payment",
      amount: amt,
      givenAmount: amt,
    });

    toast.success(`Cheque payment of ৳${amt.toFixed(2)} added`);
    setChequeAmount("0");
    setChequeBank("");
    setChequeNo("");
    setChequeDate("");
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden flex flex-col h-full">
      {/* Panel Title Bar (Light cyan banner matching video) */}
      <div className="bg-[#e6f4fc] border-b border-[#bce3f7] px-3 py-1.5 flex items-center justify-between">
        <span className="text-xs font-bold text-slate-800 tracking-tight">Payment Information</span>
        {payments.length > 0 && (
          <button
            type="button"
            onClick={onClearAllPayments}
            className="text-[11px] text-red-600 hover:underline font-medium"
          >
            Clear All
          </button>
        )}
      </div>

      {/* Payment Method Tabs (Cash, Cheque, Card, Mobile Banking) */}
      <div className="flex border-b border-slate-200 bg-[#f0f8fd] text-xs font-semibold border-b border-[#bce3f7]">
        <button
          type="button"
          onClick={() => setActiveTab("cash")}
          className={cn(
            "px-4 py-2 text-xs transition-colors border-b-2 flex items-center gap-1.5",
            activeTab === "cash"
              ? "border-[#3484bf] text-[#3484bf] bg-white font-bold"
              : "border-transparent text-slate-600 hover:text-slate-900"
          )}
        >
          <Banknote className="w-3.5 h-3.5" />
          Cash
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("cheque")}
          className={cn(
            "px-4 py-2 text-xs transition-colors border-b-2 flex items-center gap-1.5",
            activeTab === "cheque"
              ? "border-[#3484bf] text-[#3484bf] bg-white font-bold"
              : "border-transparent text-slate-600 hover:text-slate-900"
          )}
        >
          Cheque
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("card")}
          className={cn(
            "px-4 py-2 text-xs transition-colors border-b-2 flex items-center gap-1.5",
            activeTab === "card"
              ? "border-[#3484bf] text-[#3484bf] bg-white font-bold"
              : "border-transparent text-slate-600 hover:text-slate-900"
          )}
        >
          <CreditCard className="w-3.5 h-3.5" />
          Card
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("mobile")}
          className={cn(
            "px-4 py-2 text-xs transition-colors border-b-2 flex items-center gap-1.5",
            activeTab === "mobile"
              ? "border-[#3484bf] text-[#3484bf] bg-white font-bold"
              : "border-transparent text-slate-600 hover:text-slate-900"
          )}
        >
          <Smartphone className="w-3.5 h-3.5" />
          Mobile Banking
        </button>
      </div>

      {/* Tab Inputs Area */}
      <div className="p-3 bg-white">
        {/* 1. Cash Tab */}
        {activeTab === "cash" && (
          <div className="grid grid-cols-12 gap-2 items-end">
            <div className="col-span-12 sm:col-span-3">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Paid Amount</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                className="h-8 text-xs font-mono font-bold bg-white"
                value={cashPaidAmount}
                onChange={(e) => setCashPaidAmount(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddCash()}
              />
            </div>
            <div className="col-span-12 sm:col-span-3">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Given Amount</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                placeholder="Customer Cash"
                className="h-8 text-xs font-mono bg-white"
                value={cashGivenAmount}
                onChange={(e) => setCashGivenAmount(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddCash()}
              />
            </div>
            <div className="col-span-12 sm:col-span-3">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Change Amount</Label>
              <Input
                readOnly
                className="h-8 text-xs font-mono font-bold bg-slate-100 text-emerald-700"
                value={cashChangeAmount}
              />
            </div>
            <div className="col-span-12 sm:col-span-3 flex items-center gap-1.5 justify-end">
              <Button
                type="button"
                size="sm"
                onClick={handleAddCash}
                style={{ backgroundColor: "#3d9a3f", backgroundImage: "none" }} className="h-8 px-3 text-xs font-bold !bg-[#3d9a3f] hover:!bg-[#348536] text-white"
              >
                Add
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setCashPaidAmount("0");
                  setCashGivenAmount("");
                  setCashChangeAmount("0");
                }}
                style={{ backgroundColor: "#e54d53", backgroundImage: "none" }} className="h-8 px-2.5 text-xs font-semibold !bg-[#e54d53] hover:!bg-[#cf3c42] text-white border-transparent"
              >
                Clear
              </Button>
            </div>
          </div>
        )}

        {/* 2. Cheque Tab */}
        {activeTab === "cheque" && (
          <div className="grid grid-cols-12 gap-2 items-end">
            <div className="col-span-12 sm:col-span-3">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Bank Name</Label>
              <Input
                className="h-8 text-xs bg-white"
                placeholder="e.g. Sonali Bank"
                value={chequeBank}
                onChange={(e) => setChequeBank(e.target.value)}
              />
            </div>
            <div className="col-span-12 sm:col-span-2">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Cheque No</Label>
              <Input
                className="h-8 text-xs font-mono bg-white"
                placeholder="CHQ123456"
                value={chequeNo}
                onChange={(e) => setChequeNo(e.target.value)}
              />
            </div>
            <div className="col-span-12 sm:col-span-2">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Cheque Date</Label>
              <Input
                type="date"
                className="h-8 text-xs bg-white px-2"
                value={chequeDate}
                onChange={(e) => setChequeDate(e.target.value)}
              />
            </div>
            <div className="col-span-12 sm:col-span-2">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Amount</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                className="h-8 text-xs font-mono font-bold bg-white"
                value={chequeAmount}
                onChange={(e) => setChequeAmount(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddCheque()}
              />
            </div>
            <div className="col-span-12 sm:col-span-3 flex items-center gap-1.5 justify-end">
              <Button
                type="button"
                size="sm"
                onClick={handleAddCheque}
                style={{ backgroundColor: "#3d9a3f", backgroundImage: "none" }} className="h-8 px-3 text-xs font-bold !bg-[#3d9a3f] hover:!bg-[#348536] text-white"
              >
                Add
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setChequeAmount("0");
                  setChequeBank("");
                  setChequeNo("");
                  setChequeDate("");
                }}
                style={{ backgroundColor: "#e54d53", backgroundImage: "none" }} className="h-8 px-2.5 text-xs font-semibold !bg-[#e54d53] hover:!bg-[#cf3c42] text-white border-transparent"
              >
                Clear
              </Button>
            </div>
          </div>
        )}

        {/* 3. Card Tab */}
        {activeTab === "card" && (
          <div className="grid grid-cols-12 gap-2 items-end">
            <div className="col-span-12 sm:col-span-2">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Card Type</Label>
              <Select value={cardType} onValueChange={setCardType}>
                <SelectTrigger className="h-8 text-xs bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Visa">Visa</SelectItem>
                  <SelectItem value="Mastercard">Mastercard</SelectItem>
                  <SelectItem value="Amex">Amex</SelectItem>
                  <SelectItem value="Nexus">DBBL Nexus</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-12 sm:col-span-2">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Card No (Last 4)</Label>
              <Input
                maxLength={4}
                className="h-8 text-xs font-mono bg-white"
                placeholder="4321"
                value={cardNo}
                onChange={(e) => setCardNo(e.target.value)}
              />
            </div>
            <div className="col-span-12 sm:col-span-3">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Approval / Trx No</Label>
              <Input
                className="h-8 text-xs font-mono bg-white"
                placeholder="TRX-98765"
                value={cardTrxNo}
                onChange={(e) => setCardTrxNo(e.target.value)}
              />
            </div>
            <div className="col-span-12 sm:col-span-2">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Amount</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                className="h-8 text-xs font-mono font-bold bg-white"
                value={cardAmount}
                onChange={(e) => setCardAmount(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddCard()}
              />
            </div>
            <div className="col-span-12 sm:col-span-3 flex items-center gap-1.5 justify-end">
              <Button
                type="button"
                size="sm"
                onClick={handleAddCard}
                style={{ backgroundColor: "#3d9a3f", backgroundImage: "none" }} className="h-8 px-3 text-xs font-bold !bg-[#3d9a3f] hover:!bg-[#348536] text-white"
              >
                Add
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setCardAmount("0");
                  setCardNo("");
                  setCardTrxNo("");
                }}
                style={{ backgroundColor: "#e54d53", backgroundImage: "none" }} className="h-8 px-2.5 text-xs font-semibold !bg-[#e54d53] hover:!bg-[#cf3c42] text-white border-transparent"
              >
                Clear
              </Button>
            </div>
          </div>
        )}

        {/* 4. Mobile Banking Tab */}
        {activeTab === "mobile" && (
          <div className="grid grid-cols-12 gap-2 items-end">
            <div className="col-span-12 sm:col-span-2">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Provider</Label>
              <Select value={mobileProvider} onValueChange={setMobileProvider}>
                <SelectTrigger className="h-8 text-xs bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bKash">bKash</SelectItem>
                  <SelectItem value="Nagad">Nagad</SelectItem>
                  <SelectItem value="Rocket">Rocket</SelectItem>
                  <SelectItem value="Upay">Upay</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-12 sm:col-span-3">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Mobile / Wallet No</Label>
              <Input
                className="h-8 text-xs font-mono bg-white"
                placeholder="017xxxxxxxx"
                value={mobileWalletNo}
                onChange={(e) => setMobileWalletNo(e.target.value)}
              />
            </div>
            <div className="col-span-12 sm:col-span-2">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Trx ID</Label>
              <Input
                className="h-8 text-xs font-mono bg-white uppercase"
                placeholder="9K7JH2L"
                value={mobileTrxId}
                onChange={(e) => setMobileTrxId(e.target.value)}
              />
            </div>
            <div className="col-span-12 sm:col-span-2">
              <Label className="text-xs text-slate-700 font-medium mb-1 block">Amount</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                className="h-8 text-xs font-mono font-bold bg-white"
                value={mobileAmount}
                onChange={(e) => setMobileAmount(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddMobile()}
              />
            </div>
            <div className="col-span-12 sm:col-span-3 flex items-center gap-1.5 justify-end">
              <Button
                type="button"
                size="sm"
                onClick={handleAddMobile}
                style={{ backgroundColor: "#3d9a3f", backgroundImage: "none" }} className="h-8 px-3 text-xs font-bold !bg-[#3d9a3f] hover:!bg-[#348536] text-white"
              >
                Add
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setMobileAmount("0");
                  setMobileWalletNo("");
                  setMobileTrxId("");
                }}
                style={{ backgroundColor: "#e54d53", backgroundImage: "none" }} className="h-8 px-2.5 text-xs font-semibold !bg-[#e54d53] hover:!bg-[#cf3c42] text-white border-transparent"
              >
                Clear
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Split Payment Breakdown Table (Exact match from video crop 4_payment_info.jpg) */}
      <div className="flex-1 overflow-x-auto border-t border-[#bce3f7]">
        <table className="w-full text-xs text-left border-collapse">
          <thead className="bg-[#daf5fc] text-[#1e3a5f] font-semibold border-b border-[#bce3f7]">
            <tr>
              <th className="py-1.5 px-3">Payment Method</th>
              <th className="py-1.5 px-2">Card Type</th>
              <th className="py-1.5 px-2">Card/Acc. No/Trx. No</th>
              <th className="py-1.5 px-2 text-right">Amount</th>
              <th className="py-1.5 px-2 text-right">Given Amt.</th>
              <th className="py-1.5 px-2 text-center w-12">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {payments.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-slate-400 italic bg-slate-50/30">
                  No payment tender added yet. Select a tab above, enter amount, and click{" "}
                  <strong className="text-emerald-700">[Add]</strong>.
                </td>
              </tr>
            ) : (
              payments.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-1.5 px-3 font-semibold text-slate-800 capitalize">
                    {p.method === "mobile" ? "Mobile Banking" : p.method}
                  </td>
                  <td className="py-1.5 px-2 text-slate-600 font-medium">
                    {p.cardType || "—"}
                  </td>
                  <td className="py-1.5 px-2 font-mono text-slate-700">
                    {p.accountOrTrxNo || "—"}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono font-bold text-slate-900">
                    ৳{p.amount.toFixed(2)}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono text-slate-600">
                    ৳{(p.givenAmount ?? p.amount).toFixed(2)}
                  </td>
                  <td className="py-1.5 px-2 text-center">
                    <button
                      type="button"
                      onClick={() => onRemovePayment(p.id)}
                      className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                      title="Remove this payment line"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

