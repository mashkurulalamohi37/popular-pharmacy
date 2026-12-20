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
import { Building2, Bell, Shield, Save, Loader2, Hospital } from "lucide-react";
import { useTenantContext } from "@/contexts/TenantContext";
import { apiClient } from "@/lib/api-client";
import { LogoUploadField } from "@/components/settings/LogoUploadField";
import {
  DEFAULT_HOSPITAL_SETTINGS,
  DEFAULT_NOTIFICATION_SETTINGS,
  DEFAULT_SECURITY_SETTINGS,
  parseHospitalSettings,
  parseNotificationSettings,
  parsePharmacyExtraSettings,
  parseSecuritySettings,
  type TenantHospitalSettings,
  type TenantNotificationSettings,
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

  const [savingPharmacy, setSavingPharmacy] = useState(false);
  const [savingNotifications, setSavingNotifications] = useState(false);
  const [savingSecurity, setSavingSecurity] = useState(false);
  const [savingHospital, setSavingHospital] = useState(false);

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
        <TabsList className="grid w-full grid-cols-4 lg:w-auto lg:inline-flex">
          <TabsTrigger value="pharmacy" className="gap-2">
            <Building2 className="h-4 w-4" />
            <span className="hidden sm:inline">Pharmacy</span>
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
