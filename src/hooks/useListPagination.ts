import { useEffect, useMemo, useState } from "react";

export const DEFAULT_LIST_PAGE_SIZE = 10;

/**
 * Client-side pagination for in-memory arrays (e.g. filtered table rows).
 * Optionally resets to page 1 when `resetDeps` change (filters, search).
 */
export function useListPagination<T>(
  items: readonly T[],
  itemsPerPage: number = DEFAULT_LIST_PAGE_SIZE,
  resetDeps?: readonly unknown[]
) {
  const [currentPage, setCurrentPage] = useState(1);
  const totalCount = items.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / itemsPerPage) || 1);

  /** Value-based key so we do not depend on a new `resetDeps` array reference every render. */
  const resetKey =
    resetDeps === undefined
      ? undefined
      : (() => {
          try {
            return JSON.stringify(resetDeps);
          } catch {
            return String(resetDeps.length);
          }
        })();

  useEffect(() => {
    if (resetKey === undefined) return;
    setCurrentPage(1);
  }, [resetKey]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const pageItems = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return items.slice(start, start + itemsPerPage);
  }, [items, currentPage, itemsPerPage]);

  const showingFrom = totalCount === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1;
  const showingTo = Math.min(currentPage * itemsPerPage, totalCount);

  return {
    currentPage,
    setCurrentPage,
    itemsPerPage,
    totalPages,
    pageItems,
    totalCount,
    showingFrom,
    showingTo,
  };
}
