import { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface FormDialogLayoutProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer: ReactNode;
  maxWidth?: "sm" | "md" | "lg";
}

const maxWidthClass = {
  sm: "sm:max-w-[500px]",
  md: "sm:max-w-[560px]",
  lg: "sm:max-w-[640px]",
};

/** Store Setup (Master Data) dialog layout — header, padded form body, footer actions. */
export function FormDialogLayout({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  maxWidth = "md",
}: FormDialogLayoutProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn(maxWidthClass[maxWidth])}>
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold">{title}</DialogTitle>
          {description ? (
            <DialogDescription className="text-base">{description}</DialogDescription>
          ) : null}
        </DialogHeader>
        <div className="space-y-4 py-4 px-6">{children}</div>
        <DialogFooter className="px-6 pb-6 gap-3 sm:gap-3">{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Primary green action button class (matches Store Setup). */
export const formDialogPrimaryButtonClass =
  "flex-1 sm:flex-initial bg-green-600 hover:bg-green-700 text-white";

/** Use on legacy dialogs to match Store Setup (Master Data) without full layout wrapper. */
export const setupFormDialogContentClass = "sm:max-w-[500px]";
export const setupFormDialogTitleClass = "text-2xl font-bold";
export const setupFormDialogDescriptionClass = "text-base";
export const setupFormDialogBodyClass = "space-y-4 py-4 px-6";
export const setupFormDialogFooterClass = "px-6 pb-6 gap-3 sm:gap-3";
