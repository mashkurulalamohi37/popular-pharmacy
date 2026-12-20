import type { CSSProperties } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { getVisiblePageNumbers } from "@/lib/pagination-window";
import { cn } from "@/lib/utils";

export interface StepsPaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  maxVisible?: number;
  className?: string;
  /** When true, renders nothing if totalPages <= 1 */
  hideWhenSingle?: boolean;
  showFirstLast?: boolean;
}

/**
 * Animated step-node pagination (progress line + numbered nodes).
 * Themed via `.pag--steps` in `index.css` using app primary green.
 */
export function StepsPagination({
  currentPage,
  totalPages,
  onPageChange,
  maxVisible = 10,
  className,
  hideWhenSingle = true,
  showFirstLast = true,
}: StepsPaginationProps) {
  if (totalPages <= 0) return null;
  if (hideWhenSingle && totalPages <= 1) return null;

  const pageNumbers = getVisiblePageNumbers(currentPage, totalPages, maxVisible);
  const activeIndex = Math.max(0, pageNumbers.indexOf(currentPage));
  const fillPercent =
    pageNumbers.length <= 1 ? 0 : (activeIndex / (pageNumbers.length - 1)) * 100;

  const atStart = currentPage <= 1;
  const atEnd = currentPage >= totalPages;

  return (
    <div className={cn("pag pag--steps flex items-center gap-2", className)}>
      {showFirstLast ? (
        <button
          type="button"
          className="pag__nav-btn"
          aria-label="First page"
          disabled={atStart}
          onClick={() => onPageChange(1)}
        >
          <ChevronsLeft className="h-4 w-4" aria-hidden />
        </button>
      ) : null}
      <button
        type="button"
        className="pag__nav-btn"
        aria-label="Previous page"
        disabled={atStart}
        onClick={() => onPageChange(Math.max(1, currentPage - 1))}
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
      </button>

      <nav className="pag__steps-wrap" aria-label="Pagination">
        <div
          className="pag__steps-track"
          style={
            {
              "--steps-count": pageNumbers.length,
              "--fill-percent": fillPercent,
            } as CSSProperties
          }
        >
          <div className="pag__steps-line" aria-hidden>
            <div className="pag__steps-fill" />
          </div>
          {pageNumbers.map((pageNum) => {
            const isActive = currentPage === pageNum;
            const isDone = pageNum < currentPage;
            return (
              <button
                key={pageNum}
                type="button"
                className={cn(
                  "pag__step-node",
                  isActive && "pag__step-node--active",
                  isDone && "pag__step-node--done"
                )}
                aria-label={`Page ${pageNum}`}
                aria-current={isActive ? "page" : undefined}
                onClick={() => onPageChange(pageNum)}
              >
                <span>{pageNum}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <button
        type="button"
        className="pag__nav-btn"
        aria-label="Next page"
        disabled={atEnd}
        onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
      >
        <ChevronRight className="h-4 w-4" aria-hidden />
      </button>
      {showFirstLast ? (
        <button
          type="button"
          className="pag__nav-btn"
          aria-label="Last page"
          disabled={atEnd}
          onClick={() => onPageChange(totalPages)}
        >
          <ChevronsRight className="h-4 w-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
