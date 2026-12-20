import { StepsPagination } from "@/components/ui/steps-pagination";
import { cn } from "@/lib/utils";

export interface TablePaginationBarProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  showingFrom: number;
  showingTo: number;
  totalCount: number;
  /** Appended after "of {totalCount} entries", e.g. " · 3 selected" */
  summarySuffix?: string;
  className?: string;
}

/** List footer: entry summary + animated steps pagination (app-themed). */
export function TablePaginationBar({
  currentPage,
  totalPages,
  onPageChange,
  showingFrom,
  showingTo,
  totalCount,
  summarySuffix,
  className,
}: TablePaginationBarProps) {
  if (totalCount <= 0) return null;

  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-t px-4 py-3 sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <div className="text-sm text-muted-foreground">
        Showing {showingFrom} to {showingTo} of {totalCount} entries
        {summarySuffix ? ` ${summarySuffix}` : ""}
      </div>
      <StepsPagination
        currentPage={currentPage}
        totalPages={totalPages}
        onPageChange={onPageChange}
        hideWhenSingle={false}
      />
    </div>
  );
}
