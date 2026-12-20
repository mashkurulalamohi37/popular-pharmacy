import { useState } from "react";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";

export interface ExtractedMedicine {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantity: number;
  confidence: number;
}

export interface OCRResult {
  success: boolean;
  patientName?: string;
  doctorName?: string;
  date?: string;
  medicines: ExtractedMedicine[];
  rawText?: string;
  error?: string;
}

export function usePrescriptionOCR() {
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<OCRResult | null>(null);

  const processImage = async (imageBase64: string): Promise<OCRResult> => {
    setIsProcessing(true);
    setResult(null);

    try {
      console.log('Calling OCR endpoint: /prescriptions/ocr');
      console.log('Image size:', imageBase64?.length || 0);
      const ocrResult = await apiClient.post<OCRResult>("/prescriptions/ocr", {
        imageBase64,
      });

      setResult(ocrResult);

      if (ocrResult.success && ocrResult.medicines.length > 0) {
        toast.success(`Found ${ocrResult.medicines.length} medicine(s) in prescription`);
      } else if (ocrResult.success && ocrResult.medicines.length === 0) {
        toast.warning("No medicines detected. Try with a clearer image.");
      } else {
        toast.error(ocrResult.error || "Failed to extract medicines");
      }

      return ocrResult;
    } catch (err: any) {
      console.error("OCR processing error:", err);
      const errorMessage = err?.message || err?.error || "Unknown error";
      const errorResult: OCRResult = {
        success: false,
        error: errorMessage,
        medicines: [],
      };
      setResult(errorResult);
      
      // Show helpful message if OCR is not configured
      if (errorMessage.includes('OCR service not configured') || errorMessage.includes('LOVABLE_API_KEY')) {
        toast.error("OCR service not configured. Please set LOVABLE_API_KEY in server/.env file.", {
          duration: 6000,
        });
      } else {
        toast.error(errorMessage || "Failed to process prescription");
      }
      return errorResult;
    } finally {
      setIsProcessing(false);
    }
  };

  const reset = () => {
    setResult(null);
  };

  return {
    processImage,
    isProcessing,
    result,
    reset,
  };
}
