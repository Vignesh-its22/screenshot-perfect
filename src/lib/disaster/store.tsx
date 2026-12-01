/** In-memory session store. Data lives only for the current visit and leaves the browser
 *  only through explicit exports. */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { PipelineResult } from "./agents";
import { georeferenceBBox, isValidLatLon, poseFromMeta } from "./geo";
import { DEFAULT_RISK_CONFIG, type RiskConfig } from "./risk";
import { buildSampleScenario, type SampleScenario } from "./sample-scenario";
import type {
  ActivityEntry,
  DamageAssessment,
  Detection,
  EvidenceItem,
  Facility,
  Incident,
  Resource,
  RoadAccess,
  RoadNetwork,
  Severity,
  Site,
} from "./types";
import type { GeoFeatureCollection } from "./validation";

export interface GeoImport {
  id: string;
  name: string;
  data: GeoFeatureCollection;
}

export interface AppState {
  incident: Incident;
  evidence: EvidenceItem[];
  detections: Detection[];
  damage: DamageAssessment[];
  sites: Site[];
  siteAccess: Record<string, RoadAccess>;
  facilities: Facility[];
  roads: RoadNetwork;
  resources: Resource[];
  riskConfig: RiskConfig;
  activity: ActivityEntry[];
  riskHistory: SampleScenario["riskHistory"];
  pipeline: PipelineResult | null;
  geoImports: GeoImport[];
  sampleLoaded: boolean;
}

const BLANK_INCIDENT: Incident = {
  name: "Untitled incident",
  disasterType: "flood",
  description: "",
  startedAt: "",
  isSample: false,
};

function fromSample(): AppState {
  const s = buildSampleScenario();
  return { ...s, siteAccess: {}, riskConfig: DEFAULT_RISK_CONFIG, pipeline: null, geoImports: [], sampleLoaded: true };
}

/** Re-computes positions for detections of one evidence item from its capture metadata. */
export function georeference(evidence: EvidenceItem, detections: Detection[]): Detection[] {
  const { pose, missing } = poseFromMeta(evidence.meta, evidence.width, evidence.height);
  return detections.map((d) => {
    if (d.evidenceId !== evidence.id || d.origin !== "model" || !d.bbox) return d;
    if (!pose) return { ...d, position: null, positionNote: `Unavailable: capture details incomplete (${missing.length} missing)` };
    const position = georeferenceBBox(pose, d.bbox);
    return position
      ? { ...d, position, positionNote: "" }
      : { ...d, position: null, positionNote: "Unavailable: object is at or above the horizon" };
  });
}

/** Locations used for risk and response: scenario/manual sites plus one site per analysed,
 *  GPS-tagged evidence file (people = persons the model detected in it). */
export function deriveSites(state: AppState): Site[] {
  const out: Site[] = state.sites.map((s) => ({ ...s, roadAccess: state.siteAccess[s.id] ?? s.roadAccess }));
  for (const e of state.evidence) {
    const { lat, lon } = e.meta;
    if (e.status !== "analysed" || lat === null || lon === null || !isValidLatLon(lat, lon)) continue;
    const persons = state.detections.filter((d) => d.evidenceId === e.id && d.origin === "model" && d.category === "person");
    const perFrame = new Map<number, number>();
    for (const p of persons) perFrame.set(p.frameTimeS ?? -1, (perFrame.get(p.frameTimeS ?? -1) ?? 0) + 1);
    const people = Math.max(0, ...perFrame.values());
    const assessment = state.damage.find((d) => d.evidenceId === e.id);
    const id = `site-${e.id}`;
    out.push({
      id,
      name: `Evidence: ${e.name}`,
      lat,
      lon,
      peopleExposed: people,
      damageSeverity: assessment?.severity ?? 1,
      roadAccess: state.siteAccess[id] ?? "unknown",
      areaKm2: 0.05,
      origin: "evidence",
      evidenceId: e.id,
    });
  }
  return out;
}

const FACILITY_TYPES = new Set(["hospital", "shelter", "response_base"]);

function facilitiesFromImport(imp: GeoImport): Facility[] {
  const out: Facility[] = [];
  imp.data.features.forEach((f, i) => {
    const type = String(f.properties?.["type"] ?? f.properties?.["category"] ?? "").toLowerCase();
    const coords = f.geometry?.type === "Point" && Array.isArray(f.geometry.coordinates) ? f.geometry.coordinates : null;
    const lon = Number(coords?.[0]);
    const lat = Number(coords?.[1]);
    if (!FACILITY_TYPES.has(type) || !coords || !isValidLatLon(lat, lon)) return;
    out.push({
      id: `${imp.id}-f${i}`,
      name: String(f.properties?.["name"] ?? `Imported ${type}`).slice(0, 80),
      type: type as Facility["type"],
      lat,
      lon,
      origin: "import",
    });
  });
  return out;
}

function useActions(setState: React.Dispatch<React.SetStateAction<AppState>>) {
  const withLog = (s: AppState, kind: ActivityEntry["kind"], message: string): AppState => ({
    ...s,
    activity: [{ id: crypto.randomUUID(), at: new Date().toISOString(), kind, message }, ...s.activity].slice(0, 60),
  });
  return useMemo(
    () => ({
      log: (kind: ActivityEntry["kind"], message: string) => setState((s) => withLog(s, kind, message)),
      setIncident: (incident: Incident) => setState((s) => withLog({ ...s, incident }, "system", "Incident details updated")),
      addEvidence: (item: EvidenceItem) => setState((s) => withLog({ ...s, evidence: [item, ...s.evidence] }, "evidence", `Evidence added: ${item.name}`)),
      updateEvidence: (id: string, patch: Partial<EvidenceItem>) =>
        setState((s) => {
          const evidence = s.evidence.map((e) => (e.id === id ? { ...e, ...patch } : e));
          const updated = evidence.find((e) => e.id === id);
          const detections = updated && (patch.meta || patch.width) ? georeference(updated, s.detections) : s.detections;
          return { ...s, evidence, detections };
        }),
      removeEvidence: (id: string) =>
        setState((s) => {
          const item = s.evidence.find((e) => e.id === id);
          if (item?.url?.startsWith("blob:")) URL.revokeObjectURL(item.url);
          return withLog(
            {
              ...s,
              evidence: s.evidence.filter((e) => e.id !== id),
              detections: s.detections.filter((d) => d.evidenceId !== id),
              damage: s.damage.filter((d) => d.evidenceId !== id),
            },
            "evidence",
            `Evidence removed: ${item?.name ?? id}`,
          );
        }),
      /** Replaces the model detections of one evidence item and georeferences them. */
      setModelDetections: (evidenceId: string, detections: Detection[]) =>
        setState((s) => {
          const evidence = s.evidence.map((e) => (e.id === evidenceId ? { ...e, status: "analysed" as const } : e));
          const item = evidence.find((e) => e.id === evidenceId);
          const kept = s.detections.filter((d) => !(d.evidenceId === evidenceId && d.origin === "model"));
          const fresh = item ? georeference(item, detections) : detections;
          return withLog({ ...s, evidence, detections: [...fresh, ...kept] }, "detection", `Model detection finished on ${item?.name ?? evidenceId}: ${detections.length} objects`);
        }),
      upsertDamage: (assessment: DamageAssessment) =>
        setState((s) =>
          withLog(
            { ...s, damage: [assessment, ...s.damage.filter((d) => !(d.evidenceId === assessment.evidenceId && d.subject === assessment.subject))] },
            "damage",
            `Damage assessment (${assessment.origin}) saved for ${assessment.subject}: level ${assessment.severity}`,
          ),
        ),
      setSiteAccess: (siteId: string, access: RoadAccess) => setState((s) => ({ ...s, siteAccess: { ...s.siteAccess, [siteId]: access } })),
      setSiteSeverity: (siteId: string, severity: Severity) =>
        setState((s) => ({ ...s, sites: s.sites.map((x) => (x.id === siteId ? { ...x, damageSeverity: severity } : x)) })),
      setResourceAvailable: (id: string, available: number) =>
        setState((s) => ({
          ...s,
          resources: s.resources.map((r) => (r.id === id ? { ...r, available: Math.max(0, Math.min(r.total, Math.round(available))) } : r)),
        })),
      setRiskConfig: (riskConfig: RiskConfig) => setState((s) => ({ ...s, riskConfig })),
      setPipeline: (pipeline: PipelineResult) =>
        setState((s) =>
          withLog(
            {
              ...s,
              pipeline,
              riskHistory: pipeline.index === null ? s.riskHistory : [...s.riskHistory, { at: pipeline.finishedAt, index: pipeline.index, origin: "pipeline" as const }],
            },
            "agent",
            `Agent pipeline finished: severity index ${pipeline.index ?? "n/a"}`,
          ),
        ),
      addGeoImport: (imp: GeoImport) =>
        setState((s) => {
          const facilities = facilitiesFromImport(imp);
          return withLog(
            { ...s, geoImports: [...s.geoImports, imp], facilities: [...s.facilities, ...facilities] },
            "evidence",
            `Geodata imported: ${imp.name} (${imp.data.features.length} features, ${facilities.length} facilities)`,
          );
        }),
      removeGeoImport: (id: string) =>
        setState((s) => ({ ...s, geoImports: s.geoImports.filter((g) => g.id !== id), facilities: s.facilities.filter((f) => !f.id.startsWith(`${id}-f`)) })),
      clearSample: () =>
        setState((s) =>
          withLog(
            {
              ...s,
              incident: s.incident.isSample ? BLANK_INCIDENT : s.incident,
              evidence: s.evidence.filter((e) => !e.isSample),
              detections: s.detections.filter((d) => d.origin !== "sample" && s.evidence.some((e) => e.id === d.evidenceId && !e.isSample)),
              damage: s.damage.filter((d) => d.origin !== "sample" && s.evidence.some((e) => e.id === d.evidenceId && !e.isSample)),
              sites: s.sites.filter((x) => x.origin !== "sample"),
              facilities: s.facilities.filter((f) => f.origin !== "sample"),
              roads: { nodes: [], edges: [] },
              resources: s.resources.filter((r) => r.origin !== "sample"),
              riskHistory: s.riskHistory.filter((r) => r.origin !== "sample"),
              activity: [],
              pipeline: null,
              sampleLoaded: false,
            },
            "system",
            "Sample scenario removed",
          ),
        ),
      loadSample: () =>
        setState((s) => {
          if (s.sampleLoaded) return s;
          const sample = fromSample();
          return withLog(
            {
              ...s,
              incident: s.incident === BLANK_INCIDENT || s.incident.name === BLANK_INCIDENT.name ? sample.incident : s.incident,
              evidence: [...s.evidence, ...sample.evidence],
              detections: [...s.detections, ...sample.detections],
              damage: [...s.damage, ...sample.damage],
              sites: [...s.sites, ...sample.sites],
              facilities: [...s.facilities, ...sample.facilities],
              roads: sample.roads,
              resources: [...s.resources, ...sample.resources],
              riskHistory: [...sample.riskHistory, ...s.riskHistory],
              pipeline: null,
              sampleLoaded: true,
            },
            "system",
            "Sample scenario loaded",
          );
        }),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setState],
  );
}

type Actions = ReturnType<typeof useActions>;
const StoreContext = createContext<{ state: AppState; actions: Actions; sites: Site[] } | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(fromSample);
  const actions = useActions(setState);
  const sites = useMemo(() => deriveSites(state), [state]);
  const value = useMemo(() => ({ state, actions, sites }), [state, actions, sites]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}

/** Stable id helper for records created in event handlers. */
export function useNewId() {
  return useCallback((prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`, []);
}
