/** Must match `Header` `LOCATION_PERSIST_KEY` — persisted default store for stock UIs. */
export const SELECTED_LOCATION_STORAGE_KEY = "selected_location_id";

export function readSelectedLocationId(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(SELECTED_LOCATION_STORAGE_KEY) || "";
}

/** Call when the user switches store so pages like Inventory refetch batches for that location. */
export function dispatchSelectedLocationChanged(locationId: string): void {
  window.dispatchEvent(
    new CustomEvent("mediflow:selected-location-changed", { detail: { locationId } })
  );
}
