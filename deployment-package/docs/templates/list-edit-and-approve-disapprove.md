# Template: List, edit, approve, disapprove, print, PDF status

**Use this playbook** when you add or refactor a feature that has: a **list** with statuses, **edit** from the list (and optionally from an approve screen), **submit** → **approve** / **disapprove**, **delete** while pending, **print** after primary actions, and **status visible on printed/PDF output**.

**Reference implementation in this repo:** Opening Stock — `OpeningStockList.tsx`, `OpeningStockApprove.tsx`, `OpeningStockEntry.tsx` (`?edit=`), `OpeningStockPrint.tsx`, `OpeningStockListPrint.tsx`, and `server/routes/stock.ts` (`/stock/opening`, …). **Stock adjustment** mirrors the same pattern: `AdjustmentList.tsx`, `AdjustmentApprove.tsx`, `AdjustmentEntry.tsx`, `AdjustmentPrint.tsx`, `AdjustmentListPrint.tsx`, and `/stock/adjustment` (PUT/DELETE/submit/reject guards).

**UI / icons / layout template:** [`workflow-list-approve-ui-kit.md`](./workflow-list-approve-ui-kit.md) and reusable components in `src/components/workflow/`.

---

## 1. Status model (keep it small)

| Internal status (DB/API) | User-facing label (lists & PDF) |
|--------------------------|-----------------------------------|
| `draft`                  | Pending                           |
| `submitted`              | Submitted                         |
| `approved`               | Approved                          |

- **Pending:** user can edit, delete (optional), submit.
- **Submitted:** awaiting approval; user can edit (if your rules allow); approver can approve or disapprove.
- **Approved:** read-only for business data; print only.

Adjust names if your domain uses different words, but keep **one internal enum** and **one mapping** to friendly labels (reuse on list, approve page, and print).

---

## 2. List page — actions column

**Button order (left → right):**

1. **Edit** (icon `Pencil`, `title="Edit …"`) — only for statuses that allow editing (`draft` and/or `submitted`).
2. **Delete** (icon `Trash2`, confirm dialog) — only if policy allows (e.g. **draft only**).
3. **Submit** or **Approve** — primary action for that row’s status.
4. **Print** — **always last** among row actions so “print” is never before submit/approve.

**Patterns:**

- Use `navigate('/your-module/entry?edit=' + row.id)` for edit (or a dedicated edit route).
- Use `window.open('/your-module/print/' + row.id, '_blank')` for single-document print.
- Wrap **delete** in `AlertDialog`: title, short irreversible warning, Cancel + destructive Confirm.
- `useMutation` + `queryClient.invalidateQueries` for submit/approve/delete after success.

---

## 3. Approve / admin list page

- Same **Edit** + **Approve** + **Disapprove** order, then **Print** last.
- **Disapprove** = server sets document back to **draft** (pending), clears “submitted at” if you store it, **without** touching posted stock (only relevant after approve if stock was posted — opening stock disapproves **before** approve, so safe).

**Server guard for reject/disapprove:**

```sql
UPDATE … SET status = 'draft', submitted_at = NULL
WHERE id = $1 AND status = 'submitted'
RETURNING *;
```

Return **400** if no row updated (already draft or approved).

---

## 4. Entry / edit screen

- **Create:** `POST /resource` → redirect to list.
- **Edit:** load `GET /resource/:id` when `searchParams.get('edit')` is set; hydrate form once; **`PUT /resource/:id`** on save for existing id.
- Block edit when `status === 'approved'` (toast + redirect).
- Optional: disable bulk/import tab during edit if it would confuse the flow.

### 4.1 Form lock and hydration (avoid “frozen” edit forms)

Use a dedicated **`editHydrated`** (or equivalent) that becomes **true only after** the first successful mapping from `GET /resource/:id` into local state.

- **`formLocked`** for disabling the form should **not** depend on React Query `isLoading` for the detail query once you intend to allow editing. If `formLocked` stays true while `isLoading` flickers true during **background refetch**, the whole form—including the “add line” row—stays disabled and looks broken.
- Prefer: `formLocked = isEditMode && !editHydrated` (plus your own `isSaving` in a separate `disableForm` if needed).
- **Hydrate once per edit id:** use `useLayoutEffect` (or equivalent) plus a ref such as `lastHydratedEditIdRef`; when `editId` matches the ref, **skip** re-hydrating so later refetches do not wipe unsaved line edits. When you do hydrate, set header fields, rebuild line arrays from the API payload, clear bulk import state, and clear any “editing line” index.
- **Autocomplete / catalog inputs** (item code, name, etc.): avoid `disabled={disableForm || isLoadingCatalog}` alone. Prefer `disabled={disableForm || (isLoadingCatalog && catalog.length === 0)}` so a background refetch does not disable fields when the catalog is already in memory.

*Reference:* `OpeningStockEntry.tsx` — edit query, `useLayoutEffect` hydration, `formLocked` / `disableForm`, item code/name `disabled` logic.

### 4.2 Line table: add rows and edit existing rows

If line rows are read-only in the table, users still need a way to change qty, batch, expiry, etc.

- **Edit line:** a row action (e.g. pencil) copies that row into the “add line” / detail strip at the top (product, quantities, batch, expiry, supplier, …). Track **`editingLineIndex: number | null`**.
- **Primary strip button:** label **Add** when `editingLineIndex === null`, **Save line** when editing; one submit handler **pushes** a new draft row vs **replaces** `items[editingLineIndex]` accordingly, then clears the strip and `editingLineIndex`.
- **Cancel** on the strip clears the strip and **`editingLineIndex`**.
- **Delete row:** when removing a row, adjust or clear **`editingLineIndex`** if the deleted index or following indices shift.
- **Delete** remains a separate row action (e.g. trash).

*Reference:* `OpeningStockEntry.tsx` — `beginEditLine`, `addItem` branch on `editingLineIndex`, `removeItem`, table action column.

### 4.3 Reset button (header row — every tab that shows it)

Header **Reset** must have a real **`onClick`** (and `disabled={disableForm}` or your global guard). A button with no handler looks broken.

- Always clear: **add-line** fields, any **editing line** index, medicine dropdown state, **bulk file** `input` value (`ref.current.value = ''`), parse-error arrays / dialogs.
- **Edit mode** (after hydrate): restore **store, date, chalan number, and line table** from the **same cached GET detail** used for initial hydrate (discard unsaved edits); clear bulk items; if your UX uses tabs, switch back to **manual** so the table matches server lines. Optional short toast (e.g. “Restored saved chalan”).
- **Create mode:** today’s date, default first store, **empty** chalan and **empty** `items` / `bulkItems`. Optional toast (e.g. “Form cleared”).

*Reference:* `OpeningStockEntry.tsx` — `resetOpeningStockForm`, both Manual and Bulk tab Reset buttons.

**Submit (draft → submitted):**

```sql
UPDATE … SET status = 'submitted', submitted_at = NOW()
WHERE id = $1 AND status = 'draft';
```

Return **400** if not draft (prevents double submit).

---

## 5. Server API checklist

| Endpoint | Role |
|----------|------|
| `GET /resource` | List with filters + `status` on each row |
| `GET /resource/:id` | Full detail for print + edit (include `status`, ids needed to rebuild lines) |
| `POST /resource` | Create (usually `draft`) |
| `PUT /resource/:id` | Replace header + lines; allow `draft` and `submitted` only, not `approved` |
| `POST /resource/:id/submit` | `draft` → `submitted` |
| `POST /resource/:id/approve` | `submitted` → `approved` (+ side effects if any) |
| `POST /resource/:id/reject` | `submitted` → `draft` (disapprove) |
| `DELETE /resource/:id` | Optional; **draft only** if “delete whole document” |

Use a transaction for PUT: `FOR UPDATE` parent row → validate status → delete child lines → re-insert → commit.

---

## 6. Print & PDF (single document)

- Route example: `/your-module/print/:id` — loads `GET /resource/:id`, then `window.print()` after a short timeout so layout paints.
- **Always show status** in the printable HTML in a simple bordered block, e.g.  
  **Chalan status:** Pending | Submitted | Approved  
  (map from same internal `status` as the list.)
- Reuse one small helper, e.g. `statusLabel(raw): string`, in list print and detail print.

**List print** (many rows): add a **Status** column using the same labels.

---

## 7. Frontend files to mirror (if you use `deployment-package`)

After changing `src/pages/…` and `server/routes/…`, sync the same paths under `deployment-package/` if that is your deploy bundle.

---

## 8. Quick copy checklist for a *new* module

- [ ] DB: parent `status`, optional `submitted_at` / `approved_at`, child rows `ON DELETE CASCADE`.
- [ ] List UI: filters by status; actions: Edit → … → Submit/Approve → **Print last**.
- [ ] Approve UI: Edit → Approve → Disapprove → **Print last**.
- [ ] Entry: `?edit=` + GET hydrate + PUT; create uses POST.
- [ ] Entry edit: **`formLocked` only until first hydrate** (not tied to detail `isLoading` refetch); **hydrate once per `editId`** (ref + `useLayoutEffect`); catalog fields not disabled on refetch when data already loaded (see §4.1).
- [ ] Entry lines: **Edit line** into strip + **Save line** / **Add** + index maintenance on delete (see §4.2).
- [ ] Entry header: **Reset** wired on every tab that shows it — restore server snapshot in edit, full clear in create (see §4.3).
- [ ] Submit / reject / delete guards match status transitions above.
- [ ] Print page(s): show **status** clearly; list print adds **Status** column.
- [ ] Invalidate React Query keys for list + detail after mutations.

---

*End of template — name: **list edit and approve disapprove** (`docs/templates/list-edit-and-approve-disapprove.md`).*
