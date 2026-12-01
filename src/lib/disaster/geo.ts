/** Georeferencing engine: projects image pixels to ground coordinates with a pinhole camera
 *  model over flat terrain, and evaluates positional accuracy against ground truth. */
import type { BBox, CaptureMeta, GeoPosition, LatLon } from "./types";

const EARTH_RADIUS_M = 6371008.8;
const DEG = Math.PI / 180;
/** Official challenge target for mean positional error. */
export const TARGET_MEAN_ERROR_M = 10;

export function haversineM(a: LatLon, b: LatLon): number {
  const dLat = (b.lat - a.lat) * DEG;
  const dLon = (b.lon - a.lon) * DEG;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function offsetLatLon(origin: LatLon, northM: number, eastM: number): LatLon {
  const lat = origin.lat + northM / EARTH_RADIUS_M / DEG;
  const lon = origin.lon + eastM / (EARTH_RADIUS_M * Math.cos(origin.lat * DEG)) / DEG;
  return { lat, lon };
}

export interface CameraPose {
  lat: number;
  lon: number;
  altitudeM: number;
  headingDeg: number;
  pitchDeg: number;
  hfovDeg: number;
  imageWidth: number;
  imageHeight: number;
}

const META_LABELS: Record<string, string> = {
  lat: "latitude",
  lon: "longitude",
  altitudeM: "UAV altitude",
  headingDeg: "camera heading",
  pitchDeg: "camera tilt",
  hfovDeg: "field of view",
};

/** Builds a camera pose, or lists exactly which metadata is missing. */
export function poseFromMeta(
  meta: CaptureMeta,
  imageWidth: number | null,
  imageHeight: number | null,
): { pose: CameraPose | null; missing: string[] } {
  const missing: string[] = [];
  for (const key of ["lat", "lon", "altitudeM", "headingDeg", "pitchDeg", "hfovDeg"] as const) {
    if (meta[key] === null || !Number.isFinite(meta[key])) missing.push(META_LABELS[key] ?? key);
  }
  if (!imageWidth || !imageHeight) missing.push("image dimensions");
  if (missing.length > 0 || !imageWidth || !imageHeight) return { pose: null, missing };
  return {
    pose: {
      lat: meta.lat as number,
      lon: meta.lon as number,
      altitudeM: meta.altitudeM as number,
      headingDeg: meta.headingDeg as number,
      pitchDeg: meta.pitchDeg as number,
      hfovDeg: meta.hfovDeg as number,
      imageWidth,
      imageHeight,
    },
    missing,
  };
}

/** Assumed sensor errors used for the uncertainty estimate (1-sigma). */
export const ERROR_BUDGET = { gnssM: 3, altitudeRatio: 0.05, headingDeg: 2, pitchDeg: 1 };

export interface Projection extends LatLon {
  groundDistanceM: number;
  uncertaintyM: number;
}

/** Projects pixel (u, v) to the ground. Returns null when the ray never meets the ground
 *  (at or above the horizon) or the pose is physically invalid. */
export function projectPixel(pose: CameraPose, u: number, v: number): Projection | null {
  if (pose.altitudeM <= 0 || pose.hfovDeg <= 0 || pose.hfovDeg >= 180) return null;
  if (pose.pitchDeg < 0 || pose.pitchDeg >= 90) return null;
  const f = pose.imageWidth / 2 / Math.tan((pose.hfovDeg * DEG) / 2);
  const dx = u - pose.imageWidth / 2;
  const dy = v - pose.imageHeight / 2;
  const tilt = pose.pitchDeg * DEG;
  const forward = f * Math.sin(tilt) - dy * Math.cos(tilt);
  const down = f * Math.cos(tilt) + dy * Math.sin(tilt);
  if (down <= 1e-6) return null;
  const scale = pose.altitudeM / down;
  const fwdM = forward * scale;
  const rightM = dx * scale;
  const heading = pose.headingDeg * DEG;
  const north = fwdM * Math.cos(heading) - rightM * Math.sin(heading);
  const east = fwdM * Math.sin(heading) + rightM * Math.cos(heading);
  const groundDistanceM = Math.hypot(fwdM, rightM);
  const offNadir = Math.atan2(groundDistanceM, pose.altitudeM);
  const uncertaintyM = Math.hypot(
    ERROR_BUDGET.gnssM,
    groundDistanceM * ERROR_BUDGET.altitudeRatio,
    groundDistanceM * Math.tan(ERROR_BUDGET.headingDeg * DEG),
    (pose.altitudeM * ERROR_BUDGET.pitchDeg * DEG) / Math.cos(offNadir) ** 2,
  );
  return { ...offsetLatLon(pose, north, east), groundDistanceM, uncertaintyM };
}

/** Georeferences a detection box. Oblique views use the box's bottom centre (where an
 *  object touches the ground); near-nadir views use the box centre. */
export function georeferenceBBox(pose: CameraPose, bbox: BBox): GeoPosition | null {
  const [x, y, w, h] = bbox;
  const oblique = pose.pitchDeg > 15;
  const hit = projectPixel(pose, x + w / 2, oblique ? y + h : y + h / 2);
  if (!hit) return null;
  return {
    lat: hit.lat,
    lon: hit.lon,
    uncertaintyM: Math.round(hit.uncertaintyM * 10) / 10,
    method: `Pinhole projection, flat terrain, ${oblique ? "box base" : "box centre"}`,
  };
}

export interface AccuracyRow {
  id: string;
  errorM: number;
}
export interface AccuracyResult {
  count: number;
  meanErrorM: number;
  maxErrorM: number;
  rows: AccuracyRow[];
  meetsTarget: boolean;
  unmatched: string[];
}

/** Mean positional error between estimated and surveyed positions, matched by id. */
export function evaluateAccuracy(
  estimates: Array<{ id: string } & LatLon>,
  truth: Array<{ id: string } & LatLon>,
): AccuracyResult | null {
  const byId = new Map(estimates.map((e) => [e.id, e]));
  const rows: AccuracyRow[] = [];
  const unmatched: string[] = [];
  for (const t of truth) {
    const est = byId.get(t.id);
    if (!est) unmatched.push(t.id);
    else rows.push({ id: t.id, errorM: haversineM(est, t) });
  }
  if (rows.length === 0) return null;
  const meanErrorM = rows.reduce((s, r) => s + r.errorM, 0) / rows.length;
  return {
    count: rows.length,
    meanErrorM,
    maxErrorM: Math.max(...rows.map((r) => r.errorM)),
    rows,
    meetsTarget: meanErrorM <= TARGET_MEAN_ERROR_M,
    unmatched,
  };
}

export function isValidLatLon(lat: number, lon: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

/** Parses "id,lat,lon" lines (header optional). Invalid lines are reported, never guessed. */
export function parseGroundTruthCsv(text: string): {
  rows: Array<{ id: string } & LatLon>;
  errors: string[];
} {
  const rows: Array<{ id: string } & LatLon> = [];
  const errors: string[] = [];
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line, i) => {
      const [id = "", latS = "", lonS = ""] = line.split(",").map((c) => c.trim());
      if (i === 0 && Number.isNaN(Number(latS))) return;
      const lat = Number(latS);
      const lon = Number(lonS);
      if (!id || latS === "" || lonS === "" || !isValidLatLon(lat, lon)) {
        errors.push(`Line ${i + 1}: expected id, latitude, longitude`);
        return;
      }
      rows.push({ id, lat, lon });
    });
  return { rows, errors };
}
