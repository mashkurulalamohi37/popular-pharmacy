import { Label } from "@/components/ui/label";
import { WORKFLOW_UI, type WorkflowStatus } from "@/components/workflow/workflow-ui-spec";

export type WorkflowRadioMode = "list" | "approve" | "pendingApproved";

const LIST_OPTIONS: { value: WorkflowStatus; label: string; inputId: string }[] = [
  { value: "draft", label: "Pending", inputId: "pending" },
  { value: "submitted", label: "Submitted", inputId: "submitted" },
  { value: "approved", label: "Approved", inputId: "approved" },
];

const APPROVE_OPTIONS: { value: "submitted" | "approved"; label: string; inputId: string }[] =
  [
    { value: "submitted", label: "Pending", inputId: "pending" },
    { value: "approved", label: "Approved", inputId: "approved" },
  ];

/** Sales / purchase returns use `pending` + `approved` API statuses. */
const PENDING_APPROVED_OPTIONS: { value: "pending" | "approved"; label: string; inputId: string }[] =
  [
    { value: "pending", label: "Pending", inputId: "pending" },
    { value: "approved", label: "Approved", inputId: "approved" },
  ];

export interface WorkflowStatusRadioGroupProps {
  mode: WorkflowRadioMode;
  /** Unique prefix for `name` / `id` (e.g. `opening-stock`, `purchase-order`). */
  namePrefix: string;
  value: string;
  onChange: (value: string) => void;
}

/** Status filter radios — list (3 options) or approve screen (2 options). */
export function WorkflowStatusRadioGroup({
  mode,
  namePrefix,
  value,
  onChange,
}: WorkflowStatusRadioGroupProps) {
  const options =
    mode === "list"
      ? LIST_OPTIONS
      : mode === "pendingApproved"
        ? PENDING_APPROVED_OPTIONS
        : APPROVE_OPTIONS;
  const groupName = `${namePrefix}-status`;

  return (
    <>
      {options.map((opt) => {
        const id = `${namePrefix}-${opt.inputId}`;
        return (
          <div key={opt.value} className="flex items-center gap-2">
            <input
              type="radio"
              id={id}
              name={groupName}
              className={WORKFLOW_UI.statusRadio}
              checked={value === opt.value}
              onChange={() => onChange(opt.value)}
            />
            <Label htmlFor={id} className={WORKFLOW_UI.statusRadioLabel}>
              {opt.label}
            </Label>
          </div>
        );
      })}
    </>
  );
}
