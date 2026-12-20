import { useMemo } from "react";
import { useListPagination } from "@/hooks/useListPagination";

/**
 * Client-side search over list rows (Opening Stock list pattern).
 * @param rows Full result set from the server for the current filters.
 * @param search Current search box value.
 * @param pickSearchText Build a single lowercase haystack per row.
 */
export function useWorkflowClientSearch<T>(
  rows: T[],
  search: string,
  pickSearchText: (row: T) => string,
  pageSize = 10,
  paginationDeps: unknown[] = []
) {
  const visibleRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter((row) => pickSearchText(row).includes(term));
  }, [rows, search, pickSearchText]);

  const pagination = useListPagination(visibleRows, pageSize, [
    search,
    rows.length,
    ...paginationDeps,
  ]);

  return { visibleRows, ...pagination };
}
