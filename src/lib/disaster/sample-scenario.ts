/** Clearly labelled SAMPLE scenario for demonstrations. Nothing here describes a real event:
 *  names are generic, records carry origin "sample", and the coordinates are only an
 *  illustrative exercise grid. The sample image itself is given no coordinates. */
import sampleFlood from "@/assets/sample-flood-aerial.jpg";
import { offsetLatLon } from "./geo";
import {
  EMPTY_META,
  type ActivityEntry,
  type DamageAssessment,
  type Detection,
  type EvidenceItem,
  type Facility,
  type Incident,
  type ObjectCategory,
  type Resource,
  type RoadNetwork,
  type Site,
} from "./types";

export const SAMPLE_CENTER = { lat: 10.84, lon: 78.7 };
const T0 = "2026-11-30T06:00:00.000Z";
const at = (northM: number, eastM: number) => offsetLatLon(SAMPLE_CENTER, northM, eastM);

export const SAMPLE_EVIDENCE_ID = "sample-evidence-flood";

export interface SampleScenario {
  incident: Incident;
  evidence: EvidenceItem[];
  detections: Detection[];
  damage: DamageAssessment[];
  sites: Site[];
  facilities: Facility[];
  roads: RoadNetwork;
  resources: Resource[];
  activity: ActivityEntry[];
  riskHistory: Array<{ at: string; index: number; origin: "sample" | "pipeline" }>;
}

/** Small deterministic generator so the sample is identical on server and client. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export function buildSampleScenario(): SampleScenario {
  const siteSpecs: Array<Omit<Site, "lat" | "lon" | "origin" | "evidenceId"> & { n: number; e: number; vehicles: number; buildings: number; infra: number }> = [
    { id: "site-a", name: "Sector A – Riverside housing", n: 520, e: -380, peopleExposed: 46, damageSeverity: 5, roadAccess: "blocked", areaKm2: 0.8, vehicles: 5, buildings: 14, infra: 3 },
    { id: "site-b", name: "Sector B – Market road", n: 60, e: 240, peopleExposed: 12, damageSeverity: 3, roadAccess: "restricted", areaKm2: 0.35, vehicles: 8, buildings: 9, infra: 2 },
    { id: "site-c", name: "Sector C – School compound", n: -560, e: 620, peopleExposed: 30, damageSeverity: 2, roadAccess: "open", areaKm2: 0.2, vehicles: 3, buildings: 4, infra: 0 },
    { id: "site-d", name: "Sector D – Canal bridge", n: 880, e: 420, peopleExposed: 3, damageSeverity: 4, roadAccess: "blocked", areaKm2: 0.1, vehicles: 1, buildings: 1, infra: 4 },
    { id: "site-e", name: "Sector E – Farm settlement", n: -240, e: -900, peopleExposed: 8, damageSeverity: 2, roadAccess: "open", areaKm2: 0.9, vehicles: 2, buildings: 6, infra: 1 },
  ];
  const sites: Site[] = siteSpecs.map((s) => ({
    id: s.id,
    name: s.name,
    ...at(s.n, s.e),
    peopleExposed: s.peopleExposed,
    damageSeverity: s.damageSeverity,
    roadAccess: s.roadAccess,
    areaKm2: s.areaKm2,
    origin: "sample",
    evidenceId: null,
  }));

  const rand = seeded(42);
  const detections: Detection[] = [];
  const add = (spec: (typeof siteSpecs)[number], category: ObjectCategory, label: string, count: number) => {
    for (let i = 0; i < count; i++) {
      const radius = 40 + rand() * 160;
      const angle = rand() * Math.PI * 2;
      const p = at(spec.n + Math.cos(angle) * radius, spec.e + Math.sin(angle) * radius);
      detections.push({
        id: `smp-${spec.id.slice(-1)}-${category.slice(0, 3)}-${i + 1}`,
        evidenceId: null,
        label,
        category,
        confidence: null,
        bbox: null,
        frameTimeS: null,
        detectedAt: T0,
        origin: "sample",
        position: { lat: p.lat, lon: p.lon, uncertaintyM: null, method: "Sample scenario point (illustrative)" },
        positionNote: "",
      });
    }
  };
  for (const s of siteSpecs) {
    add(s, "person", "person", s.peopleExposed);
    add(s, "vehicle", "vehicle", s.vehicles);
    add(s, "building", "building", s.buildings);
    add(s, "infrastructure", "damaged infrastructure", s.infra);
  }

  const facilities: Facility[] = [
    { id: "fac-hospital", name: "Sample District Hospital", type: "hospital", ...at(-1500, 1500), origin: "sample" },
    { id: "fac-clinic", name: "Sample Health Centre", type: "hospital", ...at(1300, -1250), origin: "sample" },
    { id: "fac-shelter-1", name: "Sample Relief Shelter (school)", type: "shelter", ...at(-700, 900), origin: "sample" },
    { id: "fac-shelter-2", name: "Sample Community Hall Shelter", type: "shelter", ...at(350, -1400), origin: "sample" },
    { id: "fac-base", name: "Sample Response Base", type: "response_base", ...at(-1300, -200), origin: "sample" },
  ];

  const node = (id: string, n: number, e: number) => ({ id, ...at(n, e) });
  const roads: RoadNetwork = {
    nodes: [
      node("n-base", -1300, -200),
      node("n-south", -700, -150),
      node("n-centre", 0, 0),
      node("n-market", 60, 240),
      node("n-school", -560, 620),
      node("n-river", 520, -380),
      node("n-north", 800, 100),
      node("n-bridge", 880, 420),
      node("n-farm", -240, -900),
      node("n-east", 150, 900),
    ],
    edges: [
      { id: "r1", name: "Base Road", from: "n-base", to: "n-south", status: "open" },
      { id: "r2", name: "Main Street", from: "n-south", to: "n-centre", status: "open" },
      { id: "r3", name: "Market Road", from: "n-centre", to: "n-market", status: "open" },
      { id: "r4", name: "School Lane", from: "n-south", to: "n-school", status: "open" },
      { id: "r5", name: "River Road", from: "n-centre", to: "n-river", status: "blocked" },
      { id: "r6", name: "North Avenue", from: "n-centre", to: "n-north", status: "open" },
      { id: "r7", name: "Canal Bridge Road", from: "n-north", to: "n-bridge", status: "blocked" },
      { id: "r8", name: "Farm Track", from: "n-south", to: "n-farm", status: "open" },
      { id: "r9", name: "East Link", from: "n-market", to: "n-east", status: "open" },
      { id: "r10", name: "Embankment Path", from: "n-farm", to: "n-river", status: "blocked" },
      { id: "r11", name: "Ring Road East", from: "n-east", to: "n-school", status: "open" },
    ],
  };

  const resources: Resource[] = [
    { id: "res-rescue", name: "Search and rescue teams", type: "rescue_team", total: 8, available: 6, baseId: "fac-base", origin: "sample" },
    { id: "res-medical", name: "Medical teams", type: "medical_team", total: 4, available: 3, baseId: "fac-hospital", origin: "sample" },
    { id: "res-vehicle", name: "High-clearance rescue vehicles", type: "rescue_vehicle", total: 6, available: 5, baseId: "fac-base", origin: "sample" },
    { id: "res-boat", name: "Inflatable rescue boats", type: "boat", total: 4, available: 3, baseId: "fac-base", origin: "sample" },
    { id: "res-kits", name: "Relief supply kits", type: "relief_kit", total: 120, available: 90, baseId: "fac-shelter-1", origin: "sample" },
    { id: "res-equipment", name: "Pump and cutting equipment sets", type: "equipment", total: 2, available: 2, baseId: "fac-base", origin: "sample" },
  ];

  const evidence: EvidenceItem[] = [
    {
      id: SAMPLE_EVIDENCE_ID,
      name: "sample-flood-aerial.jpg",
      kind: "uav_image",
      source: "AI-generated illustrative image (not a real event)",
      mime: "image/jpeg",
      sizeBytes: 0,
      url: sampleFlood,
      addedAt: T0,
      status: "uploaded",
      isSample: true,
      width: 1344,
      height: 896,
      meta: { ...EMPTY_META },
      notes: "Demonstration flood scene: flooded houses, submerged roads, people on rooftops, one vehicle. No coordinates are assigned.",
    },
  ];

  const damage: DamageAssessment[] = sites.map((s) => ({
    id: `dmg-${s.id}`,
    evidenceId: null,
    subject: s.name,
    severity: s.damageSeverity,
    origin: "sample",
    confidence: null,
    waterFraction: null,
    explanation: "Sample scenario label entered for demonstration; not produced by a model.",
    grid: null,
    assessedAt: T0,
  }));

  return {
    incident: {
      name: "Sample flood exercise",
      disasterType: "flood",
      description: "Simulated river flood used to demonstrate the platform. All figures are sample data.",
      startedAt: "2026-11-30T02:30:00.000Z",
      isSample: true,
    },
    evidence,
    detections,
    damage,
    sites,
    facilities,
    roads,
    resources,
    activity: [
      { id: "act-3", at: "2026-11-30T06:00:00.000Z", kind: "system", message: "Sample scenario loaded (5 locations, 5 facilities, 11 road segments)" },
      { id: "act-2", at: "2026-11-30T05:40:00.000Z", kind: "evidence", message: "Sample aerial flood image added to evidence" },
      { id: "act-1", at: "2026-11-30T02:30:00.000Z", kind: "system", message: "Sample incident opened: simulated river flood" },
    ],
    riskHistory: [
      { at: "2026-11-30T02:30:00.000Z", index: 22, origin: "sample" },
      { at: "2026-11-30T03:30:00.000Z", index: 31, origin: "sample" },
      { at: "2026-11-30T04:30:00.000Z", index: 44, origin: "sample" },
      { at: "2026-11-30T05:30:00.000Z", index: 52, origin: "sample" },
    ],
  };
}
