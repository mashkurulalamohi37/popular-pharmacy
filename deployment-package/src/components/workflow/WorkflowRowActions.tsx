import { WORKFLOW_UI } from "@/components/workflow/workflow-ui-spec";

export interface WorkflowRowActionsProps {
  children: React.ReactNode;
}

/** Centers icon action buttons with standard gap (Opening Stock style). */
export function WorkflowRowActions({ children }: WorkflowRowActionsProps) {
  return <div className={WORKFLOW_UI.actionsWrap}>{children}</div>;
}
