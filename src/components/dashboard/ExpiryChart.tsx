import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  LabelList,
} from "recharts";
import { Loader2, AlertTriangle, ShieldCheck, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

const BUCKET_CONFIG: Record<
  string,
  { color: string; shortLabel: string; status: string }
> = {
  Expired: {
    color: "#d32f2f",
    shortLabel: "Expired",
    status: "Quarantine",
  },
  "0-30 days": {
    color: "#e54d53",
    shortLabel: "0-30d",
    status: "Critical",
  },
  "31-60 days": {
    color: "#f7be57",
    shortLabel: "31-60d",
    status: "Warning",
  },
  "61-90 days": {
    color: "#3484bf",
    shortLabel: "61-90d",
    status: "Monitor",
  },
  "90+ days": {
    color: "#3d9a3f",
    shortLabel: "90d+",
    status: "Good",
  },
};

interface ExpiryChartProps {
  buckets: Array<{ name: string; value: number }>;
  isLoading?: boolean;
}

export function ExpiryChart({ buckets, isLoading }: ExpiryChartProps) {
  const data = buckets.map((b) => ({
    ...b,
    color: BUCKET_CONFIG[b.name]?.color ?? "#64748b",
    shortLabel: BUCKET_CONFIG[b.name]?.shortLabel ?? b.name,
    status: BUCKET_CONFIG[b.name]?.status ?? "Info",
  }));

  const totalBatches = buckets.reduce((sum, b) => sum + b.value, 0);
  const expiredCount = buckets.find((b) => b.name === "Expired")?.value ?? 0;
  const criticalCount = buckets.find((b) => b.name === "0-30 days")?.value ?? 0;
  const actionRequired = expiredCount + criticalCount;

  return (
    <div className="bg-white dark:bg-card rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 shadow-2xs">
      <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Batch Expiry</h3>
          {actionRequired > 0 ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.2 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
              <AlertTriangle className="h-3 w-3" />
              {actionRequired} Action Required
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.2 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              <ShieldCheck className="h-3 w-3" />
              All Batches Safe
            </span>
          )}
        </div>
        <Link
          to="/alerts"
          className="text-xs font-semibold text-[#3484bf] hover:underline inline-flex items-center gap-0.5"
        >
          View Alerts <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      {isLoading ? (
        <div className="flex h-36 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-[#3484bf]" />
        </div>
      ) : totalBatches === 0 ? (
        <div className="flex flex-col items-center justify-center h-36 text-center">
          <p className="text-xs text-slate-500">No batch expiry data in inventory.</p>
        </div>
      ) : (
        <>
          {/* Segmented Shelf-Life Risk Meter */}
          <div className="mb-2">
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              {data.map((item) => {
                if (item.value === 0) return null;
                const pct = Math.max(4, Math.round((item.value / totalBatches) * 100));
                return (
                  <div
                    key={item.name}
                    style={{ width: `${pct}%`, backgroundColor: item.color }}
                    title={`${item.name}: ${item.value} batches (${pct}%)`}
                  />
                );
              })}
            </div>
          </div>

          {/* Compact Proportional Bar Chart */}
          <div className="h-36 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                margin={{ top: 18, right: 10, left: -25, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="2 2"
                  stroke="#f1f5f9"
                  vertical={false}
                />
                <XAxis
                  dataKey="shortLabel"
                  tick={{ fontSize: 11, fill: "#475569", fontWeight: 600 }}
                  axisLine={{ stroke: "#e2e8f0" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: "#94a3b8" }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const item = payload[0].payload;
                    return (
                      <div className="bg-slate-900 text-white rounded p-2 text-xs shadow-md border border-slate-700">
                        <p className="font-bold">{item.name}</p>
                        <p className="text-slate-300">
                          Batches: <span className="font-bold text-white font-mono">{item.value}</span>
                        </p>
                      </div>
                    );
                  }}
                  cursor={{ fill: "rgba(52, 132, 191, 0.06)" }}
                />
                <Bar
                  dataKey="value"
                  maxBarSize={38}
                  radius={[4, 4, 0, 0]}
                  background={{ fill: "#f8fafc", radius: [4, 4, 0, 0] }}
                >
                  <LabelList
                    dataKey="value"
                    position="top"
                    fill="#334155"
                    fontSize={11}
                    fontWeight={700}
                  />
                  {data.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Compact Breakdown Pills */}
          <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-5 gap-1.5 text-center">
            {data.map((item) => (
              <div
                key={item.name}
                className="p-1 rounded bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800"
              >
                <p className="text-[10px] text-slate-500 truncate font-medium">{item.shortLabel}</p>
                <p
                  className="font-mono font-bold text-xs"
                  style={{ color: item.value > 0 ? item.color : "#64748b" }}
                >
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
