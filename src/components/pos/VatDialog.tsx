import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Receipt } from "lucide-react";

interface VatDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onApply: (type: "percentage" | "fixed", value: number) => void;
  /** Amount after all discounts (taxable base before VAT) */
  taxableBase: number;
}

export function VatDialog({ isOpen, onClose, onApply, taxableBase }: VatDialogProps) {
  const [vatType, setVatType] = useState<"percentage" | "fixed">("percentage");
  const [vatValue, setVatValue] = useState("");

  const handleApply = () => {
    const value = parseFloat(vatValue);
    if (isNaN(value) || value < 0) return;
    if (vatType === "percentage" && value > 100) return;
    onApply(vatType, value);
    setVatValue("");
    onClose();
  };

  const previewVat = () => {
    const value = parseFloat(vatValue) || 0;
    const base = Number(taxableBase || 0);
    if (base < 0 || isNaN(base)) return 0;
    if (vatType === "percentage") {
      return Number(((base * value) / 100).toFixed(2));
    }
    return Number(Math.max(0, value).toFixed(2));
  };

  const base = Number(taxableBase || 0);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md max-h-[90vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="flex-shrink-0 px-6 pt-6 pb-4 border-b border-border/50">
          <DialogTitle className="flex items-center gap-2 text-xl">
            <Receipt className="h-5 w-5 text-primary" />
            Tax / VAT
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          <p className="text-sm text-muted-foreground">
            VAT is calculated on the amount after discounts (taxable base), then added to the invoice
            total.
          </p>

          <div className="space-y-3">
            <Label className="text-base font-semibold">Tax type</Label>
            <RadioGroup
              value={vatType}
              onValueChange={(val) => setVatType(val as "percentage" | "fixed")}
              className="flex gap-6"
            >
              <div className="flex items-center space-x-3">
                <RadioGroupItem value="percentage" id="vat-percentage" />
                <Label htmlFor="vat-percentage" className="cursor-pointer font-medium">
                  Percentage
                </Label>
              </div>
              <div className="flex items-center space-x-3">
                <RadioGroupItem value="fixed" id="vat-fixed" />
                <Label htmlFor="vat-fixed" className="cursor-pointer font-medium">
                  Fixed amount
                </Label>
              </div>
            </RadioGroup>
          </div>

          <div className="space-y-3">
            <Label htmlFor="vat-value" className="text-base font-semibold">
              {vatType === "percentage" ? "VAT %" : "VAT amount (৳)"}
            </Label>
            <Input
              id="vat-value"
              type="number"
              min="0"
              max={vatType === "percentage" ? "100" : undefined}
              step="0.01"
              placeholder={vatType === "percentage" ? "e.g. 5" : "e.g. 50.00"}
              value={vatValue}
              onChange={(e) => setVatValue(e.target.value)}
              autoFocus
              className="h-12 text-lg"
            />
          </div>

          {vatValue && parseFloat(vatValue) >= 0 && (
            <div className="p-5 rounded-lg bg-primary/5 border border-primary/10 space-y-3">
              <div className="flex justify-between items-center text-sm">
                <span className="text-muted-foreground font-medium">Taxable base</span>
                <span className="font-medium">৳{base.toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center text-sm text-primary">
                <span className="font-semibold">VAT</span>
                <span className="font-bold">+৳{previewVat().toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-border">
                <span className="text-base font-semibold">Net invoice</span>
                <span className="text-lg font-bold text-primary">
                  ৳{(base + previewVat()).toFixed(2)}
                </span>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex-shrink-0 border-t border-border/50 px-6 py-4 bg-muted/30 gap-3">
          <Button variant="outline" onClick={onClose} className="h-11 px-6">
            Cancel
          </Button>
          <Button
            onClick={handleApply}
            disabled={vatValue === "" || isNaN(parseFloat(vatValue)) || parseFloat(vatValue) < 0}
            className="h-11 px-6"
          >
            Apply VAT
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
