export const REQUISITION_SAME_STORE_ERROR =
  "Requesting store (Req From) and fulfilling store (Req To) must be different locations.";

export function requisitionStoresAreValid(reqFrom: string, reqTo: string): boolean {
  const from = reqFrom.trim();
  const to = reqTo.trim();
  return Boolean(from && to && from !== to);
}

export function requisitionSameStoreSelected(reqFrom: string, reqTo: string): boolean {
  return Boolean(reqFrom && reqTo && reqFrom === reqTo);
}
