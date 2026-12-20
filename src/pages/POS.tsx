import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Search,
  Scan,
  Plus,
  Minus,
  Trash2,
  Banknote,
  Smartphone,
  FileText,
  User,
  ShoppingCart,
  Keyboard,
  Loader2,
  Pill,
  ClipboardList,
  Mic,
  MicOff,
  Stethoscope,
  Calculator,
  ChevronsUpDown,
} from "lucide-react";
import { BarcodeScanner } from "@/components/pos/BarcodeScanner";
import { type PaymentMethod, type PaymentCompleteMeta } from "@/components/pos/PaymentDialog";
import { ReceiptDialog, type ReceiptData } from "@/components/pos/ReceiptDialog";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { PrescriptionCapture } from "@/components/prescriptions/PrescriptionCapture";
import { OCRResultsPanel } from "@/components/prescriptions/OCRResultsPanel";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { useSales } from "@/hooks/useSales";
import { useCustomerSearch, type Customer } from "@/hooks/useCustomers";
import { usePrescriptionOCR, type ExtractedMedicine } from "@/hooks/usePrescriptionOCR";
import { useAuthContext } from "@/contexts/AuthContext";
import { EnterprisePosHeader } from "@/components/pos/EnterprisePosHeader";
import { RapidMedicineEntryStrip, type PosProduct } from "@/components/pos/RapidMedicineEntryStrip";
import { EnterpriseCartTable } from "@/components/pos/EnterpriseCartTable";
import { ProductListDialog } from "@/components/pos/ProductListDialog";
import { EnterprisePaymentPanel, type SplitPaymentRecord } from "@/components/pos/EnterprisePaymentPanel";
import { EnterpriseActionSummary, type EnterpriseDraft } from "@/components/pos/EnterpriseActionSummary";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

/** Softer POS form modals — quick customer & service line (rounded, layered shadow, primary-tint header). */
const POS_FORM_MODAL_CLASS = {
  content:
    "sm:max-w-md p-0 gap-0 rounded-[1.25rem] border-border/35 bg-card/96 backdrop-blur-md shadow-[0_20px_48px_-14px_rgba(15,23,42,0.16),0_8px_18px_-8px_rgba(15,23,42,0.09)] dark:shadow-[0_24px_56px_-14px_rgba(0,0,0,0.55)]",
  header:
    "space-y-0 border-0 bg-gradient-to-br from-primary/[0.14] via-card to-card px-6 pt-5 pb-4 dark:from-primary/18 dark:via-card dark:to-card",
  title: "text-lg font-semibold tracking-tight text-foreground",
  body: "space-y-3.5 px-6 py-1 pb-5 [&_input]:rounded-xl [&_input]:h-10 [&_input]:border-border/45 [&_input]:shadow-[inset_0_1px_2px_rgba(15,23,42,0.06)] dark:[&_input]:shadow-[inset_0_1px_2px_rgba(0,0,0,0.22)] [&_input]:transition-[border-color,box-shadow] [&_input]:focus-visible:border-primary/45 [&_input]:focus-visible:ring-2 [&_input]:focus-visible:ring-primary/20",
  footer:
    "gap-2 border-t border-border/30 bg-gradient-to-b from-muted/30 to-muted/10 px-6 py-4 sm:justify-end sm:gap-3",
} as const;

// TypeScript declarations for Speech Recognition API
interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}

interface SpeechRecognitionEvent {
  results: SpeechRecognitionResultList;
  resultIndex: number;
}

interface SpeechRecognitionResultList {
  length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionResult {
  length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
  isFinal: boolean;
}

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionErrorEvent {
  error: string;
  message: string;
}

declare var SpeechRecognition: {
  prototype: SpeechRecognition;
  new (): SpeechRecognition;
};

declare var webkitSpeechRecognition: {
  prototype: SpeechRecognition;
  new (): SpeechRecognition;
};

interface CartItem {
  id: string;
  name: string;
  batchNo: string;
  barcode: string;
  expiry: string; // Actual date in ISO format for server
  mrp: number;
  cp?: number;
  stock?: number;
  category?: string;
  generic?: string;
  quantity: number;
  discount: number;
  discountAmount?: number;
  medicineId?: string;
  batchId?: string;
  /** Linked Rx line when loaded from prescription mode (POS fulfillment after sale). */
  prescriptionItemId?: string;
  /** Override selling unit price (≥ 0). When unset, `mrp` is used. */
  unitPrice?: number;
  /** Service / fee line — no stock movement */
  isService?: boolean;
}

function lineUnitPrice(item: CartItem): number {
  if (item.unitPrice != null && item.unitPrice >= 0) return item.unitPrice;
  return Number(item.mrp || 0);
}

function lineNetBeforeCartDiscount(item: CartItem): number {
  const q = Number(item.quantity || 0);
  const disc = Math.min(100, Math.max(0, Number(item.discount || 0)));
  return roundMoney2(lineUnitPrice(item) * q * (1 - disc / 100));
}

function computeVatAmount(
  taxableBase: number,
  vat: { type: "percentage" | "fixed"; value: number } | null
): number {
  if (!vat || taxableBase <= 0) return 0;
  if (vat.type === "percentage") {
    const p = Math.min(100, Math.max(0, Number(vat.value) || 0));
    return Math.round(((taxableBase * p) / 100) * 100) / 100;
  }
  return Math.round(Math.max(0, Number(vat.value) || 0) * 100) / 100;
}

// Removed: SelectedMedicine interface - no longer needed as products add directly to cart

interface Product {
  id: string;
  name: string;
  generic: string;
  category?: string;
  barcode: string;
  batchNo: string;
  batchId: string;
  medicineId: string;
  expiry: string; // Formatted for display (e.g., "Jan 2026")
  expiryDate: string; // Actual date in ISO format
  mrp: number;
  cp: number;
  stock: number;
  unit?: string; // For dosage form
}

interface Customer {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  is_active?: boolean;
}

type POSMode = "direct" | "prescription";

const MOBILE_BANKING_METHODS: PaymentMethod[] = ["bkash", "nagad", "rocket", "other_mobile"];

const CHECKOUT_METHOD_OPTIONS: { value: PaymentMethod; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "bkash", label: "bKash" },
  { value: "nagad", label: "Nagad" },
  { value: "rocket", label: "Rocket" },
  { value: "other_mobile", label: "Other mobile" },
  { value: "insurance", label: "Insurance" },
];

function roundMoney2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseMoney2dp(raw: string): number {
  const t = raw.trim().replace(/,/g, "");
  if (t === "") return NaN;
  const n = parseFloat(t);
  if (!Number.isFinite(n) || n < 0) return NaN;
  return roundMoney2(n);
}

export default function POS() {
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<POSMode>("direct");
  const [searchQuery, setSearchQuery] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<{ id: string; name: string; phone: string } | null>(null);
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [customerPickerDraft, setCustomerPickerDraft] = useState("");
  const selectedCustomerRef = useRef<{
    id: string;
    name: string;
    phone: string;
  } | null>(null);
  const customerPickerDraftRef = useRef("");
  const [manualBarcodeInput, setManualBarcodeInput] = useState("");
  const [showManualInput, setShowManualInput] = useState(false);
  const [cartDiscount, setCartDiscount] = useState<{ type: "percentage" | "fixed"; value: number } | null>(null);
  const [cartVat, setCartVat] = useState<{ type: "percentage" | "fixed"; value: number } | null>(null);
  const [inlineDiscType, setInlineDiscType] = useState<"percentage" | "fixed">("percentage");
  const [inlineDiscValue, setInlineDiscValue] = useState("");
  const [inlineVatType, setInlineVatType] = useState<"percentage" | "fixed">("percentage");
  const [inlineVatValue, setInlineVatValue] = useState("");
  const [checkoutMethod, setCheckoutMethod] = useState<PaymentMethod>("cash");
  const [checkoutTender, setCheckoutTender] = useState("");
  const [checkoutAdvanceApply, setCheckoutAdvanceApply] = useState("0");
  const [excessOption, setExcessOption] = useState<"change" | "advance">("change");
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptData, setReceiptData] = useState<ReceiptData | null>(null);
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [quickCust, setQuickCust] = useState({ name: "", phone: "", email: "", address: "" });
  const [showServiceDialog, setShowServiceDialog] = useState(false);
  const [serviceForm, setServiceForm] = useState({ name: "", unitPrice: "", quantity: "1" });
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [prescriptionSearchQuery, setPrescriptionSearchQuery] = useState("");
  const [selectedPrescription, setSelectedPrescription] = useState<any>(null);
  const [availablePrescriptions, setAvailablePrescriptions] = useState<any[]>([]);
  const [isLoadingPrescriptions, setIsLoadingPrescriptions] = useState(false);
  // Removed: selectedMedicines and showMedicineSelectionTable - products now add directly to cart
  const [locationId, setLocationId] = useState<string>("");
  const [isListening, setIsListening] = useState(false);
  const [recognition, setRecognition] = useState<SpeechRecognition | null>(null);
  const [showPrescriptionScanner, setShowPrescriptionScanner] = useState(false);
  const [showPrescriptionUpload, setShowPrescriptionUpload] = useState(false);
  const [showOCRResults, setShowOCRResults] = useState(false);
  const { processImage, isProcessing: isOCRProcessing, result: ocrResult, reset: resetOCR } = usePrescriptionOCR();

  const { user, profile, role } = useAuthContext();
  const [patientType, setPatientType] = useState<string>("External");
  const [searchType, setSearchType] = useState<string>("Registration");
  const [patientSearchTerm, setPatientSearchTerm] = useState<string>("");
  const [doctorName, setDoctorName] = useState<string>("Others");
  const [locationsList, setLocationsList] = useState<Array<{ id: string; name: string; code?: string }>>([]);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [remarks, setRemarks] = useState<string>("");
  const [lastInvoiceNo, setLastInvoiceNo] = useState<string>("");
  const [showProductListModal, setShowProductListModal] = useState<boolean>(false);

  // Multi-tender split payments & drafts state (Phases 3 & 4)
  const [payments, setPayments] = useState<SplitPaymentRecord[]>([]);
  const [drafts, setDrafts] = useState<EnterpriseDraft[]>(() => {
    try {
      const saved = localStorage.getItem("pos_enterprise_drafts");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [selectedDraftId, setSelectedDraftId] = useState<string>("");

  const saveDraftsToStorage = (newDrafts: EnterpriseDraft[]) => {
    setDrafts(newDrafts);
    try {
      localStorage.setItem("pos_enterprise_drafts", JSON.stringify(newDrafts));
    } catch (e) {
      console.error("Failed to save drafts to storage", e);
    }
  };

  const handleAddPayment = (payment: SplitPaymentRecord) => {
    setPayments((prev) => [...prev, payment]);
  };

  const handleRemovePayment = (id: string) => {
    setPayments((prev) => prev.filter((p) => p.id !== id));
  };

  const handleClearAllPayments = () => {
    setPayments([]);
  };

  // Shift KPI counters query (Today Sales & Today Collections)
  const { data: dashboardData } = useQuery({
    queryKey: ["pharmacy-dashboard-stats-pos"],
    queryFn: () => apiClient.get<any>("/dashboard"),
    refetchInterval: 60_000,
  });
  const todaySalesTotal = Number(dashboardData?.today_sales_total || 0);
  const todayCollectionsTotal = Number(dashboardData?.today_sales_total || 0);

  // Query recent sales to prefill lastInvoiceNo if empty
  const { data: recentSalesList } = useQuery({
    queryKey: ["recent-sales-last-invoice"],
    queryFn: () => apiClient.getSales({ limit: 1 }),
    staleTime: 30_000,
  });
  useEffect(() => {
    if (recentSalesList && recentSalesList.length > 0 && !lastInvoiceNo) {
      const top = recentSalesList[0];
      setLastInvoiceNo(top.invoice_number || top.invoiceNumber || "");
    }
  }, [recentSalesList, lastInvoiceNo]);

  const { isScannerOpen, openScanner, closeScanner, handleScan } = useBarcodeScanner();
  const { createSale, isLoading: isSaving } = useSales();
  useEffect(() => {
    selectedCustomerRef.current = selectedCustomer;
  }, [selectedCustomer]);

  const effectiveCustomerSearchTerm = useMemo(() => {
    if (customerPickerOpen) return customerPickerDraft.trim();
    return (customerPhone || customerName).trim();
  }, [customerPickerOpen, customerPickerDraft, customerPhone, customerName]);

  const customerPickerUsesSearch = effectiveCustomerSearchTerm.length >= 2;
  const { data: matchedCustomers, isLoading: isSearchingCustomers } =
    useCustomerSearch(effectiveCustomerSearchTerm);
  const { data: customerPickerBrowseList, isLoading: customerPickerBrowseLoading } = useQuery({
    queryKey: ["customers", "picker-browse"],
    queryFn: () =>
      apiClient.get<Customer[]>(`/customers?active_only=true&limit=80`),
    enabled: customerPickerOpen && !customerPickerUsesSearch,
    staleTime: 60_000,
  });
  const customerPickerList = customerPickerUsesSearch ? matchedCustomers : customerPickerBrowseList;
  const customerPickerLoading = customerPickerUsesSearch ? isSearchingCustomers : customerPickerBrowseLoading;

  // Load default active location (fallback to any location)
  useEffect(() => {
    const loadLocation = async () => {
      try {
        const locations = await apiClient.get<any[]>("/inventory/locations?active_only=true");
        if (locations && locations.length > 0) {
          setLocationsList(locations);
          setLocationId(locations[0].id);
        } else {
          const allLocations = await apiClient.get<any[]>("/inventory/locations");
          if (allLocations && allLocations.length > 0) {
            setLocationsList(allLocations);
            setLocationId(allLocations[0].id);
          } else {
            toast.error("No store/location found. Please create a location first.");
          }
        }
      } catch (error) {
        console.error("Failed to load locations", error);
        toast.error("Failed to load store/location");
      }
    };
    loadLocation();
  }, []);

  // Initialize Speech Recognition
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRecognitionClass = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      
      if (SpeechRecognitionClass) {
        const recognitionInstance = new SpeechRecognitionClass() as SpeechRecognition;
        recognitionInstance.continuous = false;
        recognitionInstance.interimResults = false;
        recognitionInstance.lang = 'en-US';

        recognitionInstance.onresult = (event: SpeechRecognitionEvent) => {
          const transcript = event.results[0][0].transcript;
          if (mode === "direct") {
            setSearchQuery(transcript.trim());
            toast.success(`Searching for: ${transcript.trim()}`);
          }
          setIsListening(false);
        };

        recognitionInstance.onerror = (event: SpeechRecognitionErrorEvent) => {
          console.error('Speech recognition error:', event.error);
          setIsListening(false);
          if (event.error === 'no-speech') {
            toast.info('No speech detected. Please try again.');
          } else if (event.error === 'not-allowed') {
            toast.error('Microphone permission denied. Please click the lock icon in your browser address bar and allow microphone access, then refresh the page.', {
              duration: 8000,
            });
          } else if (event.error === 'aborted') {
            // Silently handle aborted errors (user stopped manually)
          } else {
            toast.error(`Voice recognition error: ${event.error}. Please try again.`);
          }
        };

        recognitionInstance.onend = () => {
          setIsListening(false);
        };

        setRecognition(recognitionInstance);
      }
    }

    return () => {
      // Cleanup will be handled by the component unmount
    };
  }, []); // Only initialize once

  // Update recognition handler when mode changes
  useEffect(() => {
    if (recognition) {
      recognition.onresult = (event: SpeechRecognitionEvent) => {
        const transcript = event.results[0][0].transcript.trim();
        if (mode === "direct") {
          // Set search query - this will trigger the dropdown to show
          setSearchQuery(transcript);
          toast.success(`Searching for: ${transcript}`);
          // Focus the search input to ensure dropdown is visible
          setTimeout(() => {
            const searchInput = (window as any).posSearchInputRef as HTMLInputElement;
            if (searchInput) {
              searchInput.focus();
              // Ensure the value is set in the DOM
              searchInput.value = transcript;
            }
          }, 50);
        }
        setIsListening(false);
      };
    }
  }, [mode, recognition]);

  // Handle voice search toggle
  const toggleVoiceSearch = useCallback(() => {
    if (!recognition) {
      toast.error('Voice recognition is not supported in your browser.');
      return;
    }

    if (isListening) {
      recognition.stop();
      setIsListening(false);
    } else {
      try {
        recognition.start();
        setIsListening(true);
        toast.info('Listening... Speak the medicine name');
      } catch (error) {
        console.error('Error starting recognition:', error);
        toast.error('Failed to start voice recognition. Please try again.');
        setIsListening(false);
      }
    }
  }, [recognition, isListening]);

  // Fetch inventory from database using EDI stock endpoints
  const fetchInventory = useCallback(async () => {
    setIsLoadingProducts(true);
    try {
      // Use the inventory/batches endpoint which uses edi_itemstock_dtl
      // Remove quantity_gt filter to see all batches, then filter in frontend
      const batches = await apiClient.get<any[]>("/inventory/batches");

      console.log("Fetched batches from API:", batches?.length || 0);
      if (batches && batches.length > 0) {
        console.log("Sample batch:", batches[0]);
      }
      
      const inventoryProducts: Product[] = (batches || [])
        .filter((batch: any) => {
          // Only include batches with positive stock
          if (!batch.quantity || Number(batch.quantity) <= 0) {
            return false;
          }
          
          // Filter expired batches (only if expiry_date exists)
          if (batch.expiry_date) {
            const expiryDate = new Date(batch.expiry_date);
            return expiryDate >= new Date();
          }
          // Include batches without expiry date (non-expirable items)
          return true;
        })
        .sort((a: any, b: any) => {
          // Sort by expiry date ascending (nulls last)
          if (!a.expiry_date && !b.expiry_date) return 0;
          if (!a.expiry_date) return 1;
          if (!b.expiry_date) return -1;
          return new Date(a.expiry_date).getTime() - new Date(b.expiry_date).getTime();
        })
        .map((batch: any) => ({
          id: batch.id,
          batchId: batch.id,
          medicineId: batch.medicine_id,
          name: batch.medicines?.name || "Unknown",
          generic: batch.medicines?.generic_name || "",
          barcode: batch.medicines?.barcode || "",
          batchNo: batch.batch_number,
          expiry: batch.expiry_date ? format(new Date(batch.expiry_date), "MMM yyyy") : "N/A", // Formatted for display
          expiryDate: batch.expiry_date || "", // Actual date for server
          mrp: Number(batch.mrp || 0),
          cp: Number(batch.trade_price || batch.cost_price || 0),
          stock: Number(batch.quantity || 0),
          category: batch.medicines?.category || "General",
          unit: batch.medicines?.unit || "Tab", // For dosage form
        }));

      console.log("Processed products:", inventoryProducts.length, inventoryProducts);
      setProducts(inventoryProducts);
    } catch (error) {
      console.error("Error fetching inventory:", error);
      toast.error("Failed to load inventory");
    } finally {
      setIsLoadingProducts(false);
    }
  }, []);

  // Initial fetch
  useEffect(() => {
    fetchInventory();
  }, [fetchInventory]);

  const fetchPrescriptions = useCallback(async (query: string) => {
    if (!query || query.length < 2) {
      setAvailablePrescriptions([]);
      return;
    }

    setIsLoadingPrescriptions(true);
    try {
      const list = (await apiClient.getPrescriptions({ search: query })) as Record<
        string,
        unknown
      >[];
      const open = list.filter((rx) =>
        ["pending", "partial"].includes(String(rx.status))
      );
      setAvailablePrescriptions(open.slice(0, 10));
    } catch (error) {
      console.error("Error fetching prescriptions:", error);
      toast.error("Failed to load prescriptions");
    } finally {
      setIsLoadingPrescriptions(false);
    }
  }, []);

  // Debounce prescription search
  useEffect(() => {
    if (mode === "prescription") {
      const timer = setTimeout(() => {
        fetchPrescriptions(prescriptionSearchQuery);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [prescriptionSearchQuery, mode, fetchPrescriptions]);

  const filteredProducts = useMemo(() => {
    if (!searchQuery) return [];
    const query = searchQuery.toLowerCase();
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(query) ||
        p.generic.toLowerCase().includes(query) ||
        p.barcode?.toLowerCase().includes(query) ||
        p.batchNo.toLowerCase().includes(query)
    );
  }, [searchQuery, products]);

  // Add product directly to cart when selected from dropdown
  const addToSelectionTable = (product: Product) => {
    if (product.stock === 0) {
      toast.error(`${product.name} is out of stock!`);
      return;
    }

    // Check if already in cart
    const existingCartItem = cart.find((item) => item.id === product.id);
    if (existingCartItem) {
      // Increment quantity if already in cart
      const newQuantity = existingCartItem.quantity + 1;
      if (newQuantity > product.stock) {
        toast.warning(`${product.name}: Cannot exceed available stock (${product.stock})`);
        return;
      }
      updateQuantity(existingCartItem.id, newQuantity);
      toast.success(`${product.name} quantity updated`);
      setSearchQuery("");
      return;
    }

    // Add new item to cart with quantity 1
    const newItem: CartItem = {
      id: product.id,
      name: product.name,
      generic: product.generic,
      category: product.category,
      barcode: product.barcode || "",
      batchNo: product.batchNo,
      expiry: product.expiryDate, // Use actual date for server
      mrp: product.mrp,
      cp: product.cp,
      stock: product.stock,
      quantity: 1,
      discount: 0,
      discountAmount: 0,
      medicineId: product.medicineId,
      batchId: product.batchId,
    };

    setCart([...cart, newItem]);
    toast.success(`${product.name} added to cart`);
    setSearchQuery("");
  };

  // Rapid medicine entry strip add handler (Phase 2)
  const handleRapidAddToCart = (product: PosProduct, quantity: number) => {
    const existing = cart.find((i) => i.id === product.id);
    if (existing) {
      const newQty = existing.quantity + quantity;
      if (newQty > product.stock) {
        toast.warning(`${product.name}: Total quantity (${newQty}) exceeds stock (${product.stock})`);
      }
      updateQuantity(existing.id, newQty);
      toast.success(`Updated ${product.name} quantity to ${newQty}`);
      return;
    }

    const newItem: CartItem = {
      id: product.id,
      name: product.name,
      generic: product.generic,
      category: product.category,
      barcode: product.barcode || "",
      batchNo: product.batchNo,
      expiry: product.expiryDate || product.expiry,
      mrp: product.mrp,
      cp: product.cp,
      stock: product.stock,
      quantity,
      discount: 0,
      discountAmount: 0,
      medicineId: product.medicineId,
      batchId: product.batchId,
    };

    setCart((prev) => [...prev, newItem]);
    toast.success(`Added ${product.name} (x${quantity})`);
  };

  // Line item discount percent handler
  const updateLineDiscountPercent = (id: string, percent: number) => {
    const p = Math.min(100, Math.max(0, percent));
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const unit = lineUnitPrice(item);
        const gross = unit * item.quantity;
        const amt = roundMoney2((gross * p) / 100);
        return { ...item, discount: p, discountAmount: amt };
      })
    );
  };

  // Line item discount flat amount handler
  const updateLineDiscountAmount = (id: string, amount: number) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const unit = lineUnitPrice(item);
        const gross = unit * item.quantity;
        const a = Math.min(gross, Math.max(0, amount));
        const p = gross > 0 ? roundMoney2((a / gross) * 100) : 0;
        return { ...item, discount: p, discountAmount: a };
      })
    );
  };

  // Cart row selection
  const toggleSelectItem = (id: string) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedItemIds.length === cart.length) {
      setSelectedItemIds([]);
    } else {
      setSelectedItemIds(cart.map((c) => c.id));
    }
  };

  // Cart row reordering
  const moveCartItemUp = (index: number) => {
    if (index <= 0) return;
    setCart((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(index - 1, 0, moved);
      return next;
    });
  };

  const moveCartItemDown = (index: number) => {
    if (index >= cart.length - 1) return;
    setCart((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(index + 1, 0, moved);
      return next;
    });
  };

  // Last Invoice Show & Print handlers
  const handleShowLastInvoice = async (invoiceNum?: string) => {
    const inv = (invoiceNum || lastInvoiceNo).trim();
    if (!inv) {
      toast.error("Please enter an invoice number to preview");
      return;
    }
    try {
      const sale = await apiClient.getSaleByInvoice(inv);
      if (sale) {
        const receipt: ReceiptData = {
          invoiceNumber: sale.invoice_number || inv,
          date: new Date(sale.created_at || Date.now()),
          customerName: sale.customer_name || sale.customer?.name,
          customerPhone: sale.customer_phone || sale.customer?.phone,
          items: (sale.items || []).map((it: any) => ({
            name: it.medicine_name || it.medicines?.name || "Medicine Item",
            quantity: it.quantity,
            unitPrice: Number(it.unit_price || it.mrp || 0),
            discount: Number(it.discount || 0),
            total: Number(it.total || it.quantity * (it.unit_price || it.mrp || 0)),
            batchNo: it.batch_number || it.batch?.batch_number || "—",
          })),
          subtotal: Number(sale.subtotal || sale.grand_total || 0),
          discountAmount: Number(sale.discount_amount || 0),
          taxableBeforeVat: Number(sale.taxable_amount || sale.subtotal || 0),
          taxAmount: Number(sale.tax_amount || 0),
          grandTotal: Number(sale.grand_total || 0),
          paymentMethod: (sale.payment_method || "cash") as PaymentMethod,
          amountReceived: Number(sale.amount_received || sale.grand_total || 0),
          changeAmount: Number(sale.change_amount || 0),
          dueAmount: Number(sale.amount_due || sale.due_amount || 0),
          paymentStatus: sale.payment_status || "paid",
        };
        setReceiptData(receipt);
        setReceiptOpen(true);
      } else {
        toast.error(`Invoice "${inv}" not found`);
      }
    } catch {
      toast.error(`Failed to load invoice: ${inv}`);
    }
  };

  const handlePrintLastInvoice = (invoiceNum?: string) => {
    void handleShowLastInvoice(invoiceNum);
  };

  // Drafts & Action Button Handlers (Phase 4)
  const handleSaveAsDraft = () => {
    if (cart.length === 0) {
      toast.error("Cart is empty. Nothing to save as draft.");
      return;
    }
    const now = new Date();
    const newDraft: EnterpriseDraft = {
      id: "draft_" + Date.now(),
      label: `Draft #${drafts.length + 1} - ${now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
      createdAt: `${now.toLocaleDateString()} ${now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
      customerName: customerName || selectedCustomer?.name || "Walk-in Patient",
      customerPhone: customerPhone || selectedCustomer?.phone || "",
      itemCount: cart.length,
      totalAmount: grandTotal,
      data: {
        cart,
        customerName,
        customerPhone,
        selectedCustomer,
        patientType,
        searchType,
        doctorName,
        remarks,
        cartDiscount,
        inlineDiscType,
        inlineDiscValue,
        cartVat,
        payments,
      },
    };

    const updated = [newDraft, ...drafts];
    saveDraftsToStorage(updated);
    toast.success(`Sale saved as draft: ${newDraft.label}`);
  };

  const handleSelectDraft = (draftId: string) => {
    const draft = drafts.find((d) => d.id === draftId);
    if (!draft) return;
    const d = draft.data;
    if (d.cart) setCart(d.cart);
    if (d.customerName !== undefined) setCustomerName(d.customerName);
    if (d.customerPhone !== undefined) setCustomerPhone(d.customerPhone);
    if (d.selectedCustomer !== undefined) setSelectedCustomer(d.selectedCustomer);
    if (d.patientType !== undefined) setPatientType(d.patientType);
    if (d.doctorName !== undefined) setDoctorName(d.doctorName);
    if (d.remarks !== undefined) setRemarks(d.remarks);
    if (d.cartDiscount !== undefined) setCartDiscount(d.cartDiscount);
    if (d.inlineDiscType) setInlineDiscType(d.inlineDiscType);
    if (d.inlineDiscValue !== undefined) setInlineDiscValue(d.inlineDiscValue);
    if (d.cartVat !== undefined) setCartVat(d.cartVat);
    if (d.payments) setPayments(d.payments);
    setSelectedDraftId(draftId);
    toast.success(`Loaded draft: ${draft.label}`);
  };

  const handleDeleteDraft = (draftId: string) => {
    const updated = drafts.filter((d) => d.id !== draftId);
    saveDraftsToStorage(updated);
    if (selectedDraftId === draftId) setSelectedDraftId("");
    toast.info("Draft removed");
  };

  const handleNewSale = () => {
    setCart([]);
    setPayments([]);
    setSelectedItemIds([]);
    setRemarks("");
    setSelectedDraftId("");
    setCustomerName("");
    setCustomerPhone("");
    setSelectedCustomer(null);
    selectedCustomerRef.current = null;
    applyCustomerPickerDraft("");
    setDoctorName("Self / In-house Doctor");
    setCartDiscount(null);
    setInlineDiscValue("");
    setCartVat(null);
    toast.info("POS cleared for new sale");
  };

  const handleResetSale = () => {
    setCart([]);
    setPayments([]);
    setSelectedItemIds([]);
    setRemarks("");
    setCartDiscount(null);
    setInlineDiscValue("");
    toast.info("Sale reset");
  };

  // Note: Selection table functions removed - products now add directly to cart

  // Legacy addToCart for backward compatibility (not used in direct mode anymore)
  const addToCart = (product: Product) => {
    addToSelectionTable(product);
  };

  // Load prescription items into cart
  const loadPrescriptionToCart = async (prescription: any) => {
    if (!prescription.items || prescription.items.length === 0) {
      toast.error("This prescription has no items");
      return;
    }

    setSelectedPrescription(prescription);
    setPrescriptionSearchQuery("");
    setAvailablePrescriptions([]);

    // Clear current cart
    setCart([]);

    // Load prescription items
    const itemsToAdd: CartItem[] = [];
    
    for (const item of prescription.items) {
      const pendingQty = item.pending_quantity || (item.prescribed_quantity - (item.delivered_quantity || 0));
      if (pendingQty <= 0) continue;

      const medName = String(item.medicine_name || "").toLowerCase();
      const matchingBatches = products.filter((p) => {
        if (p.stock <= 0) return false;
        if (item.medicine_id && p.medicineId === item.medicine_id) return true;
        return (
          p.name.toLowerCase().includes(medName) ||
          p.generic?.toLowerCase().includes(medName) ||
          medName.includes(p.name.toLowerCase())
        );
      });

      if (matchingBatches.length === 0) {
        toast.warning(`${item.medicine_name} is out of stock`);
        continue;
      }

      // Use first available batch (FIFO - earliest expiry)
      const selectedBatch = matchingBatches[0];
      const quantityToAdd = Math.min(pendingQty, selectedBatch.stock);

      itemsToAdd.push({
        id: selectedBatch.id,
        name: item.medicine_name,
        barcode: selectedBatch.barcode || "",
        batchNo: selectedBatch.batchNo,
        expiry: selectedBatch.expiryDate, // Use actual date for server
        mrp: selectedBatch.mrp,
        quantity: quantityToAdd,
        discount: 0,
        medicineId: item.medicine_id,
        batchId: selectedBatch.batchId,
        prescriptionItemId: item.id,
      });
    }

    if (itemsToAdd.length > 0) {
      setCart(itemsToAdd);
      setCustomerName(prescription.patient?.name || "");
      toast.success(`Loaded ${itemsToAdd.length} items from prescription`);
    } else {
      toast.error("No items available to add from this prescription");
    }
  };

  const lookupAndLoadPrescription = async (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) return;
    setIsLoadingPrescriptions(true);
    try {
      const rx = await apiClient.lookupPrescription(trimmed);
      await loadPrescriptionToCart(rx);
    } catch {
      toast.error(`Prescription not found: ${trimmed}`);
    } finally {
      setIsLoadingPrescriptions(false);
    }
  };

  useEffect(() => {
    const rxId = searchParams.get("rx");
    if (!rxId) return;
    setMode("prescription");
    void lookupAndLoadPrescription(rxId);
    // Only run when ?rx= changes (deep link from Prescriptions page)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Handle prescription QR/barcode scan (hospital ID, Rx number, or UUID)
  const handlePrescriptionScan = (scannedCode: string) => {
    setShowPrescriptionScanner(false);
    setPrescriptionSearchQuery(scannedCode);
    void lookupAndLoadPrescription(scannedCode);
  };

  // Handle prescription image capture for OCR
  const handlePrescriptionImageCapture = async (imageBase64: string) => {
    setShowPrescriptionUpload(false);
    const result = await processImage(imageBase64);
    if (result.success && result.medicines.length > 0) {
      // Automatically add extracted medicines to cart
      await handleOCRConfirm(result.medicines);
      
      // Set customer name if available from OCR result
      if (result.patientName) {
        setCustomerName(result.patientName);
      }
      
      toast.success(`OCR completed! Added ${result.medicines.length} medicine(s) to cart`);
    } else if (result.success && result.medicines.length === 0) {
      // Show panel if no medicines found so user can add manually
      setShowOCRResults(true);
    }
  };

  // Helper function to calculate string similarity for better medicine matching
  const calculateSimilarity = (str1: string, str2: string): number => {
    const s1 = str1.toLowerCase().trim();
    const s2 = str2.toLowerCase().trim();
    
    if (s1 === s2) return 1;
    if (s1.length === 0 || s2.length === 0) return 0;
    
    // Check for exact substring match
    if (s1.includes(s2) || s2.includes(s1)) {
      return 0.9;
    }
    
    // Check for word-level matching
    const words1 = s1.split(/\s+/);
    const words2 = s2.split(/\s+/);
    let matchedWords = 0;
    
    for (const word1 of words1) {
      for (const word2 of words2) {
        if (word1 === word2 || word1.includes(word2) || word2.includes(word1)) {
          matchedWords++;
          break;
        }
      }
    }
    
    const wordMatchScore = matchedWords / Math.max(words1.length, words2.length);
    if (wordMatchScore > 0.5) {
      return 0.7 + (wordMatchScore * 0.2);
    }
    
    return 0;
  };

  // Handle OCR confirmation - add medicines to cart (only if they exist in inventory)
  const handleOCRConfirm = async (medicines: ExtractedMedicine[]) => {
    setShowOCRResults(false);
    
    if (medicines.length === 0) {
      toast.error("No medicines selected");
      return;
    }

    const itemsToAdd: CartItem[] = [];
    const notFoundMedicines: string[] = [];
    const outOfStockMedicines: string[] = [];
    
    for (const medicine of medicines) {
      // Find best matching product in inventory
      let bestMatch: Product | null = null;
      let bestScore = 0;
      const medicineName = medicine.name.toLowerCase().trim();
      
      for (const product of products) {
        const productName = product.name.toLowerCase().trim();
        const genericName = product.generic?.toLowerCase().trim() || "";
        
        // Calculate similarity scores
        const nameScore = calculateSimilarity(medicineName, productName);
        const genericScore = genericName ? calculateSimilarity(medicineName, genericName) : 0;
        const maxScore = Math.max(nameScore, genericScore);

        if (maxScore > bestScore && maxScore >= 0.6) { // Minimum 60% match
          bestScore = maxScore;
          bestMatch = product;
        }
      }

      // Only add if medicine exists in inventory (matched)
      if (!bestMatch) {
        notFoundMedicines.push(medicine.name);
        continue;
      }

      // Check stock availability
      if (bestMatch.stock === 0) {
        outOfStockMedicines.push(medicine.name);
        continue;
      }

      const quantityToAdd = Math.min(medicine.quantity || 1, bestMatch.stock);

      // Check if already in cart
      const existingCartItem = cart.find((item) => item.id === bestMatch!.id);
      if (existingCartItem) {
        const newTotalQty = existingCartItem.quantity + quantityToAdd;
        if (newTotalQty > bestMatch.stock) {
          toast.warning(`${medicine.name}: Total quantity would exceed available stock (${bestMatch.stock})`);
          continue;
        }
        updateQuantity(existingCartItem.id, newTotalQty);
        continue;
      }

      itemsToAdd.push({
        id: bestMatch.id,
        name: bestMatch.name,
        barcode: bestMatch.barcode || "",
        batchNo: bestMatch.batchNo,
        expiry: bestMatch.expiryDate,
        mrp: bestMatch.mrp,
        quantity: quantityToAdd,
        discount: 0,
        medicineId: bestMatch.medicineId,
        batchId: bestMatch.batchId,
      });
    }

    // Show warnings for medicines not found
    if (notFoundMedicines.length > 0) {
      toast.warning(`${notFoundMedicines.length} medicine(s) not found in inventory: ${notFoundMedicines.join(", ")}`);
    }

    // Show warnings for out of stock medicines
    if (outOfStockMedicines.length > 0) {
      toast.warning(`${outOfStockMedicines.length} medicine(s) out of stock: ${outOfStockMedicines.join(", ")}`);
    }

    // Add matched medicines to cart
    if (itemsToAdd.length > 0) {
      setCart([...cart, ...itemsToAdd]);
      toast.success(`Added ${itemsToAdd.length} medicine(s) from prescription to cart`);
      
      // Set customer name if available from OCR
      if (ocrResult?.patientName) {
        setCustomerName(ocrResult.patientName);
      }
    } else if (notFoundMedicines.length === 0 && outOfStockMedicines.length === 0) {
      toast.error("No medicines could be added to cart");
    }

    resetOCR();
  };

  // Handle OCR cancel
  const handleOCRCancel = () => {
    setShowOCRResults(false);
    resetOCR();
  };

  const applyCustomerPickerDraft = useCallback((v: string) => {
    customerPickerDraftRef.current = v;
    setCustomerPickerDraft(v);
  }, []);

  const commitCustomerDraftToFields = useCallback((draft: string) => {
    const t = draft.trim();
    if (!t) return;
    const digits = t.replace(/\D/g, "");
    const looksLikePhone =
      digits.length >= 10 || (digits.length >= 7 && /^[\d\s\-+()]+$/.test(t));
    if (looksLikePhone) {
      setCustomerPhone(t);
      setCustomerName("");
    } else {
      setCustomerName(t);
      setCustomerPhone("");
    }
  }, []);

  const handleSelectCustomer = (customer: { id: string; name: string; phone: string }) => {
    selectedCustomerRef.current = customer;
    setSelectedCustomer(customer);
    setCustomerName(customer.name || "");
    setCustomerPhone(customer.phone || "");
    applyCustomerPickerDraft("");
    setCustomerPickerOpen(false);
  };

  const clearSelectedCustomer = () => {
    selectedCustomerRef.current = null;
    setSelectedCustomer(null);
    setCustomerName("");
    setCustomerPhone("");
    applyCustomerPickerDraft("");
    setCustomerPickerOpen(false);
  };

  // Handle mode change
  const handleModeChange = (newMode: POSMode) => {
    setMode(newMode);
    setCart([]);
    setSearchQuery("");
    setPrescriptionSearchQuery("");
    setSelectedPrescription(null);
    setAvailablePrescriptions([]);
    setCustomerName("");
    setCustomerPhone("");
    setSelectedCustomer(null);
    selectedCustomerRef.current = null;
    applyCustomerPickerDraft("");
    // Removed: setSelectedMedicines - no longer needed
    // Removed: setShowMedicineSelectionTable - no longer needed
    setShowPrescriptionUpload(false);
    setShowOCRResults(false);
    resetOCR();
    setCartVat(null);
  };

  const handleBarcodeScan = useCallback((barcode: string) => {
    // Find product in database inventory by barcode
    const matchedProduct = products.find(
      (p) => p.barcode?.toLowerCase() === barcode.toLowerCase()
    );
    
    if (matchedProduct) {
      if (mode === "direct") {
        addToSelectionTable(matchedProduct);
        toast.success(`Added ${matchedProduct.name} to selection`);
      } else {
        // In prescription mode, add directly to cart (shouldn't happen, but fallback)
        addToCart(matchedProduct);
        toast.success(`Added ${matchedProduct.name}`);
      }
    } else {
      toast.error(`Product not found for barcode: ${barcode}`);
    }
  }, [products, mode]);

  const handleManualBarcodeSubmit = () => {
    if (manualBarcodeInput.trim()) {
      handleBarcodeScan(manualBarcodeInput.trim());
      setManualBarcodeInput("");
      setShowManualInput(false);
    }
  };

  const maxQtyForCartLine = (item: CartItem): number => {
    if (item.isService) return 999999;
    const p = products.find((x) => x.id === item.id);
    return p ? Math.max(0, Math.floor(Number(p.stock) || 0)) : 0;
  };

  const updateQuantity = (id: string, quantity: number) => {
    if (quantity < 1) {
      removeFromCart(id);
      return;
    }
    const item = cart.find((i) => i.id === id);
    if (!item) return;
    const maxQ = maxQtyForCartLine(item);
    if (!item.isService && quantity > maxQ) {
      toast.warning(`${item.name}: cannot exceed available stock (${maxQ})`);
      quantity = maxQ;
    }
    if (quantity < 1) {
      removeFromCart(id);
      return;
    }
    setCart(cart.map((line) => (line.id === id ? { ...line, quantity } : line)));
  };

  const updateLineUnitPrice = (id: string, raw: string) => {
    const n = parseFloat(raw);
    if (raw.trim() === "" || !Number.isFinite(n)) {
      setCart(cart.map((line) => (line.id === id ? { ...line, unitPrice: undefined } : line)));
      return;
    }
    const clamped = Math.max(0, Math.round(n * 100) / 100);
    setCart(cart.map((line) => (line.id === id ? { ...line, unitPrice: clamped } : line)));
  };

  const removeFromCart = (id: string) => {
    setCart(cart.filter((item) => item.id !== id));
  };

  const handleApplyDiscount = (type: "percentage" | "fixed", value: number) => {
    setCartDiscount({ type, value });
    toast.success(`Discount applied: ${type === "percentage" ? `${value}%` : `৳${value}`}`);
  };

  const subtotal = useMemo(
    () =>
      cart.reduce(
        (sum, item) => sum + lineUnitPrice(item) * Number(item.quantity || 0),
        0
      ),
    [cart]
  );
  const itemDiscount = useMemo(
    () =>
      cart.reduce(
        (sum, item) =>
          sum +
          (lineUnitPrice(item) *
            Number(item.quantity || 0) *
            Number(item.discount || 0)) /
            100,
        0
      ),
    [cart]
  );

  const cartDiscountAmount = useMemo(() => {
    if (!cartDiscount) return 0;
    const base = Math.max(0, subtotal - itemDiscount);
    if (cartDiscount.type === "percentage") {
      return Math.round(((base * Number(cartDiscount.value || 0)) / 100) * 100) / 100;
    }
    return Math.min(Math.round(Number(cartDiscount.value || 0) * 100) / 100, base);
  }, [cartDiscount, subtotal, itemDiscount]);

  const totalDiscount = itemDiscount + cartDiscountAmount;
  const taxableBeforeVat = Math.max(0, subtotal - totalDiscount);
  const vatAmount = useMemo(
    () => computeVatAmount(taxableBeforeVat, cartVat),
    [taxableBeforeVat, cartVat]
  );
  const grandTotal = Math.max(0, taxableBeforeVat + vatAmount);

  const totalReceivedPayments = useMemo(() => {
    return payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  }, [payments]);

  const calculatedDueAmount = useMemo(() => {
    if (payments.length > 0) {
      return Math.max(0, roundMoney2(grandTotal - totalReceivedPayments));
    }
    return cart.length > 0 ? grandTotal : 0;
  }, [payments.length, grandTotal, totalReceivedPayments, cart.length]);

  const applyInlineDiscount = () => {
    const v = parseFloat(inlineDiscValue);
    if (Number.isNaN(v) || v <= 0) {
      toast.error("Enter a valid discount");
      return;
    }
    const base = Math.max(0, subtotal - itemDiscount);
    if (inlineDiscType === "percentage" && v > 100) {
      toast.error("Percentage cannot exceed 100");
      return;
    }
    if (inlineDiscType === "fixed" && v > base) {
      toast.error("Discount cannot exceed subtotal");
      return;
    }
    handleApplyDiscount(inlineDiscType, v);
  };

  const applyInlineVat = () => {
    const v = parseFloat(inlineVatValue);
    if (Number.isNaN(v) || v < 0) {
      toast.error("Enter a valid tax value");
      return;
    }
    if (inlineVatType === "percentage" && v > 100) {
      toast.error("Percentage cannot exceed 100");
      return;
    }
    setCartVat({ type: inlineVatType, value: v });
    toast.success(inlineVatType === "percentage" ? `VAT ${v}%` : `VAT ৳${v}`);
  };

  const { data: advanceBalPayload } = useQuery({
    queryKey: ["customerAdvanceBalance", selectedCustomer?.id],
    queryFn: () => apiClient.getCustomerAdvanceBalance(selectedCustomer!.id),
    enabled: Boolean(selectedCustomer?.id),
  });
  const customerAdvanceBalanceForPos =
    selectedCustomer?.id && advanceBalPayload?.advance_balance != null
      ? Number(advanceBalPayload.advance_balance)
      : null;

  const maxAdvanceApplicable = useMemo(() => {
    const bal = customerAdvanceBalanceForPos != null ? Math.max(0, customerAdvanceBalanceForPos) : 0;
    return roundMoney2(Math.min(bal, Math.max(0, grandTotal)));
  }, [customerAdvanceBalanceForPos, grandTotal]);

  useEffect(() => {
    if (maxAdvanceApplicable > 0) {
      setCheckoutAdvanceApply(String(maxAdvanceApplicable.toFixed(2)));
    } else {
      setCheckoutAdvanceApply("0");
    }
  }, [maxAdvanceApplicable]);

  const advanceAppliedPreview = useMemo(() => {
    const n = parseMoney2dp(checkoutAdvanceApply);
    if (!Number.isFinite(n) || n < 0) return 0;
    return roundMoney2(Math.min(n, maxAdvanceApplicable));
  }, [checkoutAdvanceApply, maxAdvanceApplicable]);

  const balanceAfterAdvance = roundMoney2(Math.max(0, grandTotal - advanceAppliedPreview));

  useEffect(() => {
    const needsTender =
      checkoutMethod === "cash" ||
      checkoutMethod === "bank_transfer" ||
      MOBILE_BANKING_METHODS.includes(checkoutMethod);
    if (!needsTender) return;
    setCheckoutTender(balanceAfterAdvance.toFixed(2));
  }, [balanceAfterAdvance, checkoutMethod]);

  const isMobileBanking = MOBILE_BANKING_METHODS.includes(checkoutMethod);
  const isBankTransfer = checkoutMethod === "bank_transfer";

  const tenderReceived = useMemo(() => {
    if (checkoutMethod === "cash" || checkoutMethod === "bank_transfer") {
      if (checkoutTender.trim() === "") return balanceAfterAdvance;
      const n = parseMoney2dp(checkoutTender);
      return Number.isFinite(n) ? roundMoney2(n) : balanceAfterAdvance;
    }
    if (isMobileBanking) {
      if (checkoutTender.trim() === "") return 0;
      const n = parseMoney2dp(checkoutTender);
      return Number.isFinite(n) ? roundMoney2(n) : 0;
    }
    if (checkoutMethod === "card" || checkoutMethod === "insurance") {
      return balanceAfterAdvance;
    }
    return 0;
  }, [checkoutMethod, checkoutTender, balanceAfterAdvance, isMobileBanking]);

  const duePreview = useMemo(() => {
    if (checkoutMethod === "cash" || isMobileBanking || isBankTransfer) {
      return roundMoney2(Math.max(0, balanceAfterAdvance - tenderReceived));
    }
    return 0;
  }, [checkoutMethod, isMobileBanking, isBankTransfer, balanceAfterAdvance, tenderReceived]);

  const changePreview = useMemo(() => {
    if (checkoutMethod === "cash" || isMobileBanking || isBankTransfer) {
      return roundMoney2(Math.max(0, tenderReceived - balanceAfterAdvance));
    }
    return 0;
  }, [checkoutMethod, isMobileBanking, isBankTransfer, balanceAfterAdvance, tenderReceived]);

  const showExcessChoice =
    Boolean(selectedCustomer?.id) &&
    changePreview > 0 &&
    (checkoutMethod === "cash" || isMobileBanking || isBankTransfer);

  useEffect(() => {
    if (cartDiscount) {
      setInlineDiscType(cartDiscount.type);
      setInlineDiscValue(String(cartDiscount.value));
    } else {
      setInlineDiscValue("");
    }
  }, [cartDiscount]);

  useEffect(() => {
    if (cartVat) {
      setInlineVatType(cartVat.type);
      setInlineVatValue(String(cartVat.value));
    } else {
      setInlineVatValue("");
    }
  }, [cartVat]);

  const { data: customerDuePos } = useQuery({
    queryKey: ["customer-outstanding-pos", selectedCustomer?.id],
    queryFn: () => apiClient.getCustomerOutstandingSalesDue(selectedCustomer!.id),
    enabled: Boolean(selectedCustomer?.id),
  });
  const customerNetDueHint =
    selectedCustomer?.id && customerDuePos?.total_due != null
      ? Number(customerDuePos.total_due)
      : null;

  const saveQuickCustomer = async () => {
    if (!quickCust.name.trim() || !quickCust.phone.trim()) {
      toast.error("Name and phone are required");
      return;
    }
    setSavingCustomer(true);
    try {
      const c = await apiClient.post<{
        id: string;
        name: string;
        phone: string;
      }>("/customers", {
        name: quickCust.name.trim(),
        phone: quickCust.phone.trim(),
        email: quickCust.email.trim() || undefined,
        address: quickCust.address.trim() || undefined,
      });
      handleSelectCustomer({ id: c.id, name: c.name, phone: c.phone || "" });
      setShowQuickCustomer(false);
      setQuickCust({ name: "", phone: "", email: "", address: "" });
      toast.success("Customer created");
    } catch {
      toast.error("Could not create customer");
    } finally {
      setSavingCustomer(false);
    }
  };

  const addServiceLine = () => {
    const name = serviceForm.name.trim();
    const up = parseFloat(serviceForm.unitPrice);
    const q = parseInt(serviceForm.quantity, 10) || 1;
    if (!name || !Number.isFinite(up) || up < 0) {
      toast.error("Enter service name and unit price");
      return;
    }
    const id = `svc-${crypto.randomUUID()}`;
    setCart([
      ...cart,
      {
        id,
        name,
        batchNo: "—",
        barcode: "",
        expiry: new Date().toISOString().slice(0, 10),
        mrp: up,
        unitPrice: up,
        quantity: Math.max(1, q),
        discount: 0,
        isService: true,
      },
    ]);
    setServiceForm({ name: "", unitPrice: "", quantity: "1" });
    setShowServiceDialog(false);
    toast.success("Service line added");
  };

  const handlePaymentComplete = async (
    method: PaymentMethod,
    amountReceived?: number,
    dueAmount?: number,
    meta?: PaymentCompleteMeta
  ) => {
    if (!locationId) {
      toast.error("No store/location selected. Please add a location.");
      return;
    }

    const resolvedCustomerPhone = customerPhone || selectedCustomer?.phone || "";
    if (!resolvedCustomerPhone.trim()) {
      toast.error("Please enter customer mobile number. Sale cannot be completed without customer information.");
      return;
    }

    const resolvedCustomerName = customerName || selectedCustomer?.name || "";

    const advanceApplied = Math.max(
      0,
      Math.min(Number(meta?.advanceApplied ?? 0) || 0, grandTotal)
    );
    const balanceAfterAdvance = Math.max(0, grandTotal - advanceApplied);

    const received =
      typeof amountReceived === "number" && Number.isFinite(amountReceived)
        ? amountReceived
        : balanceAfterAdvance;
    const changeAmount =
      method === "cash" && received > balanceAfterAdvance
        ? Math.max(0, received - balanceAfterAdvance)
        : ["bkash", "nagad", "rocket", "other_mobile", "bank_transfer"].includes(method) &&
            received > balanceAfterAdvance
          ? Math.max(0, received - balanceAfterAdvance)
          : 0;
    const finalDueAmount =
      typeof dueAmount === "number" && Number.isFinite(dueAmount)
        ? Math.max(0, dueAmount)
        : Math.max(0, balanceAfterAdvance - received);

    const excessPaymentOption = meta?.excessPaymentOption ?? "change";

    const result = await createSale({
      customerId: selectedCustomer?.id,
      customerName: resolvedCustomerName || undefined,
      customerPhone: resolvedCustomerPhone || undefined,
      locationId: locationId || undefined,
      items: cart,
      subtotal,
      discountType: cartDiscount?.type,
      discountValue: cartDiscount?.value,
      discountAmount: totalDiscount,
      taxType: cartVat ? cartVat.type : undefined,
      taxValue: cartVat ? cartVat.value : undefined,
      taxAmount: vatAmount,
      grandTotal,
      paymentMethod: method,
      amountReceived: received,
      changeAmount,
      amountDue: finalDueAmount,
      advanceAmount: advanceApplied > 0 ? advanceApplied : undefined,
      excessPaymentOption,
    });

    if (result) {
      const receiptChange =
        result.changeAmount != null && Number.isFinite(Number(result.changeAmount))
          ? Number(result.changeAmount)
          : changeAmount;
      const dueOut =
        result.amountDue !== undefined && result.amountDue !== null
          ? Number(result.amountDue)
          : finalDueAmount;

      const receipt: ReceiptData = {
        invoiceNumber: result.invoiceNumber,
        date: new Date(),
        customerName: resolvedCustomerName || undefined,
        customerPhone: resolvedCustomerPhone || undefined,
        items: cart.map((item) => ({
          name: item.name,
          quantity: item.quantity,
          unitPrice: lineUnitPrice(item),
          discount: Number(item.discount || 0),
          total: lineNetBeforeCartDiscount(item),
          batchNo: item.batchNo,
        })),
        subtotal,
        discountAmount: totalDiscount,
        taxableBeforeVat,
        taxAmount: vatAmount,
        grandTotal,
        paymentMethod: method,
        amountReceived: received,
        changeAmount: receiptChange,
        dueAmount: dueOut,
        customerId: result.customerId ?? selectedCustomer?.id ?? null,
        customerTotalDue: result.customerTotalDue ?? null,
        advanceApplied: result.advanceApplied ?? (advanceApplied > 0 ? advanceApplied : undefined),
        advanceSaved: result.advanceSaved,
        remainingCustomerAdvance: result.remainingCustomerAdvance ?? null,
        paymentStatus: result.paymentStatus,
      };
      setReceiptData(receipt);
      setReceiptOpen(true);

      if (selectedPrescription?.id) {
        const fulfillLines = cart
          .filter((item) => item.prescriptionItemId && item.batchId && !item.isService)
          .map((item) => ({
            prescription_item_id: item.prescriptionItemId!,
            batch_id: item.batchId!,
            quantity: item.quantity,
          }));
        if (fulfillLines.length > 0) {
          try {
            await apiClient.dispensePrescription(String(selectedPrescription.id), {
              lines: fulfillLines,
              skip_stock: true,
            });
            toast.success("Prescription marked dispensed (stock already issued by sale)");
          } catch (e) {
            toast.error(
              e instanceof Error
                ? `Sale OK — Rx update failed: ${e.message}`
                : "Sale OK — prescription fulfillment failed"
            );
          }
        }
        setSelectedPrescription(null);
      }

      setCheckoutMethod("cash");
      setExcessOption("change");

      setCart([]);
      setCustomerName("");
      setCustomerPhone("");
      setSelectedCustomer(null);
      selectedCustomerRef.current = null;
      applyCustomerPickerDraft("");
      setLocationId((prev) => prev);
      setCartDiscount(null);
      setCartVat(null);

      fetchInventory();
    }
  };

  const canCompleteCheckout =
    checkoutMethod === "cash" || checkoutMethod === "bank_transfer"
      ? Number.isFinite(tenderReceived) && tenderReceived >= 0
      : isMobileBanking
        ? Number.isFinite(tenderReceived) && tenderReceived >= 0
        : checkoutMethod === "card" || checkoutMethod === "insurance";

  const submitPosCheckout = async () => {
    if (!locationId) {
      toast.error("No store/location selected.");
      return;
    }
    const resolvedCustomerPhone = customerPhone || selectedCustomer?.phone || "";
    if (!resolvedCustomerPhone.trim()) {
      toast.error("Please enter customer mobile number before checkout");
      return;
    }
    if (cart.length === 0) {
      toast.error("Cart is empty");
      return;
    }

    const advanceApplied = advanceAppliedPreview;
    const afterAdv = roundMoney2(Math.max(0, grandTotal - advanceApplied));

    let methodToUse: PaymentMethod = checkoutMethod || "cash";
    let received = afterAdv;
    let due = 0;

    if (payments.length > 0) {
      const firstPay = payments[0];
      if (firstPay.method === "card") methodToUse = "card";
      else if (firstPay.method === "cheque") methodToUse = "bank_transfer";
      else if (firstPay.method === "mobile") {
        const pType = (firstPay.cardType || "").toLowerCase();
        if (pType.includes("bkash")) methodToUse = "bkash";
        else if (pType.includes("nagad")) methodToUse = "nagad";
        else if (pType.includes("rocket")) methodToUse = "rocket";
        else methodToUse = "other_mobile";
      } else {
        methodToUse = "cash";
      }
      received = totalReceivedPayments;
      due = Math.max(0, roundMoney2(afterAdv - totalReceivedPayments));
    } else {
      methodToUse = "cash";
      received = afterAdv;
      due = 0;
    }

    const excessOpt = showExcessChoice && received > afterAdv ? excessOption : "change";

    await handlePaymentComplete(methodToUse, received, due, {
      advanceApplied,
      excessPaymentOption: excessOpt,
    });

    setPayments([]);
    if (selectedDraftId) {
      handleDeleteDraft(selectedDraftId);
    }
  };

  const needsTenderInput =
    checkoutMethod === "cash" || isMobileBanking || isBankTransfer;

  const quickAmountPresets = useMemo(() => {
    const b = balanceAfterAdvance;
    if (b <= 0) return [];
    const whole = (n: number) => Math.max(0, Math.round(n));
    const raw = [
      whole(b),
      whole(b / 2),
      whole(b / 4),
      Math.ceil(b / 10) * 10,
      Math.ceil(b / 50) * 50,
      Math.ceil(b / 100) * 100,
    ];
    return raw.filter((v, i, arr) => arr.indexOf(v) === i && v > 0).slice(0, 6);
  }, [balanceAfterAdvance]);

  // Global POS Keyboard Shortcuts (ERP Workflow)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // F10 or Ctrl+Enter: Save / Complete Sale
      if (e.key === "F10" || ((e.ctrlKey || e.metaKey) && e.key === "Enter")) {
        e.preventDefault();
        submitPosCheckout();
        return;
      }

      // F9: New Sale
      if (e.key === "F9") {
        e.preventDefault();
        handleNewSale();
        return;
      }

      // F8: Save as Draft
      if (e.key === "F8") {
        e.preventDefault();
        handleSaveAsDraft();
        return;
      }

      // Alt+S: Save
      if (e.altKey && (e.key === "s" || e.key === "S")) {
        e.preventDefault();
        submitPosCheckout();
        return;
      }

      // Alt+N: New Sale
      if (e.altKey && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        handleNewSale();
        return;
      }

      // Alt+D: Save as Draft
      if (e.altKey && (e.key === "d" || e.key === "D")) {
        e.preventDefault();
        handleSaveAsDraft();
        return;
      }

      // Alt+R: Reset current sale
      if (e.altKey && (e.key === "r" || e.key === "R")) {
        e.preventDefault();
        handleResetSale();
        return;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [submitPosCheckout, handleNewSale, handleSaveAsDraft, handleResetSale]);

  return (
    <div className="min-h-screen bg-[#f4f6f9] p-2.5 text-slate-800 font-sans">
      {/* 1. Enterprise Top Header (Phase 1) */}
      <EnterprisePosHeader
        currentUserRole={role || "ICT Manager"}
        currentUserName={profile?.full_name || user?.email}
        patientType={patientType}
        onPatientTypeChange={setPatientType}
        searchType={searchType}
        onSearchTypeChange={setSearchType}
        patientSearchTerm={patientSearchTerm}
        onPatientSearchTermChange={setPatientSearchTerm}
        onOpenPatientPicker={() => setCustomerPickerOpen(true)}
        selectedCustomer={
          selectedCustomer
            ? {
                id: selectedCustomer.id,
                name: selectedCustomer.name,
                phone: selectedCustomer.phone,
                address: (selectedCustomer as any).address,
                age: (selectedCustomer as any).age,
                gender: (selectedCustomer as any).gender,
              }
            : null
        }
        onClearCustomer={clearSelectedCustomer}
        customerOutstandingDue={customerNetDueHint}
        customerAdvanceBalance={customerAdvanceBalanceForPos}
        locations={locationsList}
        selectedLocationId={locationId}
        onLocationChange={setLocationId}
        doctorName={doctorName}
        onDoctorNameChange={setDoctorName}
        todaySalesTotal={todaySalesTotal}
        todayCollectionsTotal={todayCollectionsTotal}
        lastInvoiceNo={lastInvoiceNo}
        onLastInvoiceNoChange={setLastInvoiceNo}
        onShowLastInvoice={handleShowLastInvoice}
        onPrintLastInvoice={handlePrintLastInvoice}
        onOpenQuickCustomerModal={() => setShowQuickCustomer(true)}
      />

      {/* 2. Rapid Medicine Entry Strip (Phase 2) */}
      <RapidMedicineEntryStrip
        products={products.map((p) => ({
          ...p,
          cp: p.cp || 0,
          category: p.category || "General",
        }))}
        isLoadingProducts={isLoadingProducts}
        onAddToCart={handleRapidAddToCart}
        onOpenProductListModal={() => setShowProductListModal(true)}
        onOpenScanner={openScanner}
      />

      {/* Mode Switcher & Tools */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50/90 p-2 rounded-lg border border-slate-200">
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={mode === "direct" ? "default" : "outline"}
            onClick={() => handleModeChange("direct")}
            className={cn(
              "h-7 px-3 text-xs font-semibold gap-1.5",
              mode === "direct" && "bg-[#3484bf] hover:bg-[#276e9f] text-white"
            )}
          >
            <Pill className="h-3.5 w-3.5" />
            Direct Medicine Dispense
          </Button>
          <Button
            size="sm"
            variant={mode === "prescription" ? "default" : "outline"}
            onClick={() => handleModeChange("prescription")}
            className={cn(
              "h-7 px-3 text-xs font-semibold gap-1.5",
              mode === "prescription" && "bg-[#3484bf] hover:bg-[#276e9f] text-white"
            )}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            Prescription Dispense
          </Button>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2.5 text-xs gap-1"
            onClick={openScanner}
            title="Scan Barcode"
          >
            <Scan className="h-3.5 w-3.5 text-primary" />
            Scan
          </Button>
          <Button
            variant="outline"
            size="sm"
            className={cn(
              "h-7 px-2.5 text-xs gap-1",
              isListening && "bg-red-50 text-red-600 border-red-300 animate-pulse"
            )}
            onClick={toggleVoiceSearch}
            title="Voice Search"
            disabled={!recognition}
          >
            {isListening ? (
              <MicOff className="h-3.5 w-3.5 text-red-500" />
            ) : (
              <Mic className="h-3.5 w-3.5" />
            )}
            Voice
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2.5 text-xs gap-1"
            onClick={() => setShowManualInput(!showManualInput)}
            title="Manual Barcode Entry"
          >
            <Keyboard className="h-3.5 w-3.5" />
            Manual
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2.5 text-xs gap-1"
            onClick={() => setShowServiceDialog(true)}
          >
            <Stethoscope className="h-3.5 w-3.5" />
            Service/Fee
          </Button>
        </div>
      </div>

      {/* Manual Barcode Input Bar */}
      {showManualInput && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 mb-3 flex gap-2 animate-in fade-in-50">
          <Input
            placeholder="Type barcode and press Enter..."
            value={manualBarcodeInput}
            onChange={(e) => setManualBarcodeInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleManualBarcodeSubmit()}
            className="h-8 text-xs flex-1 bg-white"
            autoFocus
          />
          <Button size="sm" className="h-8 text-xs" onClick={handleManualBarcodeSubmit} disabled={!manualBarcodeInput.trim()}>
            Add
          </Button>
          <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setShowManualInput(false)}>
            Cancel
          </Button>
        </div>
      )}

      {/* Prescription Mode Search / OCR Results */}
      {mode === "prescription" && (
        <div className="mb-3 space-y-2">
          <div className="flex gap-2">
            <Input
              placeholder="Search prescription by number or patient name..."
              value={prescriptionSearchQuery}
              onChange={(e) => setPrescriptionSearchQuery(e.target.value)}
              className="h-9 text-xs flex-1 bg-white"
            />
            <Button
              variant="outline"
              size="sm"
              className="h-9 text-xs gap-1"
              onClick={() => setShowPrescriptionScanner(true)}
            >
              <Scan className="h-3.5 w-3.5 text-primary" />
              Scan QR
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9 text-xs gap-1"
              onClick={() => setShowPrescriptionUpload(!showPrescriptionUpload)}
            >
              <FileText className="h-3.5 w-3.5 text-primary" />
              Upload Rx
            </Button>
          </div>

          {prescriptionSearchQuery && availablePrescriptions.length > 0 && (
            <div className="bg-white border rounded-lg p-2 max-h-56 overflow-y-auto divide-y shadow-md">
              {availablePrescriptions.map((prescription) => (
                <button
                  key={prescription.id}
                  onClick={() => loadPrescriptionToCart(prescription)}
                  className="w-full flex items-center justify-between p-2 rounded hover:bg-blue-50 text-left text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-800">{prescription.prescription_number}</span>
                    <span className="text-slate-500 ml-2">Patient: {prescription.patient?.name || "N/A"}</span>
                  </div>
                  <Badge variant="outline" className="text-[10px]">Load into Cart</Badge>
                </button>
              ))}
            </div>
          )}

          {showPrescriptionUpload && (
            <div className="bg-white border rounded-lg p-3 shadow-md">
              {showOCRResults && ocrResult ? (
                <OCRResultsPanel
                  result={ocrResult}
                  onConfirm={handleOCRConfirm}
                  onCancel={handleOCRCancel}
                />
              ) : (
                <PrescriptionCapture
                  onImageCapture={handlePrescriptionImageCapture}
                  isProcessing={isOCRProcessing}
                />
              )}
            </div>
          )}

          {selectedPrescription && (
            <div className="bg-blue-50 border border-blue-200 rounded p-2 text-xs flex justify-between items-center">
              <span>Loaded Rx: <strong>{selectedPrescription.prescription_number}</strong> (Patient: {selectedPrescription.patient?.name})</span>
              <Button size="sm" variant="ghost" className="h-6 text-xs text-red-600" onClick={() => setSelectedPrescription(null)}>
                Clear Rx
              </Button>
            </div>
          )}
        </div>
      )}

      {/* 3. Enterprise Cart Data Grid (Phase 2) */}
      <EnterpriseCartTable
        items={cart.map((c) => ({
          id: c.id,
          name: c.name,
          generic: c.generic,
          barcode: c.barcode,
          batchNo: c.batchNo,
          expiry: c.expiry,
          stock: c.stock ?? (products.find((p) => p.id === c.id)?.stock || 0),
          cp: c.cp ?? (products.find((p) => p.id === c.id)?.cp || 0),
          mrp: lineUnitPrice(c),
          quantity: c.quantity,
          discountPercent: c.discount || 0,
          discountAmount:
            c.discountAmount ?? roundMoney2((lineUnitPrice(c) * c.quantity * (c.discount || 0)) / 100),
          medicineId: c.medicineId,
          batchId: c.batchId,
          prescriptionItemId: c.prescriptionItemId,
          isService: c.isService,
        }))}
        selectedItemIds={selectedItemIds}
        onToggleSelectItem={toggleSelectItem}
        onToggleSelectAll={toggleSelectAll}
        onUpdateQuantity={updateQuantity}
        onUpdateDiscountPercent={updateLineDiscountPercent}
        onUpdateDiscountAmount={updateLineDiscountAmount}
        onRemoveItem={removeFromCart}
        onMoveItemUp={moveCartItemUp}
        onMoveItemDown={moveCartItemDown}
        remarks={remarks}
        onRemarksChange={setRemarks}
      />

      {/* 4. Lower Section: Hospital Enterprise Multi-Tender & Action Summary (Phases 3 & 4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 mb-6">
        {/* Left: Enterprise Multi-Tender Payment Information Panel (Phase 3) */}
        <div className="lg:col-span-7">
          <EnterprisePaymentPanel
            totalPayable={grandTotal}
            payments={payments}
            onAddPayment={handleAddPayment}
            onRemovePayment={handleRemovePayment}
            onClearAllPayments={handleClearAllPayments}
          />
        </div>

        {/* Right: Gross Disc, Financial Breakdown & 6-Button Command Grid (Phase 4) */}
        <div className="lg:col-span-5">
          <EnterpriseActionSummary
            actualAmount={subtotal}
            totalDiscount={totalDiscount}
            totalAmount={grandTotal}
            receivedAmount={totalReceivedPayments}
            dueAmount={calculatedDueAmount}
            grossDiscountType={inlineDiscType}
            grossDiscountValue={inlineDiscValue}
            onGrossDiscountTypeChange={setInlineDiscType}
            onGrossDiscountValueChange={setInlineDiscValue}
            onApplyGrossDiscount={applyInlineDiscount}
            onClearGrossDiscount={() => {
              setCartDiscount(null);
              setInlineDiscValue("");
              toast.info("Gross discount cleared");
            }}
            drafts={drafts}
            selectedDraftId={selectedDraftId}
            onSelectDraft={handleSelectDraft}
            onSaveAsDraft={handleSaveAsDraft}
            onDeleteDraft={handleDeleteDraft}
            onSave={submitPosCheckout}
            onNew={handleNewSale}
            onReset={handleResetSale}
            onViewInvoice={handleShowLastInvoice}
            onPrintInvoice={handlePrintLastInvoice}
            isSaving={isSaving}
            canSave={cart.length > 0 && !isSaving && (Boolean(customerPhone.trim()) || Boolean(selectedCustomer))}
          />
        </div>
      </div>

      {/* Barcode Scanner Modal */}
      <BarcodeScanner
        isOpen={isScannerOpen}
        onClose={closeScanner}
        onScan={handleBarcodeScan}
      />

      <Dialog open={showQuickCustomer} onOpenChange={setShowQuickCustomer}>
        <DialogContent className={cn(POS_FORM_MODAL_CLASS.content)}>
          <DialogHeader className={POS_FORM_MODAL_CLASS.header}>
            <DialogTitle className={POS_FORM_MODAL_CLASS.title}>Quick create customer</DialogTitle>
          </DialogHeader>
          <div className={cn(POS_FORM_MODAL_CLASS.body)}>
            <div className="space-y-1">
              <Label htmlFor="qc-name">Name *</Label>
              <Input
                id="qc-name"
                value={quickCust.name}
                onChange={(e) => setQuickCust((p) => ({ ...p, name: e.target.value }))}
                placeholder="Full name"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="qc-phone">Mobile *</Label>
              <Input
                id="qc-phone"
                value={quickCust.phone}
                onChange={(e) => setQuickCust((p) => ({ ...p, phone: e.target.value }))}
                placeholder="Phone"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="qc-email">Email</Label>
              <Input
                id="qc-email"
                type="email"
                value={quickCust.email}
                onChange={(e) => setQuickCust((p) => ({ ...p, email: e.target.value }))}
                placeholder="Optional"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="qc-address">Address</Label>
              <Input
                id="qc-address"
                value={quickCust.address}
                onChange={(e) => setQuickCust((p) => ({ ...p, address: e.target.value }))}
                placeholder="Optional"
              />
            </div>
          </div>
          <DialogFooter className={POS_FORM_MODAL_CLASS.footer}>
            <Button variant="outline" onClick={() => setShowQuickCustomer(false)}>
              Cancel
            </Button>
            <Button onClick={saveQuickCustomer} disabled={savingCustomer}>
              {savingCustomer ? "Saving…" : "Save & select"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showServiceDialog} onOpenChange={setShowServiceDialog}>
        <DialogContent className={cn(POS_FORM_MODAL_CLASS.content)}>
          <DialogHeader className={POS_FORM_MODAL_CLASS.header}>
            <DialogTitle className={POS_FORM_MODAL_CLASS.title}>Add service / fee line</DialogTitle>
          </DialogHeader>
          <div className={cn(POS_FORM_MODAL_CLASS.body)}>
            <div className="space-y-1">
              <Label htmlFor="svc-name">Description *</Label>
              <Input
                id="svc-name"
                value={serviceForm.name}
                onChange={(e) => setServiceForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Consultation fee"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="svc-price">Unit price (৳) *</Label>
                <Input
                  id="svc-price"
                  inputMode="decimal"
                  value={serviceForm.unitPrice}
                  onChange={(e) => setServiceForm((p) => ({ ...p, unitPrice: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="svc-qty">Qty</Label>
                <Input
                  id="svc-qty"
                  inputMode="numeric"
                  value={serviceForm.quantity}
                  onChange={(e) => setServiceForm((p) => ({ ...p, quantity: e.target.value }))}
                />
              </div>
            </div>
            <p className="rounded-lg border border-border/30 bg-muted/20 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              Service lines do not reduce inventory stock.
            </p>
          </div>
          <DialogFooter className={POS_FORM_MODAL_CLASS.footer}>
            <Button variant="outline" onClick={() => setShowServiceDialog(false)}>
              Cancel
            </Button>
            <Button onClick={addServiceLine}>Add to cart</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Prescription QR/Barcode Scanner */}
      <BarcodeScanner
        isOpen={showPrescriptionScanner}
        onClose={() => setShowPrescriptionScanner(false)}
        onScan={handlePrescriptionScan}
      />

      <ProductListDialog
        open={showProductListModal}
        onOpenChange={setShowProductListModal}
        products={products.map((p) => ({
          ...p,
          cp: p.cp || 0,
          category: p.category || "General",
        }))}
        onSelectProduct={handleRapidAddToCart}
      />

      <ReceiptDialog
        isOpen={receiptOpen}
        onClose={() => {
          setReceiptOpen(false);
          setReceiptData(null);
        }}
        receiptData={receiptData}
      />
    </div>
  );
}
