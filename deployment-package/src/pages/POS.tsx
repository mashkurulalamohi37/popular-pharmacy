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
  quantity: number;
  discount: number;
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
  barcode: string;
  batchNo: string;
  batchId: string;
  medicineId: string;
  expiry: string; // Formatted for display (e.g., "Jan 2026")
  expiryDate: string; // Actual date in ISO format
  mrp: number;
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
          setLocationId(locations[0].id);
        } else {
          const allLocations = await apiClient.get<any[]>("/inventory/locations");
          if (allLocations && allLocations.length > 0) {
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
          stock: Number(batch.quantity || 0),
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
      barcode: product.barcode || "",
      batchNo: product.batchNo,
      expiry: product.expiryDate, // Use actual date for server
      mrp: product.mrp,
      quantity: 1,
      discount: 0,
      medicineId: product.medicineId,
      batchId: product.batchId,
    };

    setCart([...cart, newItem]);
    toast.success(`${product.name} added to cart`);
    setSearchQuery("");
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
    if (cart.length === 0) return;
    if (!canCompleteCheckout) {
      toast.error("Check payment amount");
      return;
    }

    const advanceApplied = advanceAppliedPreview;
    const afterAdv = roundMoney2(Math.max(0, grandTotal - advanceApplied));

    let received = afterAdv;
    let due = 0;
    if (checkoutMethod === "cash" || isMobileBanking || isBankTransfer) {
      received = tenderReceived;
      due = duePreview;
    }

    const excessOpt =
      showExcessChoice && received > afterAdv ? excessOption : "change";

    await handlePaymentComplete(checkoutMethod, received, due, {
      advanceApplied,
      excessPaymentOption: excessOpt,
    });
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

  return (
    <MainLayout title="Point of Sale" subtitle="Fast checkout with barcode scanning">
      {/* Mode Selection */}
      <div className="mb-4 flex gap-3">
        <Button
          variant={mode === "direct" ? "default" : "outline"}
          onClick={() => handleModeChange("direct")}
          className="flex items-center gap-2"
        >
          <Pill className="h-4 w-4" />
          Direct Medicine Dispense
        </Button>
        <Button
          variant={mode === "prescription" ? "default" : "outline"}
          onClick={() => handleModeChange("prescription")}
          className="flex items-center gap-2"
        >
          <ClipboardList className="h-4 w-4" />
          Prescription Dispense
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-3 h-[calc(100vh-240px)]">
        {/* Left Panel - Product Search & Cart */}
        <div className="lg:col-span-2 flex flex-col gap-4">
          {/* Search Bar */}
          <div className="flex gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={
                  mode === "prescription"
                    ? "Search prescription by number or patient name..."
                    : "Search by name, barcode, or scan..."
                }
                value={mode === "prescription" ? prescriptionSearchQuery : searchQuery}
                onChange={(e) => {
                  if (mode === "prescription") {
                    setPrescriptionSearchQuery(e.target.value);
                  } else {
                    setSearchQuery(e.target.value);
                  }
                }}
                className="pl-10 h-12 text-base input-search"
              />
            </div>
            {mode === "direct" && (
              <>
                <Button 
                  variant="outline" 
                  size="icon" 
                  className="h-12 w-12 bg-primary/10 border-primary/20 hover:bg-primary/20"
                  onClick={openScanner}
                  title="Scan Barcode"
                >
                  <Scan className="h-5 w-5 text-primary" />
                </Button>
                <Button 
                  variant="outline" 
                  size="icon" 
                  className={`h-12 w-12 ${isListening ? 'bg-red-500/10 border-red-500/20 hover:bg-red-500/20 animate-pulse' : ''}`}
                  onClick={toggleVoiceSearch}
                  title="Voice Search"
                  disabled={!recognition}
                >
                  {isListening ? (
                    <MicOff className="h-5 w-5 text-red-500" />
                  ) : (
                    <Mic className="h-5 w-5" />
                  )}
                </Button>
                <Button 
                  variant="outline" 
                  size="icon" 
                  className="h-12 w-12"
                  onClick={() => setShowManualInput(!showManualInput)}
                  title="Manual Barcode Entry"
                >
                  <Keyboard className="h-5 w-5" />
                </Button>
              </>
            )}
            {mode === "prescription" && (
              <>
                <Button 
                  variant="outline" 
                  size="icon" 
                  className="h-12 w-12 bg-primary/10 border-primary/20 hover:bg-primary/20"
                  onClick={() => setShowPrescriptionScanner(true)}
                  title="Scan Prescription QR/Barcode"
                >
                  <Scan className="h-5 w-5 text-primary" />
                </Button>
                <Button 
                  variant="outline" 
                  size="icon" 
                  className="h-12 w-12 bg-primary/10 border-primary/20 hover:bg-primary/20"
                  onClick={() => setShowPrescriptionUpload(!showPrescriptionUpload)}
                  title="Upload Prescription Image"
                >
                  <FileText className="h-5 w-5 text-primary" />
                </Button>
              </>
            )}
          </div>

          {/* Manual Barcode Input */}
          {showManualInput && (
            <div className="card-elevated p-3 flex gap-2 animate-fade-in">
              <Input
                placeholder="Enter barcode manually..."
                value={manualBarcodeInput}
                onChange={(e) => setManualBarcodeInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleManualBarcodeSubmit()}
                className="flex-1"
                autoFocus
              />
              <Button onClick={handleManualBarcodeSubmit} disabled={!manualBarcodeInput.trim()}>
                Add
              </Button>
              <Button variant="ghost" onClick={() => setShowManualInput(false)}>
                Cancel
              </Button>
            </div>
          )}

          {/* Search Results Dropdown - Direct Mode */}
          {mode === "direct" && searchQuery && (
            <div className="card-elevated p-2 max-h-60 overflow-y-auto animate-fade-in z-50">
              {isLoadingProducts ? (
                <div className="flex items-center justify-center py-4 gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">Loading inventory...</p>
                </div>
              ) : filteredProducts.length > 0 ? (
                filteredProducts.map((product) => {
                  const isLowStock = product.stock < 10;
                  return (
                    <button
                      key={product.id}
                      onClick={() => addToSelectionTable(product)}
                      className={`w-full flex items-center justify-between p-3 rounded-lg transition-colors text-left border ${
                        isLowStock
                          ? "bg-red-50 border-red-200 hover:bg-red-100 hover:border-red-300"
                          : "bg-green-50 border-green-200 hover:bg-green-100 hover:border-green-300"
                      }`}
                    >
                      <div>
                        <p className="text-sm font-medium text-foreground">{product.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {product.generic} • Batch: {product.batchNo} • Exp: {product.expiry}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold text-foreground">৳{Number(product.mrp || 0).toFixed(2)}</p>
                        <p className={`text-xs ${isLowStock ? "text-red-600 font-medium" : "text-green-600 font-medium"}`}>
                          Stock: {product.stock}
                        </p>
                      </div>
                    </button>
                  );
                })
              ) : products.length === 0 ? (
                <div className="p-4 text-center">
                  <p className="text-sm text-muted-foreground">No products in inventory.</p>
                  <p className="text-xs text-muted-foreground mt-1">Please add stock first via Opening Stock Entry.</p>
                </div>
              ) : (
                <div className="p-4 text-center">
                  <p className="text-sm text-muted-foreground">No products found matching "{searchQuery}".</p>
                  <p className="text-xs text-muted-foreground mt-1">Total products: {products.length}</p>
                </div>
              )}
            </div>
          )}

          {/* Prescription Search Results Dropdown - Prescription Mode */}
          {mode === "prescription" && prescriptionSearchQuery && (
            <div className="card-elevated p-2 max-h-60 overflow-y-auto animate-fade-in">
              {isLoadingPrescriptions ? (
                <div className="flex items-center justify-center py-4 gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">Loading prescriptions...</p>
                </div>
              ) : availablePrescriptions.length > 0 ? (
                availablePrescriptions.map((prescription) => (
                  <button
                    key={prescription.id}
                    onClick={() => loadPrescriptionToCart(prescription)}
                    className="w-full flex items-center justify-between p-3 rounded-lg hover:bg-muted/50 transition-colors text-left"
                  >
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        {prescription.prescription_number}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Patient: {prescription.patient?.name || "N/A"} • 
                        Items: {prescription.items?.length || 0} • 
                        Status: {prescription.status}
                      </p>
                      {prescription.prescription_date && (
                        <p className="text-xs text-muted-foreground">
                          Date: {format(new Date(prescription.prescription_date), "MMM d, yyyy")}
                        </p>
                      )}
                    </div>
                  </button>
                ))
              ) : (
                <p className="text-sm text-muted-foreground text-center py-4">
                  {prescriptionSearchQuery.length >= 2 
                    ? "No prescriptions found" 
                    : "Type at least 2 characters to search"}
                </p>
              )}
            </div>
          )}

          {/* Prescription Upload/OCR Section */}
          {mode === "prescription" && showPrescriptionUpload && (
            <div className="card-elevated p-4 animate-fade-in">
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

          {/* Selected Prescription Info */}
          {mode === "prescription" && selectedPrescription && (
            <div className="card-elevated p-3 bg-primary/5 border-primary/20">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Prescription: {selectedPrescription.prescription_number}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Patient: {selectedPrescription.patient?.name || "N/A"}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedPrescription(null);
                    setCart([]);
                    setCustomerName("");
                  }}
                >
                  Clear
                </Button>
              </div>
            </div>
          )}

          {/* Medicine Selection Table removed - products now add directly to cart */}

          {/* Cart Items */}
          <div className="card-elevated flex-1 overflow-hidden flex flex-col">
            <div className="p-4 border-b border-border">
              <div className="flex flex-wrap items-center gap-2">
                <ShoppingCart className="h-5 w-5 text-primary" />
                <h3 className="font-semibold text-foreground">Cart Items</h3>
                <span className="text-sm text-muted-foreground">{cart.length} items</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ml-auto gap-1"
                  onClick={() => setShowServiceDialog(true)}
                >
                  <Stethoscope className="h-4 w-4" />
                  Service / fee
                </Button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {cart.length > 0 ? (
                cart.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-lg bg-muted/30 border border-border/50"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-foreground truncate">{item.name}</p>
                        {item.isService && (
                          <Badge variant="secondary" className="text-[10px] shrink-0">
                            Service
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {item.isService ? "No stock" : `Batch: ${item.batchNo}`} • List ৳
                        {Number(item.mrp || 0).toFixed(2)}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Label className="text-[10px] text-muted-foreground sr-only sm:not-sr-only">
                          Unit ৳
                        </Label>
                        <Input
                          className="h-8 w-24 text-xs tabular-nums"
                          type="text"
                          inputMode="decimal"
                          placeholder={Number(item.mrp || 0).toFixed(2)}
                          value={
                            item.unitPrice != null ? String(item.unitPrice) : ""
                          }
                          onChange={(e) => updateLineUnitPrice(item.id, e.target.value)}
                          title="Selling unit price (override)"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => updateQuantity(item.id, item.quantity - 1)}
                      >
                        <Minus className="h-3 w-3" />
                      </Button>
                      <span className="w-8 text-center text-sm font-semibold">{item.quantity}</span>
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => updateQuantity(item.id, item.quantity + 1)}
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                    </div>

                    <div className="text-right min-w-20 sm:ml-auto">
                      <p className="text-sm font-semibold text-foreground">
                        ৳
                        {(
                          lineUnitPrice(item) *
                          Number(item.quantity || 0) *
                          (1 - Number(item.discount || 0) / 100)
                        ).toFixed(2)}
                      </p>
                      {item.discount > 0 && (
                        <p className="text-xs text-success">-{item.discount}% off</p>
                      )}
                    </div>

                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      onClick={() => removeFromCart(item.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))
              ) : (
                <div className="flex flex-col items-center justify-center h-full text-center py-12">
                  <ShoppingCart className="h-12 w-12 text-muted-foreground/30 mb-4" />
                  <p className="text-muted-foreground">Cart is empty</p>
                  <p className="text-sm text-muted-foreground/70">Search and add products to start</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Panel - Summary & Payment */}
        <div className="flex flex-col gap-4">
          {/* Customer Info */}
          <div className="card-elevated p-4">
            <div className="flex items-center gap-2 mb-3">
              <User className="h-4 w-4 text-primary" />
              <span className="text-sm font-medium text-foreground">Customer</span>
            </div>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Customer *</Label>
                <Popover
                  open={customerPickerOpen}
                  onOpenChange={(open) => {
                    setCustomerPickerOpen(open);
                    if (open) {
                      const seed = selectedCustomerRef.current
                        ? ""
                        : (customerPhone || customerName).trim();
                      applyCustomerPickerDraft(seed);
                    } else {
                      if (!selectedCustomerRef.current) {
                        const d = customerPickerDraftRef.current.trim();
                        if (d) commitCustomerDraftToFields(customerPickerDraftRef.current);
                      }
                      applyCustomerPickerDraft("");
                    }
                  }}
                >
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      role="combobox"
                      aria-expanded={customerPickerOpen}
                      className="input-search relative h-11 w-full rounded-full border-border/60 px-10 shadow-sm font-normal"
                    >
                      <span
                        className={cn(
                          "block min-w-0 truncate",
                          !(selectedCustomer || customerPhone || customerName) &&
                            "text-center text-muted-foreground",
                        )}
                      >
                        {selectedCustomer
                          ? `${selectedCustomer.name} · ${selectedCustomer.phone}`
                          : [customerPhone, customerName].filter(Boolean).join(" · ").trim() ||
                            "Search customer (mobile or name)"}
                      </span>
                      <ChevronsUpDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-[var(--radix-popover-trigger-width)] p-0"
                    align="start"
                  >
                    <Command shouldFilter={false}>
                      <CommandInput
                        placeholder="Search by customer name or mobile *"
                        value={customerPickerDraft}
                        onValueChange={(v) => {
                          applyCustomerPickerDraft(v);
                          if (selectedCustomerRef.current) {
                            selectedCustomerRef.current = null;
                            setSelectedCustomer(null);
                            setCustomerPhone("");
                            setCustomerName("");
                          }
                        }}
                      />
                      <CommandList>
                        {customerPickerLoading && (
                          <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                            {customerPickerUsesSearch ? "Searching customers…" : "Loading customers…"}
                          </div>
                        )}
                        {!customerPickerLoading &&
                          (!customerPickerList || customerPickerList.length === 0) && (
                            <CommandEmpty>
                              {customerPickerUsesSearch
                                ? "No customer found. Enter a mobile to create on checkout."
                                : "No active customers yet."}
                            </CommandEmpty>
                          )}
                        <CommandGroup
                          heading={
                            !customerPickerUsesSearch && !customerPickerLoading
                              ? "Recent — type to search"
                              : undefined
                          }
                        >
                          {customerPickerList?.map((customer) => (
                            <CommandItem
                              key={customer.id}
                              value={`${customer.name} ${customer.phone}`}
                              onSelect={() => handleSelectCustomer(customer)}
                            >
                              <div className="flex w-full flex-col gap-0.5">
                                <span className="font-medium leading-tight">{customer.name}</span>
                                <span className="cmdk-item-secondary text-xs text-muted-foreground">
                                  {customer.phone}
                                </span>
                              </div>
                              <span className="cmdk-item-secondary ml-auto text-xs text-muted-foreground">
                                {customer.is_active ? "Active" : "Inactive"}
                              </span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>

              {selectedCustomer && (
                <div className="flex flex-col gap-1 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">Selected</Badge>
                    <span className="text-foreground">
                      {selectedCustomer.name} ({selectedCustomer.phone})
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2"
                      onClick={clearSelectedCustomer}
                    >
                      Clear
                    </Button>
                  </div>
                  {(customerNetDueHint != null && customerNetDueHint > 0) ||
                  (customerAdvanceBalanceForPos != null && customerAdvanceBalanceForPos > 0) ? (
                    <p className="text-xs text-amber-800 dark:text-amber-200/90">
                      {customerNetDueHint != null && customerNetDueHint > 0 && (
                        <span>Net due (unpaid sales): ৳{customerNetDueHint.toFixed(2)}</span>
                      )}
                      {customerNetDueHint != null &&
                        customerNetDueHint > 0 &&
                        customerAdvanceBalanceForPos != null &&
                        customerAdvanceBalanceForPos > 0 &&
                        " · "}
                      {customerAdvanceBalanceForPos != null && customerAdvanceBalanceForPos > 0 && (
                        <span>Prepaid advance: ৳{customerAdvanceBalanceForPos.toFixed(2)}</span>
                      )}
                    </p>
                  ) : null}
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                onClick={() => setShowQuickCustomer(true)}
              >
                Quick create customer
              </Button>

              {!selectedCustomer &&
                (customerPhone || customerName).trim().length >= 2 &&
                !customerPickerOpen &&
                matchedCustomers &&
                matchedCustomers.length === 0 &&
                !isSearchingCustomers && (
                  <div className="text-xs text-muted-foreground">
                    No customer found. A new customer will be created with this mobile number.
                  </div>
                )}

              <p className="text-xs text-muted-foreground">
                * Mobile required. Open the list to search by mobile or name. New customers are created automatically at
                checkout.
              </p>
            </div>
          </div>

          {/* Payment + discount/VAT + order summary (inline checkout) */}
          <div className="card-elevated flex flex-1 flex-col gap-4 p-4">
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-foreground">Payment options</h3>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Payment method</Label>
                <Select
                  value={checkoutMethod}
                  onValueChange={(v) => {
                    setCheckoutMethod(v as PaymentMethod);
                    setExcessOption("change");
                  }}
                >
                  <SelectTrigger className="h-10 rounded-lg border-border/60 bg-background">
                    <SelectValue placeholder="Method" />
                  </SelectTrigger>
                  <SelectContent>
                    {CHECKOUT_METHOD_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {needsTenderInput && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="pos-amount-paid" className="text-xs text-muted-foreground">
                      Amount paid (৳)
                    </Label>
                    <Input
                      id="pos-amount-paid"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder={balanceAfterAdvance.toFixed(2)}
                      value={checkoutTender}
                      onChange={(e) => setCheckoutTender(e.target.value)}
                      className="h-10 rounded-lg tabular-nums"
                      disabled={cart.length === 0}
                    />
                  </div>
                  {duePreview <= 0.005 && balanceAfterAdvance > 0.005 && (
                    <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      Paid in full
                    </p>
                  )}
                  {quickAmountPresets.length > 0 && (
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Quick select</Label>
                      <div className="flex flex-wrap gap-2">
                        {quickAmountPresets.map((amt) => (
                          <Button
                            key={amt}
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9 px-3 text-xs tabular-nums"
                            disabled={cart.length === 0}
                            onClick={() => setCheckoutTender(String(amt))}
                          >
                            ৳{amt}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {maxAdvanceApplicable > 0.005 && (
                <div className="space-y-2 rounded-lg border border-border/50 bg-muted/15 p-3">
                  <Label htmlFor="pos-advance-apply" className="text-xs font-medium">
                    Apply from advance (৳)
                  </Label>
                  <Input
                    id="pos-advance-apply"
                    inputMode="decimal"
                    value={checkoutAdvanceApply}
                    onChange={(e) => setCheckoutAdvanceApply(e.target.value)}
                    className="h-9 tabular-nums"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Up to ৳{maxAdvanceApplicable.toFixed(2)} · Balance to pay ৳
                    {balanceAfterAdvance.toFixed(2)}
                  </p>
                </div>
              )}

              {showExcessChoice && (
                <div className="rounded-xl border border-amber-200/80 bg-[#FFFBEB] p-4 shadow-sm dark:border-amber-900/45 dark:bg-amber-950/40">
                  <p className="text-sm font-semibold text-foreground">Excess Payment Option</p>
                  <RadioGroup
                    value={excessOption}
                    onValueChange={(v) => setExcessOption(v as "change" | "advance")}
                    className="mt-3 flex flex-row flex-wrap items-start gap-x-10 gap-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <RadioGroupItem value="change" id="pos-excess-change" />
                      <Label
                        htmlFor="pos-excess-change"
                        className="cursor-pointer text-sm font-normal leading-snug"
                      >
                        Give Change (Return ৳{changePreview.toFixed(2)})
                      </Label>
                    </div>
                    <div className="flex items-center gap-2">
                      <RadioGroupItem value="advance" id="pos-excess-advance" />
                      <Label
                        htmlFor="pos-excess-advance"
                        className="cursor-pointer text-sm font-normal leading-snug"
                      >
                        Save as Advance Payment (allocate to oldest due first)
                      </Label>
                    </div>
                  </RadioGroup>
                  <p className="mt-3 text-xs text-muted-foreground">
                    Customer net due: ৳
                    {(customerNetDueHint != null ? customerNetDueHint : 0).toFixed(2)}
                  </p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border/60 bg-muted/10 p-3 shadow-sm">
                <p className="text-sm font-semibold text-foreground">Discount</p>
                <div className="mt-2 flex gap-2">
                  <Select
                    value={inlineDiscType}
                    onValueChange={(v) => setInlineDiscType(v as "percentage" | "fixed")}
                    disabled={cart.length === 0}
                  >
                    <SelectTrigger className="h-9 flex-1 min-w-0 rounded-md text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percentage">Percent (%)</SelectItem>
                      <SelectItem value="fixed">Fixed (৳)</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    className="h-9 w-[4.5rem] rounded-md tabular-nums px-2 text-sm"
                    inputMode="decimal"
                    placeholder="0"
                    value={inlineDiscValue}
                    onChange={(e) => setInlineDiscValue(e.target.value)}
                    disabled={cart.length === 0}
                  />
                </div>
                <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
                  Taken off subtotal before tax.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={cart.length === 0}
                    onClick={applyInlineDiscount}
                  >
                    Apply
                  </Button>
                  {cartDiscount && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => {
                        setCartDiscount(null);
                        toast.info("Discount removed");
                      }}
                    >
                      Clear
                    </Button>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-border/60 bg-muted/10 p-3 shadow-sm">
                <p className="text-sm font-semibold text-foreground">Tax / VAT</p>
                <div className="mt-2 flex gap-2">
                  <Select
                    value={inlineVatType}
                    onValueChange={(v) => setInlineVatType(v as "percentage" | "fixed")}
                    disabled={cart.length === 0}
                  >
                    <SelectTrigger className="h-9 flex-1 min-w-0 rounded-md text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percentage">Percent (%)</SelectItem>
                      <SelectItem value="fixed">Fixed (৳)</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    className="h-9 w-[4.5rem] rounded-md tabular-nums px-2 text-sm"
                    inputMode="decimal"
                    placeholder="0"
                    value={inlineVatValue}
                    onChange={(e) => setInlineVatValue(e.target.value)}
                    disabled={cart.length === 0}
                  />
                </div>
                <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
                  Applied to amount after discount.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={cart.length === 0}
                    onClick={applyInlineVat}
                  >
                    Apply
                  </Button>
                  {cartVat && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => {
                        setCartVat(null);
                        toast.info("VAT removed");
                      }}
                    >
                      Clear
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-xl border-2 border-primary/50 bg-primary/[0.04] p-3 dark:bg-primary/10">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
                <Calculator className="h-4 w-4 text-primary" />
                Order Summary
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="font-medium tabular-nums">৳{Number(subtotal || 0).toFixed(2)}</span>
                </div>
                {totalDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Discount</span>
                    <span className="tabular-nums">-৳{Number(totalDiscount || 0).toFixed(2)}</span>
                  </div>
                )}
                {vatAmount > 0 && (
                  <div className="flex justify-between text-primary">
                    <span>VAT</span>
                    <span className="tabular-nums">+৳{Number(vatAmount || 0).toFixed(2)}</span>
                  </div>
                )}
                <div className="border-t border-primary/25 pt-2" />
                <div className="flex justify-between items-baseline">
                  <span className="text-base font-bold text-foreground">Total</span>
                  <span className="text-xl font-bold text-primary tabular-nums">
                    ৳{Number(grandTotal || 0).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Amount paid</span>
                  <span className="font-medium tabular-nums">
                    ৳
                    {needsTenderInput
                      ? Number(tenderReceived || 0).toFixed(2)
                      : Number(balanceAfterAdvance || 0).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Due</span>
                  <span
                    className={cn(
                      "font-semibold tabular-nums",
                      duePreview > 0.005 ? "text-amber-700 dark:text-amber-400" : "text-foreground"
                    )}
                  >
                    ৳{Number(duePreview || 0).toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            <Button
              className="h-12 w-full gap-2 text-base font-semibold"
              disabled={
                cart.length === 0 ||
                isSaving ||
                (!customerPhone.trim() && !selectedCustomer) ||
                !canCompleteCheckout
              }
              onClick={submitPosCheckout}
              title={!customerPhone.trim() && !selectedCustomer ? "Customer mobile number is required" : ""}
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Processing…
                </>
              ) : (
                <>
                  <Banknote className="h-5 w-5" />
                  Complete Sale
                </>
              )}
            </Button>
          </div>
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

      <ReceiptDialog
        isOpen={receiptOpen}
        onClose={() => {
          setReceiptOpen(false);
          setReceiptData(null);
        }}
        receiptData={receiptData}
      />
    </MainLayout>
  );
}
