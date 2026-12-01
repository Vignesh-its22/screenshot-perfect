import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AnnotatedImage } from "@/components/dx/annotated-image";
import { Empty, Field, Notice, OriginTag, PageHeader, Panel, SELECT, Stat, Tag } from "@/components/dx/ui";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { loadRaster } from "@/lib/disaster/browser-image";
import { fmtTime, pageHead } from "@/lib/disaster/format";
import { changeDetection, type ChangeResult } from "@/lib/disaster/image-analysis";
import { useStore } from "@/lib/disaster/store";

export const Route = createFileRoute("/satellite")({
  head: () => pageHead("Satellite Intelligence", "Compare before and after imagery and measure where the scene has changed."),
  component: SatellitePage,
});

function SatellitePage() {
  const { state, actions } = useStore();
  const images = state.evidence.filter((e) => e.url && e.width && e.height && (e.kind === "satellite" || e.kind === "uav_image"));
  const satellite = state.evidence.filter((e) => e.kind === "satellite");
  const [beforeId, setBeforeId] = useState<string | null>(null);
  const [afterId, setAfterId] = useState<string | null>(null);
  const before = images.find((e) => e.id === beforeId) ?? images[1] ?? images[0] ?? null;
  const after = images.find((e) => e.id === afterId) ?? images[0] ?? null;
  const [split, setSplit] = useState(50);
  const [sensitivity, setSensitivity] = useState(40);
  const [result, setResult] = useState<(ChangeResult & { pair: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const pair = `${before?.id}|${after?.id}`;
  const shown = result?.pair === pair ? result : null;

  async function run() {
    if (!before?.url || !after?.url) return;
    setBusy(true);
    try {
      const a = await loadRaster(before.url, 480);
      const b = await loadRaster(after.url, 480, { width: a.width, height: a.height });
      const r = changeDetection(a, b, sensitivity);
      setResult({ ...r, pair });
      actions.log("damage", `Change detection: ${(r.changedFraction * 100).toFixed(1)}% of pixels differ between ${before.name} and ${after.name}`);
    } catch {
      toast.error("The images could not be compared");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Satellite Intelligence" description="Multi-temporal comparison: place a before and an after image side by side and measure how much of the scene changed." />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat label="Satellite images" value={satellite.length} sub="In the evidence library" tone="info" />
        <Stat label="Images available to compare" value={images.length} sub="Satellite and UAV stills" />
        <Stat label="Changed area" value={shown ? `${(shown.changedFraction * 100).toFixed(1)}%` : "—"} sub={shown ? "Of pixels, current pair" : "Run change detection"} tone={shown ? "warning" : "default"} />
      </div>
      {images.length < 2 || !before || !after ? (
        <Empty title="Two images are needed to compare">
          Add a before and an after image of the same area in <Link to="/evidence" className="underline">Evidence Intake</Link>. {images.length === 1 ? "One image is available so far." : ""}
        </Empty>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel title="Before / after comparison">
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <Field label="Before image" htmlFor="sat-before">
                <select id="sat-before" className={SELECT} value={before.id} onChange={(e) => setBeforeId(e.target.value)}>
                  {images.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </Field>
              <Field label="After image" htmlFor="sat-after">
                <select id="sat-after" className={SELECT} value={after.id} onChange={(e) => setAfterId(e.target.value)}>
                  {images.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </Field>
            </div>
            <div className="relative overflow-hidden rounded-md border bg-muted" style={{ aspectRatio: `${after.width} / ${after.height}` }}>
              <img src={after.url ?? ""} alt={`After image ${after.name}`} className="absolute inset-0 size-full object-cover" />
              <div className="absolute inset-y-0 left-0 overflow-hidden border-r-2 border-primary" style={{ width: `${split}%` }}>
                <img src={before.url ?? ""} alt={`Before image ${before.name}`} className="absolute inset-y-0 left-0 h-full max-w-none object-cover" style={{ width: `${10000 / Math.max(split, 1)}%` }} />
              </div>
              <span className="absolute left-2 top-2"><Tag>Before</Tag></span>
              <span className="absolute right-2 top-2"><Tag>After</Tag></span>
            </div>
            <Field label="Reveal before / after" htmlFor="sat-split">
              <Slider id="sat-split" aria-label="Reveal before or after image" min={0} max={100} step={1} value={[split]} onValueChange={(v) => setSplit(v[0] ?? 50)} className="py-3" />
            </Field>
            <p className="text-xs text-muted-foreground">Before captured {fmtTime(before.meta.capturedAt)} · after captured {fmtTime(after.meta.capturedAt)}</p>
          </Panel>
          <div className="space-y-5">
            <Panel title="Change detection" aside={<OriginTag origin="heuristic" />}>
              <Field label={`Sensitivity: brightness difference above ${sensitivity}`} htmlFor="sat-sens" hint="Lower values flag smaller changes">
                <Slider id="sat-sens" aria-label="Change sensitivity" min={15} max={90} step={5} value={[sensitivity]} onValueChange={(v) => setSensitivity(v[0] ?? 40)} className="py-3" />
              </Field>
              <Button className="mt-2" onClick={() => void run()} disabled={busy || before.id === after.id}>{busy ? "Comparing…" : "Run change detection"}</Button>
              {before.id === after.id ? <p className="mt-2 text-xs text-warning">Choose two different images.</p> : null}
              {shown && after.url && after.width && after.height ? (
                <div className="mt-4">
                  <AnnotatedImage src={after.url} alt="After image with changed areas shaded" width={after.width} height={after.height} grid={shown.grid} gridColor="245, 184, 61" />
                  <p className="mt-2 text-sm">{(shown.changedFraction * 100).toFixed(1)}% of pixels changed. Shaded cells show where.</p>
                </div>
              ) : null}
            </Panel>
            <Notice title="How to read this">
              This is pixel differencing, not a trained change-detection model. It is only meaningful when both images cover the same area at the same scale; lighting and season differences also register as change.
            </Notice>
          </div>
        </div>
      )}
    </>
  );
}
