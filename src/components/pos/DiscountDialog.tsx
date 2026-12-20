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
import { Percent } from "lucide-react";

interface DiscountDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onApply: (type: "percentage" | "fixed", value: number) => void;
  subtotal: number;
}

export function DiscountDialog({ isOpen, onClose, onApply, subtotal }: DiscountDialogProps) {
  const [discountType, setDiscountType] = useState<"percentage" | "fixed">("percentage");
  const [discountValue, setDiscountValue] = useState("");

  const handleApply = () => {
    const value = parseFloat(discountValue);
    if (isNaN(value) || value <= 0) return;
    
    if (discountType === "percentage" && value > 100) return;
    if (discountType === "fixed" && value > subtotal) return;
    
    onApply(discountType, value);
    setDiscountValue("");
    onClose();
  };

  const previewDiscount = () => {
    const value = parseFloat(discountValue) || 0;
    const safeSubtotal = Number(subtotal || 0);
    if (isNaN(safeSubtotal)) return 0;
    if (discountType === "percentage") {
      const result = (safeSubtotal * value) / 100;
      return isNaN(result) ? 0 : result;
    }
    return isNaN(value) ? 0 : value;
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md max-h-[90vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="flex-shrink-0 px-6 pt-6 pb-4 border-b border-border/50">
          <DialogTitle className="flex items-center gap-2 text-xl">
            <Percent className="h-5 w-5 text-primary" />
            Apply Discount
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          <div className="space-y-3">
            <Label className="text-base font-semibold">Discount Type</Label>
            <RadioGroup
              value={discountType}
              onValueChange={(val) => setDiscountType(val as "percentage" | "fixed")}
              className="flex gap-6"
            >
              <div className="flex items-center space-x-3">
                <RadioGroupItem value="percentage" id="percentage" />
                <Label htmlFor="percentage" className="flex items-center gap-2 cursor-pointer font-medium">
                  <Percent className="h-5 w-5" />
                  Percentage
                </Label>
              </div>
              <div className="flex items-center space-x-3">
                <RadioGroupItem value="fixed" id="fixed" />
                <Label htmlFor="fixed" className="flex items-center gap-2 cursor-pointer font-medium">
                  <span className="text-base font-semibold">৳</span>
                  Fixed Amount
                </Label>
              </div>
            </RadioGroup>
          </div>

          <div className="space-y-3">
            <Label htmlFor="discount-value" className="text-base font-semibold">
              {discountType === "percentage" ? "Discount %" : "Discount Amount (৳)"}
            </Label>
            <Input
              id="discount-value"
              type="number"
              min="0"
              max={discountType === "percentage" ? "100" : subtotal.toString()}
              step="0.01"
              placeholder={discountType === "percentage" ? "Enter percentage" : "Enter amount"}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              autoFocus
              className="h-12 text-lg"
            />
          </div>

          {discountValue && parseFloat(discountValue) > 0 && (
            <div className="p-5 rounded-lg bg-success/10 border border-success/20 space-y-3">
              <div className="flex justify-between items-center text-sm">
                <span className="text-muted-foreground font-medium">Subtotal</span>
                <span className="font-medium">৳{Number(subtotal || 0).toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center text-sm text-success">
                <span className="font-semibold">Discount</span>
                <span className="font-bold">-৳{Number(previewDiscount() || 0).toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-border">
                <span className="text-base font-semibold">After Discount</span>
                <span className="text-lg font-bold text-primary">৳{Number(Number(subtotal || 0) - Number(previewDiscount() || 0)).toFixed(2)}</span>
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
            disabled={!discountValue || parseFloat(discountValue) <= 0}
            className="h-11 px-6"
          >
            Apply Discount
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
