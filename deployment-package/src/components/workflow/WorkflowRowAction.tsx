import { Button } from "@/components/ui/button";
import {
  WORKFLOW_ACTION_META,
  WORKFLOW_LOADING_ICON,
  type WorkflowActionKind,
} from "@/components/workflow/workflow-ui-spec";

export interface WorkflowRowActionProps {
  kind: WorkflowActionKind;
  title?: string;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
}

/** Icon-only row action — use inside `WorkflowRowActions`. */
export function WorkflowRowAction({
  kind,
  title,
  onClick,
  disabled,
  loading,
}: WorkflowRowActionProps) {
  const meta = WORKFLOW_ACTION_META[kind];
  const Icon = loading ? WORKFLOW_LOADING_ICON : meta.icon;

  return (
    <Button
      size="icon"
      type="button"
      variant="outline"
      className={meta.className}
      title={title ?? meta.defaultTitle}
      disabled={disabled || loading}
      onClick={onClick}
    >
      <Icon className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
    </Button>
  );
}
