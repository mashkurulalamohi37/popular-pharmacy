import { useEffect, useState } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api-client";
import { useTenantContext } from "@/contexts/TenantContext";
import { LogoUploadField } from "@/components/settings/LogoUploadField";
import { toast } from "sonner";
import { Building2, Loader2, Users, MapPin } from "lucide-react";

export default function OrganizationSettings() {
  const { tenant, plan, usage, refreshTenant, isMotherAccount } = useTenantContext();
  const [name, setName] = useState("");
  const [billingEmail, setBillingEmail] = useState("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoDirty, setLogoDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (tenant) {
      setName(tenant.name);
      setBillingEmail(tenant.billing_email || "");
      setLogoUrl(tenant.logo_url ?? null);
      setLogoDirty(false);
    }
  }, [tenant]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiClient.updateCurrentTenant({
        name: name.trim(),
        billing_email: billingEmail.trim(),
        ...(logoDirty && isMotherAccount ? { logo_url: logoUrl } : {}),
      });
      toast.success("Organization updated");
      setLogoDirty(false);
      await refreshTenant();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <MainLayout title="Organization" subtitle="SaaS workspace · plan and billing">
      <div className="grid gap-6 max-w-3xl">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5" />
              {tenant?.name ?? "Organization"}
            </CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-2">
              <span>
                Workspace: <span className="font-mono">{tenant?.company_code}</span>
              </span>
              {tenant?.status ? (
                <Badge variant="outline" className="capitalize">
                  {tenant.status}
                </Badge>
              ) : null}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isMotherAccount ? (
              <LogoUploadField
                label="Organization logo"
                description="Displayed on the sign-in screen after staff enter your workspace code."
                companyName={name || "Organization"}
                logoUrl={logoUrl}
                onLogoChange={(url) => {
                  setLogoUrl(url);
                  setLogoDirty(true);
                }}
                disabled={saving}
              />
            ) : (
              <p className="text-sm text-muted-foreground rounded-md border p-3">
                Only the organization owner (mother account) can change the company logo. Contact
                your owner or use Settings → Pharmacy for store details.
              </p>
            )}
            <div className="space-y-2">
              <Label htmlFor="orgName">Display name</Label>
              <Input id="orgName" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="billingEmail">Billing email</Label>
              <Input
                id="billingEmail"
                type="email"
                value={billingEmail}
                onChange={(e) => setBillingEmail(e.target.value)}
              />
            </div>
            <Button onClick={() => void handleSave()} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Save changes
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Subscription</CardTitle>
            <CardDescription>
              Plan: <strong>{plan?.name ?? tenant?.plan_code}</strong>
              {tenant?.trial_ends_at ? (
                <span className="block text-xs mt-1">
                  Trial ends: {new Date(tenant.trial_ends_at).toLocaleDateString()}
                </span>
              ) : null}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid sm:grid-cols-2 gap-4">
            <div className="flex items-center gap-3 rounded-lg border p-4">
              <Users className="h-8 w-8 text-muted-foreground" />
              <div>
                <p className="text-sm text-muted-foreground">Users</p>
                <p className="text-lg font-semibold">
                  {usage?.users ?? 0}
                  {plan && plan.max_users >= 0 ? ` / ${plan.max_users}` : " / ∞"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-lg border p-4">
              <MapPin className="h-8 w-8 text-muted-foreground" />
              <div>
                <p className="text-sm text-muted-foreground">Stores / locations</p>
                <p className="text-lg font-semibold">
                  {usage?.locations ?? 0}
                  {plan && plan.max_locations >= 0 ? ` / ${plan.max_locations}` : " / ∞"}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}
