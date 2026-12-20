import { ActionConfirmDialog } from "@/components/dialogs/ActionConfirmDialog";

export interface WorkflowSubmitDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  onConfirm: () => void;
  isPending?: boolean;
  confirmLabel?: string;
}

/** Submit-for-approval confirmation on document list pages. */
export function WorkflowSubmitDialog({
  open,
  onOpenChange,
  title = "Submit this document?",
  description = "After submission it will move to the approval queue. You will not be able to edit it until it is rejected or sent back.",
  onConfirm,
  isPending,
  confirmLabel = "Submit",
}: WorkflowSubmitDialogProps) {
  return (
    <ActionConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      onConfirm={onConfirm}
      isPending={isPending}
      confirmLabel={isPending ? "Submitting…" : confirmLabel}
      variant="primary"
    />
  );
}
