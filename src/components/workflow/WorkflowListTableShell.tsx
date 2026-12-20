import { Fragment } from "react";
import { Loader2 } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { WORKFLOW_UI } from "@/components/workflow/workflow-ui-spec";

export interface WorkflowListTableShellProps {
  headers: React.ReactNode;
  isLoading: boolean;
  isEmpty: boolean;
  emptyColSpan: number;
  emptyMessage?: string;
  pagination?: React.ReactNode;
  children: React.ReactNode;
}

/** `os-panel` table wrapper with loading / empty states and optional pagination footer. */
export function WorkflowListTableShell({
  headers,
  isLoading,
  isEmpty,
  emptyColSpan,
  emptyMessage = "No records found",
  pagination,
  children,
}: WorkflowListTableShellProps) {
  return (
    <div className={WORKFLOW_UI.tablePanel}>
      <Fragment>
        <Table>
          <TableHeader>
            <TableRow className={WORKFLOW_UI.tableHeadRow}>{headers}</TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={emptyColSpan} className="text-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
                </TableCell>
              </TableRow>
            ) : (
              children
            )}
            {!isLoading && isEmpty ? (
              <TableRow>
                <TableCell colSpan={emptyColSpan} className={WORKFLOW_UI.emptyCell}>
                  {emptyMessage}
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
        {!isLoading && !isEmpty && pagination ? pagination : null}
      </Fragment>
    </div>
  );
}

/** Standard “Actions” header cell. */
export function WorkflowActionsHead() {
  return <TableHead className={WORKFLOW_UI.actionsCell}>Actions</TableHead>;
}
