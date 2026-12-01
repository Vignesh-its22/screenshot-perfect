/** Shared domain types for DisasterX AI. Every record carries an `origin` so the UI can
 *  always tell genuine model output apart from sample, heuristic or analyst-entered data. */

export type EvidenceKind = "uav_image" | "uav_video" | "satellite" | "geodata";
export type EvidenceStatus = "uploaded" | "processing" | "analysed" | "failed";
export type DisasterType = "flood" | "earthquake" | "cyclone" | "landslide" | "wildfire" | "other";

export interface CaptureMeta {
  lat: number | null;
  lon: number | null;
  /** Height above ground level, metres. */
  altitudeM: number | null;
  /** Compass direction the top of the image points to, degrees clockwise from north. */
  headingDeg: number | null;
  /** Camera tilt away from straight down (0 = nadir), degrees. */
  pitchDeg: number | null;
  /** Horizontal field of view, degrees. */
  hfovDeg: number | null;
  capturedAt: string | null;
}

export const EMPTY_META: CaptureMeta = {
  lat: null,
  lon: null,
  altitudeM: null,
  headingDeg: null,
  pitchDeg: null,
  hfovDeg: null,
  capturedAt: null,
};

export interface EvidenceItem {
  id: string;
  name: string;
  kind: EvidenceKind;
  source: string;
  mime: string;
  sizeBytes: number;
  url: string | null;
  addedAt: string;
  status: EvidenceStatus;
  isSample: boolean;
  width: number | null;
  height: number | null;
  meta: CaptureMeta;
  notes: string;
}

export type ObjectCategory = "person" | "vehicle" | "building" | "infrastructure" | "other";
export type DetectionOrigin = "model" | "sample" | "import";

export interface GeoPosition {
  lat: number;
  lon: number;
  uncertaintyM: number | null;
  method: string;
}

/** Bounding box in source-image pixels: [x, y, width, height]. */
export type BBox = [number, number, number, number];

export interface Detection {
  id: string;
  evidenceId: string | null;
  label: string;
  category: ObjectCategory;
  confidence: number | null;
  bbox: BBox | null;
  frameTimeS: number | null;
  detectedAt: string;
  origin: DetectionOrigin;
  position: GeoPosition | null;
  positionNote: string;
}

export type Severity = 1 | 2 | 3 | 4 | 5;
export const SEVERITY_LABELS: Record<Severity, string> = {
  1: "No visible damage",
  2: "Minor damage",
  3: "Moderate damage",
  4: "Severe damage",
  5: "Destroyed / inaccessible",
};

export interface DamageGrid {
  cols: number;
  rows: number;
  /** Water-like share per cell, 0..1, row-major. */
  cells: number[];
}

export interface DamageAssessment {
  id: string;
  evidenceId: string | null;
  subject: string;
  severity: Severity;
  origin: "heuristic" | "manual" | "sample";
  confidence: number | null;
  waterFraction: number | null;
  explanation: string;
  grid: DamageGrid | null;
  assessedAt: string;
}

export type RoadAccess = "open" | "restricted" | "blocked" | "unknown";

export interface Site {
  id: string;
  name: string;
  lat: number;
  lon: number;
  peopleExposed: number;
  damageSeverity: Severity;
  roadAccess: RoadAccess;
  areaKm2: number;
  origin: "sample" | "evidence" | "manual";
  evidenceId: string | null;
}

export type FacilityType = "hospital" | "shelter" | "response_base";
export interface Facility {
  id: string;
  name: string;
  type: FacilityType;
  lat: number;
  lon: number;
  origin: "sample" | "import" | "manual";
}

export interface RoadNode {
  id: string;
  lat: number;
  lon: number;
}
export interface RoadEdge {
  id: string;
  name: string;
  from: string;
  to: string;
  status: "open" | "blocked";
}
export interface RoadNetwork {
  nodes: RoadNode[];
  edges: RoadEdge[];
}

export type ResourceType =
  | "rescue_team"
  | "medical_team"
  | "rescue_vehicle"
  | "boat"
  | "relief_kit"
  | "equipment";

export const RESOURCE_LABELS: Record<ResourceType, string> = {
  rescue_team: "Rescue teams",
  medical_team: "Medical teams",
  rescue_vehicle: "Rescue vehicles",
  boat: "Rescue boats",
  relief_kit: "Relief supply kits",
  equipment: "Equipment sets",
};

export const RESOURCE_SHORT: Record<ResourceType, string> = {
  rescue_team: "Rescue",
  medical_team: "Medical",
  rescue_vehicle: "Vehicles",
  boat: "Boats",
  relief_kit: "Relief kits",
  equipment: "Equipment",
};

export interface Resource {
  id: string;
  name: string;
  type: ResourceType;
  total: number;
  available: number;
  baseId: string | null;
  origin: "sample" | "manual";
}

export interface Incident {
  name: string;
  disasterType: DisasterType;
  description: string;
  startedAt: string;
  isSample: boolean;
}

export interface ActivityEntry {
  id: string;
  at: string;
  kind: "evidence" | "detection" | "damage" | "agent" | "export" | "system";
  message: string;
}

export interface LatLon {
  lat: number;
  lon: number;
}
