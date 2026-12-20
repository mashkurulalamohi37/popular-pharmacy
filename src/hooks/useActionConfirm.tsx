import { useCallback, useState } from "react";
import {
  ActionConfirmDialog,
  type ActionConfirmVariant,
} from "@/components/dialogs/ActionConfirmDialog";

export interface ActionConfirmRequest {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ActionConfirmVariant;
  onConfirm: () => void | Promise<void>;
}

/**
 * Imperative confirmation flow for list submissions, deletes, and workflow actions.
 *
 * @example
 * const { request, dialog } = useActionConfirm();
 * request({ title: "Save?", description: "...", onConfirm: () => saveMutation.mutate() });
 * return (<>{dialog}...</>);
 */
export function useActionConfirm() {
  const [config, setConfig] = useState<ActionConfirmRequest | null>(null);
  const [isPending, setIsPending] = useState(false);

  const request = useCallback((next: ActionConfirmRequest) => {
    setConfig(next);
  }, []);

  const close = useCallback(() => {
    if (!isPending) setConfig(null);
  }, [isPending]);

  const handleConfirm = useCallback(async () => {
    if (!config) return;
    setIsPending(true);
    try {
      await config.onConfirm();
      setConfig(null);
    } finally {
      setIsPending(false);
    }
  }, [config]);

  const dialog = (
    <ActionConfirmDialog
      open={!!config}
      onOpenChange={(open) => !open && close()}
      title={config?.title ?? ""}
      description={config?.description ?? ""}
      confirmLabel={config?.confirmLabel}
      cancelLabel={config?.cancelLabel}
      variant={config?.variant}
      onConfirm={() => void handleConfirm()}
      isPending={isPending}
    />
  );

  return { request, close, dialog, isOpen: !!config, isPending };
}
