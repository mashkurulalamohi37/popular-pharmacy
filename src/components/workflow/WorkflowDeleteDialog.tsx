import { ActionConfirmDialog } from "@/components/dialogs/ActionConfirmDialog";

export interface WorkflowDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  onConfirm: () => void;
  isPending?: boolean;
  confirmLabel?: string;
}

/** Standard irreversible delete confirmation for workflow list pages. */
export function WorkflowDeleteDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  isPending,
  confirmLabel = "Delete",
}: WorkflowDeleteDialogProps) {
  return (
    <ActionConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      onConfirm={onConfirm}
      isPending={isPending}
      confirmLabel={isPending ? "Deleting…" : confirmLabel}
      variant="destructive"
    />
  );
}
