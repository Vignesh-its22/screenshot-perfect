import type { ReactElement } from "react";
import { ResponsiveContainer } from "recharts";
import { useHydrated } from "@/lib/disaster/hooks";

/** Charts measure the DOM, so they render only in the browser; the box keeps its height. */
export function ChartBox({ height = 240, label, children }: { height?: number; label: string; children: ReactElement }) {
  const hydrated = useHydrated();
  return (
    <div role="img" aria-label={label} style={{ height }} className="w-full text-xs">
      {hydrated ? (
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      ) : null}
    </div>
  );
}

export const AXIS = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false } as const;
export const TOOLTIP_STYLE = {
  contentStyle: { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6, color: "var(--popover-foreground)", fontSize: 12 },
  itemStyle: { color: "var(--popover-foreground)" },
  labelStyle: { color: "var(--popover-foreground)" },
} as const;
