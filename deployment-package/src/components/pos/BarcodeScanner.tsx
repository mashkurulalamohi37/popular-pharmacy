import { useEffect, useRef, useState, useCallback } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { Button } from "@/components/ui/button";
import { X, Camera, SwitchCamera, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface BarcodeScannerProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (barcode: string) => void;
}

export function BarcodeScanner({ isOpen, onClose, onScan }: BarcodeScannerProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isStartingRef = useRef(false);
  const [isScanning, setIsScanning] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const [isMounted, setIsMounted] = useState(false);
  const beepAudioRef = useRef<HTMLAudioElement | null>(null);

  // Play beep sound on successful scan
  const playBeep = useCallback(() => {
    if (soundEnabled && beepAudioRef.current) {
      beepAudioRef.current.currentTime = 0;
      beepAudioRef.current.play().catch(() => {});
    }
  }, [soundEnabled]);

  const handleScanSuccess = useCallback(
    (decodedText: string) => {
      // Prevent duplicate scans within 2 seconds
      if (lastScanned === decodedText) return;
      
      setLastScanned(decodedText);
      playBeep();
      onScan(decodedText);
      
      // Reset last scanned after 2 seconds
      setTimeout(() => setLastScanned(null), 2000);
    },
    [lastScanned, onScan, playBeep]
  );

  const startScanner = useCallback(async () => {
    // Prevent multiple simultaneous start attempts
    if (isStartingRef.current || isScanning) {
      return;
    }

    const scannerElement = document.getElementById("barcode-scanner-region");
    if (!scannerElement) {
      console.error("Scanner element not found");
      return;
    }

    // Ensure scanner is stopped before starting
    if (scannerRef.current && isScanning) {
      try {
        await scannerRef.current.stop();
        await new Promise(resolve => setTimeout(resolve, 200)); // Brief delay to ensure cleanup
      } catch (err) {
        // If stop fails, create a new instance
        console.warn("Error stopping scanner, creating new instance:", err);
        scannerRef.current = null;
      }
    }

    if (!scannerRef.current) {
      scannerRef.current = new Html5Qrcode("barcode-scanner-region");
    }

    isStartingRef.current = true;
    try {
      await scannerRef.current.start(
        { facingMode },
        {
          fps: 10,
          qrbox: { width: 280, height: 160 },
          aspectRatio: 1.777,
        },
        handleScanSuccess,
        () => {} // Ignore errors during scanning
      );
      setIsScanning(true);
    } catch (err: any) {
      console.error("Failed to start scanner:", err);
      
      // Provide more specific error messages
      const errorMessage = err?.message || err?.toString() || "";
      const errorName = err?.name || "";
      
      if (errorName === "NotAllowedError" || errorMessage.includes("Permission") || errorMessage.includes("dismissed")) {
        toast.error("Camera permission denied. Please allow camera access in your browser settings.");
      } else if (errorName === "NotFoundError" || errorMessage.includes("camera") || errorMessage.includes("device")) {
        toast.error("No camera found. Please connect a camera and try again.");
      } else if (errorMessage.includes("transition") || errorMessage.includes("already")) {
        // Silently handle transition errors - they usually resolve on retry
        console.warn("Scanner state transition issue (likely already running), will retry:", err);
      } else {
        toast.error("Failed to start camera. Please try again.");
      }
      setIsScanning(false);
    } finally {
      isStartingRef.current = false;
    }
  }, [facingMode, handleScanSuccess, isScanning]);

  const stopScanner = useCallback(async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        setIsScanning(false);
      } catch (err: any) {
        // Ignore errors if scanner is already stopped
        const errorMessage = err?.message || err?.toString() || "";
        if (!errorMessage.includes("already stopped") && !errorMessage.includes("NotStartedError")) {
        console.error("Failed to stop scanner:", err);
      }
        // Force reset state even if stop fails
        setIsScanning(false);
      }
    } else {
      setIsScanning(false);
    }
    isStartingRef.current = false;
  }, []);

  const switchCamera = useCallback(async () => {
    await stopScanner();
    // Wait a bit for cleanup before switching
    await new Promise(resolve => setTimeout(resolve, 200));
    setFacingMode((prev) => (prev === "environment" ? "user" : "environment"));
  }, [stopScanner]);

  // Handle dialog mount/unmount
  useEffect(() => {
    if (isOpen) {
      setIsMounted(true);
    } else {
      stopScanner();
      setIsMounted(false);
    }
  }, [isOpen, stopScanner]);

  // Start scanner when mounted
  useEffect(() => {
    if (isMounted && isOpen && !isScanning && !isStartingRef.current) {
      // Delay to ensure DOM is ready after dialog animation
      const timer = setTimeout(() => {
        if (!isStartingRef.current && !isScanning) {
          startScanner();
        }
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [isMounted, isOpen, isScanning, startScanner]);

  // Restart scanner when facing mode changes
  useEffect(() => {
    if (isMounted && isOpen && !isScanning && !isStartingRef.current) {
      const timer = setTimeout(() => {
        if (!isStartingRef.current && !isScanning) {
          startScanner();
        }
      }, 300); // Increased delay to ensure previous stop completes
      return () => clearTimeout(timer);
    }
  }, [facingMode, isMounted, isOpen, isScanning, startScanner]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
        scannerRef.current = null;
      }
    };
  }, []);

  const handleClose = async () => {
    await stopScanner();
    scannerRef.current = null;
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-md p-0 overflow-hidden">
        {/* Hidden audio element for beep sound */}
        <audio
          ref={beepAudioRef}
          src="data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1aWV9iY2FfYGJpaWppaGZkZGZpa2xtbW1tbW1sbGtra2ppaGdmZWRjYmBfXl1cW1pZWFdWVVRTUlFQT05NTExLSkpJSUhIR0dGRkVFRERDQ0JCQUFAQD8/Pj49PTw8Ozs6Ojo5OTg4Nzc2NjU1NDQ0MzMyMjExMDAwLy8uLi0tLCwrKyoqKSkpKCgnJycmJiUlJCQkIyMiIiEhISAgHx8eHh4dHRwcGxsbGhoZGRkYGBcXFxYWFRUVFBQTExMSEhERERAQEA8PDw4ODQ0NDAwLCwsKCgoJCQkICAgHBwcGBgYFBQUEBAQDAwMCAgIBAQEAAAEBAQICAgMDAwQEBAUFBQYGBgcHBwgICAkJCQoKCgsLCwwMDA0NDQ4ODg8PDxAQEBEREREREhITExQUFBUVFhYWFxcXGBgZGRkaGhobGxwcHR0dHh4fHyAgISEiIiMjJCQkJSUmJicnKCgpKSkqKisrLCwtLS4uLy8wMDExMjIzMzQ0NDU1NjY3Nzg4OTk5Ojo7Ozw8PT0+Pj8/QEBBQUJCQ0NERERFRUZGRkdHSEhJSUpKS0tMTE1NTk5PT1BQUVJSUlNUVFVWVldXWFlaWltcXF1eXl9gYWFiY2RkZWZmaGhpamtsbW1ubm9vcHFxcnNzdHV1dnd3eHl5ent7fHx9fn5/gIGBgoODhIWFhoaHiIiJioqLjIyNjo6PkJCRkpKTlJSVlpaXmJiZmpqbnJydnp6foKChoaKjo6SlpaanqKipqqurq6ytra6vr7CxsbKys7O0tba2t7e4ubq6u7u8vb29vr/AwMHCwsPDxMXFxsfHyMjJycrLy8zMzc7Oz8/Q0dHR0tPT1NTV1dbX19fY2drZ2trb3Nzd3d7e39/g4OHi4uPj5OTl5ubn5+jo6enq6uvr7O3t7u7v8PDw8fLy8/Pz9PX19vb39/j5+fn6+/v8/Pz9/v7/"
          preload="auto"
        />
        
        <DialogHeader className="p-4 border-b border-border">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Camera className="h-5 w-5 text-primary" />
              <DialogTitle>Scan Barcode</DialogTitle>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => setSoundEnabled(!soundEnabled)}
              >
                {soundEnabled ? (
                  <Volume2 className="h-4 w-4" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={switchCamera}
              >
                <SwitchCamera className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Scanner viewport */}
        <div className="relative bg-black min-h-[300px]">
          <div id="barcode-scanner-region" className="w-full" />
          
          {/* Scanning overlay */}
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="relative w-72 h-40">
                {/* Corner markers */}
                <div className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-primary" />
                <div className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-primary" />
                <div className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-primary" />
                <div className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-primary" />
                
                {/* Scanning line animation */}
                <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-primary to-transparent animate-pulse" 
                     style={{ animation: 'scan-line 2s ease-in-out infinite' }} />
              </div>
            </div>
          </div>
        </div>

        {/* Instructions */}
        <div className="p-4 bg-muted/30">
          <p className="text-sm text-center text-muted-foreground">
            Position the barcode within the frame. Scanning will happen automatically.
          </p>
          {lastScanned && (
            <div className="mt-2 p-2 bg-success/10 rounded-lg text-center">
              <p className="text-xs text-success font-medium">
                Scanned: {lastScanned}
              </p>
            </div>
          )}
        </div>

        {/* Manual entry option */}
        <div className="p-4 border-t border-border">
          <Button variant="outline" className="w-full" onClick={handleClose}>
            Enter Barcode Manually
          </Button>
        </div>

        <style>{`
          @keyframes scan-line {
            0%, 100% { transform: translateY(0); opacity: 0; }
            50% { transform: translateY(156px); opacity: 1; }
          }
          #barcode-scanner-region video {
            width: 100% !important;
            height: auto !important;
            object-fit: cover;
          }
        `}</style>
      </DialogContent>
    </Dialog>
  );
}
