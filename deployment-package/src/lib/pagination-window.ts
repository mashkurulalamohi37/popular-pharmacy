/** Sliding window of page numbers (max 10 by default), matching list table pagination. */
export function getVisiblePageNumbers(
  currentPage: number,
  totalPages: number,
  maxVisible = 10
): number[] {
  if (totalPages <= 0) return [];
  const count = Math.min(maxVisible, totalPages);

  return Array.from({ length: count }, (_, i) => {
    if (totalPages <= maxVisible) return i + 1;
    if (currentPage <= 5) return i + 1;
    if (currentPage >= totalPages - 4) return totalPages - maxVisible + 1 + i;
    return currentPage - 4 + i;
  });
}
