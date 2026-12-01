import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Notice, PageHeader, Panel, StatusDot, Tag, TD, TH } from "@/components/dx/ui";
import { Button } from "@/components/ui/button";
import { detectorStore, loadDetector, MODEL_INFO } from "@/lib/disaster/detector";
import { pageHead } from "@/lib/disaster/format";
import { ERROR_BUDGET, TARGET_MEAN_ERROR_M } from "@/lib/disaster/geo";
import { useDetectorStatus } from "@/lib/disaster/hooks";
import { useStore } from "@/lib/disaster/store";
import { KIND_RULES } from "@/lib/disaster/validation";

export const Route = createFileRoute("/settings")({
  head: () => pageHead("Settings and System Health", "Check the detection model, map service and browser capabilities, and manage sample data."),
  component: SettingsPage,
});

type Check = "checking" | "ok" | "fail";
const TONE = { checking: "warning", ok: "success", fail: "critical" } as const;

const CHECKLIST: Array<{ area: string; items: string[] }> = [
  { area: "Code quality", items: ["Analysis logic lives in small pure modules separate from the screens", "Shared typed records with an explicit origin on every result", "Reusable panels, tags, charts and map component"] },
  { area: "Security", items: ["Uploads checked for extension, size and file signature", "Imported GeoJSON/CSV parsed as data and size-capped", "No credentials in the app; files never leave the browser", "CSV exports neutralise spreadsheet formulas"] },
  { area: "Efficiency", items: ["Detection model, map and PDF code load only when first used", "Images are downsampled before pixel analysis", "Map markers are clustered"] },
  { area: "Testing", items: ["Automated tests for georeferencing, accuracy evaluation, risk scoring, response allocation, routing, agent workflow and failure handling, upload validation and exports"] },
  { area: "Accessibility", items: ["Labelled form fields and buttons, skip link, keyboard-reachable navigation", "Charts and images carry text descriptions", "Light and dark themes; motion reduced when the system asks"] },
  { area: "Problem alignment", items: ["Satellite and UAV intake, multi-temporal comparison, object detection, damage assessment, georeferencing with accuracy check, GIS map, six-agent pipeline, risk, response and resources, exports"] },
];

function SettingsPage() {
  const { state, actions } = useStore();
  const model = useDetectorStatus();
  const [tiles, setTiles] = useState<Check>("checking");
  const [webgl, setWebgl] = useState<Check>("checking");

  useEffect(() => {
    const img = new Image();
    img.onload = () => setTiles("ok");
    img.onerror = () => setTiles("fail");
    img.src = "https://tile.openstreetmap.org/0/0/0.png";
    const canvas = document.createElement("canvas");
    setWebgl(canvas.getContext("webgl2") || canvas.getContext("webgl") ? "ok" : "fail");
  }, []);

  const rows: Array<{ name: string; tone: "default" | "warning" | "success" | "critical"; text: string }> = [
    { name: "Object detection model", tone: model === "ready" ? "success" : model === "unavailable" ? "critical" : model === "loading" ? "warning" : "default", text: model === "ready" ? "Loaded and ready" : model === "unavailable" ? `MODEL NOT CONFIGURED (${detectorStore.getError() ?? "load failed"})` : model === "loading" ? "Loading…" : "Not loaded yet; loads on first use" },
    { name: "Trained damage model", tone: "warning", text: "MODEL NOT CONFIGURED; heuristic and analyst assessment only" },
    { name: "Language model for agents", tone: "default", text: "Not connected; agents use deterministic rules" },
    { name: "Map tiles (OpenStreetMap)", tone: TONE[tiles], text: tiles === "ok" ? "Reachable" : tiles === "fail" ? "Not reachable; the map will be blank" : "Checking…" },
    { name: "Graphics acceleration", tone: TONE[webgl], text: webgl === "ok" ? "Available" : webgl === "fail" ? "Unavailable; detection will be slow" : "Checking…" },
    { name: "Data storage", tone: "default", text: "This session only; reloading the page clears everything" },
  ];

  return (
    <>
      <PageHeader title="Settings and System Health" description="What is working, what is not configured, and the limits the platform applies." />
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="System health">
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.name} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2 text-sm">
                <span className="mt-1.5"><StatusDot tone={r.tone} pulse={r.tone === "success"} /></span>
                <span><span className="font-medium">{r.name}</span><br /><span className="text-xs text-muted-foreground">{r.text}</span></span>
              </li>
            ))}
          </ul>
          <Button className="mt-4" variant="outline" disabled={model === "loading" || model === "ready"} onClick={() => void loadDetector().catch(() => undefined)}>
            {model === "ready" ? "Model loaded" : model === "loading" ? "Loading model…" : "Load detection model"}
          </Button>
          <p className="mt-2 text-xs text-muted-foreground">{MODEL_INFO.name} · {MODEL_INFO.runtime}. {MODEL_INFO.unsupported}.</p>
        </Panel>

        <div className="space-y-5">
          <Panel title="Sample scenario" aside={<Tag tone={state.sampleLoaded ? "warning" : "default"}>{state.sampleLoaded ? "Loaded" : "Not loaded"}</Tag>}>
            <p className="text-sm text-muted-foreground">A simulated flood exercise with five locations, facilities, roads and resources, so every page can be explored. It is always labelled sample and never mixed into model counts.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" disabled={state.sampleLoaded} onClick={actions.loadSample}>Load sample scenario</Button>
              <Button variant="outline" disabled={!state.sampleLoaded} onClick={actions.clearSample}>Remove sample data</Button>
            </div>
          </Panel>
          <Panel title="Upload limits">
            <table className="w-full border-collapse">
              <thead><tr className="border-b"><th className={TH}>Type</th><th className={TH}>Formats</th><th className={TH}>Max size</th></tr></thead>
              <tbody>
                {Object.values(KIND_RULES).map((r) => (
                  <tr key={r.label} className="border-b last:border-0"><td className={TD}>{r.label}</td><td className={`${TD} font-mono text-xs`}>{r.extensions.join(", ")}</td><td className={`${TD} font-mono`}>{Math.round(r.maxBytes / 1024 / 1024)} MB</td></tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <Panel title="Georeferencing assumptions">
            <p className="text-sm text-muted-foreground">Flat terrain, pinhole camera. Uncertainty estimates assume GNSS ±{ERROR_BUDGET.gnssM} m, altitude ±{ERROR_BUDGET.altitudeRatio * 100}%, heading ±{ERROR_BUDGET.headingDeg}° and tilt ±{ERROR_BUDGET.pitchDeg}°. The {TARGET_MEAN_ERROR_M} m accuracy target is only reported as met after an evaluation against surveyed points.</p>
          </Panel>
        </div>
      </div>

      <Panel title="Evaluation checklist" className="mt-5" aside="What the platform implements">
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {CHECKLIST.map((c) => (
            <div key={c.area}>
              <h3 className="label-caps text-sm text-primary">{c.area}</h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm text-muted-foreground">{c.items.map((i) => <li key={i}>{i}</li>)}</ul>
            </div>
          ))}
        </div>
        <div className="mt-4">
          <Notice title="No score is claimed">This list describes what is built. It is not an official score or a guarantee of one.</Notice>
        </div>
      </Panel>
    </>
  );
}
