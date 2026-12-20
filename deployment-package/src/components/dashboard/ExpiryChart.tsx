import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from "recharts";
import { Loader2 } from "lucide-react";

const BUCKET_COLORS: Record<string, string> = {
  Expired: "hsl(0, 72%, 51%)",
  "0-30 days": "hsl(0, 72%, 51%)",
  "31-60 days": "hsl(38, 92%, 50%)",
  "61-90 days": "hsl(38, 92%, 50%)",
  "90+ days": "hsl(142, 71%, 45%)",
};

interface ExpiryChartProps {
  buckets: Array<{ name: string; value: number }>;
  isLoading?: boolean;
}

export function ExpiryChart({ buckets, isLoading }: ExpiryChartProps) {
  const data = buckets.map((b) => ({
    ...b,
    color: BUCKET_COLORS[b.name] ?? "hsl(var(--muted-foreground))",
  }));
  const hasData = data.some((d) => d.value > 0);

  return (
    <div className="card-elevated p-5 animate-fade-in">
      <div className="mb-4">
        <h3 className="text-base font-semibold text-foreground">Expiry Overview</h3>
        <p className="text-sm text-muted-foreground">Batch distribution by expiry date</p>
      </div>

      {isLoading ? (
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : !hasData ? (
        <p className="text-sm text-muted-foreground h-64 flex items-center justify-center">
          No batch stock data to chart yet.
        </p>
      ) : (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                axisLine={{ stroke: "hsl(var(--border))" }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "hsl(var(--card))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: "8px",
                  fontSize: "12px",
                }}
                cursor={{ fill: "hsl(var(--muted))" }}
              />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {data.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="mt-4 flex items-center justify-center gap-6 text-xs">
        <div className="flex items-center gap-2">
          <div className="h-2.5 w-2.5 rounded-full bg-destructive" />
          <span className="text-muted-foreground">Critical</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-2.5 w-2.5 rounded-full bg-warning" />
          <span className="text-muted-foreground">Warning</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-2.5 w-2.5 rounded-full bg-success" />
          <span className="text-muted-foreground">Safe</span>
        </div>
      </div>
    </div>
  );
}
