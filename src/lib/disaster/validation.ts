/** Upload validation: extension, declared type, size limit and file signature are all checked
 *  before a file is accepted. Nothing is uploaded to a server; files stay in the browser. */
import { isValidLatLon } from "./geo";
import type { EvidenceKind } from "./types";

const MB = 1024 * 1024;

export interface KindRule {
  label: string;
  extensions: string[];
  maxBytes: number;
}

export const KIND_RULES: Record<EvidenceKind, KindRule> = {
  uav_image: { label: "UAV image", extensions: ["jpg", "jpeg", "png"], maxBytes: 20 * MB },
  uav_video: { label: "UAV video", extensions: ["mp4", "webm", "mov"], maxBytes: 250 * MB },
  satellite: { label: "Satellite imagery", extensions: ["jpg", "jpeg", "png", "tif", "tiff"], maxBytes: 60 * MB },
  geodata: { label: "Geospatial data", extensions: ["geojson", "json", "csv"], maxBytes: 5 * MB },
};

type Signature = "jpeg" | "png" | "tiff" | "mp4" | "webm" | "text" | "unknown";

const EXPECTED_SIGNATURE: Record<string, Signature[]> = {
  jpg: ["jpeg"],
  jpeg: ["jpeg"],
  png: ["png"],
  tif: ["tiff"],
  tiff: ["tiff"],
  mp4: ["mp4"],
  mov: ["mp4"],
  webm: ["webm"],
  geojson: ["text"],
  json: ["text"],
  csv: ["text"],
};

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

/** Strips path parts and control or markup characters from a file name before display. */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f<>:"|?*]/g, "_").trim().slice(0, 120);
  return cleaned || "unnamed";
}

export function sniffSignature(bytes: Uint8Array): Signature {
  const b = (i: number) => bytes[i] ?? -1;
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "jpeg";
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47) return "png";
  if ((b(0) === 0x49 && b(1) === 0x49 && b(2) === 0x2a) || (b(0) === 0x4d && b(1) === 0x4d && b(3) === 0x2a)) return "tiff";
  if (b(4) === 0x66 && b(5) === 0x74 && b(6) === 0x79 && b(7) === 0x70) return "mp4";
  if (b(0) === 0x1a && b(1) === 0x45 && b(2) === 0xdf && b(3) === 0xa3) return "webm";
  const head = bytes.slice(0, 64);
  if (head.length > 0 && head.every((c) => c === 9 || c === 10 || c === 13 || (c >= 32 && c !== 127))) return "text";
  return "unknown";
}

export interface FileFacts {
  name: string;
  size: number;
  head: Uint8Array;
}

export type ValidationResult = { ok: true } | { ok: false; reason: string };

export function validateFileFacts(file: FileFacts, kind: EvidenceKind): ValidationResult {
  const rule = KIND_RULES[kind];
  const ext = extensionOf(file.name);
  if (!rule.extensions.includes(ext)) {
    return { ok: false, reason: `${rule.label} accepts ${rule.extensions.map((e) => `.${e}`).join(", ")} only` };
  }
  if (file.size === 0) return { ok: false, reason: "File is empty" };
  if (file.size > rule.maxBytes) {
    return { ok: false, reason: `File is larger than the ${Math.round(rule.maxBytes / MB)} MB limit for ${rule.label.toLowerCase()}` };
  }
  const signature = sniffSignature(file.head);
  if (!(EXPECTED_SIGNATURE[ext] ?? []).includes(signature)) {
    return { ok: false, reason: `File content does not match its .${ext} extension` };
  }
  return { ok: true };
}

export async function validateFile(file: File, kind: EvidenceKind): Promise<ValidationResult> {
  const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  return validateFileFacts({ name: file.name, size: file.size, head }, kind);
}

export interface GeoFeature {
  type: "Feature";
  geometry: { type: string; coordinates: unknown } | null;
  properties: Record<string, unknown> | null;
}
export interface GeoFeatureCollection {
  type: "FeatureCollection";
  features: GeoFeature[];
}

const MAX_FEATURES = 5000;

/** Parses untrusted GeoJSON text into a FeatureCollection, rejecting anything malformed. */
export function parseGeoJson(text: string): { ok: true; data: GeoFeatureCollection } | { ok: false; reason: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: "Not valid JSON" };
  }
  if (typeof raw !== "object" || raw === null) return { ok: false, reason: "Not a GeoJSON object" };
  const obj = raw as Record<string, unknown>;
  const list = obj["type"] === "FeatureCollection" ? obj["features"] : obj["type"] === "Feature" ? [obj] : null;
  if (!Array.isArray(list)) return { ok: false, reason: "Expected a GeoJSON Feature or FeatureCollection" };
  if (list.length > MAX_FEATURES) return { ok: false, reason: `More than ${MAX_FEATURES} features` };
  const features: GeoFeature[] = [];
  for (const item of list) {
    if (typeof item !== "object" || item === null) return { ok: false, reason: "Invalid feature" };
    const f = item as Record<string, unknown>;
    const geometry = f["geometry"];
    if (f["type"] !== "Feature") return { ok: false, reason: "Invalid feature type" };
    if (geometry !== null && (typeof geometry !== "object" || typeof (geometry as Record<string, unknown>)["type"] !== "string")) {
      return { ok: false, reason: "Invalid feature geometry" };
    }
    const props = f["properties"];
    features.push({
      type: "Feature",
      geometry: geometry as GeoFeature["geometry"],
      properties: typeof props === "object" && props !== null ? (props as Record<string, unknown>) : null,
    });
  }
  return { ok: true, data: { type: "FeatureCollection", features } };
}

/** Parses a CSV of points with lat/lon (or latitude/longitude) columns into GeoJSON. */
export function parsePointsCsv(text: string): { ok: true; data: GeoFeatureCollection } | { ok: false; reason: string } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const header = (lines[0] ?? "").split(",").map((h) => h.trim().toLowerCase());
  const latI = header.findIndex((h) => h === "lat" || h === "latitude");
  const lonI = header.findIndex((h) => h === "lon" || h === "lng" || h === "longitude");
  if (latI < 0 || lonI < 0) return { ok: false, reason: "CSV needs lat and lon columns" };
  if (lines.length - 1 > MAX_FEATURES) return { ok: false, reason: `More than ${MAX_FEATURES} rows` };
  const features: GeoFeature[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(",").map((c) => c.trim());
    const lat = Number(cells[latI]);
    const lon = Number(cells[lonI]);
    if (cells[latI] === "" || cells[lonI] === "" || !isValidLatLon(lat, lon)) continue;
    const properties: Record<string, unknown> = {};
    header.forEach((h, i) => {
      if (i !== latI && i !== lonI && h) properties[h] = cells[i] ?? "";
    });
    features.push({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties });
  }
  if (features.length === 0) return { ok: false, reason: "No rows with valid coordinates" };
  return { ok: true, data: { type: "FeatureCollection", features } };
}
