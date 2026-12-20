import { Fragment, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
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
import { Loader2, Plus, Search, Pencil, Trash2 } from "lucide-react";

type Row = {
  id: string;
  name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export default function ManufacturerSetup() {
  const qc = useQueryClient();
  const { request: requestConfirm, dialog: confirmDialog } = useActionConfirm();
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [name, setName] = useState("");

  const { data: rows = [], isLoading } = useQuery<Row[]>({
    queryKey: ["pharma-manufacturers", search],
    queryFn: () => {
      const q = new URLSearchParams();
      if (search.trim()) q.set("search", search.trim());
      return apiClient.get<Row[]>(`/inventory/pharma-manufacturers?${q.toString()}`);
    },
  });

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: pageRows,
    totalCount: mfrListCount,
    showingFrom,
    showingTo,
  } = useListPagination(rows, 10, [search, rows.length]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editing) {
        return apiClient.patch<Row>(`/inventory/pharma-manufacturers/${editing.id}`, {
          name: name.trim(),
        });
      }
      return apiClient.post<Row>("/inventory/pharma-manufacturers", { name: name.trim() });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pharma-manufacturers"] });
      toast.success(editing ? "Manufacturer updated" : "Manufacturer added");
      setDialogOpen(false);
      setEditing(null);
      setName("");
    },
    onError: (e: Error) => toast.error(e.message || "Save failed"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/inventory/pharma-manufacturers/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pharma-manufacturers"] });
      toast.success("Manufacturer deactivated");
    },
    onError: (e: Error) => toast.error(e.message || "Failed"),
  });

  return (
    <MainLayout title="Manufacturer setup" subtitle="Pharma manufacturers for medicine master">
      {confirmDialog}
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Manufacturers</CardTitle>
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Search..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                setName("");
                setDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4 mr-1" />
              Add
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
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.name}</TableCell>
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
                        onClick={() => {
                          setEditing(r);
                          setName(r.name);
                          setDialogOpen(true);
                        }}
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
                            title: "Deactivate manufacturer?",
                            description: `Deactivate manufacturer "${r.name}"?`,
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
            {!isLoading && mfrListCount > 0 && (
              <TablePaginationBar
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                showingFrom={showingFrom}
                showingTo={showingTo}
                totalCount={mfrListCount}
              />
            )}
            </Fragment>
          )}
          {!isLoading && rows.length === 0 && (
            <p className="text-center text-muted-foreground py-8">
              No manufacturers found.
            </p>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold">{editing ? "Edit manufacturer" : "New manufacturer"}</DialogTitle>
            <DialogDescription className="text-base">
              {editing ? "Update manufacturer details." : "Add a manufacturer for medicine master data."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4 px-6">
            <div className="space-y-2">
            <Label className="text-sm font-medium">Name <span className="text-destructive">*</span></Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Company name"
            />
            </div>
          </div>
          <DialogFooter className="px-6 pb-6 gap-3">
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!name.trim() || saveMutation.isPending}
              onClick={() => {
                const label = name.trim();
                requestConfirm({
                  title: editing ? "Update manufacturer?" : "Add manufacturer?",
                  description: editing
                    ? `Save changes to "${label}"?`
                    : `Add manufacturer "${label}"?`,
                  confirmLabel: "Save",
                  variant: "success",
                  onConfirm: () => saveMutation.mutate(),
                });
              }}
              className="bg-green-600 hover:bg-green-700 text-white"
            >
              {saveMutation.isPending && (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              )}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
