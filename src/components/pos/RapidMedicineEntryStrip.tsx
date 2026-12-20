import React, { useState, useRef, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Search, Plus, RotateCcw, ListFilter, Check, Barcode } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export interface PosProduct {
  id: string;
  medicineId: string;
  batchId?: string;
  name: string;
  generic: string;
  category?: string;
  barcode?: string;
  batchNo: string;
  expiry: string;
  expiryDate?: string;
  mrp: number;
  cp: number; // Cost Price
  stock: number;
  unit?: string;
}

export interface RapidMedicineEntryStripProps {
  products: PosProduct[];
  isLoadingProducts?: boolean;
  onAddToCart: (product: PosProduct, quantity: number) => void;
  onOpenProductListModal: () => void;
  onOpenScanner?: () => void;
}

export const RapidMedicineEntryStrip: React.FC<RapidMedicineEntryStripProps> = ({
  products,
  isLoadingProducts,
  onAddToCart,
  onOpenProductListModal,
  onOpenScanner,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<PosProduct | null>(null);
  const [quantity, setQuantity] = useState<string>("1");
  const [availabilityFilter, setAvailabilityFilter] = useState<"all" | "available">("available");
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Filter products based on search query and availability radio
  const filteredProducts = React.useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase().trim();

    return products
      .filter((p) => {
        if (availabilityFilter === "available" && p.stock <= 0) return false;
        return (
          p.name.toLowerCase().includes(q) ||
          p.generic.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          p.batchNo.toLowerCase().includes(q)
        );
      })
      .slice(0, 20); // Top 20 results for fast rendering
  }, [products, searchQuery, availabilityFilter]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        searchInputRef.current &&
        !searchInputRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelectProduct = (product: PosProduct) => {
    setSelectedProduct(product);
    setSearchQuery(`${product.name} (Batch: ${product.batchNo})`);
    setDropdownOpen(false);
    setQuantity("1");
    // Auto-focus quantity input for immediate typing
    setTimeout(() => {
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
    }, 50);
  };

  const handleAdd = () => {
    if (!selectedProduct) {
      // If user typed and pressed Add/Enter directly, pick top filtered product
      if (filteredProducts.length > 0) {
        const topProduct = filteredProducts[0];
        handleCommitAdd(topProduct);
        return;
      }
      toast.error("Please search and select a medicine first");
      searchInputRef.current?.focus();
      return;
    }

    handleCommitAdd(selectedProduct);
  };

  const handleCommitAdd = (product: PosProduct) => {
    const qtyNum = parseInt(quantity, 10);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      toast.error("Please enter a valid positive quantity");
      qtyInputRef.current?.focus();
      return;
    }

    if (qtyNum > product.stock) {
      toast.warning(
        `${product.name}: Entered quantity (${qtyNum}) exceeds available stock (${product.stock})`
      );
    }

    onAddToCart(product, qtyNum);
    handleClear();
  };

  const handleClear = () => {
    setSelectedProduct(null);
    setSearchQuery("");
    setQuantity("1");
    setDropdownOpen(false);
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 50);
  };

  // Keyboard navigation inside search dropdown
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen && filteredProducts.length > 0 && e.key === "ArrowDown") {
      setDropdownOpen(true);
      return;
    }

    if (dropdownOpen && filteredProducts.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % filteredProducts.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev - 1 + filteredProducts.length) % filteredProducts.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (filteredProducts[highlightedIndex]) {
          handleSelectProduct(filteredProducts[highlightedIndex]);
        }
      } else if (e.key === "Escape") {
        setDropdownOpen(false);
      }
    } else if (e.key === "Enter" && selectedProduct) {
      e.preventDefault();
      handleAdd();
    }
  };

  return (
    <div className="bg-[#f4fbfd] border border-[#bce3f7] rounded-lg p-3 mb-3 shadow-xs">
      {/* 1. Header Labels Strip (Exact matching from video) */}
      <div className="grid grid-cols-12 gap-2 text-xs font-semibold text-[#1e3a5f] mb-1 items-end">
        <div className="col-span-12 md:col-span-4 flex items-center justify-between">
          <span>Medicine/MSU Name &amp; No</span>
          {onOpenScanner && (
            <button
              type="button"
              onClick={onOpenScanner}
              className="text-xs text-[#3484bf] hover:underline flex items-center gap-1 font-normal"
            >
              <Barcode className="w-3.5 h-3.5" /> Barcode Scan
            </button>
          )}
        </div>
        <div className="hidden md:block md:col-span-1">
          <span>Category</span>
        </div>
        <div className="hidden md:block md:col-span-1">
          <span>Stock</span>
        </div>
        <div className="hidden md:block md:col-span-1">
          <span>CP</span>
        </div>
        <div className="hidden md:block md:col-span-1">
          <span>MRP</span>
        </div>
        <div className="hidden md:block md:col-span-1">
          <span>Qty</span>
        </div>
        <div className="col-span-12 md:col-span-3 flex items-center justify-between">
          {/* Availability Radio Filter */}
          <div className="flex items-center gap-3 text-xs">
            <label className="flex items-center gap-1 cursor-pointer font-medium text-slate-700">
              <input
                type="radio"
                name="availability"
                checked={availabilityFilter === "all"}
                onChange={() => setAvailabilityFilter("all")}
                className="text-[#3484bf] focus:ring-[#3484bf] w-3.5 h-3.5"
              />
              <span>All</span>
            </label>
            <label className="flex items-center gap-1 cursor-pointer font-medium text-slate-700">
              <input
                type="radio"
                name="availability"
                checked={availabilityFilter === "available"}
                onChange={() => setAvailabilityFilter("available")}
                className="text-[#3484bf] focus:ring-[#3484bf] w-3.5 h-3.5"
              />
              <span>Available</span>
            </label>
          </div>
        </div>
      </div>

      {/* 2. Rapid Entry Inputs Strip */}
      <div className="grid grid-cols-12 gap-2 items-center">
        {/* Medicine Search Autocomplete */}
        <div className="col-span-12 md:col-span-4 relative">
          <div className="relative">
            <Input
              ref={searchInputRef}
              className="h-9 text-xs bg-white border-slate-300 pr-8 font-medium placeholder:text-slate-400"
              placeholder="Search by code, barcode, or brand name..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setDropdownOpen(true);
                setHighlightedIndex(0);
                if (selectedProduct) setSelectedProduct(null);
              }}
              onFocus={() => {
                if (searchQuery.trim().length > 0) setDropdownOpen(true);
              }}
              onKeyDown={handleSearchKeyDown}
            />
            <Search className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Autocomplete Dropdown */}
          {dropdownOpen && filteredProducts.length > 0 && (
            <div
              ref={dropdownRef}
              className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-md shadow-xl z-50 max-h-72 overflow-y-auto divide-y divide-slate-100"
            >
              {filteredProducts.map((p, idx) => (
                <div
                  key={p.id}
                  onClick={() => handleSelectProduct(p)}
                  className={cn(
                    "p-2 text-xs cursor-pointer flex items-center justify-between transition-colors",
                    idx === highlightedIndex ? "bg-blue-50 text-blue-900" : "hover:bg-slate-50"
                  )}
                >
                  <div className="flex-1 min-w-0 pr-2">
                    <div className="font-semibold text-slate-900 truncate">
                      {p.name}
                      {p.unit && <span className="ml-1 text-[11px] font-normal text-slate-500">({p.unit})</span>}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      Generic: {p.generic} | Batch: <span className="font-mono">{p.batchNo}</span> | Exp: {p.expiry}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-bold text-slate-800">৳{p.mrp.toFixed(2)}</div>
                    <div
                      className={cn(
                        "text-[11px] font-medium",
                        p.stock > 0 ? "text-emerald-600" : "text-red-500"
                      )}
                    >
                      Stock: {p.stock}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Category (Auto-populated) */}
        <div className="col-span-4 md:col-span-1">
          <Input
            readOnly
            className="h-9 text-xs bg-slate-100 border-slate-300 text-slate-700 font-medium"
            placeholder="Category"
            value={selectedProduct?.category || (selectedProduct ? "General" : "")}
          />
        </div>

        {/* Stock (Auto-populated) */}
        <div className="col-span-4 md:col-span-1">
          <Input
            readOnly
            className={cn(
              "h-9 text-xs bg-slate-100 border-slate-300 font-bold",
              selectedProduct
                ? selectedProduct.stock > 0
                  ? "text-emerald-700"
                  : "text-red-600"
                : "text-slate-500"
            )}
            placeholder="Stock"
            value={selectedProduct ? String(selectedProduct.stock) : ""}
          />
        </div>

        {/* CP - Cost Price (Auto-populated) */}
        <div className="col-span-4 md:col-span-1">
          <Input
            readOnly
            className="h-9 text-xs bg-slate-100 border-slate-300 text-slate-700 font-mono"
            placeholder="CP"
            value={selectedProduct ? selectedProduct.cp.toFixed(2) : ""}
          />
        </div>

        {/* MRP - Selling Price (Auto-populated) */}
        <div className="col-span-4 md:col-span-1">
          <Input
            readOnly
            className="h-9 text-xs bg-slate-100 border-slate-300 text-slate-900 font-bold font-mono"
            placeholder="MRP"
            value={selectedProduct ? selectedProduct.mrp.toFixed(2) : ""}
          />
        </div>

        {/* Qty Input */}
        <div className="col-span-4 md:col-span-1">
          <Input
            ref={qtyInputRef}
            type="number"
            min="1"
            className="h-9 text-xs bg-white border-slate-300 font-bold text-center"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAdd();
              }
            }}
          />
        </div>

        {/* Action Buttons: Add, Clear, List (Exact button colors matching video) */}
        <div className="col-span-12 md:col-span-3 flex items-center gap-1.5 justify-end">
          <Button
            type="button"
            onClick={handleAdd}
            style={{ backgroundColor: "#3d9a3f", backgroundImage: "none" }} className="h-9 px-4 text-xs font-bold !bg-[#3d9a3f] hover:!bg-[#348536] text-white shadow-xs transition-colors flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleClear}
            style={{ backgroundColor: "#e54d53", backgroundImage: "none" }} className="h-9 px-3 text-xs font-semibold !bg-[#e54d53] hover:!bg-[#cf3c42] text-white border-transparent shadow-xs transition-colors"
          >
            Clear
          </Button>
          <Button
            type="button"
            onClick={onOpenProductListModal}
            style={{ backgroundColor: "#0ba4a2", backgroundImage: "none" }} className="h-9 px-3 text-xs font-semibold !bg-[#0ba4a2] hover:!bg-[#098e8c] text-white shadow-xs transition-colors flex items-center gap-1"
          >
            <ListFilter className="w-3.5 h-3.5" />
            List
          </Button>
        </div>
      </div>
    </div>
  );
};

