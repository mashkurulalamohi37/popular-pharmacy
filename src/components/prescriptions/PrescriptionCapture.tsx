import { useState, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Camera, Upload, X, Loader2, RotateCcw, Check, FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface PrescriptionCaptureProps {
  onImageCapture: (imageBase64: string) => void;
  isProcessing: boolean;
}

export function PrescriptionCapture({ onImageCapture, isProcessing }: PrescriptionCaptureProps) {
  const [mode, setMode] = useState<"idle" | "camera" | "preview">("idle");
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isConvertingPDF, setIsConvertingPDF] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [hasProcessed, setHasProcessed] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Compress image to reduce payload size
  const compressImage = (imageBase64: string, maxWidth: number = 1920, quality: number = 0.7): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        // Resize if too large
        if (width > maxWidth) {
          height = (height * maxWidth) / width;
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed);
        } else {
          resolve(imageBase64);
        }
      };
      img.onerror = () => resolve(imageBase64);
      img.src = imageBase64;
    });
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => {
          setIsCameraReady(true);
        };
      }
      setMode("camera");
    } catch (err) {
      console.error("Camera access error:", err);
      alert("Could not access camera. Please check permissions.");
    }
  };

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsCameraReady(false);
  }, []);

  const capturePhoto = async () => {
    if (!videoRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(video, 0, 0);
      const imageData = canvas.toDataURL("image/jpeg", 0.9);
      // Compress the captured image
      const compressed = await compressImage(imageData);
      setCapturedImage(compressed);
      stopCamera();
      setMode("preview");
      setHasProcessed(false);
      // Automatically analyze after capture
      setHasProcessed(true);
      onImageCapture(compressed);
    }
  };

  const convertPDFToImage = async (file: File): Promise<string | null> => {
    setIsConvertingPDF(true);
    try {
      // Dynamically import pdfjs-dist
      const pdfjsLib = await import('pdfjs-dist');
      
      // Set worker source - use the recommended Vite approach with ?url import
      // This ensures the worker is properly bundled and works in both dev and production
      try {
        // Try to import worker as URL (Vite-specific syntax)
        const pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.mjs?url');
        pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker.default;
      } catch (workerError) {
        // Fallback to CDN if URL import fails
        console.warn('Worker URL import failed, using CDN fallback:', workerError);
        const workerVersion = pdfjsLib.version || '5.4.449';
        pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${workerVersion}/build/pdf.worker.min.mjs`;
      }

      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ 
        data: arrayBuffer,
        useWorkerFetch: false,
        verbosity: 0, // Reduce console noise
      }).promise;
      
      // Get first page (you can extend this to handle multiple pages)
      const page = await pdf.getPage(1);
      // Use lower scale to reduce image size (1.5 instead of 2.0)
      const viewport = page.getViewport({ scale: 1.5 });

      // Create canvas to render PDF page
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (!context) {
        setIsConvertingPDF(false);
        return null;
      }

      canvas.height = viewport.height;
      canvas.width = viewport.width;

      await page.render({
        canvasContext: context,
        viewport: viewport,
      }).promise;

      // Convert canvas to image data URL with lower quality for smaller size
      const imageData = canvas.toDataURL('image/jpeg', 0.75);
      // Compress the PDF-converted image
      const compressed = await compressImage(imageData, 1920, 0.7);
      setIsConvertingPDF(false);
      return compressed;
    } catch (error) {
      console.error('PDF conversion error:', error);
      setIsConvertingPDF(false);
      toast.error('Failed to process PDF. Please try converting to image first or use a different file.');
      return null;
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploadedFileName(file.name);

    // Check file type
    if (file.type === 'application/pdf') {
      // Handle PDF file
      toast.info("Converting PDF to image...");
      const imageData = await convertPDFToImage(file);
      if (imageData) {
        setCapturedImage(imageData);
        setMode("preview");
        setHasProcessed(false);
        toast.success("PDF converted successfully");
        // Automatically analyze after PDF conversion
        const compressed = await compressImage(imageData, 1920, 0.7);
        setHasProcessed(true);
        onImageCapture(compressed);
      }
    } else if (file.type.startsWith("image/")) {
      // Handle image file
      const reader = new FileReader();
      reader.onload = async (e) => {
        const imageData = e.target?.result as string;
        // Compress uploaded image
        const compressed = await compressImage(imageData);
        setCapturedImage(compressed);
        setMode("preview");
        setHasProcessed(false);
        // Automatically analyze after image upload
        setHasProcessed(true);
        onImageCapture(compressed);
      };
      reader.readAsDataURL(file);
    } else {
      toast.error("Please select an image or PDF file");
      setUploadedFileName(null);
    }
  };

  const handleRetake = () => {
    setCapturedImage(null);
    setUploadedFileName(null);
    setHasProcessed(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setMode("idle");
  };

  const handleConfirm = async () => {
    if (capturedImage && !hasProcessed) {
      // Re-analyze if not already processed (manual re-analyze option)
      const compressed = await compressImage(capturedImage, 1920, 0.7);
      setHasProcessed(true);
      onImageCapture(compressed);
    }
  };

  const handleClose = () => {
    stopCamera();
    setCapturedImage(null);
    setUploadedFileName(null);
    setHasProcessed(false);
    setMode("idle");
  };

  if (mode === "idle") {
    return (
      <div className="space-y-3">
        <h3 className="text-base font-semibold text-foreground">Capture Prescription</h3>
        <div className="grid grid-cols-2 gap-3">
          <Button
            variant="outline"
            className="h-24 flex-col gap-2 hover:border-primary hover:bg-primary/5"
            onClick={startCamera}
            disabled={isProcessing}
          >
            <Camera className="h-6 w-6 text-primary" />
            <span className="text-sm">Camera</span>
          </Button>
          <Button
            variant="outline"
            className="h-24 flex-col gap-2 hover:border-primary hover:bg-primary/5"
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessing}
          >
            <Upload className="h-6 w-6 text-primary" />
            <span className="text-sm">Upload Image/PDF</span>
          </Button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf"
          className="hidden"
          onChange={handleFileUpload}
        />
      </div>
    );
  }

  if (mode === "camera") {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-foreground">Capture Prescription</h3>
          <Button variant="ghost" size="icon" onClick={handleClose}>
            <X className="h-5 w-5" />
          </Button>
        </div>
        <div className="relative aspect-[4/3] bg-black rounded-lg overflow-hidden">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            className="w-full h-full object-cover"
          />
          {!isCameraReady && (
            <div className="absolute inset-0 flex items-center justify-center bg-muted">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/60 to-transparent">
            <div className="flex justify-center">
              <Button
                size="lg"
                className="rounded-full h-16 w-16 p-0"
                onClick={capturePhoto}
                disabled={!isCameraReady}
              >
                <div className="h-12 w-12 rounded-full border-4 border-white" />
              </Button>
            </div>
          </div>
        </div>
        <canvas ref={canvasRef} className="hidden" />
        <p className="text-xs text-muted-foreground text-center">
          Position the prescription clearly in the frame
        </p>
      </div>
    );
  }

  if (mode === "preview") {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-foreground">Review Prescription</h3>
            {uploadedFileName && (
              <p className="text-xs text-muted-foreground mt-1">
                {uploadedFileName.endsWith('.pdf') ? (
                  <span className="flex items-center gap-1">
                    <FileText className="h-3 w-3" />
                    PDF Document
                  </span>
                ) : (
                  'Image File'
                )}
              </p>
            )}
          </div>
          <Button variant="ghost" size="icon" onClick={handleClose} disabled={isProcessing || isConvertingPDF}>
            <X className="h-5 w-5" />
          </Button>
        </div>
        <div className="relative aspect-[4/3] bg-muted rounded-lg overflow-hidden">
          {capturedImage && (
            <img
              src={capturedImage}
              alt="Captured prescription"
              className="w-full h-full object-contain"
            />
          )}
          {(isProcessing || isConvertingPDF) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-background/80 backdrop-blur-sm">
              <Loader2 className="h-10 w-10 animate-spin text-primary mb-3" />
              <p className="text-sm font-medium text-foreground">
                {isConvertingPDF ? "Converting PDF..." : "Analyzing prescription..."}
              </p>
              <p className="text-xs text-muted-foreground">
                {isConvertingPDF ? "Processing PDF document" : "Extracting medicine details"}
              </p>
            </div>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="flex-1 gap-2"
            onClick={handleRetake}
            disabled={isProcessing || isConvertingPDF}
          >
            <RotateCcw className="h-4 w-4" />
            Retake
          </Button>
          <Button
            className="flex-1 gap-2 btn-gradient-primary"
            onClick={handleConfirm}
            disabled={isProcessing || isConvertingPDF}
          >
            {(isProcessing || isConvertingPDF) ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            {isConvertingPDF ? "Converting..." : isProcessing ? "Processing..." : hasProcessed ? "Re-analyze" : "Analyze"}
          </Button>
        </div>
      </div>
    );
  }

  return null;
}
