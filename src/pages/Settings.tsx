import { useEffect, useState } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { Building2, Bell, Shield, Save, Loader2, Hospital, Receipt } from "lucide-react";
import { useTenantContext } from "@/contexts/TenantContext";
import { apiClient } from "@/lib/api-client";
import { LogoUploadField } from "@/components/settings/LogoUploadField";
import { resolveTenantLogoSrc } from "@/lib/tenant-logo";
import {
  DEFAULT_HOSPITAL_SETTINGS,
  DEFAULT_NOTIFICATION_SETTINGS,
  DEFAULT_RECEIPT_SETTINGS,
  DEFAULT_SECURITY_SETTINGS,
  parseHospitalSettings,
  parseNotificationSettings,
  parsePharmacyExtraSettings,
  parseReceiptSettings,
  parseSecuritySettings,
  type TenantHospitalSettings,
  type TenantNotificationSettings,
  type TenantReceiptSettings,
  type TenantSecuritySettings,
} from "@/lib/tenant-settings";

export default function Settings() {
  const { tenant, refreshTenant, loading: tenantLoading } = useTenantContext();

  const [pharmacyName, setPharmacyName] = useState("");
  const [pharmacyAddress, setPharmacyAddress] = useState("");
  const [pharmacyPhone, setPharmacyPhone] = useState("");
  const [pharmacyEmail, setPharmacyEmail] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [vatNumber, setVatNumber] = useState("");
  const [drugLicense, setDrugLicense] = useState("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoDirty, setLogoDirty] = useState(false);

  const [notifications, setNotifications] = useState<TenantNotificationSettings>({
    ...DEFAULT_NOTIFICATION_SETTINGS,
  });
  const [security, setSecurity] = useState<TenantSecuritySettings>({
    ...DEFAULT_SECURITY_SETTINGS,
  });
  const [hospital, setHospital] = useState<TenantHospitalSettings>({
    ...DEFAULT_HOSPITAL_SETTINGS,
  });
  const [receipt, setReceipt] = useState<TenantReceiptSettings>({
    ...DEFAULT_RECEIPT_SETTINGS,
  });

  const [savingPharmacy, setSavingPharmacy] = useState(false);
  const [savingNotifications, setSavingNotifications] = useState(false);
  const [savingSecurity, setSavingSecurity] = useState(false);
  const [savingHospital, setSavingHospital] = useState(false);
  const [savingReceipt, setSavingReceipt] = useState(false);

  useEffect(() => {
    if (!tenant) return;
    setPharmacyName(tenant.name ?? "");
    setPharmacyAddress(tenant.address ?? "");
    setPharmacyPhone(tenant.phone ?? "");
    setPharmacyEmail(tenant.email ?? tenant.billing_email ?? "");
    setContactPerson(tenant.contact_person ?? "");
    setLogoUrl(tenant.logo_url ?? null);
    setLogoDirty(false);

    const extra = parsePharmacyExtraSettings(tenant.feature_flags);
    setVatNumber(extra.vatNumber ?? "");
    setDrugLicense(extra.drugLicense ?? "");
    setNotifications(parseNotificationSettings(tenant.feature_flags));
    setSecurity(parseSecuritySettings(tenant.feature_flags));
    setHospital(parseHospitalSettings(tenant.feature_flags));
    setReceipt(parseReceiptSettings(tenant.feature_flags));
  }, [tenant]);

  const handleSavePharmacy = async () => {
    if (!pharmacyName.trim()) {
      toast.error("Pharmacy name is required");
      return;
    }
    setSavingPharmacy(true);
    try {
      await apiClient.updateCurrentTenant({
        name: pharmacyName.trim(),
        contact_person: contactPerson.trim() || undefined,
        phone: pharmacyPhone.trim() || undefined,
        email: pharmacyEmail.trim() || undefined,
        address: pharmacyAddress.trim() || undefined,
        ...(logoDirty ? { logo_url: logoUrl } : {}),
        pharmacy: {
          vatNumber: vatNumber.trim(),
          drugLicense: drugLicense.trim(),
        },
      });
      toast.success("Pharmacy settings saved");
      setLogoDirty(false);
      await refreshTenant();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingPharmacy(false);
    }
  };

  const handleSaveNotifications = async () => {
    setSavingNotifications(true);
    try {
      await apiClient.updateCurrentTenant({ notifications });
      toast.success("Notification preferences saved");
      await refreshTenant();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingNotifications(false);
    }
  };

  const handleSaveSecurity = async () => {
    setSavingSecurity(true);
    try {
      await apiClient.updateCurrentTenant({ security });
      toast.success("Security settings saved");
      await refreshTenant();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingSecurity(false);
    }
  };

  const handleSaveHospital = async () => {
    setSavingHospital(true);
    try {
      await apiClient.updateCurrentTenant({ hospital });
      toast.success(
        hospital.hospitalModeEnabled
          ? "Hospital & OPD integration enabled"
          : "Standalone pharmacy mode saved (Hospital/OPD hidden)"
      );
      await refreshTenant();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingHospital(false);
    }
  };

  const handleSaveReceipt = async () => {
    setSavingReceipt(true);
    try {
      await apiClient.updateCurrentTenant({ receipt });
      toast.success("Receipt customization saved");
      await refreshTenant();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingReceipt(false);
    }
  };

  if (tenantLoading && !tenant) {
    return (
      <MainLayout title="Settings" subtitle="Configure pharmacy and system preferences">
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          Loading settings…
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout title="Settings" subtitle="Configure pharmacy and system preferences">
      <Tabs defaultValue="pharmacy" className="space-y-6">
        <TabsList className="grid w-full grid-cols-5 lg:w-auto lg:inline-flex">
          <TabsTrigger value="pharmacy" className="gap-2">
            <Building2 className="h-4 w-4" />
            <span className="hidden sm:inline">Pharmacy</span>
          </TabsTrigger>
          <TabsTrigger value="receipt" className="gap-2">
            <Receipt className="h-4 w-4" />
            <span className="hidden sm:inline">Receipt</span>
          </TabsTrigger>
          <TabsTrigger value="hospital" className="gap-2">
            <Hospital className="h-4 w-4" />
            <span className="hidden sm:inline">Hospital &amp; OPD</span>
          </TabsTrigger>
          <TabsTrigger value="notifications" className="gap-2">
            <Bell className="h-4 w-4" />
            <span className="hidden sm:inline">Notifications</span>
          </TabsTrigger>
          <TabsTrigger value="security" className="gap-2">
            <Shield className="h-4 w-4" />
            <span className="hidden sm:inline">Security</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pharmacy">
          <Card>
            <CardHeader>
              <CardTitle>Pharmacy Information</CardTitle>
              <CardDescription>
                Pre-filled from organization registration. Update details and your sign-in logo here.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <LogoUploadField
                companyName={pharmacyName || "Pharmacy"}
                logoUrl={logoUrl}
                onLogoChange={(url) => {
                  setLogoUrl(url);
                  setLogoDirty(true);
                }}
                disabled={savingPharmacy}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="pharmacyName">Pharmacy Name</Label>
                  <Input
                    id="pharmacyName"
                    value={pharmacyName}
                    onChange={(e) => setPharmacyName(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="contactPerson">Contact person</Label>
                  <Input
                    id="contactPerson"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="pharmacyPhone">Phone Number</Label>
                  <Input
                    id="pharmacyPhone"
                    value={pharmacyPhone}
                    onChange={(e) => setPharmacyPhone(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="pharmacyEmail">Email</Label>
                  <Input
                    id="pharmacyEmail"
                    type="email"
                    value={pharmacyEmail}
                    onChange={(e) => setPharmacyEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="pharmacyAddress">Address</Label>
                <Input
                  id="pharmacyAddress"
                  value={pharmacyAddress}
                  onChange={(e) => setPharmacyAddress(e.target.value)}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="vatNumber">VAT Registration Number</Label>
                  <Input
                    id="vatNumber"
                    value={vatNumber}
                    onChange={(e) => setVatNumber(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="drugLicense">Drug License Number</Label>
                  <Input
                    id="drugLicense"
                    value={drugLicense}
                    onChange={(e) => setDrugLicense(e.target.value)}
                  />
                </div>
              </div>

              {tenant?.company_code ? (
                <p className="text-xs text-muted-foreground">
                  Workspace code for staff sign-in:{" "}
                  <span className="font-mono font-medium">{tenant.company_code}</span>
                </p>
              ) : null}

              <Button onClick={() => void handleSavePharmacy()} disabled={savingPharmacy} className="gap-2">
                {savingPharmacy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save Changes
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications">
          <Card>
            <CardHeader>
              <CardTitle>Notification Preferences</CardTitle>
              <CardDescription>Configure how and when you receive alerts</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Low Stock Alerts</Label>
                  <p className="text-sm text-muted-foreground">
                    Get notified when stock falls below reorder level
                  </p>
                </div>
                <Switch
                  checked={notifications.lowStockAlert}
                  onCheckedChange={(v) => setNotifications((n) => ({ ...n, lowStockAlert: v }))}
                />
              </div>

              <Separator />

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Expiry Alerts</Label>
                  <p className="text-sm text-muted-foreground">
                    Get notified about medicines nearing expiry
                  </p>
                </div>
                <Switch
                  checked={notifications.expiryAlert}
                  onCheckedChange={(v) => setNotifications((n) => ({ ...n, expiryAlert: v }))}
                />
              </div>

              {notifications.expiryAlert && (
                <div className="ml-4 space-y-2">
                  <Label>Alert Before Days</Label>
                  <Select
                    value={notifications.expiryDays}
                    onValueChange={(v) => setNotifications((n) => ({ ...n, expiryDays: v }))}
                  >
                    <SelectTrigger className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="30">30 Days</SelectItem>
                      <SelectItem value="60">60 Days</SelectItem>
                      <SelectItem value="90">90 Days</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <Separator />

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Email Notifications</Label>
                  <p className="text-sm text-muted-foreground">Receive alerts via email</p>
                </div>
                <Switch
                  checked={notifications.emailNotifications}
                  onCheckedChange={(v) =>
                    setNotifications((n) => ({ ...n, emailNotifications: v }))
                  }
                />
              </div>

              <Button
                onClick={() => void handleSaveNotifications()}
                disabled={savingNotifications}
                className="gap-2"
              >
                {savingNotifications ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save Changes
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security">
          <Card>
            <CardHeader>
              <CardTitle>Security Settings</CardTitle>
              <CardDescription>Configure security and access control for your workspace</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Require PIN for Sales</Label>
                  <p className="text-sm text-muted-foreground">
                    Staff must enter PIN to complete sales
                  </p>
                </div>
                <Switch
                  checked={security.requirePinForSales}
                  onCheckedChange={(v) =>
                    setSecurity((s) => ({ ...s, requirePinForSales: v }))
                  }
                />
              </div>

              <Separator />

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Auto-logout</Label>
                  <p className="text-sm text-muted-foreground">
                    Automatically log out after inactivity
                  </p>
                </div>
                <Switch
                  checked={security.autoLogout}
                  onCheckedChange={(v) => setSecurity((s) => ({ ...s, autoLogout: v }))}
                />
              </div>

              {security.autoLogout && (
                <div className="ml-4 space-y-2">
                  <Label>Timeout Duration</Label>
                  <Select
                    value={security.logoutMinutes}
                    onValueChange={(v) => setSecurity((s) => ({ ...s, logoutMinutes: v }))}
                  >
                    <SelectTrigger className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="15">15 minutes</SelectItem>
                      <SelectItem value="30">30 minutes</SelectItem>
                      <SelectItem value="60">1 hour</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <Separator />

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Two-Factor Authentication</Label>
                  <p className="text-sm text-muted-foreground">
                    Add extra security to admin accounts (coming soon)
                  </p>
                </div>
                <Switch
                  checked={security.twoFactorAuth}
                  onCheckedChange={(v) => setSecurity((s) => ({ ...s, twoFactorAuth: v }))}
                />
              </div>

              <Button
                onClick={() => void handleSaveSecurity()}
                disabled={savingSecurity}
                className="gap-2"
              >
                {savingSecurity ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save Changes
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="receipt">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Receipt &amp; Invoice Customization</CardTitle>
                <CardDescription>
                  Customize how your company name, logo, contact info, paper size, and footer appear on POS receipts and printed invoices.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Receipt Header Title (optional)</Label>
                    <Input
                      value={receipt.headerTitle}
                      onChange={(e) => setReceipt((r) => ({ ...r, headerTitle: e.target.value }))}
                      placeholder={pharmacyName || "Uses Company Name by default"}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Paper Size</Label>
                    <Select
                      value={receipt.paperSize}
                      onValueChange={(v) =>
                        setReceipt((r) => ({ ...r, paperSize: v as "80mm" | "58mm" | "a4" }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="80mm">80mm Thermal Roll (Standard)</SelectItem>
                        <SelectItem value="58mm">58mm Compact Thermal</SelectItem>
                        <SelectItem value="a4">A4 Full Invoice</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Tagline / Subtitle</Label>
                    <Input
                      value={receipt.tagline}
                      onChange={(e) => setReceipt((r) => ({ ...r, tagline: e.target.value }))}
                      placeholder="Your Health, Our Priority"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Header Note (optional)</Label>
                    <Input
                      value={receipt.headerNote}
                      onChange={(e) => setReceipt((r) => ({ ...r, headerNote: e.target.value }))}
                      placeholder="e.g. Open 24/7 • Genuine Medicines"
                    />
                  </div>
                </div>

                <Separator />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex items-center justify-between rounded-md border p-3">
                    <Label className="cursor-pointer">Show Company Logo</Label>
                    <Switch
                      checked={receipt.showLogo}
                      onCheckedChange={(v) => setReceipt((r) => ({ ...r, showLogo: v }))}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-md border p-3">
                    <Label className="cursor-pointer">Show Address</Label>
                    <Switch
                      checked={receipt.showAddress}
                      onCheckedChange={(v) => setReceipt((r) => ({ ...r, showAddress: v }))}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-md border p-3">
                    <Label className="cursor-pointer">Show Phone Number</Label>
                    <Switch
                      checked={receipt.showPhone}
                      onCheckedChange={(v) => setReceipt((r) => ({ ...r, showPhone: v }))}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-md border p-3">
                    <Label className="cursor-pointer">Show Drug License</Label>
                    <Switch
                      checked={receipt.showDrugLicense}
                      onCheckedChange={(v) => setReceipt((r) => ({ ...r, showDrugLicense: v }))}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-md border p-3">
                    <Label className="cursor-pointer">Show VAT / BIN</Label>
                    <Switch
                      checked={receipt.showVatNumber}
                      onCheckedChange={(v) => setReceipt((r) => ({ ...r, showVatNumber: v }))}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-md border p-3">
                    <Label className="cursor-pointer">Show Batch Numbers</Label>
                    <Switch
                      checked={receipt.showBatchNumber}
                      onCheckedChange={(v) => setReceipt((r) => ({ ...r, showBatchNumber: v }))}
                    />
                  </div>
                </div>

                <Separator />

                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Footer Thank-You Message</Label>
                    <Input
                      value={receipt.footerMessage}
                      onChange={(e) => setReceipt((r) => ({ ...r, footerMessage: e.target.value }))}
                      placeholder="Thank you for your purchase! Get well soon!"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Return Policy / Terms Line</Label>
                    <Input
                      value={receipt.returnPolicy}
                      onChange={(e) => setReceipt((r) => ({ ...r, returnPolicy: e.target.value }))}
                      placeholder="Medicines once sold cannot be returned without original receipt."
                    />
                  </div>
                </div>

                <Button
                  onClick={() => void handleSaveReceipt()}
                  disabled={savingReceipt}
                  className="gap-2"
                >
                  {savingReceipt ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Save Receipt Customization
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Live Receipt Preview</CardTitle>
                <CardDescription>Paper: {receipt.paperSize.toUpperCase()}</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="bg-white text-black border rounded-lg p-4 font-mono text-[11px] shadow-xs space-y-2">
                  <div className="text-center border-b border-dashed border-gray-400 pb-2 space-y-0.5">
                    {receipt.showLogo && resolveTenantLogoSrc(logoUrl) && (
                      <img
                        src={resolveTenantLogoSrc(logoUrl)!}
                        alt="Logo"
                        className="h-10 w-auto mx-auto mb-1 object-contain"
                      />
                    )}
                    <p className="text-sm font-bold uppercase">
                      {receipt.headerTitle.trim() || pharmacyName || "MediFlow Pharmacy"}
                    </p>
                    {receipt.tagline && <p className="text-[10px] text-gray-600">{receipt.tagline}</p>}
                    {receipt.headerNote && <p className="text-[10px] text-gray-700">{receipt.headerNote}</p>}
                    {receipt.showAddress && pharmacyAddress && (
                      <p className="text-[10px] text-gray-600">{pharmacyAddress}</p>
                    )}
                    {receipt.showPhone && pharmacyPhone && (
                      <p className="text-[10px] text-gray-600">Tel: {pharmacyPhone}</p>
                    )}
                    {receipt.showDrugLicense && drugLicense && (
                      <p className="text-[10px] text-gray-600">Drug Lic: {drugLicense}</p>
                    )}
                    {receipt.showVatNumber && vatNumber && (
                      <p className="text-[10px] text-gray-600">VAT/BIN: {vatNumber}</p>
                    )}
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span>Invoice: INV-0001</span>
                    <span>Cash</span>
                  </div>
                  <div className="border-t border-b border-dashed border-gray-400 py-1.5 space-y-1">
                    <div>
                      <p className="font-bold">1stCef 500mg Capsule</p>
                      <div className="flex justify-between text-[10px]">
                        <span>2 x ৳12.00 {receipt.showBatchNumber ? "(B-101)" : ""}</span>
                        <span>৳24.00</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-between font-bold text-xs">
                    <span>NET TOTAL:</span>
                    <span>৳24.00</span>
                  </div>
                  <div className="text-center border-t border-dashed border-gray-400 pt-2 text-[10px] text-gray-600 space-y-0.5">
                    {receipt.footerMessage && <p>{receipt.footerMessage}</p>}
                    {receipt.returnPolicy && <p className="text-[9px]">{receipt.returnPolicy}</p>}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="hospital">
          <Card>
            <CardHeader>
              <CardTitle>Hospital &amp; OPD Integration</CardTitle>
              <CardDescription>
                By default this workspace runs as a standalone pharmacy. Enable hospital integration only if your pharmacy is connected to a hospital or clinic.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Enable Hospital Connection</Label>
                  <p className="text-sm text-muted-foreground">
                    Unlock hospital-connected features (OPD patients and clinical prescription workflows) for this organization
                  </p>
                </div>
                <Switch
                  checked={hospital.hospitalModeEnabled}
                  onCheckedChange={(v) =>
                    setHospital((h) => ({
                      hospitalModeEnabled: v,
                      enableOpd: v ? (h.enableOpd || true) : false,
                      enablePrescriptions: v ? (h.enablePrescriptions || true) : false,
                    }))
                  }
                />
              </div>

              <Separator />

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label className={!hospital.hospitalModeEnabled ? "text-muted-foreground" : undefined}>
                    OPD Patient Module
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    Show the OPD patient registry menu in the sidebar
                  </p>
                </div>
                <Switch
                  disabled={!hospital.hospitalModeEnabled}
                  checked={hospital.hospitalModeEnabled && hospital.enableOpd}
                  onCheckedChange={(v) => setHospital((h) => ({ ...h, enableOpd: v }))}
                />
              </div>

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label className={!hospital.hospitalModeEnabled ? "text-muted-foreground" : undefined}>
                    Hospital Prescription Dashboard
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    Show the clinical Prescription Dashboard under Dashboard navigation
                  </p>
                </div>
                <Switch
                  disabled={!hospital.hospitalModeEnabled}
                  checked={hospital.hospitalModeEnabled && hospital.enablePrescriptions}
                  onCheckedChange={(v) => setHospital((h) => ({ ...h, enablePrescriptions: v }))}
                />
              </div>

              <Button
                onClick={() => void handleSaveHospital()}
                disabled={savingHospital}
                className="gap-2"
              >
                {savingHospital ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save Hospital Settings
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </MainLayout>
  );
}
