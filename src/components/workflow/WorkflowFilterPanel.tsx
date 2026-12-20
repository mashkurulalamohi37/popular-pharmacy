import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WORKFLOW_UI } from "@/components/workflow/workflow-ui-spec";
import { runFilterReset } from "@/lib/run-filter-reset";

export interface WorkflowFilterPanelProps {
  /** First row: typically 4 filter fields (chalan no, dates, store, …). */
  filterFields: React.ReactNode;
  onSearch: () => void;
  onReset: () => void;
  onPrint?: () => void;
  isFetching?: boolean;
  /** e.g. “New document” — rendered after Print in the left toolbar. */
  extraToolbarButtons?: React.ReactNode;
  /** Usually `<WorkflowStatusRadioGroup />`. */
  statusRadios: React.ReactNode;
  searchValue: string;
  onSearchValueChange: (value: string) => void;
  searchPlaceholder?: string;
}

/**
 * Opening Stock–style filter panel: 4-column filters, Search/Reset/Print,
 * status radios + client search on the right.
 */
export function WorkflowFilterPanel({
  filterFields,
  onSearch,
  onReset,
  onPrint,
  isFetching,
  extraToolbarButtons,
  statusRadios,
  searchValue,
  onSearchValueChange,
  searchPlaceholder = "Search records...",
}: WorkflowFilterPanelProps) {
  return (
    <div className={WORKFLOW_UI.filterPanel}>
      <div className={WORKFLOW_UI.filterGrid}>{filterFields}</div>

      <div className={WORKFLOW_UI.toolbarRow}>
        <div className={WORKFLOW_UI.toolbarButtons}>
          <Button
            type="button"
            className={WORKFLOW_UI.btnPrimary}
            onClick={onSearch}
            disabled={isFetching}
          >
            Search
          </Button>
          <Button
            type="button"
            className={WORKFLOW_UI.btnSecondary}
            variant="outline"
            onClick={() => runFilterReset(onReset)}
          >
            Reset
          </Button>
          {onPrint ? (
            <Button
              type="button"
              className={WORKFLOW_UI.btnSecondary}
              variant="outline"
              onClick={onPrint}
            >
              Print
            </Button>
          ) : null}
          {extraToolbarButtons}
        </div>

        <div className={WORKFLOW_UI.toolbarRight}>
          {statusRadios}
          <div className={WORKFLOW_UI.searchInputWrap}>
            <Input
              className={WORKFLOW_UI.input}
              placeholder={searchPlaceholder}
              value={searchValue}
              onChange={(e) => onSearchValueChange(e.target.value)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
