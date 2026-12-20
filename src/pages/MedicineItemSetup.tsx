import { useState, useEffect, useMemo, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { useActionConfirm } from "@/hooks/useActionConfirm";
import { Loader2, Sparkles } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { Combobox } from "@/components/ui/combobox";
import { Textarea } from "@/components/ui/textarea";
import { ProductClassificationFields } from "@/components/master-data/ProductClassificationFields";
import { useGenericNames } from "@/hooks/useGenericNames";
import { MedexAutocomplete, type MedexMedicineItem } from "@/components/inventory/MedexAutocomplete";

type AttrRow = { name: string; value: string };

async function fetchGeneratedBarcodeForDosage(dosageFormName: string): Promise<string | null> {
  try {
    const response = await apiClient.get<{ barcode: string }>(
      `/inventory/generate-barcode?dosage_form=${encodeURIComponent(dosageFormName)}`
    );
    const b = response.barcode?.trim();
    return b || null;
  } catch {
    return null;
  }
}

function normalizeOtherAttributes(raw: unknown): AttrRow[] {
  if (!raw) return [];
  if (!Array.isArray(raw)) return [];
  return raw.map((x: any) => ({
    name: String(x?.name ?? ""),
    value: String(x?.value ?? ""),
  }));
}

interface MedicineItem {
  id: string | number;
  item_uid?: string;
  dosage_form: string | null;
  dosageForm?: string | null;
  item_code: string | null;
  name: string;
  uom_name: string | null;
  generic: string | null;
  re_order_qty: number | null;
  supplier_id: string | null;
  manufacturer?: string | null;
  manufacturer_id?: string | null;
  demand_flag: boolean;
  expirable: boolean;
  approved: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  pharma_type?: string | null;
  strength?: string | null;
  dar?: string | null;
  rack_id?: string | null;
  rack_name?: string | null;
  rack_label?: string | null;
  min_qty?: number | null;
  max_qty?: number | null;
  vat_type?: string | null;
  vat_value?: number | null;
  discount_required?: boolean;
  medicine_description?: string | null;
  description?: string | null;
  is_vaccine?: boolean;
  other_attributes?: unknown;
  trade_price?: number | null;
  mrp?: number | null;
  sell_price?: number | null;
  no_of_strips?: number | null;
  free_strips?: number | null;
  formula?: string | null;
  product_class_id?: string | null;
  product_family_id?: string | null;
  product_segment_id?: string | null;
  product_class_code?: string | null;
  product_class_name?: string | null;
  product_family_code?: string | null;
  product_family_name?: string | null;
  product_segment_code?: string | null;
  product_segment_name?: string | null;
}

type RackOption = { id: string; name: string };
type ManufOption = { id: string; name: string };
type StrengthOption = { id: string; label: string };

interface Supplier {
  id: string;
  company_name: string;
  name?: string; // For backward compatibility
}


interface DosageForm {
  id: string;
  name: string;
  code: string | null;
  unified_numeric_code?: number;
}

interface UOM {
  id: string;
  name: string;
  abbreviation: string | null;
}

export default function MedicineItemSetup() {
  const queryClient = useQueryClient();
  const { request: requestConfirm, dialog: confirmDialog } = useActionConfirm();
  const [editingItem, setEditingItem] = useState<MedicineItem | null>(null);
  const [formData, setFormData] = useState({
    dosage_form: "",
    item_code: "",
    name: "",
    uom_name: "",
    generic: "",
    re_order_qty: "",
    supplier_id: "",
    rack_id: "",
    manufacturer_id: "",
    demand_flag: true,
    expirable: true,
    active: true,
    pharma_type: "",
    strength: "",
    dar: "",
    min_qty: "",
    max_qty: "",
    vat_type: "__vat_none__" as "__vat_none__" | "percentage" | "fixed",
    vat_value: "",
    discount_required: "no" as "yes" | "no",
    medicine_description: "",
    is_vaccine: false,
    other_attributes: [{ name: "", value: "" }] as AttrRow[],
    trade_price: "",
    mrp: "",
    sell_price: "",
    no_of_strips: "",
    free_strips: "",
    formula: "",
    product_class_id: "",
    product_family_id: "",
    product_segment_id: "",
  });


  // Fetch suppliers for dropdown
  const { data: suppliers = [], isLoading: loadingSuppliers } = useQuery<Supplier[]>({
    queryKey: ["suppliers"],
    queryFn: () => apiClient.get<Supplier[]>("/purchasing/suppliers?is_active=true"),
  });

  const { data: rackOptions = [] } = useQuery<RackOption[]>({
    queryKey: ["inventory-racks-options"],
    queryFn: () => apiClient.get<RackOption[]>("/inventory/racks?active_only=true"),
  });

  const { data: manufacturerOptions = [] } = useQuery<ManufOption[]>({
    queryKey: ["inventory-pharma-manufacturers-options"],
    queryFn: () =>
      apiClient.get<ManufOption[]>("/inventory/pharma-manufacturers?active_only=true"),
  });

  const { data: strengthOptions = [] } = useQuery<StrengthOption[]>({
    queryKey: ["inventory-medicine-strengths-options"],
    queryFn: () =>
      apiClient.get<StrengthOption[]>("/inventory/medicine-strengths?active_only=true"),
  });


  const { data: dosageFormRows = [] } = useQuery<DosageForm[]>({
    queryKey: ["dosage-forms", "active"],
    queryFn: () => apiClient.get<DosageForm[]>("/inventory/dosage-forms?active_only=true"),
  });


  const { data: uoms = [], isLoading: loadingUoms } = useQuery<UOM[]>({
    queryKey: ["uom", "active"],
    queryFn: () => apiClient.get<UOM[]>("/inventory/uom?active_only=true"),
  });

  const PHARMA_TYPES = [
    "Pharma",
    "Non-Pharma",
    "Medical Device",
    "Ayush",
    "Consumable",
    "Surgical",
  ];
  /** VAT type: none vs percentage vs fixed (Radix: no empty SelectItem values) */
  const VAT_NONE = "__vat_none__";

  const location = useLocation();

  const { data: genericNamesResponse, isLoading: loadingGenericNames } = useGenericNames({
    limit: 300,
  });

  const filteredGenericNames = useMemo(() => {
    const items = genericNamesResponse?.items ?? [];
    const seen = new Set<string>();
    const list: Array<{ generic_name: string; therapeutic_class?: string }> = [];
    for (const item of items) {
      const name = item.generic_name?.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      list.push({
        generic_name: name,
        therapeutic_class: item.therapeutic_class,
      });
    }
    const current = formData.generic?.trim();
    if (current && !seen.has(current)) {
      list.unshift({ generic_name: current });
    }
    return list;
  }, [genericNamesResponse, formData.generic]);

  /** Include current strength if it is not in the master list (legacy rows). */
  const strengthSelectItems = useMemo(() => {
    const items = strengthOptions.map((s) => ({ id: s.id, label: s.label }));
    const labels = new Set(items.map((x) => x.label));
    if (formData.strength && !labels.has(formData.strength)) {
      items.unshift({
        id: `legacy-${formData.strength}`,
        label: formData.strength,
      });
    }
    return items;
  }, [strengthOptions, formData.strength]);

  // Create medicine mutation
  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      return apiClient.post<MedicineItem>("/inventory/medicines", data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["medicines-all"] });
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      queryClient.invalidateQueries({ queryKey: ["medicines-list"] });
      toast.success("Medicine item added successfully");
      resetForm();
    },
    onError: (error: any) => {
      toast.error(`Failed to add medicine item: ${error.message || "Unknown error"}`);
    },
  });

  // Update medicine mutation
  const updateMutation = useMutation({
    mutationFn: async (data: any) => {
      return apiClient.patch<MedicineItem>("/inventory/medicines", data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["medicines-all"] });
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      queryClient.invalidateQueries({ queryKey: ["medicines-list"] });
      toast.success("Medicine item updated successfully");
      resetForm();
    },
    onError: (error: any) => {
      toast.error(`Failed to update medicine item: ${error.message || "Unknown error"}`);
    },
  });

  // Delete medicine mutation (soft delete)
  const deleteMutation = useMutation({
    mutationFn: async (id: string | number) => {
      return apiClient.delete<{ message: string; data: MedicineItem }>(
        `/inventory/medicines/${encodeURIComponent(String(id))}`
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["medicines-all"] });
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      queryClient.invalidateQueries({ queryKey: ["medicines-list"] });
      toast.success("Medicine item deleted successfully");
    },
    onError: (error: any) => {
      toast.error(`Failed to delete medicine item: ${error.message || "Unknown error"}`);
    },
  });

  // Approve medicine mutation
  const approveMutation = useMutation({
    mutationFn: async (id: string | number) => {
      return apiClient.patch<MedicineItem>(`/inventory/medicines/${id}/approve`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["medicines-all"] });
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      queryClient.invalidateQueries({ queryKey: ["medicines-list"] });
      toast.success("Medicine approved successfully");
    },
    onError: (error: any) => {
      toast.error(`Failed to approve medicine: ${error.message || "Unknown error"}`);
    },
  });

  const handleApprove = (item: MedicineItem) => {
    requestConfirm({
      title: "Approve medicine?",
      description: `Approve "${item.name}"? It will become available throughout the application.`,
      confirmLabel: "Approve",
      variant: "success",
      onConfirm: () => approveMutation.mutate(item.id),
    });
  };

  const resetForm = () => {
    setFormData({
      dosage_form: "",
      item_code: "",
      name: "",
      uom_name: "",
      generic: "",
      re_order_qty: "",
      supplier_id: "",
      rack_id: "",
      manufacturer_id: "",
      demand_flag: true,
      expirable: true,
      active: true,
      pharma_type: "",
      strength: "",
      dar: "",
      min_qty: "",
      max_qty: "",
      vat_type: VAT_NONE,
      vat_value: "",
      discount_required: "no",
      medicine_description: "",
      is_vaccine: false,
      other_attributes: [{ name: "", value: "" }],
      trade_price: "",
      mrp: "",
      sell_price: "",
      no_of_strips: "",
      free_strips: "",
      formula: "",
      product_class_id: "",
      product_family_id: "",
      product_segment_id: "",
    });
    setEditingItem(null);
  };

  const handleOpenEdit = (item: MedicineItem) => {
    setEditingItem(item);
    const attrs = normalizeOtherAttributes(item.other_attributes);
    const desc = item.description ?? item.medicine_description ?? "";
    setFormData({
      dosage_form: item.dosageForm || item.dosage_form || "",
      item_code: item.item_code || "",
      name: item.name,
      uom_name: item.uom_name || "",
      generic: item.generic || "",
      re_order_qty: item.re_order_qty != null ? String(item.re_order_qty) : "",
      supplier_id: item.supplier_id || "",
      rack_id: item.rack_id || "",
      manufacturer_id: item.manufacturer_id || "",
      demand_flag: item.demand_flag,
      expirable: item.expirable,
      active: item.is_active,
      pharma_type: item.pharma_type || "",
      strength: item.strength || "",
      dar: item.dar || "",
      min_qty: item.min_qty != null ? String(item.min_qty) : "",
      max_qty: item.max_qty != null ? String(item.max_qty) : "",
      vat_type:
        item.vat_type === "percentage" || item.vat_type === "fixed"
          ? item.vat_type
          : VAT_NONE,
      vat_value:
        item.vat_value != null && item.vat_value !== undefined
          ? String(item.vat_value)
          : "",
      discount_required: item.discount_required ? "yes" : "no",
      medicine_description: desc,
      is_vaccine: !!item.is_vaccine,
      other_attributes: attrs.length ? attrs : [{ name: "", value: "" }],
      trade_price: item.trade_price != null ? String(item.trade_price) : "",
      mrp: item.mrp != null ? String(item.mrp) : "",
      sell_price: item.sell_price != null ? String(item.sell_price) : "",
      no_of_strips: item.no_of_strips != null ? String(item.no_of_strips) : "",
      free_strips: item.free_strips != null ? String(item.free_strips) : "",
      formula: item.formula || "",
      product_class_id: item.product_class_id ? String(item.product_class_id) : "",
      product_family_id: item.product_family_id ? String(item.product_family_id) : "",
      product_segment_id: item.product_segment_id ? String(item.product_segment_id) : "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    const st = location.state as { editItem?: MedicineItem } | null;
    if (st?.editItem) {
      handleOpenEdit(st.editItem);
      window.history.replaceState({}, document.title);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load edit once from navigation
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!formData.product_class_id || !formData.product_family_id) {
      toast.error("Product class and product family are required");
      return;
    }

    if (!formData.dosage_form) {
      toast.error("Dosage Form is required");
      return;
    }
    if (!formData.name) {
      toast.error("Item Name is required");
      return;
    }
    if (!formData.uom_name) {
      toast.error("UoM Name is required");
      return;
    }

    let itemCode = formData.item_code?.trim();
    if (!itemCode && formData.dosage_form && !editingItem) {
      const generated = await fetchGeneratedBarcodeForDosage(formData.dosage_form);
      if (generated) itemCode = generated;
    }
    if (!itemCode) {
      toast.error("Item Code / Barcode is required (auto-generated from dosage form, or enter manually)");
      return;
    }

    const attrPayload = formData.other_attributes
      .filter((a) => a.name.trim() || a.value.trim())
      .map((a) => ({ name: a.name.trim(), value: a.value.trim() }));

    const vt =
      formData.vat_type === "percentage" || formData.vat_type === "fixed"
        ? formData.vat_type
        : null;
    const vv =
      vt != null && formData.vat_value !== ""
        ? Number(formData.vat_value)
        : vt != null
          ? null
          : null;

    const submitData = {
      ...(editingItem && { id: editingItem.id }),
      dosage_form: formData.dosage_form,
      item_code: itemCode || "",
      barcode: itemCode || "",
      name: formData.name.trim(),
      uom_name: formData.uom_name,
      unit: formData.uom_name,
      generic: formData.generic || undefined,
      generic_name: formData.generic || undefined,
      re_order_qty: formData.re_order_qty ? parseInt(formData.re_order_qty, 10) : undefined,
      reorder_level: formData.re_order_qty ? parseInt(formData.re_order_qty, 10) : undefined,
      supplier_id: formData.supplier_id || undefined,
      rack_id: formData.rack_id || undefined,
      manufacturer_id: formData.manufacturer_id || undefined,
      category: "MEDICINE",
      demand_flag: formData.demand_flag,
      expirable: formData.expirable,
      is_active: formData.active,
      pharma_type: formData.pharma_type || undefined,
      strength: formData.strength || undefined,
      dar: formData.dar || undefined,
      min_qty: formData.min_qty ? parseInt(formData.min_qty, 10) : undefined,
      max_qty: formData.max_qty ? parseInt(formData.max_qty, 10) : undefined,
      vat_type: vt,
      vat_value: vv,
      discount_required: formData.discount_required === "yes",
      description: formData.medicine_description.trim() || undefined,
      is_vaccine: formData.is_vaccine,
      other_attributes: attrPayload,
      trade_price: formData.trade_price ? parseFloat(formData.trade_price) : undefined,
      mrp: formData.mrp ? parseFloat(formData.mrp) : undefined,
      sell_price: formData.sell_price ? parseFloat(formData.sell_price) : undefined,
      no_of_strips: formData.no_of_strips
        ? parseInt(formData.no_of_strips, 10)
        : undefined,
      free_strips: formData.free_strips
        ? parseInt(formData.free_strips, 10)
        : undefined,
      formula: formData.formula || undefined,
      product_class_id: formData.product_class_id,
      product_family_id: formData.product_family_id,
      product_segment_id: formData.product_segment_id || undefined,
    };

    const label = formData.name.trim();
    requestConfirm({
      title: editingItem ? "Update medicine item?" : "Save medicine item?",
      description: editingItem
        ? `Save changes to "${label}"?`
        : `Create medicine item "${label}"?`,
      confirmLabel: editingItem ? "Update" : "Save",
      variant: "success",
      onConfirm: () => {
        if (editingItem) {
          updateMutation.mutate(submitData);
        } else {
          createMutation.mutate(submitData);
        }
      },
    });
  };


  const handleDelete = (item: MedicineItem) => {
    requestConfirm({
      title: "Deactivate medicine?",
      description: `Deactivate "${item.name}"? This will remove it from active use.`,
      confirmLabel: "Deactivate",
      variant: "destructive",
      onConfirm: () => deleteMutation.mutate(item.id),
    });
  };


  const handleMedexSelect = (item: MedexMedicineItem) => {
    let matchedManufId = "";
    if (item.manufacturer && manufacturerOptions.length > 0) {
      const match = manufacturerOptions.find(
        (m) => m.name.toLowerCase().trim() === item.manufacturer.toLowerCase().trim()
      );
      if (match) matchedManufId = match.id;
    }

    let matchedDosage = item.dosage_form || "Tab";
    const lowerDf = matchedDosage.toLowerCase();
    if (lowerDf.includes("tablet") || lowerDf === "tab") matchedDosage = "Tab";
    else if (lowerDf.includes("capsule") || lowerDf === "cap") matchedDosage = "Cap";
    else if (lowerDf.includes("injection") || lowerDf === "inj") matchedDosage = "Inj";
    else if (lowerDf.includes("syrup") || lowerDf.includes("suspension") || lowerDf === "syr") matchedDosage = "Syr";
    else if (lowerDf.includes("drop")) matchedDosage = "Drops";

    setFormData((prev) => ({
      ...prev,
      name: item.brand_name,
      generic: item.generic_name || prev.generic,
      strength: item.strength || prev.strength,
      dosage_form: matchedDosage,
      manufacturer_id: matchedManufId || prev.manufacturer_id,
      mrp: item.unit_price ? String(item.unit_price) : prev.mrp,
      sell_price: item.unit_price ? String(item.unit_price) : prev.sell_price,
      trade_price: item.trade_price ? String(item.trade_price) : prev.trade_price,
      uom_name: prev.uom_name || "Pcs",
      item_code: item.item_code || prev.item_code,
    }));

    toast.success(`Loaded details for "${item.brand_name}" from Master Catalog!`);
  };

  const sectionTagClass =
    "inline-flex rounded-md border border-primary/25 bg-primary/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-primary";

  return (
    <MainLayout title="Medicine Item Setup" subtitle="Manage medicine items">
      {confirmDialog}
      {/* Add Medicine Item Form */}
      <Card className="mb-6">
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <CardTitle>Add Medicine Item</CardTitle>
            <Link to="/inventory/ready-stock">
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs border-blue-300 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300">
                <Sparkles className="h-3.5 w-3.5 mr-1.5 text-blue-600" />
                <span>Quick Stock Setup</span>
              </Button>
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-8">
            {/* Master Catalog Auto-fill Search */}
            <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-gradient-to-r from-blue-50/80 to-indigo-50/80 dark:from-blue-950/30 dark:to-indigo-950/30 p-4 space-y-2.5 shadow-sm">
              <div className="flex items-center gap-2">
                <div className="h-6 w-6 rounded-md bg-blue-600 text-white flex items-center justify-center shrink-0">
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                </div>
                <div>
                  <span className="text-xs font-bold text-blue-950 dark:text-blue-100 uppercase tracking-wider">
                    Auto-Fill from Master Medicine Catalog
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Search any medicine to automatically populate Name, Generic, Strength, Dosage Form, Manufacturer & Official MRP.
                  </p>
                </div>
              </div>
              <MedexAutocomplete onSelect={handleMedexSelect} />
            </div>

            {/* --- Medicine information --- */}
            <section className="space-y-3">
              <span className={sectionTagClass}>Medicine information</span>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <ProductClassificationFields
                value={{
                  product_class_id: formData.product_class_id,
                  product_family_id: formData.product_family_id,
                  product_segment_id: formData.product_segment_id,
                }}
                onChange={(v) =>
                  setFormData((prev) => ({
                    ...prev,
                    product_class_id: v.product_class_id,
                    product_family_id: v.product_family_id,
                    product_segment_id: v.product_segment_id,
                  }))
                }
              />
              {/* Dosage Form */}
              <div className="space-y-2">
                <Label htmlFor="dosage_form">
                  Dosage Form <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={formData.dosage_form}
                  onValueChange={async (value) => {
                    setFormData({ ...formData, dosage_form: value, item_code: "" });
                    if (value && !editingItem) {
                      const barcode = await fetchGeneratedBarcodeForDosage(value);
                      if (barcode) {
                        setFormData((prev) => ({ ...prev, dosage_form: value, item_code: barcode }));
                      } else {
                        toast.error(
                          "Could not generate item code from the server. Enter Item Code manually or check the dosage form in master data."
                        );
                        setFormData((prev) => ({ ...prev, dosage_form: value, item_code: "" }));
                      }
                    }
                  }}
                  required
                >
                  <SelectTrigger id="dosage_form">
                    <SelectValue placeholder="Select Dosage Form" />
                  </SelectTrigger>
                  <SelectContent>
                    {dosageFormRows.map((form) => (
                      <SelectItem key={form.id} value={form.name}>
                        {form.unified_numeric_code != null
                          ? `${form.name} · ${form.unified_numeric_code}`
                          : form.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Item Code */}
              <div className="space-y-2">
                <Label htmlFor="item_code">
                  Item Code / Barcode <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="item_code"
                  placeholder="Auto-generated (e.g. 090000001)"
                  value={formData.item_code}
                  onChange={(e) => setFormData({ ...formData, item_code: e.target.value })}
                  readOnly={!editingItem && !!formData.dosage_form && !!formData.item_code}
                  className={
                    !editingItem && !!formData.dosage_form && !!formData.item_code
                      ? "bg-muted cursor-not-allowed"
                      : ""
                  }
                />
              </div>

              {/* Item Name */}
              <div className="space-y-2">
                <Label htmlFor="name">
                  Item Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="name"
                  placeholder="Name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>

              {/* UoM Name */}
              <div className="space-y-2">
                <Label htmlFor="uom_name">
                  UoM Name <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={formData.uom_name}
                  onValueChange={(value) => setFormData({ ...formData, uom_name: value })}
                  required
                  disabled={loadingUoms}
                >
                  <SelectTrigger id="uom_name">
                    <SelectValue
                      placeholder={loadingUoms ? "Loading UOM..." : "Select UoM"}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {uoms.map((uom) => (
                      <SelectItem key={uom.id} value={uom.name}>
                        {uom.abbreviation ? `${uom.name} (${uom.abbreviation})` : uom.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {uoms.length === 0 && !loadingUoms && (
                  <p className="text-xs text-muted-foreground">
                    No UOM defined. Add units in{" "}
                    <a href="/master-data/uom" className="text-primary underline">
                      UOM Setup
                    </a>
                    .
                  </p>
                )}
              </div>

              {/* Generic */}
              <div className="space-y-2">
                <Label htmlFor="generic">Generic Name</Label>
                <Combobox
                  options={filteredGenericNames.map((item, idx) => ({
                    value: item.generic_name,
                    label: item.therapeutic_class
                      ? `${item.generic_name} (${item.therapeutic_class})`
                      : item.generic_name,
                    key: `${item.generic_name}-${idx}`,
                  }))}
                  value={formData.generic}
                  onValueChange={(value) => setFormData({ ...formData, generic: value })}
                  placeholder="Click to select generic name or type manually..."
                  searchPlaceholder="Type to search generic names..."
                  emptyText={
                    filteredGenericNames.length === 0
                      ? "No generic name found. Try searching or type manually."
                      : "Select a generic name..."
                  }
                  disabled={loadingGenericNames}
                  className="w-full"
                  displayValue={(value) => {
                    // Display just the generic name without therapeutic class
                    return value;
                  }}
                />
              </div>

              {/* Pharma Type */}
              <div className="space-y-2">
                <Label htmlFor="pharma_type">Pharma Type</Label>
                <Select
                  value={formData.pharma_type || undefined}
                  onValueChange={(value) => setFormData({ ...formData, pharma_type: value })}
                >
                  <SelectTrigger id="pharma_type">
                    <SelectValue placeholder="Select pharma type" />
                  </SelectTrigger>
                  <SelectContent>
                    {PHARMA_TYPES.map((pt) => (
                      <SelectItem key={pt} value={pt}>
                        {pt}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="strength">Strength</Label>
                <Select
                  value={formData.strength || undefined}
                  onValueChange={(value) => setFormData({ ...formData, strength: value })}
                >
                  <SelectTrigger id="strength">
                    <SelectValue placeholder="Select strength" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[280px]">
                    {strengthSelectItems.map((s) => (
                      <SelectItem key={s.id} value={s.label}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="dar">DAR</Label>
                <Input
                  id="dar"
                  placeholder="DAR"
                  value={formData.dar}
                  onChange={(e) => setFormData({ ...formData, dar: e.target.value })}
                />
              </div>

              {/* Supplier */}
              <div className="space-y-2">
                <Label htmlFor="supplier_id">Supplier</Label>
                <Select
                  value={formData.supplier_id || undefined}
                  onValueChange={(value) => setFormData({ ...formData, supplier_id: value || "" })}
                >
                  <SelectTrigger id="supplier_id">
                    <SelectValue placeholder="Select Supplier" />
                  </SelectTrigger>
                  <SelectContent>
                    {suppliers.length > 0 ? (
                      suppliers.map((supplier) => (
                        <SelectItem key={supplier.id} value={supplier.id}>
                          {supplier.company_name || supplier.name || 'Unnamed Supplier'}
                        </SelectItem>
                      ))
                    ) : (
                      <SelectItem value="no-suppliers" disabled>No suppliers available</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>

              {/* Manufacturer */}
              <div className="space-y-2">
                <Label htmlFor="manufacturer_id">Manufacturer</Label>
                <Combobox
                  options={manufacturerOptions.map((m) => ({
                    value: m.id,
                    label: m.name,
                  }))}
                  value={formData.manufacturer_id}
                  onValueChange={(value) =>
                    setFormData({ ...formData, manufacturer_id: value })
                  }
                  placeholder="Search manufacturer..."
                  searchPlaceholder="Type to filter..."
                  emptyText="No manufacturer found. Add under Master Data → Manufacturer Setup."
                  className="w-full"
                  displayValue={(id) => {
                    const opt = manufacturerOptions.find((m) => m.id === id);
                    if (opt) return opt.name;
                    if (
                      editingItem?.manufacturer_id === id &&
                      editingItem.manufacturer
                    ) {
                      return editingItem.manufacturer;
                    }
                    return id;
                  }}
                />
              </div>
            </div>
            </section>

            <section className="space-y-3">
              <span className={sectionTagClass}>Stock details</span>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">

              <div className="space-y-2">
                <Label htmlFor="re_order_qty">Re Order Qty.</Label>
                <Input
                  id="re_order_qty"
                  type="number"
                  placeholder="Re Order Qty."
                  value={formData.re_order_qty}
                  onChange={(e) => setFormData({ ...formData, re_order_qty: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="rack_id">Rack</Label>
                <Combobox
                  options={rackOptions.map((r) => ({
                    value: r.id,
                    label: r.name,
                  }))}
                  value={formData.rack_id}
                  onValueChange={(value) =>
                    setFormData({ ...formData, rack_id: value })
                  }
                  placeholder="Search rack..."
                  searchPlaceholder="Type to filter racks..."
                  emptyText="No rack found. Add under Master Data → Rack Setup."
                  className="w-full"
                  displayValue={(id) => {
                    const opt = rackOptions.find((r) => r.id === id);
                    if (opt) return opt.name;
                    if (editingItem?.rack_id === id) {
                      return (
                        editingItem.rack_label ||
                        editingItem.rack_name ||
                        id
                      );
                    }
                    return id;
                  }}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="min_qty">Min Qty</Label>
                <Input
                  id="min_qty"
                  type="number"
                  min={0}
                  placeholder="Min"
                  value={formData.min_qty}
                  onChange={(e) => setFormData({ ...formData, min_qty: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="max_qty">Max Qty</Label>
                <Input
                  id="max_qty"
                  type="number"
                  min={0}
                  placeholder="Max"
                  value={formData.max_qty}
                  onChange={(e) => setFormData({ ...formData, max_qty: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="no_of_strips">No Of Strips</Label>
                <Input
                  id="no_of_strips"
                  type="number"
                  min={0}
                  placeholder="Strips"
                  value={formData.no_of_strips}
                  onChange={(e) => setFormData({ ...formData, no_of_strips: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="free_strips">Free Strips</Label>
                <Input
                  id="free_strips"
                  type="number"
                  min={0}
                  placeholder="Free strips"
                  value={formData.free_strips}
                  onChange={(e) => setFormData({ ...formData, free_strips: e.target.value })}
                />
              </div>

              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="formula">Formula</Label>
                <Input
                  id="formula"
                  placeholder="Free qty formula / notes"
                  value={formData.formula}
                  onChange={(e) => setFormData({ ...formData, formula: e.target.value })}
                />
              </div>

            </div>
            </section>

            <section className="space-y-3">
              <span className={sectionTagClass}>Pricing &amp; taxation</span>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">

              <div className="space-y-2">
                <Label htmlFor="trade_price">Trade Price</Label>
                <Input
                  id="trade_price"
                  type="number"
                  step="0.01"
                  placeholder="Cost"
                  value={formData.trade_price}
                  onChange={(e) => setFormData({ ...formData, trade_price: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="mrp">MRP</Label>
                <Input
                  id="mrp"
                  type="number"
                  step="0.01"
                  placeholder="MRP"
                  value={formData.mrp}
                  onChange={(e) => setFormData({ ...formData, mrp: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="sell_price">Sell Price</Label>
                <Input
                  id="sell_price"
                  type="number"
                  step="0.01"
                  placeholder="Sell price"
                  value={formData.sell_price}
                  onChange={(e) => setFormData({ ...formData, sell_price: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="vat_type">VAT</Label>
                <Select
                  value={formData.vat_type}
                  onValueChange={(value: typeof formData.vat_type) =>
                    setFormData({
                      ...formData,
                      vat_type: value,
                      vat_value: value === VAT_NONE ? "" : formData.vat_value,
                    })
                  }
                >
                  <SelectTrigger id="vat_type">
                    <SelectValue placeholder="VAT type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={VAT_NONE}>None</SelectItem>
                    <SelectItem value="percentage">Percentage</SelectItem>
                    <SelectItem value="fixed">Fixed amount</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {(formData.vat_type === "percentage" ||
                formData.vat_type === "fixed") && (
                <div className="space-y-2">
                  <Label htmlFor="vat_value">
                    {formData.vat_type === "percentage"
                      ? "VAT % value"
                      : "VAT fixed amount"}
                  </Label>
                  <Input
                    id="vat_value"
                    type="number"
                    step={formData.vat_type === "percentage" ? "0.01" : "0.01"}
                    placeholder={
                      formData.vat_type === "percentage"
                        ? "e.g. 18"
                        : "e.g. 50.00"
                    }
                    value={formData.vat_value}
                    onChange={(e) =>
                      setFormData({ ...formData, vat_value: e.target.value })
                    }
                  />
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="discount_required">Discount Required</Label>
                <Select
                  value={formData.discount_required}
                  onValueChange={(value: "yes" | "no") =>
                    setFormData({ ...formData, discount_required: value })
                  }
                >
                  <SelectTrigger id="discount_required">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="no">No</SelectItem>
                    <SelectItem value="yes">Yes</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2 md:col-span-3">
                <Label htmlFor="medicine_description">Description</Label>
                <Textarea
                  id="medicine_description"
                  rows={3}
                  placeholder="Short description"
                  value={formData.medicine_description}
                  onChange={(e) =>
                    setFormData({ ...formData, medicine_description: e.target.value })
                  }
                />
              </div>
            </div>
            </section>

            <section className="space-y-3">
              <span className={sectionTagClass}>Other attributes</span>
              <div className="space-y-3 mb-6 border rounded-lg p-4 bg-muted/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">Name / value pairs</p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setFormData((f) => ({
                        ...f,
                        other_attributes: [...f.other_attributes, { name: "", value: "" }],
                      }))
                    }
                  >
                    Add attribute
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setFormData((f) => ({
                        ...f,
                        other_attributes: [{ name: "", value: "" }],
                      }))
                    }
                  >
                    Reset
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                {formData.other_attributes.map((row, i) => (
                  <div key={i} className="flex flex-wrap gap-2 items-end">
                    <div className="flex-1 min-w-[120px] space-y-1">
                      <Label className="text-xs text-muted-foreground">Name</Label>
                      <Input
                        value={row.name}
                        onChange={(e) => {
                          const v = e.target.value;
                          setFormData((f) => {
                            const next = [...f.other_attributes];
                            next[i] = { ...next[i], name: v };
                            return { ...f, other_attributes: next };
                          });
                        }}
                        placeholder="Attribute name"
                      />
                    </div>
                    <div className="flex-1 min-w-[120px] space-y-1">
                      <Label className="text-xs text-muted-foreground">Value</Label>
                      <Input
                        value={row.value}
                        onChange={(e) => {
                          const v = e.target.value;
                          setFormData((f) => {
                            const next = [...f.other_attributes];
                            next[i] = { ...next[i], value: v };
                            return { ...f, other_attributes: next };
                          });
                        }}
                        placeholder="Value"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      disabled={formData.other_attributes.length <= 1}
                      onClick={() =>
                        setFormData((f) => {
                          const next = f.other_attributes.filter((_, j) => j !== i);
                          return {
                            ...f,
                            other_attributes: next.length ? next : [{ name: "", value: "" }],
                          };
                        })
                      }
                    >
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
            </div>
            </section>

            {/* Checkboxes */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
              <div className="flex items-center space-x-3 p-3 rounded-lg border bg-card">
                <Checkbox
                  id="demand_flag"
                  checked={formData.demand_flag}
                  onCheckedChange={(checked) =>
                    setFormData({ ...formData, demand_flag: checked as boolean })
                  }
                />
                <Label htmlFor="demand_flag" className="cursor-pointer font-medium">Demand Flag</Label>
              </div>
              <div className="flex items-center space-x-3 p-3 rounded-lg border bg-card">
                <Checkbox
                  id="expirable"
                  checked={formData.expirable}
                  onCheckedChange={(checked) =>
                    setFormData({ ...formData, expirable: checked as boolean })
                  }
                />
                <Label htmlFor="expirable" className="cursor-pointer font-medium">Expiry Flag</Label>
              </div>
              <div className="flex items-center space-x-3 p-3 rounded-lg border bg-card">
                <Checkbox
                  id="is_vaccine"
                  checked={formData.is_vaccine}
                  onCheckedChange={(checked) =>
                    setFormData({ ...formData, is_vaccine: checked as boolean })
                  }
                />
                <Label htmlFor="is_vaccine" className="cursor-pointer font-medium">Is Vaccine</Label>
              </div>
            </div>

            {/* Form Actions */}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={resetForm}
                disabled={createMutation.isPending || updateMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createMutation.isPending || updateMutation.isPending}
              >
                {(createMutation.isPending || updateMutation.isPending) ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : editingItem ? (
                  "Save changes"
                ) : (
                  "Save changes"
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </MainLayout>
  );
}
