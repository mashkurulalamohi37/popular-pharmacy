import { useState, useEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Search, Sparkles, Loader2, Check, ExternalLink, X } from "lucide-react";
import { apiClient } from "@/lib/api-client";

export interface MedexMedicineItem {
  id: string;
  medex_id: string;
  brand_name: string;
  generic_name: string;
  strength: string;
  dosage_form: string;
  manufacturer: string;
  unit_price: number;
  trade_price: number;
  pack_size?: string;
  item_code?: string;
}

interface MedexAutocompleteProps {
  onSelect: (item: MedexMedicineItem) => void;
  className?: string;
}

export function MedexAutocomplete({ onSelect, className = "" }: MedexAutocompleteProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MedexMedicineItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [selectedBrand, setSelectedBrand] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicked outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Debounced search
  useEffect(() => {
    if (!query || query.trim().length < 2) {
      setResults([]);
      setOpen(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiClient.get<any>(
          `/inventory/medex-catalog?search=${encodeURIComponent(query.trim())}&limit=8`
        );
        if (res?.data) {
          setResults(res.data);
          setOpen(true);
        }
      } catch (err) {
        console.error("MedEx autocomplete error:", err);
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query]);

  const handleSelect = (item: MedexMedicineItem) => {
    setSelectedBrand(item.brand_name);
    setQuery("");
    setOpen(false);
    onSelect(item);
  };

  return (
    <div ref={wrapperRef} className={`relative w-full ${className}`}>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center pointer-events-none text-slate-400">
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            ) : (
              <Sparkles className="h-4 w-4 text-blue-600" />
            )}
          </div>
          <Input
            type="text"
            placeholder="Search national medicine catalog (e.g. Napa, Seclo, Ace, Cef-3)..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedBrand(null);
            }}
            onFocus={() => {
              if (results.length > 0) setOpen(true);
            }}
            className="pl-9 pr-9 h-11 text-sm bg-blue-50/40 dark:bg-blue-950/20 border-blue-200 dark:border-blue-900 focus-visible:ring-blue-500 rounded-lg shadow-sm"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setOpen(false);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {selectedBrand && !query && (
        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-md px-2.5 py-1">
          <Check className="h-3.5 w-3.5 shrink-0" />
          <span>Form pre-populated with verified specifications for <strong>{selectedBrand}</strong>.</span>
        </div>
      )}

      {/* Dropdown Results */}
      {open && results.length > 0 && (
        <div className="absolute z-50 left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden max-h-80 overflow-y-auto">
          <div className="p-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>NATIONAL MEDICINE REPOSITORY</span>
            <span>Click to Auto-fill</span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {results.map((item) => (
              <button
                key={item.id || item.medex_id}
                type="button"
                onClick={() => handleSelect(item)}
                className="w-full text-left p-3 hover:bg-blue-50/60 dark:hover:bg-slate-800/80 transition-colors flex items-center justify-between group"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                      {item.brand_name}
                    </span>
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-slate-100 dark:bg-slate-800 border-none font-semibold">
                      {item.dosage_form || "Tab"}
                    </Badge>
                    {item.strength && (
                      <span className="text-xs text-slate-500 font-medium">({item.strength})</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    <span className="text-slate-700 dark:text-slate-300 font-medium">{item.generic_name}</span>
                    {item.manufacturer && <span> • {item.manufacturer}</span>}
                  </div>
                </div>

                <div className="text-right shrink-0 ml-3">
                  <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    ৳{Number(item.unit_price || 0).toFixed(2)}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Trade: ৳{Number(item.trade_price || 0).toFixed(2)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
