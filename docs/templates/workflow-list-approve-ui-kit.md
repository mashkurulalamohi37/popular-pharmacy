# Workflow list & approve UI kit

Reusable **layout, icons, and components** for document workflows (`draft` → `submitted` → `approved`), based on **Opening Stock List** and **Opening Stock Approve**.

| Resource | Path |
|----------|------|
| **UI components** | `src/components/workflow/` |
| **CSS action buttons** | `src/index.css` (`.list-doc-action-btn--*`) |
| **Status helpers** | `src/lib/document-workflow.ts` |
| **Client search + pagination** | `src/hooks/useWorkflowClientSearch.ts` |
| **Full workflow playbook** (API, entry, print) | `docs/templates/list-edit-and-approve-disapprove.md` |

**Reference pages:** `OpeningStockList.tsx`, `OpeningStockApprove.tsx`, `PurchaseOrderList.tsx`, `PurchaseOrderApprove.tsx`, `AdjustmentList.tsx`, `AdjustmentApprove.tsx`.

---

## 1. Screen layout

```
┌─────────────────────────────────────────────────────────────┐
│ MainLayout title + subtitle                                  │
├─────────────────────────────────────────────────────────────┤
│ WorkflowFilterPanel (os-panel)                               │
│   Row 1: 4 × WorkflowFilterField (filters)                   │
│   Row 2: [Search][Reset][Print][+extra]  | radios + search   │
├─────────────────────────────────────────────────────────────┤
│ WorkflowListTableShell (os-panel, table flush)               │
│   Sl. | Fiscal Year | Doc No. | … | Status | Actions         │
│   … rows with WorkflowRowActions                             │
│   TablePaginationBar (list page only)                        │
├─────────────────────────────────────────────────────────────┤
│ WorkflowDeleteDialog (list page, draft delete only)          │
└─────────────────────────────────────────────────────────────┘
```

---

## 2. Icons & button styles

| Action | Lucide icon | CSS class | When to show |
|--------|-------------|-----------|--------------|
| Edit | `Pencil` | `list-doc-action-btn--edit` | `draft` or `submitted` (if policy allows) |
| Delete | `Trash2` | `list-doc-action-btn--delete` | `draft` only → confirm dialog |
| Submit | `Send` | `list-doc-action-btn--submit` | `draft` only |
| Approve | `CheckCircle` | `list-doc-action-btn--approve` | `submitted` (list or approve page) |
| Disapprove | `XCircle` | `list-doc-action-btn--reject` | `submitted` on **approve** page |
| Print | `Printer` | `list-doc-action-btn--print` | **Always last** in the row |

**Order (left → right):** Edit → Delete → Submit → Approve → Reject → Print.

Use `WorkflowRowAction` so icons and classes stay consistent:

```tsx
import {
  WorkflowRowAction,
  WorkflowRowActions,
  WORKFLOW_LIST_ROW_ACTIONS,
} from "@/components/workflow";
import { canEditWorkflowRow, canDeleteWorkflowRow } from "@/lib/document-workflow";

<WorkflowRowActions>
  {canEditWorkflowRow(row.status) && (
    <WorkflowRowAction
      kind="edit"
      title="Edit chalan"
      onClick={() => navigate(`/opening-stock/entry?edit=${row.id}`)}
    />
  )}
  {canDeleteWorkflowRow(row.status) && (
    <WorkflowRowAction kind="delete" title="Delete chalan" onClick={() => setDeleteId(row.id)} />
  )}
  {/* … submit, approve, print */}
</WorkflowRowActions>
```

Constants: `WORKFLOW_LIST_ROW_ACTIONS`, `WORKFLOW_APPROVE_LIST_ACTIONS` in `workflow-ui-spec.ts`.

---

## 3. Status radios

| Page | Mode | Values | Labels |
|------|------|--------|--------|
| **List** | `list` | `draft`, `submitted`, `approved` | Pending, Submitted, Approved |
| **Approve** | `approve` | `submitted`, `approved` | Pending, Approved |

```tsx
<WorkflowStatusRadioGroup
  mode="list"
  namePrefix="opening-stock"
  value={status}
  onChange={setStatus}
/>
```

Pass a **unique** `namePrefix` per module so radio groups do not clash.

---

## 4. Filter panel

```tsx
<WorkflowFilterPanel
  filterFields={
    <>
      <WorkflowFilterField label="Chalan No.">
        <Input className="os-input" … />
      </WorkflowFilterField>
      <WorkflowFilterField label="Chalan Date From">
        <Input className="os-input" type="date" … />
      </WorkflowFilterField>
      <WorkflowFilterField label="Chalan Date To">
        <Input className="os-input" type="date" … />
      </WorkflowFilterField>
      <WorkflowFilterField label="Store">
        <Select>…</Select>
      </WorkflowFilterField>
    </>
  }
  onSearch={() => refetch()}
  onReset={handleReset}
  onPrint={() => window.open(`/opening-stock/list/print?${params}`, "_blank")}
  isFetching={isFetching}
  statusRadios={
    <WorkflowStatusRadioGroup mode="list" namePrefix="opening-stock" value={status} onChange={setStatus} />
  }
  searchValue={search}
  onSearchValueChange={setSearch}
/>
```

**Classes:** `os-panel`, `os-label`, `os-input`, `os-btn-primary`, `os-btn-secondary` (see `WORKFLOW_UI` in `workflow-ui-spec.ts`).

---

## 5. Table

```tsx
const { visibleRows, pageItems, currentPage, totalPages, … } = useWorkflowClientSearch(
  data,
  search,
  (row) => [row.chalan_no, row.store_name, row.created_by_email].filter(Boolean).join(" ").toLowerCase(),
  10,
  [status, chalan, storeId, dateFrom, dateTo]
);

<WorkflowListTableShell
  isLoading={isLoading}
  isEmpty={!isLoading && visibleRows.length === 0}
  emptyColSpan={7}
  pagination={
    <TablePaginationBar currentPage={…} totalPages={…} … />
  }
  headers={
    <>
      <TableHead>Sl.</TableHead>
      <TableHead>Fiscal Year</TableHead>
      <TableHead>Chalan No.</TableHead>
      <TableHead>Chalan Date</TableHead>
      <TableHead>Store Name</TableHead>
      <TableHead>Entry By</TableHead>
      <TableHead>Status</TableHead>
      <WorkflowActionsHead />
    </>
  }
>
  {pageItems.map((row, idx) => (
    <TableRow key={row.id} className="os-table-row">
      <TableCell>{(currentPage - 1) * itemsPerPage + idx + 1}</TableCell>
      <TableCell>{fiscalYearFromDate(row.entry_date)}</TableCell>
      …
      <TableCell className="text-sm">{workflowStatusLabel(row.status)}</TableCell>
      <TableCell className="text-center">{/* WorkflowRowActions */}</TableCell>
    </TableRow>
  ))}
</WorkflowListTableShell>
```

Use **text** status (`workflowStatusLabel`), not colored badges, on workflow lists.

---

## 6. Approve page differences

- Title: `"… Approve"`; subtitle: approve or reject.
- `WorkflowStatusRadioGroup` with `mode="approve"`.
- On **Pending** tab: Edit, Approve, Disapprove, Print.
- On **Approved** tab: Print only.
- No delete/submit on approve page.
- Mutations: `approve` + `reject` (reject → `draft` on server).

---

## 7. New module checklist (UI only)

- [ ] Copy filter fields (document no, date range, store/location).
- [ ] `WorkflowFilterPanel` + unique `namePrefix`.
- [ ] `useWorkflowClientSearch` + `TablePaginationBar` on list page.
- [ ] Table columns: Sl., Fiscal Year, doc no, date, domain columns, status, actions.
- [ ] Row actions from `WORKFLOW_LIST_ROW_ACTIONS` / approve constants.
- [ ] `WorkflowDeleteDialog` for draft delete.
- [ ] Print: row `…/print/:id`; list print query string on filter Print.
- [ ] Entry edit: `?edit=` (see playbook §4).

---

## 8. Minimal new list page skeleton

```tsx
export default function MyModuleList() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<WorkflowStatus>("draft");
  const [search, setSearch] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data = [], isLoading, refetch, isFetching } = useQuery({ … });

  const { pageItems, visibleRows, …pagination } = useWorkflowClientSearch(
    data,
    search,
    (row) => [row.doc_no, row.store_name].join(" ").toLowerCase(),
    10,
    [status]
  );

  return (
    <MainLayout title="My Module List" subtitle="Review and manage …">
      <WorkflowFilterPanel … />
      <WorkflowListTableShell …>{/* rows */}</WorkflowListTableShell>
      <WorkflowDeleteDialog open={!!deleteId} … />
    </MainLayout>
  );
}
```

---

*Template: **workflow-list-approve-ui-kit** — pair with `list-edit-and-approve-disapprove.md` for backend and entry behaviour.*
