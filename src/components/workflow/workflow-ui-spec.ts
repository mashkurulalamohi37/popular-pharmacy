import { format } from "date-fns";
import type { LucideIcon } from "lucide-react";
import {
  CheckCircle,
  Loader2,
  Pencil,
  Printer,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";

/** Internal API statuses for draft → submitted → approved workflows. */
export type WorkflowStatus = "draft" | "submitted" | "approved";

/** Row action kinds — order in UI should follow WORKFLOW_ROW_ACTION_ORDER. */
export type WorkflowActionKind =
  | "edit"
  | "delete"
  | "submit"
  | "approve"
  | "reject"
  | "print";

/** Recommended left-to-right order in the Actions column. */
export const WORKFLOW_ROW_ACTION_ORDER: WorkflowActionKind[] = [
  "edit",
  "delete",
  "submit",
  "approve",
  "reject",
  "print",
];

export const WORKFLOW_ACTION_META: Record<
  WorkflowActionKind,
  { icon: LucideIcon; className: string; defaultTitle: string }
> = {
  edit: {
    icon: Pencil,
    className: "list-doc-action-btn list-doc-action-btn--edit",
    defaultTitle: "Edit",
  },
  delete: {
    icon: Trash2,
    className: "list-doc-action-btn list-doc-action-btn--delete",
    defaultTitle: "Delete",
  },
  submit: {
    icon: Send,
    className: "list-doc-action-btn list-doc-action-btn--submit",
    defaultTitle: "Submit",
  },
  approve: {
    icon: CheckCircle,
    className: "list-doc-action-btn list-doc-action-btn--approve",
    defaultTitle: "Approve",
  },
  reject: {
    icon: XCircle,
    className: "list-doc-action-btn list-doc-action-btn--reject",
    defaultTitle: "Disapprove",
  },
  print: {
    icon: Printer,
    className: "list-doc-action-btn list-doc-action-btn--print",
    defaultTitle: "Print",
  },
};

export const WORKFLOW_LOADING_ICON = Loader2;

/** Layout / surface classes (match Opening Stock list & approve). */
export const WORKFLOW_UI = {
  filterPanel: "os-panel p-4 mb-4 space-y-3",
  filterGrid: "grid gap-3 md:grid-cols-4 items-end",
  filterField: "space-y-1",
  label: "os-label",
  input: "os-input",
  toolbarRow: "flex flex-wrap gap-3 items-center justify-between mt-2",
  toolbarButtons: "flex flex-wrap gap-2",
  toolbarRight: "flex flex-wrap items-center gap-6",
  statusRadio: "h-4 w-4",
  statusRadioLabel: "text-sm font-medium",
  searchInputWrap: "relative min-w-[200px]",
  tablePanel: "os-panel p-0 overflow-hidden",
  tableHeadRow: "os-table-head",
  tableBodyRow: "os-table-row",
  actionsCell: "text-center",
  actionsWrap: "flex flex-wrap justify-center gap-1.5",
  emptyCell: "text-center text-sm text-muted-foreground py-4",
  btnPrimary: "os-btn-primary",
  btnSecondary: "os-btn-secondary",
} as const;

/** Standard list table columns (add domain columns between document id and status). */
export const WORKFLOW_LIST_TABLE_HEADS = [
  "Sl.",
  "Fiscal Year",
  "Document No.",
  "Document Date",
  "Status",
  "Actions",
] as const;

/** Approve screen uses the same columns; actions differ by tab (pending vs approved). */
export const WORKFLOW_APPROVE_LIST_ACTIONS = {
  pending: ["edit", "approve", "reject", "print"] as WorkflowActionKind[],
  approved: ["print"] as WorkflowActionKind[],
} as const;

/** List screen row actions by row status. */
export const WORKFLOW_LIST_ROW_ACTIONS: Record<
  WorkflowStatus,
  WorkflowActionKind[]
> = {
  draft: ["edit", "delete", "submit", "print"],
  submitted: ["edit", "approve", "print"],
  approved: ["print"],
};

export function fiscalYearFromDate(dateStr: string): string {
  const d = parseWorkflowDate(dateStr);
  if (!d) return "—";
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  if (month >= 7) return `${year}-${year + 1}`;
  return `${year - 1}-${year}`;
}

/** Parse API date strings (date-only, ISO datetime, or timestamp) without Invalid Date. */
export function parseWorkflowDate(raw: string | null | undefined): Date | null {
  if (raw == null || String(raw).trim() === "") return null;
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const datePart = s.split("T")[0].split(" ")[0];
    const d = new Date(`${datePart}T12:00:00`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Safe list/print date (avoids RangeError from `format(invalid)`). */
export function formatWorkflowDisplayDate(
  raw: string | null | undefined,
  pattern = "dd/MM/yyyy"
): string {
  const d = parseWorkflowDate(raw);
  if (!d) return "—";
  try {
    return format(d, pattern);
  } catch {
    return "—";
  }
}
