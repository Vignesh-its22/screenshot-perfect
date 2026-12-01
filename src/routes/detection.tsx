import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AnnotatedImage } from "@/components/dx/annotated-image";
import { Empty, Field, Notice, OriginTag, PageHeader, Panel, SELECT, Stat, Tag, TD, TH } from "@/components/dx/ui";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { CATEGORY_COLORS, loadImage, renderAnnotated } from "@/lib/disaster/browser-image";
import { categoryFor, detectObjects, detectorStore, loadDetector, MODEL_INFO } from "@/lib/disaster/detector";
import { downloadBlob } from "@/lib/disaster/exports";
import { fmtCoord, pageHead } from "@/lib/disaster/format";
import { evaluateAccuracy, parseGroundTruthCsv, poseFromMeta, TARGET_MEAN_ERROR_M, type AccuracyResult } from "@/lib/disaster/geo";
import { useDetectorStatus } from "@/lib/disaster/hooks";
import { useStore } from "@/lib/disaster/store";
import type { Detection } from "@/lib/disaster/types";

export const Route = createFileRoute("/detection")({
  validateSearch: (search: Record<string, unknown>) => {
    const out: { evidence?: string } = {};
    const value = search["evidence"];
    if (typeof value === "string" && value.length <= 80) out.evidence = value;
    return out;
  },
  head: () => pageHead("AI Object Detection", "Run a pretrained object detection model on UAV and satellite images and georeference what it finds."),
  component: DetectionPage,
});

function DetectionPage() {
  const { state, actions } = useStore();
  const search = Route.useSearch();
  const status = useDetectorStatus();
  const images = state.evidence.filter((e) => e.url && (e.kind === "uav_image" || e.kind === "satellite"));
  const [selectedId, setSelectedId] = useState<string | null>(search.evidence ?? null);
  const item = images.find((e) => e.id === selectedId) ?? images[0] ?? null;
  const [threshold, setThreshold] = useState(0.35);
  const [busy, setBusy] = useState(false);
  const [truth, setTruth] = useState("");
  const [accuracy, setAccuracy] = useState<{ result: AccuracyResult | null; errors: string[] } | null>(null);

  const detections = useMemo(() => (item ? state.detections.filter((d) => d.evidenceId === item.id && d.origin === "model") : []), [state.detections, item]);
  const pose = item ? poseFromMeta(item.meta, item.width, item.height) : null;
  const counts = detections.reduce<Record<string, number>>((acc, d) => ({ ...acc, [d.label]: (acc[d.label] ?? 0) + 1 }), {});
  const sampleCount = state.detections.filter((d) => d.origin === "sample").length;

  async function run() {
    if (!item?.url) return;
    setBusy(true);
    actions.updateEvidence(item.id, { status: "processing" });
    try {
      const img = await loadImage(item.url);
      const raw = await detectObjects(img, threshold);
      const at = new Date().toISOString();
      const next: Detection[] = raw.map((r, i) => ({
        id: `${item.id}-d${i + 1}`,
        evidenceId: item.id,
        label: r.label,
        category: categoryFor(r.label),
        confidence: r.confidence,
        bbox: r.bbox,
        frameTimeS: null,
        detectedAt: at,
        origin: "model",
        position: null,
        positionNote: "",
      }));
      actions.setModelDetections(item.id, next);
      toast.success(`Model finished: ${next.length} objects detected`);
    } catch {
      actions.updateEvidence(item.id, { status: "failed" });
      toast.error("Detection could not run. See model status.");
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    if (!item?.url) return;
    const blob = await renderAnnotated(item.url, detections.flatMap((d) => (d.bbox ? [{ bbox: d.bbox, text: `${d.label} ${((d.confidence ?? 0) * 100).toFixed(0)}%`, color: CATEGORY_COLORS[d.category] ?? "#cbd5e1" }] : [])));
    downloadBlob(blob, `annotated-${item.name.replace(/\.[^.]+$/, "")}.png`);
    actions.log("export", `Annotated image downloaded for ${item.name}`);
  }

  function evaluate() {
    const parsed = parseGroundTruthCsv(truth);
    const estimates = state.detections.flatMap((d) => (d.origin === "model" && d.position ? [{ id: d.id, lat: d.position.lat, lon: d.position.lon }] : []));
    setAccuracy({ result: evaluateAccuracy(estimates, parsed.rows), errors: parsed.errors });
  }

  return (
    <>
      <PageHeader title="AI Object Detection" description="Runs a pretrained detection network on the selected image, on this device. Results appear only after the model has actually run." />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Panel title="Image analysis" aside={item ? <Tag tone={item.status === "analysed" ? "success" : "default"}>{item.status}</Tag> : null}>
            {images.length === 0 || !item ? (
              <Empty title="No images to analyse">Add a UAV or satellite image in <Link to="/evidence" className="underline">Evidence Intake</Link>.</Empty>
            ) : (
              <>
                <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
                  <Field label="Evidence image" htmlFor="det-evidence">
                    <select id="det-evidence" className={SELECT} value={item.id} onChange={(e) => setSelectedId(e.target.value)}>
                      {images.map((e) => <option key={e.id} value={e.id}>{e.name}{e.isSample ? " (sample image)" : ""}</option>)}
                    </select>
                  </Field>
                  <Field label={`Minimum confidence: ${(threshold * 100).toFixed(0)}%`} htmlFor="det-threshold">
                    <Slider id="det-threshold" aria-label="Minimum confidence" min={0.1} max={0.9} step={0.05} value={[threshold]} onValueChange={(v) => setThreshold(v[0] ?? 0.35)} className="py-3" />
                  </Field>
                  <Button onClick={run} disabled={busy || status === "unavailable"}>{busy ? (status === "loading" ? "Loading model…" : "Detecting…") : "Run detection"}</Button>
                </div>
                {item.url && item.width && item.height ? <AnnotatedImage src={item.url} alt={`Evidence image ${item.name} with detected objects outlined`} width={item.width} height={item.height} detections={detections} /> : null}
                {item.isSample ? <p className="mt-2 text-xs text-muted-foreground">This is an AI-generated illustrative image, not a real event. Any boxes shown are genuine model output on that image.</p> : null}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {Object.entries(counts).map(([label, n]) => <Tag key={label} tone="info">{label} × {n}</Tag>)}
                  {item.status === "analysed" && detections.length === 0 ? <span className="text-sm text-muted-foreground">The model ran and found no objects above the confidence threshold.</span> : null}
                  {detections.length > 0 ? <Button size="sm" variant="outline" onClick={() => void download()}>Download annotated image</Button> : null}
                </div>
              </>
            )}
          </Panel>

          <Panel title="Detection records" aside={`${detections.length} from model`}>
            {detections.length === 0 ? <p className="text-sm text-muted-foreground">No model detections for this image yet. Run detection to produce records.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse">
                  <thead><tr className="border-b"><th className={TH}>ID</th><th className={TH}>Class</th><th className={TH}>Confidence</th><th className={TH}>Box (x, y, w, h)</th><th className={TH}>Estimated position</th><th className={TH}>Origin</th></tr></thead>
                  <tbody>
                    {detections.map((d) => (
                      <tr key={d.id} className="border-b last:border-0">
                        <td className={`${TD} font-mono text-xs`}>{d.id}</td>
                        <td className={TD}>{d.label}</td>
                        <td className={`${TD} font-mono`}>{d.confidence === null ? "—" : `${(d.confidence * 100).toFixed(1)}%`}</td>
                        <td className={`${TD} font-mono text-xs`}>{d.bbox ? d.bbox.map((n) => Math.round(n)).join(", ") : "—"}</td>
                        <td className={`${TD} text-xs`}>{d.position ? <span className="font-mono">{fmtCoord(d.position.lat)}, {fmtCoord(d.position.lon)} <span className="text-muted-foreground">±{d.position.uncertaintyM} m est.</span></span> : <span className="text-warning">{d.positionNote || "Position unavailable"}</span>}</td>
                        <td className={TD}><OriginTag origin={d.origin} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Model status">
            {status === "unavailable" ? (
              <Notice tone="critical" title="MODEL NOT CONFIGURED">
                The detection model could not be loaded ({detectorStore.getError() ?? "unknown error"}). No results are shown. Check the connection and try again.
              </Notice>
            ) : null}
            <dl className="mt-1 space-y-2 text-sm">
              <div><dt className="text-xs text-muted-foreground">Model</dt><dd>{MODEL_INFO.name}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Runs</dt><dd>{MODEL_INFO.runtime}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Classes</dt><dd>{MODEL_INFO.classes}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Not supported</dt><dd>{MODEL_INFO.unsupported}</dd></div>
              <div><dt className="text-xs text-muted-foreground">State</dt><dd className="capitalize">{status.replace("_", " ")}</dd></div>
            </dl>
            <Button size="sm" variant="outline" className="mt-3" disabled={status === "loading" || status === "ready"} onClick={() => void loadDetector().catch(() => undefined)}>
              {status === "ready" ? "Model loaded" : status === "loading" ? "Loading…" : "Load model now"}
            </Button>
          </Panel>

          <div className="grid grid-cols-2 gap-3">
            <Stat label="Model detections" value={state.detections.filter((d) => d.origin === "model").length} sub="All evidence" tone="success" />
            <Stat label="Sample records" value={sampleCount} sub="Not AI output" tone="warning" />
          </div>

          <Panel title="Georeferencing">
            {!item ? <p className="text-sm text-muted-foreground">Select an image first.</p> : pose?.pose ? (
              <Notice tone="success" title="Capture details complete">Detected objects are projected to the ground with a pinhole camera model over flat terrain. Uncertainty figures are estimates from assumed sensor errors, not measured accuracy.</Notice>
            ) : (
              <Notice tone="warning" title="Positions unavailable for this image">Missing: {pose?.missing.join(", ")}. Add them under Capture details in <Link to="/evidence" className="underline">Evidence Intake</Link>. No coordinates are guessed.</Notice>
            )}
            <h3 className="label-caps mb-1 mt-4 text-sm">Accuracy evaluation</h3>
            <p className="mb-2 text-xs text-muted-foreground">Paste surveyed positions as <code className="font-mono">detection_id,lat,lon</code> to measure mean positional error against the {TARGET_MEAN_ERROR_M} m target. Accuracy is unvalidated until you do.</p>
            <label htmlFor="truth" className="sr-only">Ground-truth coordinates</label>
            <Textarea id="truth" rows={4} className="font-mono text-xs" placeholder={"detection_id,lat,lon"} value={truth} onChange={(e) => setTruth(e.target.value)} />
            <Button size="sm" variant="outline" className="mt-2" onClick={evaluate} disabled={truth.trim() === ""}>Evaluate accuracy</Button>
            {accuracy ? (
              <div className="mt-3 text-sm" aria-live="polite">
                {accuracy.result ? (
                  <Notice tone={accuracy.result.meetsTarget ? "success" : "critical"} title={`Mean positional error ${accuracy.result.meanErrorM.toFixed(2)} m over ${accuracy.result.count} points`}>
                    {accuracy.result.meetsTarget ? `Meets the ≤ ${TARGET_MEAN_ERROR_M} m target for these points.` : `Does not meet the ≤ ${TARGET_MEAN_ERROR_M} m target.`} Max error {accuracy.result.maxErrorM.toFixed(2)} m.
                    {accuracy.result.unmatched.length ? ` Unmatched ids: ${accuracy.result.unmatched.join(", ")}.` : ""}
                  </Notice>
                ) : <Notice tone="warning" title="No matching positioned detections">Nothing to compare, so no accuracy is reported.</Notice>}
                {accuracy.errors.map((e) => <p key={e} className="mt-1 text-xs text-critical">{e}</p>)}
              </div>
            ) : null}
          </Panel>
        </div>
      </div>
    </>
  );
}
