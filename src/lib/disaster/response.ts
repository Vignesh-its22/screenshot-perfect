/** Emergency response planning: turns ranked sites into explained resource recommendations.
 *  Output is always a recommendation, never a confirmed dispatch. */
import { haversineM } from "./geo";
import type { RiskResult } from "./risk";
import { findRoute, type Route } from "./routing";
import type { Facility, Resource, ResourceType, RoadNetwork, Site } from "./types";

export interface Requirement {
  type: ResourceType;
  needed: number;
  reason: string;
}

export interface AllocationLine extends Requirement {
  allocated: number;
  shortfall: number;
}

export interface SitePlan {
  siteId: string;
  siteName: string;
  priority: RiskResult["priority"];
  score: number;
  lines: AllocationLine[];
  base: { id: string; name: string } | null;
  route: Route | null;
  routeNote: string;
  summary: string;
}

export interface ResponsePlan {
  plans: SitePlan[];
  remaining: Record<ResourceType, number>;
  totals: Record<ResourceType, { available: number; allocated: number; shortfall: number }>;
}

const TYPES: ResourceType[] = ["rescue_team", "medical_team", "rescue_vehicle", "boat", "relief_kit", "equipment"];

/** Deterministic planning rules, written so each line explains itself. */
export function requirementsFor(site: Site): Requirement[] {
  const out: Requirement[] = [];
  const people = site.peopleExposed;
  if (people > 0) {
    out.push({ type: "rescue_team", needed: Math.ceil(people / 10), reason: `1 team per 10 people (${people} exposed)` });
    out.push({ type: "relief_kit", needed: people, reason: `1 kit per person (${people} exposed)` });
  }
  if (people > 0 && site.damageSeverity >= 3) {
    out.push({
      type: "medical_team",
      needed: Math.ceil(people / 20),
      reason: `1 team per 20 people where damage is moderate or worse (severity ${site.damageSeverity})`,
    });
  }
  if (site.roadAccess === "blocked") {
    out.push({ type: "boat", needed: Math.max(1, Math.ceil(people / 8)), reason: "road access blocked; 1 boat per 8 people" });
  } else if (people > 0) {
    out.push({ type: "rescue_vehicle", needed: Math.ceil(people / 12), reason: `road passable; 1 vehicle per 12 people` });
  }
  if (site.damageSeverity >= 4) {
    out.push({ type: "equipment", needed: 1, reason: `severe structural damage (severity ${site.damageSeverity})` });
  }
  return out;
}

export function planResponse(
  ranked: RiskResult[],
  sites: Site[],
  facilities: Facility[],
  resources: Resource[],
  network: RoadNetwork,
): ResponsePlan {
  const remaining = Object.fromEntries(TYPES.map((t) => [t, 0])) as Record<ResourceType, number>;
  for (const r of resources) remaining[r.type] += Math.max(0, r.available);
  const totals = Object.fromEntries(
    TYPES.map((t) => [t, { available: remaining[t], allocated: 0, shortfall: 0 }]),
  ) as ResponsePlan["totals"];
  const siteById = new Map(sites.map((s) => [s.id, s]));
  const bases = facilities.filter((f) => f.type === "response_base");
  const plans: SitePlan[] = [];

  for (const result of ranked) {
    const site = siteById.get(result.siteId);
    if (!site) continue;
    const lines: AllocationLine[] = requirementsFor(site).map((req) => {
      const allocated = Math.min(req.needed, remaining[req.type]);
      remaining[req.type] -= allocated;
      totals[req.type].allocated += allocated;
      totals[req.type].shortfall += req.needed - allocated;
      return { ...req, allocated, shortfall: req.needed - allocated };
    });
    let base: Facility | null = null;
    for (const b of bases) if (!base || haversineM(b, site) < haversineM(base, site)) base = b;
    let route: Route | null = null;
    let routeNote = "No response base on record, so no route can be suggested.";
    if (base) {
      if (network.nodes.length === 0) routeNote = "No road data loaded; routing unavailable.";
      else {
        route = findRoute(network, base, site);
        routeNote = route
          ? `${(route.distanceM / 1000).toFixed(1)} km via ${route.edgeNames.join(" → ") || "local access"}`
          : "No open road route found; approach by boat or air.";
      }
    }
    const short = lines.filter((l) => l.shortfall > 0);
    const summary =
      lines.length === 0
        ? "No people exposed and no severe damage recorded; monitor only."
        : short.length > 0
          ? `Shortfall: ${short.map((l) => `${l.shortfall} × ${l.type.replace("_", " ")}`).join(", ")}.`
          : "All recommended resources are available.";
    plans.push({
      siteId: site.id,
      siteName: site.name,
      priority: result.priority,
      score: result.score,
      lines,
      base: base ? { id: base.id, name: base.name } : null,
      route,
      routeNote,
      summary,
    });
  }
  return { plans, remaining, totals };
}
