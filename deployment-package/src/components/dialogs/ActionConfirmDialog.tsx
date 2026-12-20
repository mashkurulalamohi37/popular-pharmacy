import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  formDialogPrimaryButtonClass,
  setupFormDialogFooterClass,
} from "@/components/dialogs/FormDialogLayout";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

export type ActionConfirmVariant = "default" | "destructive" | "success" | "primary";

export interface ActionConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  onConfirm: () => void;
  isPending?: boolean;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ActionConfirmVariant;
}

const confirmVariantClass: Record<ActionConfirmVariant, string> = {
  default: formDialogPrimaryButtonClass,
  primary: formDialogPrimaryButtonClass,
  success: "bg-green-600 hover:bg-green-700 text-white",
  destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
};

/**
 * Standard confirmation modal — same Dialog shell as Store Setup / platform forms.
 */
export function ActionConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  isPending = false,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "default",
}: ActionConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px] gap-0 p-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/35 bg-muted/25">
          <DialogTitle className="text-2xl font-bold">{title}</DialogTitle>
          <DialogDescription className="text-base leading-relaxed">{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter className={cn(setupFormDialogFooterClass, "border-t border-border/35 bg-muted/15")}>
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            className={cn(confirmVariantClass[variant])}
            disabled={isPending}
            onClick={onConfirm}
          >
            {isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Please wait…
              </>
            ) : (
              confirmLabel
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
