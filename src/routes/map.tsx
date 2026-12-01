import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { MapView, type MapLine, type MapPoint, type MapZone } from "@/components/dx/map-view";
import { Field, Notice, PageHeader, Panel, SELECT } from "@/components/dx/ui";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { detectionsGeoJson, downloadText } from "@/lib/disaster/exports";
import { fmtCoord, pageHead } from "@/lib/disaster/format";
import { useAssessment, useHydrated } from "@/lib/disaster/hooks";
import { SAMPLE_CENTER } from "@/lib/disaster/sample-scenario";
import { useNewId, useStore } from "@/lib/disaster/store";
import type { LatLon } from "@/lib/disaster/types";
import { extensionOf, parseGeoJson, parsePointsCsv, sanitizeFileName, validateFile } from "@/lib/disaster/validation";

export const Route = createFileRoute("/map")({
  head: () => pageHead("Geospatial Intelligence Map", "Interactive map of detections, damage, facilities, roads and risk zones on OpenStreetMap."),
  component: MapPage,
});

const LAYERS = [
  { key: "affected", label: "Disaster-affected areas", color: "#f5b83d" },
  { key: "risk", label: "Risk zones", color: "#f87171" },
  { key: "people", label: "Detected people", color: "#f5b83d" },
  { key: "vehicles", label: "Detected vehicles", color: "#3fd0d8" },
  { key: "buildings", label: "Buildings", color: "#a5b4fc" },
  { key: "infrastructure", label: "Damaged infrastructure", color: "#f87171" },
  { key: "hospitals", label: "Hospitals", color: "#34d399" },
  { key: "shelters", label: "Shelters", color: "#60a5fa" },
  { key: "bases", label: "Response bases", color: "#e5e7eb" },
  { key: "roadsOpen", label: "Accessible roads", color: "#2dd4bf" },
  { key: "roadsBlocked", label: "Blocked roads", color: "#ef4444" },
  { key: "routes", label: "Suggested routes", color: "#facc15" },
  { key: "imports", label: "Imported geodata", color: "#a5b4fc" },
] as const;

const CATEGORY_LAYER = { person: "people", vehicle: "vehicles", building: "buildings", infrastructure: "infrastructure", other: "vehicles" } as const;
const FACILITY_LAYER = { hospital: "hospitals", shelter: "shelters", response_base: "bases" } as const;
const PRIORITY_COLOR = { Critical: "#ef4444", High: "#f59e0b", Medium: "#22d3ee", Low: "#94a3b8" } as const;
const CLUSTERED = ["people", "vehicles", "buildings", "infrastructure"];
const color = (key: string) => LAYERS.find((l) => l.key === key)?.color ?? "#cbd5e1";

function MapPage() {
  const { state, sites, actions } = useStore();
  const { ranked, plan } = useAssessment();
  const hydrated = useHydrated();
  const newId = useNewId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState<Record<string, boolean>>(() => Object.fromEntries(LAYERS.map((l) => [l.key, true])));
  const [origin, setOrigin] = useState<"all" | "model" | "sample">("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [cursor, setCursor] = useState<LatLon | null>(null);

  const located = useMemo(() => state.detections.filter((d) => d.position && (origin === "all" || d.origin === origin)), [state.detections, origin]);

  const points = useMemo<MapPoint[]>(() => {
    const out: MapPoint[] = located.flatMap((d) => {
      if (!d.position || d.category === "other") return [];
      const layer = CATEGORY_LAYER[d.category];
      return [{ id: d.id, layer, color: color(layer), lat: d.position.lat, lon: d.position.lon, title: `${d.label} (${d.origin.toUpperCase()})`, lines: [`ID ${d.id}`, d.confidence === null ? "No model confidence" : `Confidence ${(d.confidence * 100).toFixed(0)}%`, d.position.uncertaintyM === null ? "Uncertainty not applicable" : `±${d.position.uncertaintyM} m estimated`] }];
    });
    for (const f of state.facilities) {
      const layer = FACILITY_LAYER[f.type];
      out.push({ id: f.id, layer, color: color(layer), square: true, lat: f.lat, lon: f.lon, title: f.name, lines: [f.type.replace("_", " "), `Origin: ${f.origin}`] });
    }
    return out;
  }, [located, state.facilities]);

  const zones = useMemo<MapZone[]>(() => {
    const byId = new Map(ranked.map((r) => [r.siteId, r]));
    return sites.flatMap((s) => {
      const r = byId.get(s.id);
      const out: MapZone[] = [{ id: `${s.id}-area`, layer: "affected", color: color("affected"), lat: s.lat, lon: s.lon, radiusM: Math.max(40, Math.sqrt((s.areaKm2 * 1e6) / Math.PI)), title: `${s.name} · ${s.areaKm2} km² affected (${s.origin})` }];
      if (r) out.push({ id: `${s.id}-risk`, layer: "risk", color: PRIORITY_COLOR[r.priority], lat: s.lat, lon: s.lon, radiusM: 60 + r.score * 2, title: `${s.name} · ${r.priority} ${r.score}/100` });
      return out;
    });
  }, [sites, ranked]);

  const lines = useMemo<MapLine[]>(() => {
    const nodes = new Map(state.roads.nodes.map((n) => [n.id, n]));
    const out: MapLine[] = state.roads.edges.flatMap((e) => {
      const a = nodes.get(e.from);
      const b = nodes.get(e.to);
      if (!a || !b) return [];
      const blocked = e.status === "blocked";
      return [{ id: e.id, layer: blocked ? "roadsBlocked" : "roadsOpen", color: color(blocked ? "roadsBlocked" : "roadsOpen"), dashed: blocked, path: [a, b], title: `${e.name} · ${e.status}` }];
    });
    for (const p of plan.plans) {
      if (p.route && p.lines.length > 0) out.push({ id: `route-${p.siteId}`, layer: "routes", color: color("routes"), path: p.route.path, title: `Suggested route to ${p.siteName} (recommendation)` });
    }
    return out;
  }, [state.roads, plan]);

  const overlays = useMemo(() => state.geoImports.map((g) => ({ id: g.id, data: g.data })), [state.geoImports]);
  const center = points[0] ?? sites[0] ?? SAMPLE_CENTER;

  const record = selected ? (state.detections.find((d) => d.id === selected) ?? state.facilities.find((f) => f.id === selected) ?? null) : null;

  async function importFile(file: File | undefined) {
    if (!file) return;
    const check = await validateFile(file, "geodata");
    if (!check.ok) return void toast.error(check.reason);
    const text = await file.text();
    const parsed = extensionOf(file.name) === "csv" ? parsePointsCsv(text) : parseGeoJson(text);
    if (!parsed.ok) return void toast.error(parsed.reason);
    actions.addGeoImport({ id: newId("geo"), name: sanitizeFileName(file.name), data: parsed.data });
    toast.success(`${parsed.data.features.length} features added to the map`);
  }

  const exportGeoJson = () => {
    const fc = detectionsGeoJson(located);
    downloadText(JSON.stringify(fc, null, 2), "disasterx-detections.geojson", "application/geo+json");
    actions.log("export", `GeoJSON exported: ${fc.features.length} detections`);
  };

  return (
    <>
      <PageHeader
        title="Geospatial Intelligence Map"
        description="Everything with a position, on OpenStreetMap. Select a marker to inspect its full record."
        actions={
          <>
            <Button variant="outline" onClick={() => fileInput.current?.click()}>Import GeoJSON / CSV</Button>
            <input ref={fileInput} type="file" accept=".geojson,.json,.csv" className="sr-only" aria-label="Choose a GeoJSON or CSV file to import" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
            <Button onClick={exportGeoJson} disabled={located.length === 0}>Export GeoJSON</Button>
          </>
        }
      />
      {state.sampleLoaded ? (
        <div className="mb-4">
          <Notice tone="warning" title="Sample points are illustrative">Markers labelled SAMPLE belong to a simulated exercise placed on an arbitrary grid. They are not verified detections of a real event.</Notice>
        </div>
      ) : null}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
        <div>
          {hydrated ? <MapView points={points} lines={lines} zones={zones} overlays={overlays} visible={visible} clustered={CLUSTERED} center={center} onSelect={setSelected} onCursor={setCursor} /> : <div className="h-[560px] rounded-md border bg-muted" />}
          <p className="mt-2 font-mono text-xs text-muted-foreground" aria-live="off">
            Cursor: {cursor ? `${fmtCoord(cursor.lat)}, ${fmtCoord(cursor.lon)}` : "move over the map"} · {located.length} located detections shown
          </p>
        </div>
        <div className="space-y-5">
          <Panel title="Layers and legend">
            <Field label="Detection records" htmlFor="map-origin">
              <select id="map-origin" className={SELECT} value={origin} onChange={(e) => setOrigin(e.target.value as typeof origin)}>
                <option value="all">All records</option>
                <option value="model">Model output only</option>
                <option value="sample">Sample only</option>
              </select>
            </Field>
            <ul className="mt-3 space-y-2">
              {LAYERS.map((l) => (
                <li key={l.key} className="flex items-center gap-2 text-sm">
                  <Checkbox id={`layer-${l.key}`} checked={visible[l.key] ?? false} onCheckedChange={(v) => setVisible((prev) => ({ ...prev, [l.key]: v === true }))} />
                  <span aria-hidden="true" className="inline-block size-3 shrink-0 rounded-full border border-background" style={{ background: l.color }} />
                  <label htmlFor={`layer-${l.key}`} className="min-w-0 cursor-pointer">{l.label}</label>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">Circles are areas and risk zones (red critical, amber high, cyan medium, grey low). Squares are facilities. Dashed red lines are blocked roads.</p>
          </Panel>
          <Panel title="Selected record">
            {!record ? <p className="text-sm text-muted-foreground">Select a marker on the map.</p> : (
              <dl className="space-y-1.5 text-sm">
                {Object.entries(record).map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
                    <dt className="text-xs text-muted-foreground">{k}</dt>
                    <dd className="break-words font-mono text-xs">{v === null || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
