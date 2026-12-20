import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { resolveTenantLogoSrc, DEFAULT_TENANT_LOGO_PATH } from "@/lib/tenant-logo";
import { readImageFileAsDataUrl } from "@/lib/tenant-settings";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

interface LogoUploadFieldProps {
  label?: string;
  description?: string;
  companyName: string;
  logoUrl: string | null;
  onLogoChange: (dataUrl: string | null) => void;
  disabled?: boolean;
}

export function LogoUploadField({
  label = "Company logo",
  description = "Shown on sign-in after workspace verification. PNG, JPEG, or WebP up to 2 MB.",
  companyName,
  logoUrl,
  onLogoChange,
  disabled,
}: LogoUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);

  const previewSrc =
    resolveTenantLogoSrc(logoUrl) ?? DEFAULT_TENANT_LOGO_PATH;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      onLogoChange(dataUrl);
      toast.success("Logo ready — save to apply");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid image");
    } finally {
      setReading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-3 rounded-lg border border-dashed p-4">
      <div>
        <Label>{label}</Label>
        <p className="text-sm text-muted-foreground mt-1">{description}</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-lg border bg-muted">
          <img
            src={previewSrc}
            alt={`${companyName} logo`}
            className="max-h-full max-w-full object-contain"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            disabled={disabled || reading}
            onChange={(e) => void handleFile(e.target.files?.[0])}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || reading}
            onClick={() => inputRef.current?.click()}
          >
            {reading ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <ImagePlus className="h-4 w-4 mr-2" />
            )}
            Upload image
          </Button>
          {logoUrl ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled || reading}
              onClick={() => onLogoChange(null)}
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Remove
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
