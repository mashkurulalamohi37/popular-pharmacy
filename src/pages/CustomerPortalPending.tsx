import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuthContext } from "@/contexts/AuthContext";
import { AuthFormNav } from "@/components/auth/AuthFormNav";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Clock, Building2 } from "lucide-react";
import { toast } from "sonner";

export default function CustomerPortalPending() {
  const { user, customerPortalPending, linkedPharmacy, signOut, loading } = useAuthContext();

  useEffect(() => {
    if (!loading && !customerPortalPending) {
      toast.success("Your customer portal access is active!");
      window.location.assign("/customer/notifications");
    }
  }, [loading, customerPortalPending]);

  const handleCheckStatus = async () => {
    const { data, error } = await apiClient.getCurrentUser();
    if (error) {
      toast.error(error.message || "Could not refresh status");
      return;
    }
    if (!data?.customer_portal_pending) {
      toast.success("Approved! Opening your portal…");
      window.location.assign("/customer/notifications");
    } else {
      toast.message("Still waiting for the pharmacy to approve your customer account.");
    }
  };

  const goToAuth = async () => {
    await signOut();
    window.location.assign("/auth");
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <Card className="w-full max-w-md border-amber-500/30 bg-amber-500/5">
        <CardHeader>
          <AuthFormNav showSignOut={Boolean(user)} onSignOut={goToAuth} />
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-6 w-6 text-amber-600 animate-pulse" />
            Awaiting pharmacy approval
          </CardTitle>
          <CardDescription>
            {linkedPharmacy?.name ? (
              <>
                Your sign-up for <span className="font-medium text-foreground">{linkedPharmacy.name}</span>{" "}
                is pending. The pharmacy will approve your customer portal access before you can view
                reminders and notifications.
              </>
            ) : (
              "Your customer account is pending approval from your pharmacy."
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {linkedPharmacy?.company_code ? (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Building2 className="h-4 w-4" />
              Company ID:{" "}
              <span className="font-mono font-medium text-foreground">{linkedPharmacy.company_code}</span>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void handleCheckStatus()}>
              Check approval status
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/auth">Back to Sign In</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
