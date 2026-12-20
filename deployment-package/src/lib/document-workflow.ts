/**
 * Shared rules for “document workflow” lists (draft → submitted → approved).
 * Playbook: docs/templates/list-edit-and-approve-disapprove.md
 * UI kit: docs/templates/workflow-list-approve-ui-kit.md, src/components/workflow/
 */

/** Normalize legacy status strings to workflow helpers. */
export function normalizeWorkflowStatus(raw: string | null | undefined): string {
  const s = (raw || "").toLowerCase().trim();
  if (s === "pending") return "submitted";
  return s;
}

export function workflowStatusLabel(raw: string | null | undefined): string {
  const lower = (raw || "").toLowerCase().trim();
  if (lower === "pending") return "Pending";
  const s = normalizeWorkflowStatus(raw);
  if (s === "draft") return "Pending";
  if (s === "submitted") return "Submitted";
  if (s === "approved") return "Approved";
  if (!raw) return "—";
  return raw;
}

export function canEditWorkflowRow(status: string | null | undefined): boolean {
  const s = normalizeWorkflowStatus(status);
  return s === "draft" || s === "submitted";
}

export function canDeleteWorkflowRow(status: string | null | undefined): boolean {
  const s = normalizeWorkflowStatus(status);
  return s === "draft" || s === "pending";
}

export function canSubmitWorkflowRow(status: string | null | undefined): boolean {
  return normalizeWorkflowStatus(status) === "draft";
}

export function canApproveWorkflowRow(status: string | null | undefined): boolean {
  const s = normalizeWorkflowStatus(status);
  return s === "submitted" || s === "pending";
}

/** Supplier return: DB status pending → submitted → approved */
export function supplierReturnStatusLabel(raw: string | null | undefined): string {
  const s = (raw || "").toLowerCase().trim();
  if (s === "pending") return "Pending";
  if (s === "submitted") return "Submitted";
  if (s === "approved") return "Approved";
  return workflowStatusLabel(raw);
}

export function canSubmitSupplierReturnRow(status: string | null | undefined): boolean {
  return (status || "").toLowerCase().trim() === "pending";
}

export function canApproveSupplierReturnRow(status: string | null | undefined): boolean {
  return (status || "").toLowerCase().trim() === "submitted";
}

export function canDeleteSupplierReturnRow(status: string | null | undefined): boolean {
  return (status || "").toLowerCase().trim() === "pending";
}

/** Map list tab to API query status (pending in DB = Pending tab). */
export function supplierReturnListApiStatus(
  tab: "draft" | "submitted" | "approved"
): string {
  if (tab === "draft") return "pending";
  return tab;
}

/** Sales / purchase returns: DB pending → submitted → approved (same as supplier return). */
export function salesReturnListApiStatus(
  tab: "draft" | "submitted" | "approved"
): string {
  if (tab === "draft") return "pending";
  return tab;
}

export function purchaseReturnListApiStatus(
  tab: "draft" | "submitted" | "approved"
): string {
  if (tab === "draft") return "pending";
  return tab;
}

export function returnOrderStatusLabel(raw: string | null | undefined): string {
  return supplierReturnStatusLabel(raw);
}

export function canSubmitReturnOrderRow(status: string | null | undefined): boolean {
  return (status || "").toLowerCase().trim() === "pending";
}

export function canApproveReturnOrderRow(status: string | null | undefined): boolean {
  return (status || "").toLowerCase().trim() === "submitted";
}

export function canDeletePendingReturnOrderRow(status: string | null | undefined): boolean {
  return (status || "").toLowerCase().trim() === "pending";
}

export function canDeleteApprovedReturnOrderRow(status: string | null | undefined): boolean {
  return (status || "").toLowerCase().trim() === "approved";
}
