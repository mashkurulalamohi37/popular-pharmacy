import { flushSync } from "react-dom";

/**
 * Runs filter/form reset handlers synchronously so React Query (and other effects)
 * see cleared state on the same tick. Avoids calling refetch() before setState commits.
 */
export function runFilterReset(resetFn: () => void): void {
  flushSync(() => {
    resetFn();
  });
}
