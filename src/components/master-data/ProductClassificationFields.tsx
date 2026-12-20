import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient } from "@/lib/api-client";
import { Loader2 } from "lucide-react";

export type ProductClassTreeNode = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  sort_order: number;
  requires_dosage_form: boolean;
  families: {
    id: string;
    code: string;
    name: string;
    sort_order: number;
    segments: { id: string; code: string; name: string; sort_order: number }[];
  }[];
};

export type ProductClassificationFormValue = {
  product_class_id: string;
  product_family_id: string;
  product_segment_id: string;
};

type Props = {
  value: ProductClassificationFormValue;
  onChange: (next: ProductClassificationFormValue) => void;
  disabled?: boolean;
};

const EMPTY: ProductClassificationFormValue = {
  product_class_id: "",
  product_family_id: "",
  product_segment_id: "",
};

export function ProductClassificationFields({ value, onChange, disabled }: Props) {
  const { data: tree = [], isLoading } = useQuery<ProductClassTreeNode[]>({
    queryKey: ["product-classification-tree"],
    queryFn: () => apiClient.get<ProductClassTreeNode[]>("/inventory/product-classification/tree"),
  });

  const selectedClass = useMemo(
    () => tree.find((c) => c.id === value.product_class_id),
    [tree, value.product_class_id]
  );
  const selectedFamily = useMemo(
    () => selectedClass?.families.find((f) => f.id === value.product_family_id),
    [selectedClass, value.product_family_id]
  );
  const segmentOptions = selectedFamily?.segments ?? [];

  const setClass = (id: string) => {
    onChange({ ...EMPTY, product_class_id: id });
  };

  const setFamily = (id: string) => {
    onChange({
      ...value,
      product_family_id: id,
      product_segment_id: "",
    });
  };

  const setSegment = (id: string) => {
    onChange({ ...value, product_segment_id: id });
  };

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground text-sm col-span-full">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading product classification…
      </div>
    );
  }

  return (
    <div className="col-span-full space-y-3">
      <div>
        <Label className="text-base">Product classification</Label>
        <p className="text-xs text-muted-foreground mt-0.5">
          Class → family → optional segment (same hierarchy for medicines and non-medicine items).
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-2">
          <Label>
            Product class <span className="text-destructive">*</span>
          </Label>
          <Select
            value={value.product_class_id || undefined}
            onValueChange={setClass}
            disabled={disabled}
            required
          >
            <SelectTrigger>
              <SelectValue placeholder="Select class" />
            </SelectTrigger>
            <SelectContent>
              {tree.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label>
            Product family <span className="text-destructive">*</span>
          </Label>
          <Select
            value={value.product_family_id || undefined}
            onValueChange={setFamily}
            disabled={disabled || !selectedClass}
            required
          >
            <SelectTrigger>
              <SelectValue placeholder={selectedClass ? "Select family" : "Select class first"} />
            </SelectTrigger>
            <SelectContent>
              {(selectedClass?.families ?? []).map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.code} — {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label>Product segment</Label>
          <Select
            value={value.product_segment_id || "__none__"}
            onValueChange={(v) => setSegment(v === "__none__" ? "" : v)}
            disabled={disabled || !selectedFamily || segmentOptions.length === 0}
          >
            <SelectTrigger>
              <SelectValue
                placeholder={
                  !selectedFamily
                    ? "Select family first"
                    : segmentOptions.length === 0
                      ? "No segments for this family"
                      : "Optional segment"
                }
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">None</SelectItem>
              {segmentOptions.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
