import { Label } from "@/components/ui/label";
import { WORKFLOW_UI } from "@/components/workflow/workflow-ui-spec";

export interface WorkflowFilterFieldProps {
  label: string;
  children: React.ReactNode;
  required?: boolean;
}

/** Single filter cell in the 4-column grid (`os-label` + control). */
export function WorkflowFilterField({ label, children, required }: WorkflowFilterFieldProps) {
  return (
    <div className={WORKFLOW_UI.filterField}>
      <Label className={WORKFLOW_UI.label}>
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </Label>
      {children}
    </div>
  );
}
