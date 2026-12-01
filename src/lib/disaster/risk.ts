/** Transparent, configurable risk scoring. Every score can be traced to its factors. */
import { haversineM } from "./geo";
import type { Facility, Resource, RoadAccess, Site } from "./types";

export type RiskFactor = "people" | "damage" | "distance" | "access" | "resources" | "extent";
export type Priority = "Critical" | "High" | "Medium" | "Low";

export const FACTOR_LABELS: Record<RiskFactor, string> = {
  people: "People potentially affected",
  damage: "Damage severity",
  distance: "Distance to emergency facility",
  access: "Road accessibility",
  resources: "Resource scarcity",
  extent: "Disaster extent",
};

export interface RiskConfig {
  weights: Record<RiskFactor, number>;
  /** Values at which a factor saturates at 100%. */
  peopleCap: number;
  distanceCapKm: number;
  areaCapKm2: number;
  thresholds: { critical: number; high: number; medium: number };
}

export const DEFAULT_RISK_CONFIG: RiskConfig = {
  weights: { people: 30, damage: 25, distance: 10, access: 15, resources: 10, extent: 10 },
  peopleCap: 50,
  distanceCapKm: 10,
  areaCapKm2: 2,
  thresholds: { critical: 75, high: 50, medium: 25 },
};

const ACCESS_FACTOR: Record<RoadAccess, number> = { open: 0, restricted: 0.5, unknown: 0.5, blocked: 1 };

export interface FactorBreakdown {
  factor: RiskFactor;
  label: string;
  value: number;
  weight: number;
  points: number;
  detail: string;
}

export interface RiskResult {
  siteId: string;
  siteName: string;
  score: number;
  priority: Priority;
  factors: FactorBreakdown[];
  nearestFacility: { id: string; name: string; distanceKm: number } | null;
  explanation: string;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function priorityFor(score: number, t: RiskConfig["thresholds"]): Priority {
  if (score >= t.critical) return "Critical";
  if (score >= t.high) return "High";
  if (score >= t.medium) return "Medium";
  return "Low";
}

/** Share of all resource units currently unavailable (0 = everything free, 1 = none). */
export function resourceScarcity(resources: Resource[]): number {
  const total = resources.reduce((s, r) => s + r.total, 0);
  if (total === 0) return 1;
  return clamp01(1 - resources.reduce((s, r) => s + r.available, 0) / total);
}

export function nearestFacility(site: Site, facilities: Facility[]) {
  let best: { id: string; name: string; distanceKm: number } | null = null;
  for (const f of facilities) {
    const distanceKm = haversineM(site, f) / 1000;
    if (!best || distanceKm < best.distanceKm) best = { id: f.id, name: f.name, distanceKm };
  }
  return best;
}

export function scoreSite(
  site: Site,
  facilities: Facility[],
  resources: Resource[],
  config: RiskConfig,
): RiskResult {
  const nearest = nearestFacility(site, facilities);
  const scarcity = resourceScarcity(resources);
  const raw: Array<[RiskFactor, number, string]> = [
    ["people", clamp01(site.peopleExposed / config.peopleCap), `${site.peopleExposed} people`],
    ["damage", (site.damageSeverity - 1) / 4, `severity ${site.damageSeverity} of 5`],
    [
      "distance",
      nearest ? clamp01(nearest.distanceKm / config.distanceCapKm) : 1,
      nearest ? `${nearest.distanceKm.toFixed(1)} km to ${nearest.name}` : "no facility on record",
    ],
    ["access", ACCESS_FACTOR[site.roadAccess], `road access ${site.roadAccess}`],
    ["resources", scarcity, `${Math.round(scarcity * 100)}% of resources committed`],
    ["extent", clamp01(site.areaKm2 / config.areaCapKm2), `${site.areaKm2.toFixed(2)} km² affected`],
  ];
  const weightSum = raw.reduce((s, [f]) => s + Math.max(0, config.weights[f]), 0);
  const factors: FactorBreakdown[] = raw.map(([factor, value, detail]) => {
    const weight = Math.max(0, config.weights[factor]);
    return {
      factor,
      label: FACTOR_LABELS[factor],
      value,
      weight,
      points: weightSum > 0 ? (100 * weight * value) / weightSum : 0,
      detail,
    };
  });
  const score = Math.round(factors.reduce((s, f) => s + f.points, 0) * 10) / 10;
  const priority = priorityFor(score, config.thresholds);
  const top = [...factors].sort((a, b) => b.points - a.points).slice(0, 3);
  const explanation = `${priority} (${score}/100) mainly because of ${top
    .map((f) => `${f.label.toLowerCase()} (${f.detail}, +${f.points.toFixed(1)})`)
    .join("; ")}.`;
  return { siteId: site.id, siteName: site.name, score, priority, factors, nearestFacility: nearest, explanation };
}

export function rankSites(
  sites: Site[],
  facilities: Facility[],
  resources: Resource[],
  config: RiskConfig,
): RiskResult[] {
  return sites
    .map((s) => scoreSite(s, facilities, resources, config))
    .sort((a, b) => b.score - a.score || a.siteName.localeCompare(b.siteName));
}

/** Overall severity index, 0-100: people-weighted mean of site scores. */
export function severityIndex(results: RiskResult[], sites: Site[]): number | null {
  if (results.length === 0) return null;
  const people = new Map(sites.map((s) => [s.id, s.peopleExposed]));
  let weighted = 0;
  let weights = 0;
  for (const r of results) {
    const w = 1 + (people.get(r.siteId) ?? 0);
    weighted += r.score * w;
    weights += w;
  }
  return Math.round((weighted / weights) * 10) / 10;
}
