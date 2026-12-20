import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { Loader2, Plus, Pencil } from "lucide-react";
import type { ProductClassTreeNode } from "@/components/master-data/ProductClassificationFields";

type ProductClassRow = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  sort_order: number;
  requires_dosage_form: boolean;
  is_active: boolean;
};

type ProductFamilyRow = {
  id: string;
  product_class_id: string;
  code: string;
  name: string;
  sort_order: number;
  is_active: boolean;
};

type ProductSegmentRow = {
  id: string;
  product_family_id: string;
  code: string;
  name: string;
  sort_order: number;
  is_active: boolean;
};

export default function ProductClassificationSetup() {
  const qc = useQueryClient();
  const { data: tree = [], isLoading } = useQuery<ProductClassTreeNode[]>({
    queryKey: ["product-classification-tree"],
    queryFn: () => apiClient.get("/inventory/product-classification/tree"),
  });

  const [classDialog, setClassDialog] = useState(false);
  const [familyDialog, setFamilyDialog] = useState(false);
  const [segmentDialog, setSegmentDialog] = useState(false);
  const [editingClass, setEditingClass] = useState<ProductClassRow | null>(null);
  const [editingFamily, setEditingFamily] = useState<ProductFamilyRow | null>(null);
  const [editingSegment, setEditingSegment] = useState<ProductSegmentRow | null>(null);

  const [classForm, setClassForm] = useState({
    code: "",
    name: "",
    description: "",
    sort_order: "0",
    requires_dosage_form: true,
  });
  const [familyForm, setFamilyForm] = useState({
    product_class_id: "",
    code: "",
    name: "",
    sort_order: "0",
  });
  const [segmentForm, setSegmentForm] = useState({
    product_family_id: "",
    code: "",
    name: "",
    sort_order: "0",
  });

  const classOptions = useMemo(
    () => tree.map((c) => ({ id: c.id, label: `${c.code} — ${c.name}` })),
    [tree]
  );

  const segmentFamilyOptions = useMemo(() => {
    const out: { id: string; label: string }[] = [];
    for (const c of tree) {
      for (const f of c.families) {
        out.push({ id: f.id, label: `${c.code}/${f.code} — ${f.name}` });
      }
    }
    return out;
  }, [tree]);

  const saveClass = useMutation({
    mutationFn: async () => {
      const payload = {
        ...(editingClass && { id: editingClass.id }),
        code: classForm.code.trim(),
        name: classForm.name.trim(),
        description: classForm.description.trim() || null,
        sort_order: parseInt(classForm.sort_order, 10) || 0,
        requires_dosage_form: classForm.requires_dosage_form,
      };
      if (editingClass) {
        return apiClient.patch("/inventory/product-classes", payload);
      }
      return apiClient.post("/inventory/product-classes", payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["product-classification-tree"] });
      toast.success(editingClass ? "Class updated" : "Class created");
      setClassDialog(false);
      setEditingClass(null);
    },
    onError: (e: Error) => toast.error(e.message || "Save failed"),
  });

  const saveFamily = useMutation({
    mutationFn: async () => {
      if (!familyForm.product_class_id) throw new Error("Select a product class");
      const payload = {
        ...(editingFamily && { id: editingFamily.id }),
        product_class_id: familyForm.product_class_id,
        code: familyForm.code.trim(),
        name: familyForm.name.trim(),
        sort_order: parseInt(familyForm.sort_order, 10) || 0,
      };
      if (editingFamily) {
        return apiClient.patch("/inventory/product-families", payload);
      }
      return apiClient.post("/inventory/product-families", payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["product-classification-tree"] });
      toast.success(editingFamily ? "Family updated" : "Family created");
      setFamilyDialog(false);
      setEditingFamily(null);
    },
    onError: (e: Error) => toast.error(e.message || "Save failed"),
  });

  const saveSegment = useMutation({
    mutationFn: async () => {
      if (!segmentForm.product_family_id) throw new Error("Select a product family");
      const payload = {
        ...(editingSegment && { id: editingSegment.id }),
        product_family_id: segmentForm.product_family_id,
        code: segmentForm.code.trim(),
        name: segmentForm.name.trim(),
        sort_order: parseInt(segmentForm.sort_order, 10) || 0,
      };
      if (editingSegment) {
        return apiClient.patch("/inventory/product-segments", payload);
      }
      return apiClient.post("/inventory/product-segments", payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["product-classification-tree"] });
      toast.success(editingSegment ? "Segment updated" : "Segment created");
      setSegmentDialog(false);
      setEditingSegment(null);
    },
    onError: (e: Error) => toast.error(e.message || "Save failed"),
  });

  const openNewClass = () => {
    setEditingClass(null);
    setClassForm({
      code: "",
      name: "",
      description: "",
      sort_order: String((tree[tree.length - 1]?.sort_order ?? 0) + 1),
      requires_dosage_form: true,
    });
    setClassDialog(true);
  };

  const openEditClass = (c: ProductClassTreeNode) => {
    setEditingClass({
      id: c.id,
      code: c.code,
      name: c.name,
      description: c.description,
      sort_order: c.sort_order,
      requires_dosage_form: c.requires_dosage_form,
      is_active: true,
    });
    setClassForm({
      code: c.code,
      name: c.name,
      description: c.description || "",
      sort_order: String(c.sort_order),
      requires_dosage_form: c.requires_dosage_form,
    });
    setClassDialog(true);
  };

  const openNewFamily = () => {
    setEditingFamily(null);
    setFamilyForm({
      product_class_id: tree[0]?.id ?? "",
      code: "",
      name: "",
      sort_order: "0",
    });
    setFamilyDialog(true);
  };

  const openEditFamily = (c: ProductClassTreeNode, f: ProductClassTreeNode["families"][0]) => {
    setEditingFamily({
      id: f.id,
      product_class_id: c.id,
      code: f.code,
      name: f.name,
      sort_order: f.sort_order,
      is_active: true,
    });
    setFamilyForm({
      product_class_id: c.id,
      code: f.code,
      name: f.name,
      sort_order: String(f.sort_order),
    });
    setFamilyDialog(true);
  };

  const openNewSegment = () => {
    setEditingSegment(null);
    const firstFam = tree[0]?.families[0];
    setSegmentForm({
      product_family_id: firstFam?.id ?? "",
      code: "",
      name: "",
      sort_order: "0",
    });
    setSegmentDialog(true);
  };

  const openEditSegment = (
    f: ProductClassTreeNode["families"][0],
    s: ProductClassTreeNode["families"][0]["segments"][0]
  ) => {
    setEditingSegment({
      id: s.id,
      product_family_id: f.id,
      code: s.code,
      name: s.name,
      sort_order: s.sort_order,
      is_active: true,
    });
    setSegmentForm({
      product_family_id: f.id,
      code: s.code,
      name: s.name,
      sort_order: String(s.sort_order),
    });
    setSegmentDialog(true);
  };

  return (
    <MainLayout
      title="Product classification"
      subtitle="Manage product class → family → segment hierarchy used on medicine and misc item setup"
    >
      <div className="flex flex-wrap gap-2 mb-4">
        <Button type="button" className="btn-gradient-primary" onClick={openNewClass}>
          <Plus className="h-4 w-4 mr-1" />
          Add class
        </Button>
        <Button type="button" variant="secondary" onClick={openNewFamily}>
          <Plus className="h-4 w-4 mr-1" />
          Add family
        </Button>
        <Button type="button" variant="outline" onClick={openNewSegment}>
          <Plus className="h-4 w-4 mr-1" />
          Add segment
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading…
        </div>
      ) : (
        <div className="space-y-4">
          {tree.map((c) => (
            <Card key={c.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                <div>
                  <CardTitle className="text-lg">
                    {c.code} — {c.name}
                  </CardTitle>
                  <p className="text-sm text-muted-foreground mt-1">
                    {c.description || "—"} · Sort {c.sort_order} ·{" "}
                    {c.requires_dosage_form ? "Requires dosage form" : "No dosage form required"}
                  </p>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={() => openEditClass(c)}>
                  <Pencil className="h-4 w-4 mr-1" />
                  Edit class
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {c.families.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No families under this class.</p>
                ) : (
                  c.families.map((f) => (
                    <div key={f.id} className="rounded-md border p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-medium">
                            {f.code} — {f.name}
                          </span>
                          <span className="text-xs text-muted-foreground ml-2">sort {f.sort_order}</span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => openEditFamily(c, f)}
                        >
                          <Pencil className="h-4 w-4 mr-1" />
                          Edit family
                        </Button>
                      </div>
                      {f.segments.length > 0 ? (
                        <ul className="text-sm pl-4 list-disc space-y-1">
                          {f.segments.map((s) => (
                            <li key={s.id} className="flex flex-wrap items-center gap-2">
                              <span>
                                {s.code} — {s.name}
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="link"
                                className="h-auto p-0 text-xs"
                                onClick={() => openEditSegment(f, s)}
                              >
                                Edit
                              </Button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-muted-foreground pl-2">No segments.</p>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={classDialog} onOpenChange={setClassDialog}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold">{editingClass ? "Edit product class" : "New product class"}</DialogTitle>
            <DialogDescription className="text-base">
              {editingClass ? "Update class code, name, and dosage rules." : "Define a new product class for item classification."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-4 px-6">
            <div className="space-y-2">
              <Label>Code</Label>
              <Input
                value={classForm.code}
                onChange={(e) => setClassForm({ ...classForm, code: e.target.value })}
                placeholder="e.g. H106"
              />
            </div>
            <div className="space-y-2">
              <Label>Name</Label>
              <Input
                value={classForm.name}
                onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea
                value={classForm.description}
                onChange={(e) => setClassForm({ ...classForm, description: e.target.value })}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label>Sort order</Label>
              <Input
                type="number"
                value={classForm.sort_order}
                onChange={(e) => setClassForm({ ...classForm, sort_order: e.target.value })}
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="reqDosage"
                checked={classForm.requires_dosage_form}
                onCheckedChange={(v) =>
                  setClassForm({ ...classForm, requires_dosage_form: v === true })
                }
              />
              <Label htmlFor="reqDosage">Requires dosage form on items</Label>
            </div>
          </div>
          <DialogFooter className="px-6 pb-6 gap-3">
            <Button type="button" variant="outline" onClick={() => setClassDialog(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => saveClass.mutate()} disabled={saveClass.isPending} className="bg-green-600 hover:bg-green-700 text-white">
              {saveClass.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={familyDialog} onOpenChange={setFamilyDialog}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold">{editingFamily ? "Edit product family" : "New product family"}</DialogTitle>
            <DialogDescription className="text-base">
              {editingFamily ? "Update family under its product class." : "Add a family under a product class."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-4 px-6">
            <div className="space-y-2">
              <Label>Product class</Label>
              <Select
                value={familyForm.product_class_id}
                onValueChange={(v) => setFamilyForm({ ...familyForm, product_class_id: v })}
                disabled={!!editingFamily}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select class" />
                </SelectTrigger>
                <SelectContent>
                  {classOptions.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Family code</Label>
              <Input
                value={familyForm.code}
                onChange={(e) => setFamilyForm({ ...familyForm, code: e.target.value })}
                placeholder="e.g. 01"
              />
            </div>
            <div className="space-y-2">
              <Label>Family name</Label>
              <Input
                value={familyForm.name}
                onChange={(e) => setFamilyForm({ ...familyForm, name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Sort order</Label>
              <Input
                type="number"
                value={familyForm.sort_order}
                onChange={(e) => setFamilyForm({ ...familyForm, sort_order: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter className="px-6 pb-6 gap-3">
            <Button type="button" variant="outline" onClick={() => setFamilyDialog(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => saveFamily.mutate()} disabled={saveFamily.isPending} className="bg-green-600 hover:bg-green-700 text-white">
              {saveFamily.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={segmentDialog} onOpenChange={setSegmentDialog}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold">{editingSegment ? "Edit segment" : "New segment"}</DialogTitle>
            <DialogDescription className="text-base">
              {editingSegment ? "Update segment under its product family." : "Add a segment under a product family."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-4 px-6">
            <div className="space-y-2">
              <Label>Product family</Label>
              <Select
                value={segmentForm.product_family_id}
                onValueChange={(v) => setSegmentForm({ ...segmentForm, product_family_id: v })}
                disabled={!!editingSegment}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select family" />
                </SelectTrigger>
                <SelectContent>
                  {segmentFamilyOptions.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Segment code</Label>
              <Input
                value={segmentForm.code}
                onChange={(e) => setSegmentForm({ ...segmentForm, code: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Segment name</Label>
              <Input
                value={segmentForm.name}
                onChange={(e) => setSegmentForm({ ...segmentForm, name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Sort order</Label>
              <Input
                type="number"
                value={segmentForm.sort_order}
                onChange={(e) => setSegmentForm({ ...segmentForm, sort_order: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter className="px-6 pb-6 gap-3">
            <Button type="button" variant="outline" onClick={() => setSegmentDialog(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => saveSegment.mutate()} disabled={saveSegment.isPending} className="bg-green-600 hover:bg-green-700 text-white">
              {saveSegment.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
