import { describe, expect, it } from "vitest";
import { buildReport, csvCell, detectionsCsv, detectionsGeoJson, toCsv } from "@/lib/disaster/exports";
import { changeDetection, isWaterLike, severityFromWater, waterGrid } from "@/lib/disaster/image-analysis";
import { buildSampleScenario } from "@/lib/disaster/sample-scenario";
import type { Detection } from "@/lib/disaster/types";
import { parseGeoJson, parsePointsCsv, sanitizeFileName, validateFileFacts } from "@/lib/disaster/validation";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const text = (s: string) => new TextEncoder().encode(s);

describe("upload validation", () => {
  it("accepts a JPEG as a UAV image", () => {
    expect(validateFileFacts({ name: "frame.JPG", size: 1000, head: JPEG }, "uav_image")).toEqual({ ok: true });
  });
  it("rejects a disallowed extension", () => {
    expect(validateFileFacts({ name: "run.exe", size: 10, head: JPEG }, "uav_image").ok).toBe(false);
  });
  it("rejects content that does not match its extension", () => {
    const r = validateFileFacts({ name: "fake.png", size: 10, head: text("<script>alert(1)</script>") }, "uav_image");
    expect(r).toEqual({ ok: false, reason: "File content does not match its .png extension" });
  });
  it("rejects files over the size limit and empty files", () => {
    expect(validateFileFacts({ name: "big.png", size: 21 * 1024 * 1024, head: PNG }, "uav_image").ok).toBe(false);
    expect(validateFileFacts({ name: "empty.png", size: 0, head: PNG }, "uav_image").ok).toBe(false);
  });
  it("sanitises file names", () => {
    expect(sanitizeFileName("../../etc/<b>report.png")).toBe("_b_report.png");
  });
  it("rejects malformed GeoJSON and accepts a valid collection", () => {
    expect(parseGeoJson("{not json").ok).toBe(false);
    expect(parseGeoJson('{"type":"Topology"}').ok).toBe(false);
    const ok = parseGeoJson('{"type":"FeatureCollection","features":[{"type":"Feature","geometry":{"type":"Point","coordinates":[78,10]},"properties":{"name":"A"}}]}');
    expect(ok.ok && ok.data.features).toHaveLength(1);
  });
  it("parses CSV points and skips rows with invalid coordinates", () => {
    const r = parsePointsCsv("name,lat,lon\nA,10,78\nB,200,78\n");
    expect(r.ok && r.data.features).toHaveLength(1);
  });
});

describe("exports", () => {
  const det = (over: Partial<Detection>): Detection => ({ id: "d1", evidenceId: null, label: "person", category: "person", confidence: 0.91, bbox: [1, 2, 3, 4], frameTimeS: null, detectedAt: "t", origin: "model", position: null, positionNote: "Position unavailable", ...over });

  it("escapes CSV cells and neutralises formula injection", () => {
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell(-5)).toBe("-5");
    expect(toCsv(["a"], [[1]])).toBe("a\r\n1\r\n");
  });
  it("writes one CSV row per detection with origin and position columns", () => {
    const csv = detectionsCsv([det({}), det({ id: "d2", position: { lat: 10, lon: 78, uncertaintyM: 4.2, method: "m" } })], []);
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain("model");
    expect(lines[2]).toContain("10.0000000,78.0000000,4.2");
  });
  it("exports only positioned detections to GeoJSON and counts the rest", () => {
    const fc = detectionsGeoJson([det({}), det({ id: "d2", position: { lat: 10, lon: 78, uncertaintyM: 4, method: "m" } })]);
    expect(fc.features).toHaveLength(1);
    expect(fc.omitted).toBe(1);
    expect(fc.features[0]?.geometry?.coordinates).toEqual([78, 10]);
  });
  it("keeps sample and model counts separate in the report", () => {
    const s = buildSampleScenario();
    const report = buildReport({ incident: s.incident, evidence: s.evidence, detections: [...s.detections, det({})], damage: s.damage, sites: s.sites, ranked: [], pipeline: null, generatedAt: "now" });
    expect(report.detection_summary.from_model).toBe(1);
    expect(report.detection_summary.from_sample).toBe(s.detections.length);
    expect(report.disclaimer).toContain("not AI model output");
  });
});

describe("image analysis heuristics", () => {
  const solid = (r: number, g: number, b: number, w = 24, h = 16) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) data.set([r, g, b, 255], i * 4);
    return { data, width: w, height: h };
  };
  it("treats muddy brown and blue as water-like, vegetation and white as not", () => {
    expect(isWaterLike(150, 115, 80)).toBe(true);
    expect(isWaterLike(60, 110, 170)).toBe(true);
    expect(isWaterLike(60, 140, 50)).toBe(false);
    expect(isWaterLike(250, 250, 250)).toBe(false);
  });
  it("reports full coverage for a uniform muddy image and none for vegetation", () => {
    expect(waterGrid(solid(150, 115, 80)).cells.every((c) => c === 1)).toBe(true);
    expect(waterGrid(solid(60, 140, 50)).cells.every((c) => c === 0)).toBe(true);
  });
  it("maps water coverage to severity bands", () => {
    expect([0, 0.1, 0.3, 0.5, 0.9].map(severityFromWater)).toEqual([1, 2, 3, 4, 5]);
  });
  it("detects no change for identical images and full change for opposite ones", () => {
    expect(changeDetection(solid(10, 10, 10), solid(10, 10, 10)).changedFraction).toBe(0);
    expect(changeDetection(solid(10, 10, 10), solid(240, 240, 240)).changedFraction).toBe(1);
    expect(() => changeDetection(solid(1, 1, 1, 4, 4), solid(1, 1, 1, 8, 8))).toThrow();
  });
});
