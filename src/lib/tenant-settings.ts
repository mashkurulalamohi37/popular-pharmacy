export interface PharmacyExtraSettings {
  vatNumber?: string;
  drugLicense?: string;
}

export interface TenantNotificationSettings {
  lowStockAlert: boolean;
  expiryAlert: boolean;
  expiryDays: string;
  emailNotifications: boolean;
}

export interface TenantSecuritySettings {
  requirePinForSales: boolean;
  autoLogout: boolean;
  logoutMinutes: string;
  twoFactorAuth: boolean;
}

export interface TenantHospitalSettings {
  hospitalModeEnabled: boolean;
  enableOpd: boolean;
  enablePrescriptions: boolean;
}

export interface TenantReceiptSettings {
  headerTitle: string;
  tagline: string;
  headerNote: string;
  footerMessage: string;
  returnPolicy: string;
  paperSize: "80mm" | "58mm" | "a4";
  showLogo: boolean;
  showAddress: boolean;
  showPhone: boolean;
  showDrugLicense: boolean;
  showVatNumber: boolean;
  showBatchNumber: boolean;
}

export const DEFAULT_HOSPITAL_SETTINGS: TenantHospitalSettings = {
  hospitalModeEnabled: false,
  enableOpd: false,
  enablePrescriptions: false,
};

export const DEFAULT_RECEIPT_SETTINGS: TenantReceiptSettings = {
  headerTitle: "",
  tagline: "Your Health, Our Priority",
  headerNote: "",
  footerMessage: "Thank you for your purchase! Get well soon!",
  returnPolicy: "Medicines once sold cannot be returned without original receipt.",
  paperSize: "80mm",
  showLogo: true,
  showAddress: true,
  showPhone: true,
  showDrugLicense: true,
  showVatNumber: true,
  showBatchNumber: true,
};

export const DEFAULT_NOTIFICATION_SETTINGS: TenantNotificationSettings = {
  lowStockAlert: true,
  expiryAlert: true,
  expiryDays: "30",
  emailNotifications: false,
};

export const DEFAULT_SECURITY_SETTINGS: TenantSecuritySettings = {
  requirePinForSales: false,
  autoLogout: true,
  logoutMinutes: "30",
  twoFactorAuth: false,
};

export function parseNotificationSettings(
  flags: Record<string, unknown> | undefined
): TenantNotificationSettings {
  const raw = flags?.notifications;
  if (!raw || typeof raw !== "object") return { ...DEFAULT_NOTIFICATION_SETTINGS };
  const n = raw as Record<string, unknown>;
  return {
    lowStockAlert: n.lowStockAlert !== false,
    expiryAlert: n.expiryAlert !== false,
    expiryDays: String(n.expiryDays ?? "30"),
    emailNotifications: Boolean(n.emailNotifications),
  };
}

export function parseSecuritySettings(
  flags: Record<string, unknown> | undefined
): TenantSecuritySettings {
  const raw = flags?.security;
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SECURITY_SETTINGS };
  const s = raw as Record<string, unknown>;
  return {
    requirePinForSales: Boolean(s.requirePinForSales),
    autoLogout: s.autoLogout !== false,
    logoutMinutes: String(s.logoutMinutes ?? "30"),
    twoFactorAuth: Boolean(s.twoFactorAuth),
  };
}

export function parsePharmacyExtraSettings(
  flags: Record<string, unknown> | undefined
): PharmacyExtraSettings {
  const raw = flags?.pharmacy;
  if (!raw || typeof raw !== "object") return {};
  const p = raw as Record<string, unknown>;
  return {
    vatNumber: p.vatNumber ? String(p.vatNumber) : "",
    drugLicense: p.drugLicense ? String(p.drugLicense) : "",
  };
}

export function parseHospitalSettings(
  flags: Record<string, unknown> | undefined
): TenantHospitalSettings {
  const raw = flags?.hospital;
  if (!raw || typeof raw !== "object") return { ...DEFAULT_HOSPITAL_SETTINGS };
  const h = raw as Record<string, unknown>;
  const hospitalModeEnabled = Boolean(h.hospitalModeEnabled);
  return {
    hospitalModeEnabled,
    enableOpd: hospitalModeEnabled && h.enableOpd !== false,
    enablePrescriptions: hospitalModeEnabled && h.enablePrescriptions !== false,
  };
}

export function parseReceiptSettings(
  flags: Record<string, unknown> | undefined
): TenantReceiptSettings {
  const raw = flags?.receipt;
  if (!raw || typeof raw !== "object") return { ...DEFAULT_RECEIPT_SETTINGS };
  const r = raw as Record<string, unknown>;
  const ps = r.paperSize === "58mm" || r.paperSize === "a4" ? r.paperSize : "80mm";
  return {
    headerTitle: r.headerTitle != null ? String(r.headerTitle) : "",
    tagline: r.tagline != null ? String(r.tagline) : DEFAULT_RECEIPT_SETTINGS.tagline,
    headerNote: r.headerNote != null ? String(r.headerNote) : "",
    footerMessage: r.footerMessage != null ? String(r.footerMessage) : DEFAULT_RECEIPT_SETTINGS.footerMessage,
    returnPolicy: r.returnPolicy != null ? String(r.returnPolicy) : DEFAULT_RECEIPT_SETTINGS.returnPolicy,
    paperSize: ps,
    showLogo: r.showLogo !== false,
    showAddress: r.showAddress !== false,
    showPhone: r.showPhone !== false,
    showDrugLicense: r.showDrugLicense !== false,
    showVatNumber: r.showVatNumber !== false,
    showBatchNumber: r.showBatchNumber !== false,
  };
}

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

/** Read an image file as a data URL for tenant logo_url storage. */
export function readImageFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!ACCEPTED_TYPES.includes(file.type)) {
      reject(new Error("Use PNG, JPEG, or WebP (max 2 MB)"));
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      reject(new Error("Image must be 2 MB or smaller"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read image"));
    };
    reader.onerror = () => reject(new Error("Could not read image"));
    reader.readAsDataURL(file);
  });
}
