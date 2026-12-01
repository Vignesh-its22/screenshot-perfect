import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { AnnotatedImage } from "@/components/dx/annotated-image";
import { AXIS, ChartBox, TOOLTIP_STYLE } from "@/components/dx/chart";
import { Empty, Field, Notice, OriginTag, PageHeader, Panel, SELECT, SeverityTag, TD, TH } from "@/components/dx/ui";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { loadRaster } from "@/lib/disaster/browser-image";
import { fmtTime, pageHead } from "@/lib/disaster/format";
import { gridMean, severityFromWater, WATER_SEVERITY_BANDS, waterGrid } from "@/lib/disaster/image-analysis";
import { useNewId, useStore } from "@/lib/disaster/store";
import { SEVERITY_LABELS, type DamageGrid, type Severity } from "@/lib/disaster/types";

export const Route = createFileRoute("/damage")({
  head: () => pageHead("Damage Assessment", "Estimate flood extent in imagery and record damage severity for each location."),
  component: DamagePage,
});

const LEVELS: Severity[] = [1, 2, 3, 4, 5];
const COLORS = ["var(--chart-5)", "var(--chart-1)", "var(--chart-4)", "var(--chart-2)", "var(--chart-3)"];

function DamagePage() {
  const { state, sites, actions } = useStore();
  const newId = useNewId();
  const images = state.evidence.filter((e) => e.url && e.width && e.height && e.kind !== "uav_video");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const item = images.find((e) => e.id === selectedId) ?? images[0] ?? null;
  const [estimate, setEstimate] = useState<{ id: string; grid: DamageGrid; fraction: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState<Severity>(3);
  const [note, setNote] = useState("");
  const current = estimate && item && estimate.id === item.id ? estimate : null;
  const saved = item ? state.damage.find((d) => d.evidenceId === item.id) : undefined;
  const grid = current?.grid ?? saved?.grid ?? null;
  const distribution = LEVELS.map((s) => ({ name: `L${s}`, label: SEVERITY_LABELS[s], Locations: sites.filter((x) => x.damageSeverity === s).length }));

  async function run() {
    if (!item?.url) return;
    setBusy(true);
    try {
      const raster = await loadRaster(item.url, 480);
      const g = waterGrid(raster);
      setEstimate({ id: item.id, grid: g, fraction: gridMean(g) });
    } catch {
      toast.error("The image could not be analysed");
    } finally {
      setBusy(false);
    }
  }

  const save = (origin: "heuristic" | "manual") => {
    if (!item) return;
    const severity = origin === "heuristic" && current ? severityFromWater(current.fraction) : manual;
    actions.upsertDamage({
      id: newId("dmg"),
      evidenceId: item.id,
      subject: item.name,
      severity,
      origin,
      confidence: null,
      waterFraction: current?.fraction ?? saved?.waterFraction ?? null,
      explanation:
        origin === "heuristic" && current
          ? `Water-like surface covers about ${(current.fraction * 100).toFixed(0)}% of the image (colour and texture rule), which falls in the level ${severity} band.`
          : note.trim().slice(0, 400) || "Severity set by an analyst after visual review.",
      grid: current?.grid ?? saved?.grid ?? null,
      assessedAt: new Date().toISOString(),
    });
    toast.success("Damage assessment saved");
  };

  return (
    <>
      <PageHeader title="Damage Assessment" description="Estimate how much of an image is under water, then record a damage level. An analyst can always override the estimate." />
      <div className="mb-5">
        <Notice tone="warning" title="MODEL NOT CONFIGURED for trained damage classification">
          No trained building-damage model is installed. Flood extent below comes from a transparent colour and texture rule and is labelled heuristic; it has no calibrated confidence.
        </Notice>
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Flood-extent estimate" aside={<OriginTag origin="heuristic" />}>
          {!item ? <Empty title="No images available">Add imagery in <Link to="/evidence" className="underline">Evidence Intake</Link>.</Empty> : (
            <>
              <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                <Field label="Evidence image" htmlFor="dmg-evidence">
                  <select id="dmg-evidence" className={SELECT} value={item.id} onChange={(e) => setSelectedId(e.target.value)}>
                    {images.map((e) => <option key={e.id} value={e.id}>{e.name}{e.isSample ? " (sample image)" : ""}</option>)}
                  </select>
                </Field>
                <Button onClick={() => void run()} disabled={busy}>{busy ? "Analysing…" : "Estimate flood extent"}</Button>
              </div>
              {item.url && item.width && item.height ? <AnnotatedImage src={item.url} alt={`Evidence image ${item.name}${grid ? " with water-like areas shaded" : ""}`} width={item.width} height={item.height} grid={grid} /> : null}
              {current ? (
                <div className="mt-3 flex flex-wrap items-center gap-3" aria-live="polite">
                  <p className="text-sm">Water-like surface: <span className="font-mono font-semibold">{(current.fraction * 100).toFixed(0)}%</span> of the image.</p>
                  <SeverityTag severity={severityFromWater(current.fraction)} />
                  <Button size="sm" variant="outline" onClick={() => save("heuristic")}>Save as heuristic assessment</Button>
                </div>
              ) : <p className="mt-3 text-sm text-muted-foreground">Shaded cells mark smooth, water-coloured areas once the estimate has run.</p>}
            </>
          )}
        </Panel>
        <div className="space-y-5">
          <Panel title="Analyst assessment" aside={<OriginTag origin="manual" />}>
            <Field label="Damage level" htmlFor="dmg-level">
              <select id="dmg-level" className={SELECT} value={manual} onChange={(e) => setManual(Number(e.target.value) as Severity)}>
                {LEVELS.map((s) => <option key={s} value={s}>{s} · {SEVERITY_LABELS[s]}</option>)}
              </select>
            </Field>
            <div className="mt-3">
              <Field label="Reasoning" htmlFor="dmg-note" hint="What you saw that supports this level">
                <Textarea id="dmg-note" rows={3} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </div>
            <Button className="mt-3" variant="outline" disabled={!item} onClick={() => save("manual")}>Save analyst assessment</Button>
          </Panel>
          <Panel title="Severity bands">
            <ul className="space-y-1.5 text-sm">
              {WATER_SEVERITY_BANDS.map((b, i) => (
                <li key={b.severity} className="flex items-center justify-between gap-2">
                  <SeverityTag severity={b.severity} />
                  <span className="font-mono text-xs text-muted-foreground">{i === 0 ? "< 5%" : `${Math.round((WATER_SEVERITY_BANDS[i - 1]?.upTo ?? 0) * 100)}–${Math.min(100, Math.round(b.upTo * 100))}%`} water</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Panel title="Severity distribution" aside={`${sites.length} locations`}>
          <ChartBox label="Bar chart of locations per damage level" height={220}>
            <BarChart data={distribution}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="name" {...AXIS} />
              <YAxis allowDecimals={false} {...AXIS} />
              <Tooltip {...TOOLTIP_STYLE} cursor={{ fill: "var(--muted)" }} labelFormatter={(_l, p) => (p[0]?.payload as { label: string } | undefined)?.label ?? ""} />
              <Bar isAnimationActive={false} dataKey="Locations">{distribution.map((d, i) => <Cell key={d.name} fill={COLORS[i] ?? "var(--chart-1)"} />)}</Bar>
            </BarChart>
          </ChartBox>
        </Panel>
        <Panel title="Assessment records" aside={`${state.damage.length} records`}>
          {state.damage.length === 0 ? <p className="text-sm text-muted-foreground">No assessments yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse">
                <thead><tr className="border-b"><th className={TH}>Subject</th><th className={TH}>Level</th><th className={TH}>Origin</th><th className={TH}>Confidence</th><th className={TH}>Explanation</th></tr></thead>
                <tbody>
                  {state.damage.map((d) => (
                    <tr key={d.id} className="border-b last:border-0">
                      <td className={TD}><span className="font-medium">{d.subject}</span><br /><span className="text-xs text-muted-foreground">{fmtTime(d.assessedAt)}</span></td>
                      <td className={TD}><SeverityTag severity={d.severity} /></td>
                      <td className={TD}><OriginTag origin={d.origin} /></td>
                      <td className={`${TD} text-xs`}>{d.confidence === null ? "Not calibrated" : `${(d.confidence * 100).toFixed(0)}%`}</td>
                      <td className={`${TD} text-xs text-muted-foreground`}>{d.explanation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
