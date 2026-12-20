import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { ScanLine } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type BarcodeDetectorInstance = { detect: (image: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> };
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorInstance;

function getBarcodeDetector(): BarcodeDetectorCtor | null {
  const w = typeof window !== "undefined" ? (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }) : {};
  return w.BarcodeDetector ?? null;
}

export interface BatchNoScanPopoverProps {
  /** Filled when the user uses a USB / Bluetooth scanner (keyboard wedge). */
  batchInputRef: RefObject<HTMLInputElement | null>;
  disabled?: boolean;
  onApply: (raw: string) => void;
  triggerClassName?: string;
  /** Match neighbouring inputs (e.g. h-9 on GRN receive). */
  triggerSize?: "default" | "sm";
  /** Icon-only trigger (e.g. under batch field on GRN). */
  iconOnly?: boolean;
}

/**
 * Compact scan helper: focus field for hardware scanners, optional camera decode (BarcodeDetector).
 */
export function BatchNoScanPopover({
  batchInputRef,
  disabled,
  onApply,
  triggerClassName,
  triggerSize = "default",
  iconOnly = false,
}: BatchNoScanPopoverProps) {
  const [open, setOpen] = useState(false);
  const [camActive, setCamActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    const v = videoRef.current;
    if (v) {
      v.srcObject = null;
    }
    setCamActive(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
    }
  }, [open, stopCamera]);

  const focusForHardwareScanner = () => {
    stopCamera();
    setOpen(false);
    window.setTimeout(() => {
      const el = batchInputRef.current;
      if (el) {
        el.focus();
        el.select();
      }
      toast.message("Scanner ready — scan into Batch No., or type.");
    }, 0);
  };

  useEffect(() => {
    if (!camActive || !open) return;

    const BD = getBarcodeDetector();
    const video = videoRef.current;
    if (!BD || !video) {
      setCamActive(false);
      return;
    }

    const detector = new BD({
      formats: ["code_128", "code_39", "ean_13", "ean_8", "upc_a", "upc_e", "itf", "codabar", "qr_code"],
    });

    let cancelled = false;

    const run = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        video.srcObject = stream;
        await video.play();
      } catch {
        toast.error("Could not open camera. Check permissions or use a USB scanner.");
        setCamActive(false);
        return;
      }

      let lastDetect = 0;
      const loop = async (t: number) => {
        if (cancelled || !videoRef.current) return;
        const v = videoRef.current;
        if (v.readyState >= 2 && t - lastDetect > 280) {
          lastDetect = t;
          try {
            const codes = await detector.detect(v);
            const raw = codes[0]?.rawValue?.trim();
            if (raw) {
              onApply(raw);
              setOpen(false);
              stopCamera();
              toast.success("Batch number filled from scan");
              return;
            }
          } catch {
            /* ignore frame errors */
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    };

    void run();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((x) => x.stop());
      streamRef.current = null;
    };
  }, [camActive, open, onApply, stopCamera]);

  const startCamera = () => {
    if (!getBarcodeDetector()) {
      toast.message("Camera scan needs Chrome or Edge. Use “Scanner / keyboard” instead.");
      return;
    }
    setCamActive(true);
  };

  const onOpenChange = (next: boolean) => {
    if (!next) stopCamera();
    setOpen(next);
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          className={cn(
            "shrink-0 gap-1.5 self-stretch min-h-9 sm:min-h-10",
            triggerSize === "sm" && !iconOnly ? "h-9 px-2.5" : "",
            iconOnly && "h-8 w-8 p-0 min-h-0",
            triggerClassName,
          )}
          title="Scan batch barcode"
        >
          <ScanLine className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
          {!iconOnly ? <span>Scan</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="z-[100] w-80 space-y-3 p-3 text-left"
        align="start"
        side="bottom"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <p className="text-sm leading-snug text-muted-foreground">
          Fill batch from a label: use a USB scanner (types into the field), or the camera where supported.
        </p>
        <Button type="button" variant="secondary" className="w-full" onClick={focusForHardwareScanner}>
          Scanner / keyboard
        </Button>
        {getBarcodeDetector() ? (
          !camActive ? (
            <Button type="button" variant="outline" className="w-full" onClick={startCamera}>
              Camera
            </Button>
          ) : (
            <div className="space-y-2">
              <div className="relative aspect-video overflow-hidden rounded-md border bg-muted">
                <video ref={videoRef} className="h-full w-full object-cover" playsInline muted />
              </div>
              <Button type="button" variant="ghost" size="sm" className="w-full h-8 text-xs" onClick={stopCamera}>
                Stop camera
              </Button>
            </div>
          )
        ) : (
          <p className="text-xs text-muted-foreground">Camera scanning needs Chrome or Edge on desktop or Android.</p>
        )}
      </PopoverContent>
    </Popover>
  );
}
