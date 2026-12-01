/** Validation of capture metadata typed by the user. Blank fields stay unknown (null);
 *  out-of-range values are rejected with a message rather than silently corrected. */
import type { CaptureMeta } from "./types";

export interface MetaFormValues {
  lat: string;
  lon: string;
  altitudeM: string;
  headingDeg: string;
  pitchDeg: string;
  hfovDeg: string;
  focalMm: string;
  sensorMm: string;
  capturedAt: string;
}

export const EMPTY_META_FORM: MetaFormValues = { lat: "", lon: "", altitudeM: "", headingDeg: "", pitchDeg: "", hfovDeg: "", focalMm: "", sensorMm: "", capturedAt: "" };

const RULES = {
  lat: { label: "Latitude", min: -90, max: 90 },
  lon: { label: "Longitude", min: -180, max: 180 },
  altitudeM: { label: "Altitude", min: 1, max: 10000 },
  headingDeg: { label: "Heading", min: 0, max: 360 },
  pitchDeg: { label: "Tilt", min: 0, max: 89 },
  hfovDeg: { label: "Field of view", min: 5, max: 170 },
} as const;

type NumericKey = keyof typeof RULES;
export type MetaErrors = Partial<Record<keyof MetaFormValues, string>>;

export function metaToForm(meta: CaptureMeta): MetaFormValues {
  const s = (n: number | null) => (n === null ? "" : String(n));
  return { ...EMPTY_META_FORM, lat: s(meta.lat), lon: s(meta.lon), altitudeM: s(meta.altitudeM), headingDeg: s(meta.headingDeg), pitchDeg: s(meta.pitchDeg), hfovDeg: s(meta.hfovDeg), capturedAt: meta.capturedAt ? meta.capturedAt.slice(0, 16) : "" };
}

export function parseMetaForm(values: MetaFormValues): { meta: CaptureMeta; errors: MetaErrors } {
  const errors: MetaErrors = {};
  const read = (key: NumericKey): number | null => {
    const raw = values[key].trim();
    if (raw === "") return null;
    const n = Number(raw);
    const rule = RULES[key];
    if (!Number.isFinite(n) || n < rule.min || n > rule.max) {
      errors[key] = `${rule.label} must be between ${rule.min} and ${rule.max}`;
      return null;
    }
    return n;
  };
  const meta: CaptureMeta = {
    lat: read("lat"),
    lon: read("lon"),
    altitudeM: read("altitudeM"),
    headingDeg: read("headingDeg"),
    pitchDeg: read("pitchDeg"),
    hfovDeg: read("hfovDeg"),
    capturedAt: null,
  };
  if ((meta.lat === null) !== (meta.lon === null) && !errors.lat && !errors.lon) {
    errors[meta.lat === null ? "lat" : "lon"] = "Enter both latitude and longitude";
  }
  // Field of view can be derived from focal length and sensor width when not given directly.
  const focal = values.focalMm.trim();
  const sensor = values.sensorMm.trim();
  if (meta.hfovDeg === null && !errors.hfovDeg && (focal !== "" || sensor !== "")) {
    const f = Number(focal);
    const w = Number(sensor);
    if (!(f > 0) || !(w > 0)) errors.focalMm = "Enter focal length and sensor width as positive numbers";
    else meta.hfovDeg = Math.round(((2 * Math.atan(w / (2 * f)) * 180) / Math.PI) * 100) / 100;
  }
  if (values.capturedAt.trim() !== "") {
    const raw = values.capturedAt.trim();
    const d = new Date(raw.length === 16 ? `${raw}:00Z` : `${raw}Z`);
    if (Number.isNaN(d.getTime())) errors.capturedAt = "Enter a valid date and time";
    else meta.capturedAt = d.toISOString();
  }
  return { meta, errors };
}
