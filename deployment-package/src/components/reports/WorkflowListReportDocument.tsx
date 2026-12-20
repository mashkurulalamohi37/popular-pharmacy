import { format } from "date-fns";
import type { ReactNode } from "react";

export interface WorkflowListReportColumn<T> {
  header: string;
  align?: "left" | "right" | "center";
  className?: string;
  render: (row: T, index: number) => ReactNode;
}

export interface WorkflowListReportDocumentProps<T> {
  title: string;
  statusLabel?: string;
  printedAt?: Date;
  rows: T[];
  columns: WorkflowListReportColumn<T>[];
  footerTotalLabel?: string;
  footerTotalValue?: string;
  emptyMessage?: string;
}

function cellAlign(align?: "left" | "right" | "center"): string {
  if (align === "right") return "text-right";
  if (align === "center") return "text-center";
  return "text-left";
}

/**
 * Standard workflow list PDF/print layout (header, bordered table, optional footer total).
 */
export function WorkflowListReportDocument<T>({
  title,
  statusLabel,
  printedAt = new Date(),
  rows,
  columns,
  footerTotalLabel = "Grand Total:",
  footerTotalValue,
  emptyMessage = "No records found",
}: WorkflowListReportDocumentProps<T>) {
  const now = format(printedAt, "dd/MM/yy, h:mm a");
  const heading = statusLabel ? `${title} — ${statusLabel}` : title;

  return (
    <div className="p-8 text-sm print:p-4 font-sans">
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-xl font-semibold">{heading}</h1>
        <div className="text-xs text-muted-foreground">{now}</div>
      </div>

      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="bg-gray-100">
            {columns.map((col) => (
              <th
                key={col.header}
                className={`border px-2 py-1 ${cellAlign(col.align)} ${col.className ?? ""}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr key={idx}>
              {columns.map((col) => (
                <td
                  key={col.header}
                  className={`border px-2 py-1 ${cellAlign(col.align)} ${col.className ?? ""}`}
                >
                  {col.render(row, idx)}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td className="border px-2 py-2 text-center" colSpan={columns.length}>
                {emptyMessage}
              </td>
            </tr>
          )}
        </tbody>
        {rows.length > 0 && footerTotalValue != null && (
          <tfoot>
            <tr className="bg-gray-50 font-semibold">
              <td
                colSpan={Math.max(1, columns.length - 1)}
                className="border px-2 py-1 text-right"
              >
                {footerTotalLabel}
              </td>
              <td className="border px-2 py-1 text-right">{footerTotalValue}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
