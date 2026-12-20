import { useState, useEffect, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import {
  SELECTED_LOCATION_STORAGE_KEY,
  readSelectedLocationId,
  dispatchSelectedLocationChanged,
} from "@/lib/selected-location";

export interface LocationItem {
  id: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  is_active: boolean;
}

export function useActiveLocation() {
  const [selectedLocationId, setSelectedLocationIdState] = useState<string>(() => readSelectedLocationId());

  const { data: locations = [], isLoading } = useQuery<LocationItem[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
    staleTime: 60_000,
  });

  // Keep state in sync with custom window event
  useEffect(() => {
    const handleLocationChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ locationId: string }>;
      if (customEvent.detail?.locationId) {
        setSelectedLocationIdState(customEvent.detail.locationId);
      }
    };
    window.addEventListener("mediflow:selected-location-changed", handleLocationChange);
    return () => {
      window.removeEventListener("mediflow:selected-location-changed", handleLocationChange);
    };
  }, []);

  // When locations load, ensure a valid location is selected
  useEffect(() => {
    if (locations.length === 0) return;
    const currentValid = locations.some((l) => l.id === selectedLocationId);
    if (!currentValid) {
      const defaultId = locations[0].id;
      setSelectedLocationIdState(defaultId);
      localStorage.setItem(SELECTED_LOCATION_STORAGE_KEY, defaultId);
      dispatchSelectedLocationChanged(defaultId);
    }
  }, [locations, selectedLocationId]);

  const setLocation = useCallback((id: string) => {
    setSelectedLocationIdState(id);
    localStorage.setItem(SELECTED_LOCATION_STORAGE_KEY, id);
    dispatchSelectedLocationChanged(id);
  }, []);

  const selectedLocation = locations.find((l) => l.id === selectedLocationId) || locations[0] || null;
  const activeBranchName = selectedLocation?.name || "Main Branch";

  return {
    locations,
    selectedLocationId,
    selectedLocation,
    activeBranchName,
    setLocation,
    isLoading,
  };
}
