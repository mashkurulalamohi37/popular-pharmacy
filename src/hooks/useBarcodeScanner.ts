import { useState, useCallback } from "react";
import { toast } from "sonner";

interface Product {
  id: string;
  name: string;
  generic: string;
  batchNo: string;
  barcode: string;
  expiry: string;
  mrp: number;
  stock: number;
}

// Extended product data with barcodes
const productDatabase: Product[] = [
  { id: "1", barcode: "M20000014", name: "Paracetamol 500mg", generic: "Acetaminophen", batchNo: "T2024001", expiry: "Dec 2024", mrp: 45.0, stock: 170 },
  { id: "1b", barcode: "M20000015", name: "Paracetamol 650mg", generic: "Acetaminophen", batchNo: "T2024002", expiry: "Mar 2025", mrp: 55.0, stock: 85 },
  { id: "1c", barcode: "M20000016", name: "Crocin 500mg", generic: "Acetaminophen", batchNo: "CRO2024", expiry: "Jun 2025", mrp: 48.0, stock: 120 },
  { id: "2", barcode: "M02000115", name: "Amoxicillin 250mg", generic: "Amoxicillin", batchNo: "AMX2024", expiry: "Mar 2025", mrp: 125.0, stock: 45 },
  { id: "2b", barcode: "M02000116", name: "Amoxicillin 500mg", generic: "Amoxicillin", batchNo: "AMX2025", expiry: "Jun 2025", mrp: 180.0, stock: 0 },
  { id: "2c", barcode: "M02000117", name: "Augmentin 625mg", generic: "Amoxicillin + Clavulanic Acid", batchNo: "AUG2024", expiry: "Apr 2025", mrp: 245.0, stock: 68 },
  { id: "3", barcode: "M30000216", name: "Omeprazole 20mg", generic: "Omeprazole", batchNo: "OME2025", expiry: "Jun 2025", mrp: 78.0, stock: 230 },
  { id: "3b", barcode: "M30000217", name: "Pantoprazole 40mg", generic: "Pantoprazole", batchNo: "PAN2025", expiry: "Jul 2025", mrp: 85.0, stock: 145 },
  { id: "4", barcode: "M40000317", name: "Metformin 500mg", generic: "Metformin HCL", batchNo: "MET2024", expiry: "Feb 2025", mrp: 35.0, stock: 89 },
  { id: "5", barcode: "M50000418", name: "Atorvastatin 10mg", generic: "Atorvastatin", batchNo: "ATV2025", expiry: "Sep 2025", mrp: 156.0, stock: 156 },
  { id: "6", barcode: "M60000519", name: "Cetirizine 10mg", generic: "Cetirizine HCL", batchNo: "CET2024", expiry: "Jan 2025", mrp: 28.0, stock: 12 },
  { id: "6b", barcode: "M60000520", name: "Levocetirizine 5mg", generic: "Levocetirizine", batchNo: "LEV2025", expiry: "May 2025", mrp: 45.0, stock: 95 },
  { id: "7", barcode: "M70000620", name: "Ibuprofen 400mg", generic: "Ibuprofen", batchNo: "IBU2024", expiry: "Nov 2024", mrp: 32.0, stock: 0 },
  { id: "7b", barcode: "M70000621", name: "Brufen 400mg", generic: "Ibuprofen", batchNo: "BRU2025", expiry: "Aug 2025", mrp: 42.0, stock: 78 },
  { id: "8", barcode: "M80000721", name: "Azithromycin 500mg", generic: "Azithromycin", batchNo: "AZI2025", expiry: "Oct 2025", mrp: 95.0, stock: 58 },
  { id: "9", barcode: "8901234567890", name: "Vitamin D3 60K IU", generic: "Cholecalciferol", batchNo: "VD32025", expiry: "Aug 2025", mrp: 95.0, stock: 150 },
  { id: "10", barcode: "8901234567891", name: "Calcium + D3", generic: "Calcium Carbonate", batchNo: "CAL2025", expiry: "Jul 2025", mrp: 185.0, stock: 75 },
  { id: "11", barcode: "8901234567892", name: "B-Complex", generic: "Vitamin B Complex", batchNo: "VBC2025", expiry: "Sep 2025", mrp: 125.0, stock: 200 },
];

export interface ScanResult {
  product: Product | null;
  barcode: string;
  found: boolean;
}

export function useBarcodeScanner() {
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [lastScanResult, setLastScanResult] = useState<ScanResult | null>(null);

  const openScanner = useCallback(() => {
    setIsScannerOpen(true);
  }, []);

  const closeScanner = useCallback(() => {
    setIsScannerOpen(false);
  }, []);

  const lookupBarcode = useCallback((barcode: string): ScanResult => {
    // Clean up barcode (remove whitespace, convert to uppercase for consistent matching)
    const cleanBarcode = barcode.trim().toUpperCase();
    
    // Search in product database
    const product = productDatabase.find(
      (p) => p.barcode.toUpperCase() === cleanBarcode
    );

    const result: ScanResult = {
      product: product || null,
      barcode: cleanBarcode,
      found: !!product,
    };

    setLastScanResult(result);

    if (product) {
      if (product.stock === 0) {
        toast.warning(`${product.name} is out of stock!`);
      } else if (product.stock < 20) {
        toast.warning(`${product.name} - Low stock (${product.stock} left)`);
      } else {
        toast.success(`Found: ${product.name}`);
      }
    } else {
      toast.error(`Product not found: ${cleanBarcode}`);
    }

    return result;
  }, []);

  const handleScan = useCallback(
    (barcode: string): ScanResult => {
      return lookupBarcode(barcode);
    },
    [lookupBarcode]
  );

  return {
    isScannerOpen,
    openScanner,
    closeScanner,
    handleScan,
    lookupBarcode,
    lastScanResult,
    productDatabase,
  };
}
