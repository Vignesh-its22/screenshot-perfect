/** Export builders (CSV, GeoJSON, JSON). Pure functions; `downloadText` is the only browser call. */
import type { PipelineResult } from "./agents";
import type { RiskResult } from "./risk";
import type { DamageAssessment, Detection, EvidenceItem, Incident, Site } from "./types";
import type { GeoFeatureCollection } from "./validation";

/** Escapes a CSV cell and neutralises spreadsheet formula injection (= + - @ prefixes). */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "number" ? String(value) : String(value);
  if (typeof value !== "number" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function detectionsCsv(detections: Detection[], evidence: EvidenceItem[]): string {
  const names = new Map(evidence.map((e) => [e.id, e.name]));
  return toCsv(
    ["detection_id", "class", "category", "confidence", "origin", "evidence", "bbox_x", "bbox_y", "bbox_w", "bbox_h", "frame_time_s", "latitude", "longitude", "uncertainty_m", "position_method", "detected_at"],
    detections.map((d) => [
      d.id,
      d.label,
      d.category,
      d.confidence === null ? "" : d.confidence.toFixed(3),
      d.origin,
      d.evidenceId ? (names.get(d.evidenceId) ?? d.evidenceId) : "sample scenario",
      ...(d.bbox ? d.bbox.map((n) => Math.round(n)) : ["", "", "", ""]),
      d.frameTimeS ?? "",
      d.position ? d.position.lat.toFixed(7) : "",
      d.position ? d.position.lon.toFixed(7) : "",
      d.position?.uncertaintyM ?? "",
      d.position ? d.position.method : d.positionNote,
      d.detectedAt,
    ]),
  );
}

/** Only detections with a position become features; the rest are counted in `omitted`. */
export function detectionsGeoJson(detections: Detection[]): GeoFeatureCollection & { omitted: number } {
  const located = detections.filter((d) => d.position !== null);
  return {
    type: "FeatureCollection",
    omitted: detections.length - located.length,
    features: located.map((d) => ({
      type: "Feature" as const,
      geometry: { type: "Point", coordinates: [d.position?.lon ?? 0, d.position?.lat ?? 0] },
      properties: {
        detection_id: d.id,
        class: d.label,
        category: d.category,
        confidence: d.confidence,
        origin: d.origin,
        uncertainty_m: d.position?.uncertaintyM ?? null,
        method: d.position?.method ?? null,
        detected_at: d.detectedAt,
      },
    })),
  };
}

export function riskCsv(ranked: RiskResult[]): string {
  return toCsv(
    ["rank", "location", "priority", "score", "nearest_facility", "distance_km", "explanation"],
    ranked.map((r, i) => [i + 1, r.siteName, r.priority, r.score, r.nearestFacility?.name ?? "", r.nearestFacility ? r.nearestFacility.distanceKm.toFixed(2) : "", r.explanation]),
  );
}

export interface ReportInput {
  incident: Incident;
  evidence: EvidenceItem[];
  detections: Detection[];
  damage: DamageAssessment[];
  sites: Site[];
  ranked: RiskResult[];
  pipeline: PipelineResult | null;
  generatedAt: string;
}

export function buildReport(input: ReportInput) {
  const byOrigin = (origin: Detection["origin"]) => input.detections.filter((d) => d.origin === origin).length;
  return {
    generator: "DisasterX AI",
    generated_at: input.generatedAt,
    disclaimer:
      "Records marked sample, heuristic or manual are not AI model output. Recommendations are not confirmed dispatches. Positional accuracy is unvalidated unless an accuracy evaluation is included.",
    incident: input.incident,
    evidence_summary: input.evidence.map((e) => ({
      id: e.id,
      name: e.name,
      kind: e.kind,
      source: e.source,
      status: e.status,
      is_sample: e.isSample,
      captured_at: e.meta.capturedAt,
      has_gps: e.meta.lat !== null && e.meta.lon !== null,
    })),
    detection_summary: {
      total: input.detections.length,
      from_model: byOrigin("model"),
      from_sample: byOrigin("sample"),
      from_import: byOrigin("import"),
      georeferenced: input.detections.filter((d) => d.position).length,
    },
    detections: input.detections,
    damage_assessment: input.damage.map(({ grid: _grid, ...rest }) => rest),
    locations: input.sites,
    risk_priorities: input.ranked.map((r) => ({
      location: r.siteName,
      priority: r.priority,
      score: r.score,
      explanation: r.explanation,
      factors: r.factors.map((f) => ({ factor: f.label, points: Math.round(f.points * 10) / 10, detail: f.detail })),
    })),
    agent_findings: input.pipeline
      ? input.pipeline.reports.map((a) => ({ agent: a.name, status: a.status, findings: a.findings }))
      : [],
    emergency_recommendations: input.pipeline
      ? input.pipeline.plan.plans.map((p) => ({
          location: p.siteName,
          priority: p.priority,
          status: "RECOMMENDATION - not dispatched",
          resources: p.lines.map((l) => ({ type: l.type, recommended: l.needed, available_now: l.allocated, reason: l.reason })),
          route: p.routeNote,
        }))
      : [],
  };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadText(text: string, filename: string, mime: string): void {
  downloadBlob(new Blob([text], { type: `${mime};charset=utf-8` }), filename);
}
