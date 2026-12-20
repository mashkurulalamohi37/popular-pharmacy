import { useState, useEffect } from "react";
import { Bell, Building2, ChevronDown, AlertTriangle, PackageX, Clock, ExternalLink, Pill, LogOut, User, Settings as SettingsIcon, Mail, ShieldCheck, MapPin } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { useTenantContext } from "@/contexts/TenantContext";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { useInAppNotifications } from "@/hooks/useInAppNotifications";
import { useAuthContext } from "@/contexts/AuthContext";
import { dispatchSelectedLocationChanged } from "@/lib/selected-location";

const LOCATION_PERSIST_KEY = "selected_location_id";

interface HeaderProps {
  title: string;
  subtitle?: string;
}

interface Location {
  id: string;
  name: string;
  address?: string;
  phone?: string;
  is_active: boolean;
}

export function Header({ title, subtitle }: HeaderProps) {
  const navigate = useNavigate();
  const { user, profile, role, hasRole, signOut } = useAuthContext();
  const isPharmacyAdmin = hasRole(["admin"]);
  const { tenant, tenants, switchTenant } = useTenantContext();
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const {
    items: stockItems,
    badgeCount: stockBadgeCount,
    totalStockAlerts,
    isLoading: stockNotifLoading,
    markReminderRead,
    acknowledgeStockAlerts,
    stockAcknowledged,
    isCustomer,
  } = useInAppNotifications();

  const { data: platformNotifData } = useQuery({
    queryKey: ["tenant-platform-notifications-header"],
    queryFn: () => apiClient.getTenantPlatformNotifications(),
    enabled: isPharmacyAdmin && !isCustomer,
    refetchInterval: 60_000,
  });

  const platformUnread = platformNotifData?.unread_count ?? 0;
  const platformItems = (platformNotifData?.notifications ?? [])
    .filter((n) => !n.is_read)
    .slice(0, 5)
    .map((n) => ({
      id: `platform-${n.id}`,
      type: "platform" as const,
      title: n.title,
      message: n.message,
      createdAt: n.created_at,
      href: "/accounts/platform-notifications",
      read: n.is_read,
      meta: { severity: n.severity },
    }));

  const items = [...platformItems, ...stockItems];
  const badgeCount = platformUnread + stockBadgeCount;
  const isLoading = stockNotifLoading;

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
    enabled: !isCustomer,
  });

  useEffect(() => {
    if (isCustomer) return;
    const saved = localStorage.getItem(LOCATION_PERSIST_KEY);
    if (saved && locations.some((loc) => loc.id === saved)) {
      setSelectedLocationId(saved);
    } else if (locations.length > 0) {
      setSelectedLocationId(locations[0].id);
      localStorage.setItem(LOCATION_PERSIST_KEY, locations[0].id);
    }
  }, [locations, isCustomer]);

  useEffect(() => {
    if (isCustomer || !selectedLocationId) return;
    localStorage.setItem(LOCATION_PERSIST_KEY, selectedLocationId);
    dispatchSelectedLocationChanged(selectedLocationId);
  }, [selectedLocationId, isCustomer]);

  const selectedLocation = locations.find((loc) => loc.id === selectedLocationId) || locations[0];

  const handleLocationChange = (locationId: string) => {
    setSelectedLocationId(locationId);
    toast.success(`Switched to ${locations.find((l) => l.id === locationId)?.name || "location"}`);
  };

  const getAlertIcon = (type: string, itemType: string) => {
    if (itemType === "platform") {
      return <Bell className="h-4 w-4 text-primary" />;
    }
    if (itemType === "reminder") {
      return <Pill className="h-4 w-4 text-primary" />;
    }
    switch (type) {
      case "expired":
        return <AlertTriangle className="h-4 w-4 text-destructive" />;
      case "expiring_soon":
        return <Clock className="h-4 w-4 text-orange-500" />;
      case "out_of_stock":
        return <PackageX className="h-4 w-4 text-muted-foreground" />;
      default:
        return <Bell className="h-4 w-4" />;
    }
  };

  const handleNotificationClick = (item: (typeof items)[0]) => {
    if (item.type === "reminder" && !item.read) {
      markReminderRead(item.id);
    }
    if (item.href) {
      navigate(item.href);
    }
  };

  const viewAllHref = isCustomer
    ? "/customer/notifications"
    : platformUnread > 0
      ? "/accounts/platform-notifications"
      : "/alerts";

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 px-6">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold text-foreground truncate">{title}</h1>
        {subtitle ? (
          <p className="text-sm text-muted-foreground truncate">{subtitle}</p>
        ) : null}
      </div>

      <div className="flex items-center gap-4">
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="relative text-muted-foreground hover:text-foreground"
              title="View notifications"
            >
              <Bell className="h-5 w-5" />
              {badgeCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-[10px] font-semibold text-destructive-foreground">
                  {badgeCount > 9 ? "9+" : badgeCount}
                </span>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80" align="end">
            <div className="flex items-center justify-between mb-3 gap-2">
              <div className="min-w-0">
                <h4 className="font-semibold text-sm">
                  {isCustomer ? "Reminder notifications" : "Notifications"}
                </h4>
                {!isCustomer && (platformUnread > 0 || totalStockAlerts > 0) && (
                  <p className="text-[11px] text-muted-foreground">
                    {platformUnread > 0
                      ? `${platformUnread} platform alert${platformUnread === 1 ? "" : "s"}`
                      : null}
                    {platformUnread > 0 && totalStockAlerts > 0 ? " · " : null}
                    {totalStockAlerts > 0
                      ? `${totalStockAlerts} batch alert${totalStockAlerts === 1 ? "" : "s"}`
                      : null}
                  </p>
                )}
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 text-xs"
                onClick={() => {
                  if (!isCustomer) {
                    acknowledgeStockAlerts();
                  }
                  navigate(viewAllHref);
                }}
              >
                View All
                <ExternalLink className="h-3 w-3 ml-1" />
              </Button>
            </div>
            <div className="max-h-96 overflow-y-auto space-y-2">
              {isLoading ? (
                <p className="text-sm text-muted-foreground text-center py-4">Loading…</p>
              ) : items.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  {stockAcknowledged && !isCustomer
                    ? "All stock alerts reviewed. Badge clears until new alerts appear."
                    : "No notifications"}
                </p>
              ) : (
                items.map((item) => (
                  <div
                    key={item.id}
                    className={cn(
                      "flex items-start gap-3 p-2 rounded-md hover:bg-accent cursor-pointer",
                      item.type === "reminder" && !item.read && "bg-primary/5"
                    )}
                    onClick={() => handleNotificationClick(item)}
                  >
                    {getAlertIcon(
                      String(item.meta?.alertType ?? ""),
                      item.type
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{item.title}</p>
                      <p className="text-xs text-muted-foreground line-clamp-2">{item.message}</p>
                      {item.subtitle ? (
                        <p className="text-xs text-muted-foreground/80 mt-0.5 truncate">
                          {item.subtitle}
                        </p>
                      ) : null}
                      {item.createdAt && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {format(new Date(item.createdAt), "MMM dd, h:mm a")}
                        </p>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </PopoverContent>
        </Popover>

        {!isCustomer && tenants.length > 1 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="gap-2 text-sm font-medium max-w-[200px]">
                <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{tenant?.name || "Organization"}</span>
                <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {tenants.map((t) => (
                <DropdownMenuItem
                  key={t.id}
                  className="cursor-pointer"
                  onClick={async () => {
                    const { error } = await switchTenant(t.id);
                    if (error) toast.error(error.message);
                    else {
                      toast.success(`Switched to ${t.name}`);
                      window.location.reload();
                    }
                  }}
                >
                  <span className="truncate">{t.name}</span>
                  {tenant?.id === t.id ? (
                    <span className="ml-auto text-xs text-primary">✓</span>
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {!isCustomer && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="gap-2 text-sm font-medium">
                <div
                  className={cn(
                    "h-2 w-2 rounded-full",
                    selectedLocation?.is_active ? "bg-success" : "bg-muted-foreground"
                  )}
                />
                {selectedLocation?.name || "Select Branch"}
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {locations.length === 0 ? (
                <div className="px-2 py-1.5 text-sm text-muted-foreground">No locations available</div>
              ) : (
                locations.map((location) => (
                  <DropdownMenuItem
                    key={location.id}
                    onClick={() => handleLocationChange(location.id)}
                    className={cn("cursor-pointer", selectedLocationId === location.id && "bg-accent")}
                  >
                    <div className="flex items-center gap-2 w-full">
                      <div
                        className={cn(
                          "h-2 w-2 rounded-full",
                          location.is_active ? "bg-success" : "bg-muted-foreground"
                        )}
                      />
                      <div className="flex-1">
                        <p className="text-sm font-medium">{location.name}</p>
                        {location.address && (
                          <p className="text-xs text-muted-foreground truncate">{location.address}</p>
                        )}
                      </div>
                      {selectedLocationId === location.id && (
                        <span className="text-xs text-primary">✓</span>
                      )}
                    </div>
                  </DropdownMenuItem>
                ))
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 pl-2 pr-2.5 h-9 text-sm font-medium"
              title="Account & Profile"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-bold">
                {(profile?.display_name || user?.email || "A").slice(0, 2).toUpperCase()}
              </span>
              <span className="hidden md:inline max-w-[120px] truncate">
                {profile?.display_name || "Admin"}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <div className="px-2.5 py-2">
              <p className="text-sm font-semibold text-foreground truncate">
                {profile?.display_name || "Admin User"}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {user?.email || ""}
              </p>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="cursor-pointer gap-2"
              onClick={() => setProfileDialogOpen(true)}
            >
              <User className="h-4 w-4" />
              View Profile
            </DropdownMenuItem>
            {isPharmacyAdmin && !isCustomer && (
              <DropdownMenuItem
                className="cursor-pointer gap-2"
                onClick={() => navigate("/settings")}
              >
                <SettingsIcon className="h-4 w-4" />
                Settings
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="cursor-pointer gap-2 text-destructive focus:text-destructive"
              onClick={() => void signOut()}
            >
              <LogOut className="h-4 w-4" />
              Logout
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Dialog open={profileDialogOpen} onOpenChange={setProfileDialogOpen}>
          <DialogContent className="sm:max-w-md p-0 overflow-hidden gap-0">
            <DialogHeader className="px-6 pt-5 pb-4 border-b border-border/60 bg-muted/20">
              <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
                <User className="h-5 w-5 text-primary" />
                My Profile
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Account and workspace details for the signed-in user.
              </DialogDescription>
            </DialogHeader>

            <div className="px-6 py-5 space-y-5">
              <div className="flex items-center gap-3.5 rounded-xl border border-border/80 bg-secondary/40 p-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-base font-bold shadow-xs">
                  {(profile?.display_name || user?.email || "A").slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-foreground truncate">
                    {profile?.display_name || "Admin User"}
                  </p>
                  <p className="text-xs font-medium text-primary capitalize mt-0.5">
                    {role || "admin"}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-border/80 divide-y divide-border/70 bg-card text-sm">
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <span className="flex items-center gap-2 text-muted-foreground shrink-0">
                    <Mail className="h-4 w-4 text-primary/80" /> Email
                  </span>
                  <span className="font-medium text-foreground truncate text-right">
                    {user?.email || "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <span className="flex items-center gap-2 text-muted-foreground shrink-0">
                    <ShieldCheck className="h-4 w-4 text-primary/80" /> Role
                  </span>
                  <span className="font-medium capitalize text-foreground text-right">
                    {role || "admin"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <span className="flex items-center gap-2 text-muted-foreground shrink-0">
                    <Building2 className="h-4 w-4 text-primary/80" /> Organization
                  </span>
                  <span className="font-medium text-foreground truncate text-right">
                    {tenant?.name || "MediFlow Pharmacy"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <span className="flex items-center gap-2 text-muted-foreground shrink-0">
                    <MapPin className="h-4 w-4 text-primary/80" /> Active Branch
                  </span>
                  <span className="font-medium text-foreground truncate text-right">
                    {selectedLocation?.name || "Main Pharmacy Store"}
                  </span>
                </div>
              </div>
            </div>

            <DialogFooter className="px-6 py-3.5 border-t border-border/60 bg-muted/20 flex items-center justify-between sm:justify-between gap-2">
              <Button
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive hover:bg-destructive/5 border-destructive/30 gap-1.5"
                onClick={() => {
                  setProfileDialogOpen(false);
                  void signOut();
                }}
              >
                <LogOut className="h-3.5 w-3.5" />
                Logout
              </Button>
              <Button size="sm" onClick={() => setProfileDialogOpen(false)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </header>
  );
}
