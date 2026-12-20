/**
 * Example usage of BatchEntryFormTemplate
 * 
 * This shows how to use the template for creating a new batch-based entry form.
 * Copy this structure and customize for your specific needs.
 */

import { useState, useMemo } from "react";
import { BatchEntryFormTemplate, Medicine, Batch, BatchRow, ItemDraft } from "./BatchEntryFormTemplate";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

export function ExampleBatchEntryForm() {
  // State management
  const [items, setItems] = useState<ItemDraft[]>([]);
  const [itemCode, setItemCode] = useState("");
  const [itemName, setItemName] = useState("");
  const [selectedMedicineId, setSelectedMedicineId] = useState<string | null>(null);
  const [tempBatches, setTempBatches] = useState<BatchRow[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [dropdownTrigger, setDropdownTrigger] = useState<"code" | "name" | null>(null);
  const [search, setSearch] = useState("");

  // Fetch data
  const { data: medicines = [] } = useQuery<Medicine[]>({
    queryKey: ["medicines"],
    queryFn: () => apiClient.get<Medicine[]>("/inventory/medicines"),
  });

  const { data: batches = [] } = useQuery<Batch[]>({
    queryKey: ["batches", selectedMedicineId],
    queryFn: async () => {
      if (!selectedMedicineId) return [];
      return apiClient.get<Batch[]>(`/inventory/batches?medicine_id=${selectedMedicineId}`);
    },
    enabled: !!selectedMedicineId,
  });

  // Filter medicines for dropdown
  const filteredMedicines = useMemo(() => {
    const term = dropdownTrigger === "code" ? itemCode.trim().toLowerCase() : itemName.trim().toLowerCase();
    if (term.length < 1) return [];
    return medicines
      .filter(
        (m) =>
          (m.barcode && m.barcode.toLowerCase().includes(term)) ||
          m.name.toLowerCase().includes(term)
      )
      .slice(0, 12);
  }, [itemCode, itemName, medicines, dropdownTrigger]);

  // Handlers
  const addBatchRow = () => {
    setTempBatches((prev) => [
      ...prev,
      {
        id: `batch-${Date.now()}`,
        batchId: "",
        batchNumber: "",
        expiryDate: "",
        currentStock: 0,
        // Add your custom fields here
      },
    ]);
  };

  const removeBatchRow = (batchId: string) => {
    setTempBatches((prev) => prev.filter((b) => b.id !== batchId));
  };

  const updateBatchRow = (batchId: string, field: keyof BatchRow, value: any) => {
    // Check for duplicates
    if (field === "batchId" && value) {
      const isDuplicate = tempBatches.some(
        (batch) => batch.batchId === value && batch.id !== batchId
      );
      if (isDuplicate) {
        // Show error toast
        return;
      }
    }

    setTempBatches((prev) =>
      prev.map((batch) => {
        if (batch.id === batchId) {
          const updated = { ...batch, [field]: value };
          // Auto-fill batch details when batch is selected
          if (field === "batchId" && value) {
            const selectedBatch = batches.find((b) => b.id === value);
            if (selectedBatch) {
              updated.batchNumber = selectedBatch.batch_number;
              updated.expiryDate = selectedBatch.expiry_date;
              updated.currentStock = selectedBatch.quantity;
            }
          }
          return updated;
        }
        return batch;
      })
    );
  };

  const addItem = () => {
    // Validate and add item logic here
    const validBatches = tempBatches.filter((b) => b.batchId);
    if (validBatches.length === 0) return;

    // Check for duplicates
    const batchIds = validBatches.map((b) => b.batchId);
    if (new Set(batchIds).size !== batchIds.length) {
      // Show error
      return;
    }

    const selectedMedicine = medicines.find((m) => m.id === selectedMedicineId);
    if (!selectedMedicine) return;

    setItems((prev) => [
      ...prev,
      {
        medicineId: selectedMedicine.id,
        medicineName: selectedMedicine.name,
        barcode: selectedMedicine.barcode,
        category: selectedMedicine.category,
        dosageForm: "Tab",
        au: selectedMedicine.unit,
        batches: validBatches,
      },
    ]);

    // Reset
    setItemCode("");
    setItemName("");
    setSelectedMedicineId(null);
    setTempBatches([]);
  };

  const removeBatchFromItem = (medicineId: string, batchRowId: string) => {
    setItems((prev) =>
      prev
        .map((item) =>
          item.medicineId === medicineId
            ? { ...item, batches: item.batches.filter((b) => b.id !== batchRowId) }
            : item
        )
        .filter((item) => item.batches.length > 0)
    );
  };

  const removeItem = (medicineId: string) => {
    setItems((prev) => prev.filter((i) => i.medicineId !== medicineId));
  };

  return (
    <BatchEntryFormTemplate
      medicines={medicines}
      batches={batches}
      items={items}
      setItems={setItems}
      itemCode={itemCode}
      setItemCode={setItemCode}
      itemName={itemName}
      setItemName={setItemName}
      selectedMedicineId={selectedMedicineId}
      setSelectedMedicineId={setSelectedMedicineId}
      tempBatches={tempBatches}
      setTempBatches={setTempBatches}
      onAddBatchRow={addBatchRow}
      onRemoveBatchRow={removeBatchRow}
      onUpdateBatchRow={updateBatchRow}
      onAddItem={addItem}
      onRemoveBatchFromItem={removeBatchFromItem}
      onRemoveItem={removeItem}
      itemEntryColumns={[
        {
          header: "Item Code",
          render: (medicine) => (
            <Input
              className="os-input h-8 w-full"
              placeholder="Item code"
              value={itemCode}
              onChange={(e) => {
                setItemCode(e.target.value);
                setDropdownTrigger("code");
                if (e.target.value.length >= 1) {
                  setShowDropdown(true);
                }
              }}
              onFocus={() => {
                if (itemCode.length >= 1 && filteredMedicines.length > 0) {
                  setShowDropdown(true);
                  setDropdownTrigger("code");
                }
              }}
            />
          ),
        },
        {
          header: "Pack Type",
          render: () => <Input className="os-input h-8" value="Tab" disabled />,
        },
        {
          header: "Item Name",
          render: (medicine) => (
            <Input
              className="os-input h-8 w-full"
              placeholder="Item name"
              value={itemName}
              onChange={(e) => {
                setItemName(e.target.value);
                setDropdownTrigger("name");
                if (e.target.value.length >= 1) {
                  setShowDropdown(true);
                }
              }}
              onFocus={() => {
                if (itemName.length >= 1 && filteredMedicines.length > 0) {
                  setShowDropdown(true);
                  setDropdownTrigger("name");
                }
              }}
            />
          ),
        },
        {
          header: "Category",
          render: (medicine) => (
            <Input className="os-input h-8" value={medicine?.category || ""} disabled />
          ),
        },
      ]}
      batchTableColumns={[
        {
          header: "Lot No.",
          render: (batch) => (
            <Select
              value={batch.batchId || ""}
              onValueChange={(value) => updateBatchRow(batch.id, "batchId", value)}
            >
              <SelectTrigger className="os-input h-8">
                <SelectValue placeholder="Select batch" />
              </SelectTrigger>
              <SelectContent>
                {batches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.batch_number}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ),
        },
        {
          header: "Expire Date",
          render: (batch) => (
            <Input className="os-input h-8" type="date" value={batch.expiryDate || ""} disabled />
          ),
        },
        {
          header: "Current Stock",
          render: (batch) => (
            <Input className="os-input h-8" type="number" value={batch.currentStock || ""} disabled />
          ),
        },
        // Add more columns as needed
      ]}
      addedItemsColumns={[
        {
          header: "SL",
          render: (item, batchRow, itemIdx) => <>{itemIdx + 1}</>,
        },
        {
          header: "Item Name",
          render: (item) => item.medicineName,
        },
        {
          header: "Batch No.",
          render: (item, batchRow) => batchRow.batchNumber || "-",
        },
        // Add more columns as needed
      ]}
      showDropdown={showDropdown}
      setShowDropdown={setShowDropdown}
      dropdownTrigger={dropdownTrigger}
      setDropdownTrigger={setDropdownTrigger}
      filteredMedicines={filteredMedicines}
      search={search}
      setSearch={setSearch}
    />
  );
}

