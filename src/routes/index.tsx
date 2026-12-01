import { createFileRoute, Link } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS, ChartBox, TOOLTIP_STYLE } from "@/components/dx/chart";
import { Empty, Notice, PageHeader, Panel, PriorityTag, Stat, StatusDot, Tag } from "@/components/dx/ui";
import { Button } from "@/components/ui/button";
import { fmtClock, fmtTime, pageHead } from "@/lib/disaster/format";
import { useAssessment, useDetectorStatus } from "@/lib/disaster/hooks";
import { useStore } from "@/lib/disaster/store";
import { RESOURCE_LABELS, RESOURCE_SHORT, SEVERITY_LABELS, type ObjectCategory, type ResourceType, type Severity } from "@/lib/disaster/types";

// The home route ships no og:image, so hosting can supply the project's social preview.
export const Route = createFileRoute("/")({
  head: () => pageHead("Command Centre", "Live overview of detections, damage, risk and response capacity for the current incident."),
  component: CommandCentre,
});

const SEVERITY_COLORS = ["var(--chart-5)", "var(--chart-1)", "var(--chart-4)", "var(--chart-2)", "var(--chart-3)"];
const CATEGORIES: Array<{ key: ObjectCategory; label: string }> = [
  { key: "person", label: "People" },
  { key: "vehicle", label: "Vehicles" },
  { key: "building", label: "Buildings" },
  { key: "infrastructure", label: "Infrastructure" },
];

function CommandCentre() {
  const { state, sites, actions } = useStore();
  const { ranked, index } = useAssessment();
  const model = useDetectorStatus();
  const count = (c: ObjectCategory) => state.detections.filter((d) => d.category === c);
  const split = (c: ObjectCategory) => {
    const all = count(c);
    const fromModel = all.filter((d) => d.origin === "model").length;
    return `${fromModel} model · ${all.length - fromModel} sample`;
  };
  const critical = ranked.filter((r) => r.priority === "Critical");
  const teams = state.resources.filter((r) => r.type === "rescue_team" || r.type === "medical_team").reduce((s, r) => s + r.available, 0);
  const visual = state.evidence.filter((e) => e.kind !== "geodata");
  const analysed = visual.filter((e) => e.status === "analysed").length;
  const agentsDone = state.pipeline ? state.pipeline.reports.filter((r) => r.status !== "failed").length : 0;

  const severityData = ([1, 2, 3, 4, 5] as Severity[]).map((s) => ({ name: SEVERITY_LABELS[s], value: sites.filter((x) => x.damageSeverity === s).length })).filter((d) => d.value > 0);
  const detectionData = CATEGORIES.map((c) => ({
    name: c.label,
    Model: count(c.key).filter((d) => d.origin === "model").length,
    Sample: count(c.key).filter((d) => d.origin !== "model").length,
  }));
  const trend = state.riskHistory.map((r) => ({ time: fmtClock(r.at), index: r.index, origin: r.origin }));
  const resourceData = (Object.keys(RESOURCE_LABELS) as ResourceType[]).map((t) => {
    const pools = state.resources.filter((r) => r.type === t);
    const total = pools.reduce((s, r) => s + r.total, 0);
    const available = pools.reduce((s, r) => s + r.available, 0);
    return { name: RESOURCE_SHORT[t], Available: total ? Math.round((available / total) * 100) : 0, Committed: total ? 100 - Math.round((available / total) * 100) : 0, total };
  }).filter((d) => d.total > 0);

  return (
    <>
      <PageHeader
        title="Command Centre"
        description="One view of what has been detected, how severe it is and what capacity is available. Figures update as evidence is analysed."
        actions={
          <>
            <Button asChild variant="outline"><Link to="/evidence">Add evidence</Link></Button>
            <Button asChild><Link to="/agents">Run AI agents</Link></Button>
          </>
        }
      />
      {state.sampleLoaded ? (
        <div className="mb-5">
          <Notice tone="warning" title="Sample scenario loaded">
            Figures marked sample come from a simulated flood exercise, not from AI analysis or a real event.{" "}
            <button type="button" className="font-medium underline underline-offset-2" onClick={actions.clearSample}>Remove sample data</button>
          </Notice>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="People detected" value={count("person").length} sub={split("person")} tone="warning" />
        <Stat label="Vehicles detected" value={count("vehicle").length} sub={split("vehicle")} tone="info" />
        <Stat label="Buildings detected" value={count("building").length} sub={split("building")} tone="info" />
        <Stat label="Damaged infrastructure" value={count("infrastructure").length} sub={split("infrastructure")} tone="critical" />
        <Stat label="Critical-risk locations" value={critical.length} sub={`of ${ranked.length} scored`} tone={critical.length ? "critical" : "success"} />
        <Stat label="Affected area" value={`${sites.reduce((s, x) => s + x.areaKm2, 0).toFixed(2)}`} sub="km² across recorded locations" />
        <Stat label="AI agents completed" value={`${agentsDone}/6`} sub={state.pipeline ? `Last run ${fmtClock(state.pipeline.finishedAt)}` : "Pipeline not run yet"} tone={state.pipeline ? "success" : "default"} />
        <Stat label="Response teams available" value={teams} sub="Rescue and medical" tone="success" />
        <Stat label="Severity index" value={index === null ? "—" : index} sub="0–100, people-weighted risk" tone={index !== null && index >= 50 ? "critical" : "warning"} />
        <Stat label="Evidence analysed" value={`${analysed}/${visual.length}`} sub="Images and videos" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Disaster severity by location" aside={`${sites.length} locations`}>
          {severityData.length === 0 ? <Empty title="No locations recorded yet" /> : (
            <ChartBox label="Pie chart of locations by damage severity">
              <PieChart>
                <Pie isAnimationActive={false} data={severityData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2} stroke="var(--card)">
                  {severityData.map((d) => <Cell key={d.name} fill={SEVERITY_COLORS[Object.values(SEVERITY_LABELS).indexOf(d.name)] ?? "var(--chart-1)"} />)}
                </Pie>
                <Tooltip {...TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ChartBox>
          )}
        </Panel>
        <Panel title="Detection distribution" aside="Model vs sample records">
          <ChartBox label="Bar chart of detections by class, split into model output and sample records">
            <BarChart data={detectionData}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="name" {...AXIS} />
              <YAxis allowDecimals={false} {...AXIS} />
              <Tooltip {...TOOLTIP_STYLE} cursor={{ fill: "var(--muted)" }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar isAnimationActive={false} dataKey="Model" stackId="a" fill="var(--chart-5)" />
              <Bar isAnimationActive={false} dataKey="Sample" stackId="a" fill="var(--chart-2)" />
            </BarChart>
          </ChartBox>
        </Panel>
        <Panel title="Risk trend" aside="Severity index over time">
          {trend.length === 0 ? <Empty title="No history yet">Each agent pipeline run adds a point.</Empty> : (
            <ChartBox label="Line chart of the severity index over time">
              <LineChart data={trend}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="time" {...AXIS} />
                <YAxis domain={[0, 100]} {...AXIS} />
                <Tooltip {...TOOLTIP_STYLE} formatter={(v, _n, item) => [`${String(v)} (${(item.payload as { origin: string }).origin})`, "Index"]} />
                <Line isAnimationActive={false} type="monotone" dataKey="index" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ChartBox>
          )}
        </Panel>
        <Panel title="Response resources" aside="% available vs committed">
          {resourceData.length === 0 ? <Empty title="No resources on record" /> : (
            <ChartBox label="Stacked bar chart of the share of each resource type that is available">
              <BarChart data={resourceData} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid stroke="var(--border)" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} unit="%" {...AXIS} />
                <YAxis type="category" dataKey="name" width={70} {...AXIS} />
                <Tooltip {...TOOLTIP_STYLE} cursor={{ fill: "var(--muted)" }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar isAnimationActive={false} dataKey="Available" stackId="a" fill="var(--chart-5)" />
                <Bar isAnimationActive={false} dataKey="Committed" stackId="a" fill="var(--chart-4)" />
              </BarChart>
            </ChartBox>
          )}
        </Panel>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Panel title="Critical alerts" aside={<Tag tone={critical.length ? "critical" : "success"}>{critical.length} open</Tag>}>
          {critical.length === 0 ? <p className="text-sm text-muted-foreground">No location is currently scored critical.</p> : (
            <ul className="space-y-3">
              {critical.map((r) => (
                <li key={r.siteId} className="border-l-2 border-critical pl-3">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium"><PriorityTag priority={r.priority} />{r.siteName}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{r.explanation}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Recent activity">
          {state.activity.length === 0 ? <p className="text-sm text-muted-foreground">Nothing has happened in this session yet.</p> : (
            <ol className="space-y-2.5">
              {state.activity.slice(0, 8).map((a) => (
                <li key={a.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-sm">
                  <span className="font-mono text-xs text-muted-foreground" title={fmtTime(a.at)}>{fmtClock(a.at)}</span>
                  <span>{a.message}</span>
                </li>
              ))}
            </ol>
          )}
        </Panel>
        <Panel title="AI processing status">
          <ul className="space-y-3 text-sm">
            <li className="flex items-center justify-between gap-2">
              <span>Object detection model</span>
              <span className="inline-flex items-center gap-1.5 text-xs">
                <StatusDot tone={model === "ready" ? "success" : model === "loading" ? "warning" : model === "unavailable" ? "critical" : "default"} pulse={model === "loading" || model === "ready"} />
                {model === "ready" ? "Ready" : model === "loading" ? "Loading" : model === "unavailable" ? "MODEL NOT CONFIGURED" : "Not loaded yet"}
              </span>
            </li>
            <li className="flex items-center justify-between gap-2"><span>Evidence waiting for analysis</span><span className="font-mono">{visual.length - analysed}</span></li>
            <li className="flex items-center justify-between gap-2"><span>Detections with a position</span><span className="font-mono">{state.detections.filter((d) => d.position).length}/{state.detections.length}</span></li>
            <li className="flex items-center justify-between gap-2"><span>Damage assessments</span><span className="font-mono">{state.damage.length}</span></li>
            <li className="flex items-center justify-between gap-2"><span>Agent pipeline</span><span className="text-xs">{state.pipeline ? `Completed ${fmtClock(state.pipeline.finishedAt)}` : "Idle"}</span></li>
          </ul>
          <Button asChild variant="outline" size="sm" className="mt-4"><Link to="/detection">Open object detection</Link></Button>
        </Panel>
      </div>
    </>
  );
}
