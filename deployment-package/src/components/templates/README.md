# Form Templates

This directory contains reusable form templates based on common design patterns.

## BatchEntryFormTemplate

A template component for batch-based entry forms (like Adjustment Entry, Opening Stock Entry, etc.).

### Features

- **Item Selection**: Dropdown search for items by code or name
- **Batch Management**: Add/remove batches with validation
- **Duplicate Prevention**: Prevents adding the same batch twice
- **Fixed Dropdown**: Dropdown positioned correctly above other elements
- **Added Items List**: Shows all added items with batches
- **Search**: Search functionality for added items

### Usage Example

```tsx
import { BatchEntryFormTemplate } from "@/components/templates/BatchEntryFormTemplate";

function MyEntryForm() {
  const [items, setItems] = useState<ItemDraft[]>([]);
  const [itemCode, setItemCode] = useState("");
  // ... other state

  return (
    <BatchEntryFormTemplate
      medicines={medicines}
      batches={batches}
      items={items}
      setItems={setItems}
      itemCode={itemCode}
      setItemCode={setItemCode}
      // ... other props
      itemEntryColumns={[
        {
          header: "Item Code",
          render: (medicine) => (
            <Input
              value={itemCode}
              onChange={(e) => setItemCode(e.target.value)}
              placeholder="Item code"
            />
          ),
        },
        // ... more columns
      ]}
      batchTableColumns={[
        {
          header: "Lot No.",
          render: (batch) => (
            <Select
              value={batch.batchId}
              onValueChange={(value) => onUpdateBatchRow(batch.id, "batchId", value)}
            >
              {/* options */}
            </Select>
          ),
        },
        // ... more columns
      ]}
      addedItemsColumns={[
        {
          header: "Item Name",
          render: (item) => item.medicineName,
        },
        // ... more columns
      ]}
    />
  );
}
```

### Props

See `BatchEntryFormTemplate.tsx` for complete prop definitions.

