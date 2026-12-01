import { createFileRoute } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, Legend, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS, ChartBox, TOOLTIP_STYLE } from "@/components/dx/chart";
import { Empty, OriginTag, PageHeader, Panel, Stat, TD, TH } from "@/components/dx/ui";
import { Input } from "@/components/ui/input";
import { pageHead } from "@/lib/disaster/format";
import { useAssessment } from "@/lib/disaster/hooks";
import { useStore } from "@/lib/disaster/store";
import { RESOURCE_LABELS, RESOURCE_SHORT, type ResourceType } from "@/lib/disaster/types";

export const Route = createFileRoute("/resources")({
  head: () => pageHead("Resource Allocation", "Track teams, vehicles and supplies, and see how they cover the recommended response."),
  component: ResourcesPage,
});

const TYPES = Object.keys(RESOURCE_LABELS) as ResourceType[];

function ResourcesPage() {
  const { state, actions } = useStore();
  const { plan } = useAssessment();
  const base = new Map(state.facilities.map((f) => [f.id, f.name]));
  const chart = TYPES.filter((t) => t !== "relief_kit").map((t) => ({ name: RESOURCE_SHORT[t], Recommended: plan.totals[t].allocated, Unallocated: plan.remaining[t], Short: plan.totals[t].shortfall }));
  const kits = plan.totals.relief_kit;
  return (
    <>
      <PageHeader title="Resource Allocation" description="Update what is available and see at once how it covers the recommended response. Allocation follows priority order." />
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Resource pools" value={state.resources.length} tone="info" />
        <Stat label="Units recommended" value={Object.values(plan.totals).reduce((s, t) => s + t.allocated, 0)} sub="Covered by availability" tone="success" />
        <Stat label="Units short" value={Object.values(plan.totals).reduce((s, t) => s + t.shortfall, 0)} tone="critical" />
        <Stat label="Relief kits" value={`${kits.allocated}/${kits.available}`} sub={kits.shortfall ? `${kits.shortfall} short` : "Recommended of available"} tone="warning" />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Inventory" aside="Edit availability">
          {state.resources.length === 0 ? <Empty title="No resources on record">Load the sample scenario in Settings to see how allocation works.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse">
                <thead><tr className="border-b"><th className={TH}>Resource</th><th className={TH}>Base</th><th className={TH}>Total</th><th className={TH}>Available</th><th className={TH}>Origin</th></tr></thead>
                <tbody>
                  {state.resources.map((r) => (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className={TD}><span className="font-medium">{r.name}</span><br /><span className="text-xs text-muted-foreground">{RESOURCE_LABELS[r.type]}</span></td>
                      <td className={`${TD} text-xs`}>{r.baseId ? (base.get(r.baseId) ?? "—") : "—"}</td>
                      <td className={`${TD} font-mono`}>{r.total}</td>
                      <td className={TD}>
                        <label htmlFor={`avail-${r.id}`} className="sr-only">Available {r.name}</label>
                        <Input id={`avail-${r.id}`} type="number" min={0} max={r.total} className="h-8 w-24 font-mono" value={r.available} onChange={(e) => actions.setResourceAvailable(r.id, Number(e.target.value) || 0)} />
                      </td>
                      <td className={TD}><OriginTag origin={r.origin} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel title="Coverage of recommendations" aside="Relief kits shown above">
          <ChartBox label="Stacked bar chart of recommended, unallocated and short units per resource type" height={300}>
            <BarChart data={chart}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="name" {...AXIS} interval={0} />
              <YAxis allowDecimals={false} {...AXIS} />
              <Tooltip {...TOOLTIP_STYLE} cursor={{ fill: "var(--muted)" }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar isAnimationActive={false} dataKey="Recommended" stackId="a" fill="var(--chart-1)" />
              <Bar isAnimationActive={false} dataKey="Unallocated" stackId="a" fill="var(--chart-5)" />
              <Bar isAnimationActive={false} dataKey="Short" stackId="a" fill="var(--chart-3)" />
            </BarChart>
          </ChartBox>
        </Panel>
      </div>
    </>
  );
}
