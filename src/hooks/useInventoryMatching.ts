import { useMemo } from "react";

export interface InventoryItem {
  id: string;
  barcode: string;
  name: string;
  generic: string;
  batchNo: string;
  expiry: string;
  expiryDays: number;
  mrp: number;
  tradePrice: number;
  stock: number;
  reorderLevel: number;
  supplier: string;
  category: string;
}

export interface MatchedMedicine {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantity: number;
  confidence: number;
  // Inventory matching fields
  inventoryMatch?: InventoryItem;
  matchScore: number;
  stockStatus: "in-stock" | "low-stock" | "out-of-stock" | "not-found";
  availableQuantity: number;
  substitutes: InventoryItem[];
}

// Mock inventory data - in production this would come from a database
const inventoryData: InventoryItem[] = [
  {
    id: "1",
    barcode: "M20000014",
    name: "Paracetamol 500mg",
    generic: "Acetaminophen",
    batchNo: "T2024001",
    expiry: "Dec 2024",
    expiryDays: 15,
    mrp: 45.0,
    tradePrice: 32.0,
    stock: 170,
    reorderLevel: 50,
    supplier: "Sun Pharma",
    category: "Analgesics",
  },
  {
    id: "1b",
    barcode: "M20000015",
    name: "Paracetamol 650mg",
    generic: "Acetaminophen",
    batchNo: "T2024002",
    expiry: "Mar 2025",
    expiryDays: 95,
    mrp: 55.0,
    tradePrice: 38.0,
    stock: 85,
    reorderLevel: 40,
    supplier: "Cipla",
    category: "Analgesics",
  },
  {
    id: "1c",
    barcode: "M20000016",
    name: "Crocin 500mg",
    generic: "Acetaminophen",
    batchNo: "CRO2024",
    expiry: "Jun 2025",
    expiryDays: 185,
    mrp: 48.0,
    tradePrice: 35.0,
    stock: 120,
    reorderLevel: 50,
    supplier: "GSK",
    category: "Analgesics",
  },
  {
    id: "2",
    barcode: "M02000115",
    name: "Amoxicillin 250mg",
    generic: "Amoxicillin",
    batchNo: "AMX2024",
    expiry: "Mar 2025",
    expiryDays: 95,
    mrp: 125.0,
    tradePrice: 85.0,
    stock: 45,
    reorderLevel: 100,
    supplier: "Cipla",
    category: "Antibiotics",
  },
  {
    id: "2b",
    barcode: "M02000116",
    name: "Amoxicillin 500mg",
    generic: "Amoxicillin",
    batchNo: "AMX2025",
    expiry: "Jun 2025",
    expiryDays: 185,
    mrp: 180.0,
    tradePrice: 120.0,
    stock: 0,
    reorderLevel: 50,
    supplier: "Cipla",
    category: "Antibiotics",
  },
  {
    id: "2c",
    barcode: "M02000117",
    name: "Augmentin 625mg",
    generic: "Amoxicillin + Clavulanic Acid",
    batchNo: "AUG2024",
    expiry: "Apr 2025",
    expiryDays: 125,
    mrp: 245.0,
    tradePrice: 165.0,
    stock: 68,
    reorderLevel: 30,
    supplier: "GSK",
    category: "Antibiotics",
  },
  {
    id: "3",
    barcode: "M30000216",
    name: "Omeprazole 20mg",
    generic: "Omeprazole",
    batchNo: "OME2025",
    expiry: "Jun 2025",
    expiryDays: 185,
    mrp: 78.0,
    tradePrice: 52.0,
    stock: 230,
    reorderLevel: 75,
    supplier: "Dr. Reddy's",
    category: "Antacids",
  },
  {
    id: "3b",
    barcode: "M30000217",
    name: "Pantoprazole 40mg",
    generic: "Pantoprazole",
    batchNo: "PAN2025",
    expiry: "Jul 2025",
    expiryDays: 210,
    mrp: 85.0,
    tradePrice: 55.0,
    stock: 145,
    reorderLevel: 50,
    supplier: "Cipla",
    category: "Antacids",
  },
  {
    id: "4",
    barcode: "M40000317",
    name: "Metformin 500mg",
    generic: "Metformin HCL",
    batchNo: "MET2024",
    expiry: "Feb 2025",
    expiryDays: 55,
    mrp: 35.0,
    tradePrice: 22.0,
    stock: 89,
    reorderLevel: 100,
    supplier: "Lupin",
    category: "Antidiabetics",
  },
  {
    id: "5",
    barcode: "M50000418",
    name: "Atorvastatin 10mg",
    generic: "Atorvastatin",
    batchNo: "ATV2025",
    expiry: "Sep 2025",
    expiryDays: 280,
    mrp: 156.0,
    tradePrice: 105.0,
    stock: 156,
    reorderLevel: 50,
    supplier: "Ranbaxy",
    category: "Statins",
  },
  {
    id: "6",
    barcode: "M60000519",
    name: "Cetirizine 10mg",
    generic: "Cetirizine HCL",
    batchNo: "CET2024",
    expiry: "Jan 2025",
    expiryDays: 28,
    mrp: 28.0,
    tradePrice: 18.0,
    stock: 12,
    reorderLevel: 50,
    supplier: "Sun Pharma",
    category: "Antihistamines",
  },
  {
    id: "6b",
    barcode: "M60000520",
    name: "Levocetirizine 5mg",
    generic: "Levocetirizine",
    batchNo: "LEV2025",
    expiry: "May 2025",
    expiryDays: 155,
    mrp: 45.0,
    tradePrice: 28.0,
    stock: 95,
    reorderLevel: 40,
    supplier: "Sun Pharma",
    category: "Antihistamines",
  },
  {
    id: "7",
    barcode: "M70000620",
    name: "Ibuprofen 400mg",
    generic: "Ibuprofen",
    batchNo: "IBU2024",
    expiry: "Nov 2024",
    expiryDays: 5,
    mrp: 32.0,
    tradePrice: 20.0,
    stock: 0,
    reorderLevel: 60,
    supplier: "Cipla",
    category: "Analgesics",
  },
  {
    id: "7b",
    barcode: "M70000621",
    name: "Brufen 400mg",
    generic: "Ibuprofen",
    batchNo: "BRU2025",
    expiry: "Aug 2025",
    expiryDays: 250,
    mrp: 42.0,
    tradePrice: 28.0,
    stock: 78,
    reorderLevel: 40,
    supplier: "Abbott",
    category: "Analgesics",
  },
  {
    id: "8",
    barcode: "M80000721",
    name: "Azithromycin 500mg",
    generic: "Azithromycin",
    batchNo: "AZI2025",
    expiry: "Oct 2025",
    expiryDays: 310,
    mrp: 95.0,
    tradePrice: 62.0,
    stock: 58,
    reorderLevel: 30,
    supplier: "Zydus",
    category: "Antibiotics",
  },
];

// Calculate string similarity using Levenshtein distance
function calculateSimilarity(str1: string, str2: string): number {
  const s1 = str1.toLowerCase().trim();
  const s2 = str2.toLowerCase().trim();
  
  if (s1 === s2) return 1;
  if (s1.length === 0 || s2.length === 0) return 0;
  
  // Check for substring match
  if (s1.includes(s2) || s2.includes(s1)) {
    return 0.85;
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
  
  // Levenshtein distance for fallback
  const matrix: number[][] = [];
  for (let i = 0; i <= s1.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= s2.length; j++) {
    matrix[0][j] = j;
  }
  
  for (let i = 1; i <= s1.length; i++) {
    for (let j = 1; j <= s2.length; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  
  const distance = matrix[s1.length][s2.length];
  const maxLength = Math.max(s1.length, s2.length);
  return 1 - distance / maxLength;
}

// Find best matching inventory item for a medicine name
function findBestMatch(medicineName: string, dosage: string): {
  item: InventoryItem | undefined;
  score: number;
} {
  const searchTerm = `${medicineName} ${dosage}`.toLowerCase().trim();
  let bestMatch: InventoryItem | undefined;
  let bestScore = 0;
  
  for (const item of inventoryData) {
    // Check exact name match first
    const nameScore = calculateSimilarity(medicineName, item.name);
    const genericScore = calculateSimilarity(medicineName, item.generic);
    
    // Also check with dosage included
    const fullNameScore = calculateSimilarity(searchTerm, item.name.toLowerCase());
    
    const maxScore = Math.max(nameScore, genericScore, fullNameScore);
    
    if (maxScore > bestScore && maxScore >= 0.5) {
      bestScore = maxScore;
      bestMatch = item;
    }
  }
  
  return { item: bestMatch, score: bestScore };
}

// Find substitutes based on generic name or category
function findSubstitutes(item: InventoryItem, excludeId: string): InventoryItem[] {
  return inventoryData
    .filter((inv) => {
      if (inv.id === excludeId) return false;
      if (inv.stock === 0) return false;
      
      // Same generic name
      const sameGeneric = calculateSimilarity(inv.generic, item.generic) > 0.7;
      // Same category
      const sameCategory = inv.category === item.category;
      
      return sameGeneric || sameCategory;
    })
    .sort((a, b) => {
      // Prioritize same generic, then by stock level
      const aGenericMatch = calculateSimilarity(a.generic, item.generic);
      const bGenericMatch = calculateSimilarity(b.generic, item.generic);
      if (aGenericMatch !== bGenericMatch) return bGenericMatch - aGenericMatch;
      return b.stock - a.stock;
    })
    .slice(0, 3);
}

// Find substitutes for not-found medicines based on category keywords
function findSubstitutesForNotFound(medicineName: string): InventoryItem[] {
  const lowerName = medicineName.toLowerCase();
  
  // Try to identify category from medicine name
  const categoryKeywords: Record<string, string[]> = {
    Analgesics: ["paracetamol", "ibuprofen", "pain", "ache", "crocin", "brufen", "combiflam"],
    Antibiotics: ["amoxicillin", "azithromycin", "antibiotic", "cillin", "mycin", "augmentin"],
    Antacids: ["omeprazole", "pantoprazole", "antacid", "prazole", "acidity"],
    Antidiabetics: ["metformin", "diabetes", "sugar", "glyc"],
    Antihistamines: ["cetirizine", "levocetirizine", "allergy", "antihistamine"],
    Statins: ["atorvastatin", "cholesterol", "statin"],
  };
  
  let matchedCategory: string | undefined;
  for (const [category, keywords] of Object.entries(categoryKeywords)) {
    if (keywords.some((kw) => lowerName.includes(kw))) {
      matchedCategory = category;
      break;
    }
  }
  
  if (matchedCategory) {
    return inventoryData
      .filter((item) => item.category === matchedCategory && item.stock > 0)
      .sort((a, b) => b.stock - a.stock)
      .slice(0, 3);
  }
  
  return [];
}

export interface ExtractedMedicine {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantity: number;
  confidence: number;
}

export function useInventoryMatching(medicines: ExtractedMedicine[]): MatchedMedicine[] {
  return useMemo(() => {
    return medicines.map((medicine) => {
      const { item, score } = findBestMatch(medicine.name, medicine.dosage);
      
      let stockStatus: MatchedMedicine["stockStatus"];
      let availableQuantity = 0;
      let substitutes: InventoryItem[] = [];
      
      if (!item) {
        stockStatus = "not-found";
        substitutes = findSubstitutesForNotFound(medicine.name);
      } else {
        availableQuantity = item.stock;
        
        if (item.stock === 0) {
          stockStatus = "out-of-stock";
          substitutes = findSubstitutes(item, item.id);
        } else if (item.stock < medicine.quantity) {
          stockStatus = "low-stock";
          substitutes = findSubstitutes(item, item.id);
        } else {
          stockStatus = "in-stock";
        }
      }
      
      return {
        ...medicine,
        inventoryMatch: item,
        matchScore: score,
        stockStatus,
        availableQuantity,
        substitutes,
      };
    });
  }, [medicines]);
}

export { inventoryData };
