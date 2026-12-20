import { useEffect, useMemo, useState, useRef, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Trash2 } from "lucide-react";

/**
 * Template for batch-based entry forms (like Adjustment Entry, Opening Stock, etc.)
 * 
 * Features:
 * - Item selection with dropdown search (Item Code/Item Name)
 * - Batch table with add/remove functionality
 * - Added items list
 * - Duplicate batch validation
 * - Fixed dropdown positioning
 */

export interface Medicine {
  id: string;
  name: string;
  barcode?: string;
  category?: string;
  unit?: string;
}

export interface Batch {
  id: string;
  batch_number: string;
  expiry_date: string;
  quantity: number;
  medicine_id: string;
  location_id: string;
}

export interface BatchRow {
  id: string;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  currentStock: number;
  [key: string]: any; // Allow additional fields
}

export interface ItemDraft {
  medicineId: string;
  medicineName: string;
  barcode?: string;
  category?: string;
  dosageForm?: string;
  au?: string;
  batches: BatchRow[];
}

interface BatchEntryFormTemplateProps {
  // Data
  medicines: Medicine[];
  batches: Batch[];
  items: ItemDraft[];
  setItems: React.Dispatch<React.SetStateAction<ItemDraft[]>>;
  
  // Item selection state
  itemCode: string;
  setItemCode: (value: string) => void;
  itemName: string;
  setItemName: (value: string) => void;
  selectedMedicineId: string | null;
  setSelectedMedicineId: (id: string | null) => void;
  
  // Batch state
  tempBatches: BatchRow[];
  setTempBatches: React.Dispatch<React.SetStateAction<BatchRow[]>>;
  
  // Callbacks
  onAddBatchRow: () => void;
  onRemoveBatchRow: (batchId: string) => void;
  onUpdateBatchRow: (batchId: string, field: keyof BatchRow, value: any) => void;
  onAddItem: () => void;
  onRemoveBatchFromItem: (medicineId: string, batchRowId: string) => void;
  onRemoveItem: (medicineId: string) => void;
  
  // Configuration
  itemEntryColumns: {
    header: string;
    render: (selectedMedicine: Medicine | null) => ReactNode;
  }[];
  batchTableColumns: {
    header: string;
    render: (batch: BatchRow, index: number) => ReactNode;
  }[];
  addedItemsColumns: {
    header: string;
    render: (item: ItemDraft, batchRow: BatchRow, itemIdx: number, batchIdx: number) => ReactNode;
  }[];
  
  // Labels
  itemEntryTitle?: string;
  batchTableTitle?: string;
  addedItemsTitle?: string;
  
  // State
  isLoading?: boolean;
  search?: string;
  setSearch?: (value: string) => void;
  
  // Dropdown state (for item search)
  showDropdown?: boolean;
  setShowDropdown?: (show: boolean) => void;
  dropdownTrigger?: "code" | "name" | null;
  setDropdownTrigger?: (trigger: "code" | "name" | null) => void;
  filteredMedicines?: Medicine[];
}

export function BatchEntryFormTemplate({
  medicines,
  batches,
  items,
  setItems,
  itemCode,
  setItemCode,
  itemName,
  setItemName,
  selectedMedicineId,
  setSelectedMedicineId,
  tempBatches,
  setTempBatches,
  onAddBatchRow,
  onRemoveBatchRow,
  onUpdateBatchRow,
  onAddItem,
  onRemoveBatchFromItem,
  onRemoveItem,
  itemEntryColumns,
  batchTableColumns,
  addedItemsColumns,
  itemEntryTitle = "Item Entry Section",
  batchTableTitle = "Batch Adjustment Details",
  addedItemsTitle = "Added Items",
  isLoading = false,
  search = "",
  setSearch,
  showDropdown = false,
  setShowDropdown,
  dropdownTrigger = null,
  setDropdownTrigger,
  filteredMedicines = [],
}: BatchEntryFormTemplateProps) {
  const itemCodeInputRef = useRef<HTMLInputElement>(null);
  const itemNameInputRef = useRef<HTMLInputElement>(null);
  const [dropdownPosition, setDropdownPosition] = useState<{ top: number; left: number; width: number } | null>(null);

  const selectedMedicine = useMemo(() => {
    return medicines.find((m) => m.id === selectedMedicineId) || null;
  }, [selectedMedicineId, medicines]);

  const visibleItems = useMemo(() => {
    if (!setSearch || !search) return items;
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      const haystack = [
        item.barcode,
        item.medicineName,
        item.category,
        ...item.batches.map((b) => b.batchNumber),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [items, search, setSearch]);

  // Update dropdown position on scroll/resize
  useEffect(() => {
    if (!showDropdown || !dropdownPosition || !setShowDropdown || !setDropdownTrigger) return;

    const updatePosition = () => {
      const inputRef = dropdownTrigger === "code" ? itemCodeInputRef.current : itemNameInputRef.current;
      if (inputRef) {
        const rect = inputRef.getBoundingClientRect();
        setDropdownPosition({ top: rect.bottom + 4, left: rect.left, width: rect.width });
      }
    };

    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);

    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [showDropdown, dropdownPosition, dropdownTrigger, setShowDropdown, setDropdownTrigger]);

  // Handle click outside to close dropdown
  useEffect(() => {
    if (!showDropdown || !setShowDropdown || !setDropdownTrigger) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const inputRef = dropdownTrigger === "code" ? itemCodeInputRef.current : itemNameInputRef.current;
      const isDropdown = target.closest('.fixed.z-\\[9999\\]');
      if (inputRef && !inputRef.contains(target) && !isDropdown) {
        setShowDropdown(false);
        setDropdownTrigger(null);
        setDropdownPosition(null);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showDropdown, dropdownTrigger, setShowDropdown, setDropdownTrigger]);

  return (
    <div className="grid gap-6">
      {/* Item Entry Section */}
      <div className="os-panel p-0" style={{ position: 'relative', overflow: 'visible' }}>
        <div style={{ position: 'relative', overflow: 'visible' }}>
          <div style={{ overflow: 'visible' }}>
            <Table>
              <TableHeader>
                <TableRow className="os-table-head">
                  <TableHead>SL No.</TableHead>
                  {itemEntryColumns.map((col, idx) => (
                    <TableHead key={idx}>{col.header}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow className="os-table-row">
                  <TableCell>1</TableCell>
                  {itemEntryColumns.map((col, idx) => (
                    <TableCell key={idx}>{col.render(selectedMedicine)}</TableCell>
                  ))}
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </div>
        {/* Dropdown rendered outside table to avoid overflow issues */}
        {showDropdown && filteredMedicines.length > 0 && dropdownPosition && setShowDropdown && setDropdownTrigger && (
          <div
            className="fixed z-[9999] max-h-64 overflow-auto border border-slate-200 rounded-md bg-white shadow-lg"
            style={{
              top: `${dropdownPosition.top}px`,
              left: `${dropdownPosition.left}px`,
              width: `${dropdownPosition.width}px`,
            }}
          >
            {filteredMedicines.map((m) => (
              <button
                key={m.id}
                type="button"
                className="w-full text-left px-3 py-2 hover:bg-slate-100 text-sm"
                onClick={() => {
                  setSelectedMedicineId(m.id);
                  setItemCode(m.barcode || "");
                  setItemName(m.name);
                  setShowDropdown(false);
                  setDropdownTrigger(null);
                  setDropdownPosition(null);
                }}
              >
                <div className="font-medium">{m.name}</div>
                <div className="text-xs text-slate-500">
                  {m.barcode || "—"} • {m.category || "MEDICINE"}
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Batch table - shown when item is selected */}
        {selectedMedicine && (
          <div className="border-t">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="os-table-head">
                    <TableHead className="w-12">SL</TableHead>
                    {batchTableColumns.map((col, idx) => (
                      <TableHead key={idx}>{col.header}</TableHead>
                    ))}
                    <TableHead className="w-12">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="bg-yellow-500 hover:bg-yellow-600 text-white border-yellow-500 h-8 w-8"
                        onClick={onAddBatchRow}
                        disabled={isLoading}
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tempBatches.map((batch, idx) => (
                    <TableRow key={batch.id} className="os-table-row">
                      <TableCell>{idx + 1}</TableCell>
                      {batchTableColumns.map((col, colIdx) => (
                        <TableCell key={colIdx}>{col.render(batch, idx)}</TableCell>
                      ))}
                      <TableCell>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-8 w-8 bg-red-500 hover:bg-red-600 text-white border-red-500"
                          onClick={() => onRemoveBatchRow(batch.id)}
                          disabled={isLoading}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="p-4 border-t flex justify-end gap-2">
              <Button
                type="button"
                className="os-btn-secondary"
                variant="outline"
                onClick={() => {
                  setItemCode("");
                  setItemName("");
                  setSelectedMedicineId(null);
                  setTempBatches([]);
                  if (setShowDropdown) setShowDropdown(false);
                  if (setDropdownTrigger) setDropdownTrigger(null);
                  setDropdownPosition(null);
                }}
                disabled={isLoading}
              >
                Cancel
              </Button>
              <Button type="button" className="os-btn-primary" onClick={onAddItem} disabled={isLoading}>
                Save
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Added Items List */}
      {items.length > 0 && (
        <div className="os-panel p-0 overflow-hidden">
          <div className="p-4 flex justify-between items-center border-b">
            <h3 className="text-sm font-semibold text-foreground">{addedItemsTitle}</h3>
            {setSearch && (
              <Input
                className="os-input w-64"
                placeholder="Search items..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            )}
          </div>
          <Table>
            <TableHeader>
              <TableRow className="os-table-head">
                {addedItemsColumns.map((col, idx) => (
                  <TableHead key={idx}>{col.header}</TableHead>
                ))}
                <TableHead className="w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleItems.flatMap((item, itemIdx) =>
                item.batches.map((batchRow, batchIdx) => (
                  <TableRow key={`${item.medicineId}-${batchRow.id}`} className="os-table-row">
                    {addedItemsColumns.map((col, colIdx) => (
                      <TableCell key={colIdx}>{col.render(item, batchRow, itemIdx, batchIdx)}</TableCell>
                    ))}
                    <TableCell className="text-center">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="os-icon-button"
                        onClick={() => onRemoveBatchFromItem(item.medicineId, batchRow.id)}
                        disabled={isLoading}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
              {visibleItems.length === 0 && (
                <TableRow>
                  <TableCell colSpan={addedItemsColumns.length + 1} className="text-center text-sm text-muted-foreground py-4">
                    No items added. Select a product and add batches to see them here.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

