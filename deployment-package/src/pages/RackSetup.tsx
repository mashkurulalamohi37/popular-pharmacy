import { Fragment, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TablePaginationBar } from "@/components/ui/table-pagination-bar";
import { useListPagination } from "@/hooks/useListPagination";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { useActionConfirm } from "@/hooks/useActionConfirm";
import {
  Loader2,
  Plus,
  Search,
  Pencil,
  Trash2,
  LayoutGrid,
  Type,
  Hash,
  StickyNote,
} from "lucide-react";

type Rack = {
  id: string;
  name: string;
  code: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export default function RackSetup() {
  const qc = useQueryClient();
  const { request: requestConfirm, dialog: confirmDialog } = useActionConfirm();
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Rack | null>(null);
  const [form, setForm] = useState({ name: "", code: "", notes: "" });

  const { data: racks = [], isLoading } = useQuery<Rack[]>({
    queryKey: ["racks", search],
    queryFn: () => {
      const q = new URLSearchParams();
      if (search.trim()) q.set("search", search.trim());
      return apiClient.get<Rack[]>(`/inventory/racks?${q.toString()}`);
    },
  });

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: pageRacks,
    totalCount: rackListCount,
    showingFrom,
    showingTo,
  } = useListPagination(racks, 10, [search, racks.length]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editing) {
        return apiClient.patch<Rack>(`/inventory/racks/${editing.id}`, {
          name: form.name.trim(),
          code: form.code.trim() || null,
          notes: form.notes.trim() || null,
        });
      }
      return apiClient.post<Rack>("/inventory/racks", {
        name: form.name.trim(),
        code: form.code.trim() || null,
        notes: form.notes.trim() || null,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["racks"] });
      toast.success(editing ? "Rack updated" : "Rack created");
      closeDialog();
    },
    onError: (e: Error) => toast.error(e.message || "Save failed"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/inventory/racks/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["racks"] });
      toast.success("Rack deactivated");
    },
    onError: (e: Error) => toast.error(e.message || "Failed"),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({ name: "", code: "", notes: "" });
    setDialogOpen(true);
  };

  const openEdit = (r: Rack) => {
    setEditing(r);
    setForm({
      name: r.name,
      code: r.code || "",
      notes: r.notes || "",
    });
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditing(null);
  };

  return (
    <MainLayout title="Rack setup" subtitle="Manage storage racks / shelves">
      {confirmDialog}
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Racks</CardTitle>
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Search racks..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Button
              type="button"
              className="btn-gradient-primary shadow-md shadow-primary/20"
              onClick={openCreate}
            >
              <Plus className="h-4 w-4" />
              Add rack
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <Fragment>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRacks.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell>{r.code || "—"}</TableCell>
                    <TableCell className="max-w-[240px] truncate text-muted-foreground">
                      {r.notes || "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={r.is_active ? "default" : "secondary"}>
                        {r.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right space-x-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => openEdit(r)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={!r.is_active || deleteMutation.isPending}
                        onClick={() =>
                          requestConfirm({
                            title: "Deactivate rack?",
                            description: `Deactivate rack "${r.name}"? It will be removed from the active list.`,
                            confirmLabel: "Deactivate",
                            variant: "destructive",
                            onConfirm: () => deleteMutation.mutate(r.id),
                          })
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {!isLoading && rackListCount > 0 && (
              <TablePaginationBar
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                showingFrom={showingFrom}
                showingTo={showingTo}
                totalCount={rackListCount}
              />
            )}
            </Fragment>
          )}
          {!isLoading && racks.length === 0 && (
            <p className="text-center text-muted-foreground py-8">
              No racks yet. Create racks here, then select them on Medicine Item Setup.
            </p>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="gap-0 overflow-hidden border-primary/20 p-0 shadow-2xl sm:max-w-[440px] ring-1 ring-primary/10">
          <DialogHeader className="relative space-y-0 border-b border-primary/10 bg-gradient-to-br from-primary/[0.14] via-primary/[0.06] to-transparent px-6 pb-6 pt-8">
            <div className="flex gap-4 pr-10">
              <div
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary shadow-[inset_0_1px_0_0_hsl(0_0%_100%/0.25)] ring-1 ring-primary/25"
                aria-hidden
              >
                <LayoutGrid className="h-7 w-7" strokeWidth={1.75} />
              </div>
              <div className="min-w-0 flex-1 space-y-1.5 pt-0.5">
                <DialogTitle className="text-xl font-semibold tracking-tight">
                  {editing ? "Edit rack" : "New rack"}
                </DialogTitle>
                <DialogDescription className="text-[13px] leading-snug text-muted-foreground">
                  {editing
                    ? "Update how this shelf appears when assigning medicines."
                    : "Add a shelf or bay so you can locate stock quickly in Medicine Item Setup."}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-5 bg-background px-6 py-6">
            <div className="space-y-5 rounded-xl border border-border/80 bg-muted/25 p-5 shadow-[var(--shadow-sm)] ring-1 ring-black/[0.03] dark:ring-white/[0.06]">
              <div className="space-y-2">
                <Label
                  htmlFor="rack-name"
                  className="flex items-center gap-2 text-sm font-medium"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Type className="h-3.5 w-3.5" aria-hidden />
                  </span>
                  Display name
                  <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="rack-name"
                  className="h-11 border-border/90 bg-background transition-shadow focus-visible:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/20"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Rack A-12, Cold chain 2"
                  autoComplete="off"
                />
              </div>

              <div className="space-y-2">
                <Label
                  htmlFor="rack-code"
                  className="flex items-center gap-2 text-sm font-medium"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <Hash className="h-3.5 w-3.5" aria-hidden />
                  </span>
                  Short code
                  <span className="text-xs font-normal text-muted-foreground">
                    (optional)
                  </span>
                </Label>
                <Input
                  id="rack-code"
                  className="h-11 border-border/90 bg-background transition-shadow focus-visible:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/20"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="e.g. A12, CC2"
                  autoComplete="off"
                />
              </div>

              <div className="space-y-2">
                <Label
                  htmlFor="rack-notes"
                  className="flex items-center gap-2 text-sm font-medium"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <StickyNote className="h-3.5 w-3.5" aria-hidden />
                  </span>
                  Notes
                </Label>
                <Textarea
                  id="rack-notes"
                  className="min-h-[88px] resize-y border-border/90 bg-background transition-shadow focus-visible:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/20"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="e.g. Eye drops only, near cashier…"
                  rows={3}
                />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-3 border-t border-border/60 bg-muted/30 px-6 py-5 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              className="min-w-[92px] border-border/90 bg-background hover:bg-muted/80"
              onClick={closeDialog}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="btn-gradient-primary min-w-[108px] font-semibold shadow-md shadow-primary/20 transition-[transform,box-shadow] hover:shadow-lg hover:shadow-primary/25 active:scale-[0.98]"
              disabled={!form.name.trim() || saveMutation.isPending}
              onClick={() => {
                const label = form.name.trim();
                requestConfirm({
                  title: editing ? "Save rack changes?" : "Create rack?",
                  description: editing
                    ? `Update rack "${label}"?`
                    : `Create rack "${label}"?`,
                  confirmLabel: editing ? "Save changes" : "Create rack",
                  variant: "success",
                  onConfirm: () => saveMutation.mutate(),
                });
              }}
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving…
                </>
              ) : (
                editing ? "Save changes" : "Create rack"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
