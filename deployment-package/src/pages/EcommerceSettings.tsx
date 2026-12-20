import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

export default function EcommerceSettings() {
  const queryClient = useQueryClient();
  const [locationId, setLocationId] = useState<string>("");
  const [settings, setSettings] = useState({
    is_enabled: false,
    delivery_radius_km: "",
    min_order_amount: "0",
    delivery_charge: "0",
    auto_sync_inventory: true,
  });

  // Fetch locations
  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  // Load selected location from localStorage
  useEffect(() => {
    const saved = localStorage.getItem("selected_location_id");
    if (saved && locations.some((loc: any) => loc.id === saved)) {
      setLocationId(saved);
    } else if (locations.length > 0) {
      setLocationId(locations[0].id);
    }
  }, [locations]);

  // Fetch settings
  const { data: currentSettings, isLoading, error } = useQuery({
    queryKey: ["ecommerce-settings", locationId],
    queryFn: async () => {
      try {
        return await apiClient.getEcommerceSettings(locationId);
      } catch (err: any) {
        // 404 is expected if settings don't exist yet
        if (err.status !== 404) {
          console.error("Error fetching e-commerce settings:", err);
          toast.error(err.message || "Failed to load settings");
        }
        return null;
      }
    },
    enabled: !!locationId,
    retry: false,
    onSuccess: (data) => {
      if (data) {
        setSettings({
          is_enabled: data.is_enabled || false,
          delivery_radius_km: data.delivery_radius_km?.toString() || "",
          min_order_amount: data.min_order_amount?.toString() || "0",
          delivery_charge: data.delivery_charge?.toString() || "0",
          auto_sync_inventory: data.auto_sync_inventory ?? true,
        });
      }
    },
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => apiClient.createEcommerceSettings(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ecommerce-settings"] });
      toast.success("E-commerce settings created successfully");
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to create settings");
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: any) => apiClient.updateEcommerceSettings(locationId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ecommerce-settings"] });
      toast.success("E-commerce settings updated successfully");
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to update settings");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!locationId) {
      toast.error("Please select a location");
      return;
    }

    const data = {
      location_id: locationId,
      is_enabled: settings.is_enabled,
      delivery_radius_km: settings.delivery_radius_km ? parseFloat(settings.delivery_radius_km) : null,
      min_order_amount: parseFloat(settings.min_order_amount) || 0,
      delivery_charge: parseFloat(settings.delivery_charge) || 0,
      auto_sync_inventory: settings.auto_sync_inventory,
    };

    if (currentSettings) {
      updateMutation.mutate(data);
    } else {
      createMutation.mutate(data);
    }
  };

  if (isLoading) {
    return (
      <MainLayout>
        <div className="container mx-auto p-6 space-y-6">
          <Skeleton className="h-12 w-64" />
          <Skeleton className="h-96 w-full" />
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="container mx-auto p-6 space-y-6">
        <div>
          <h1 className="text-3xl font-bold">E-commerce Settings</h1>
          <p className="text-muted-foreground mt-2">
            Configure e-commerce settings for your pharmacy location
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>General Settings</CardTitle>
            <CardDescription>
              Enable and configure e-commerce functionality for this location
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="location">Location</Label>
                <Select value={locationId} onValueChange={setLocationId}>
                  <SelectTrigger id="location">
                    <SelectValue placeholder="Select location" />
                  </SelectTrigger>
                  <SelectContent>
                    {locations.map((loc: any) => (
                      <SelectItem key={loc.id} value={loc.id}>
                        {loc.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="enabled">Enable E-commerce</Label>
                  <p className="text-sm text-muted-foreground">
                    Turn on e-commerce functionality for this location
                  </p>
                </div>
                <Switch
                  id="enabled"
                  checked={settings.is_enabled}
                  onCheckedChange={(checked) =>
                    setSettings({ ...settings, is_enabled: checked })
                  }
                />
              </div>

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="auto-sync">Auto Sync Inventory</Label>
                  <p className="text-sm text-muted-foreground">
                    Automatically sync inventory products to e-commerce
                  </p>
                </div>
                <Switch
                  id="auto-sync"
                  checked={settings.auto_sync_inventory}
                  onCheckedChange={(checked) =>
                    setSettings({ ...settings, auto_sync_inventory: checked })
                  }
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="delivery-radius">Delivery Radius (km)</Label>
                  <Input
                    id="delivery-radius"
                    type="number"
                    step="0.1"
                    value={settings.delivery_radius_km}
                    onChange={(e) =>
                      setSettings({ ...settings, delivery_radius_km: e.target.value })
                    }
                    placeholder="e.g., 10"
                  />
                  <p className="text-xs text-muted-foreground">
                    Maximum delivery distance in kilometers
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="min-order">Minimum Order Amount</Label>
                  <Input
                    id="min-order"
                    type="number"
                    step="0.01"
                    value={settings.min_order_amount}
                    onChange={(e) =>
                      setSettings({ ...settings, min_order_amount: e.target.value })
                    }
                    placeholder="0.00"
                  />
                  <p className="text-xs text-muted-foreground">
                    Minimum order value to qualify for free delivery
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="delivery-charge">Delivery Charge</Label>
                  <Input
                    id="delivery-charge"
                    type="number"
                    step="0.01"
                    value={settings.delivery_charge}
                    onChange={(e) =>
                      setSettings({ ...settings, delivery_charge: e.target.value })
                    }
                    placeholder="0.00"
                  />
                  <p className="text-xs text-muted-foreground">
                    Standard delivery charge for orders below minimum
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-4">
                <Button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                >
                  {(createMutation.isPending || updateMutation.isPending) && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  <Save className="mr-2 h-4 w-4" />
                  {currentSettings ? "Update Settings" : "Create Settings"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}
