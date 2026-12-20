import { ActionConfirmDialog } from "@/components/dialogs/ActionConfirmDialog";

export interface WorkflowApproveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  onConfirm: () => void;
  isPending?: boolean;
  confirmLabel?: string;
}

/** Approve confirmation on document list pages. */
export function WorkflowApproveDialog({
  open,
  onOpenChange,
  title = "Approve this document?",
  description = "Approving will apply stock and status changes. This action cannot be undone from the list view.",
  onConfirm,
  isPending,
  confirmLabel = "Approve",
}: WorkflowApproveDialogProps) {
  return (
    <ActionConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      onConfirm={onConfirm}
      isPending={isPending}
      confirmLabel={isPending ? "Approving…" : confirmLabel}
      variant="success"
    />
  );
}
