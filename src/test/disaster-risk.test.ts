import { describe, expect, it } from "vitest";
import { planResponse, requirementsFor } from "@/lib/disaster/response";
import { DEFAULT_RISK_CONFIG, priorityFor, rankSites, scoreSite } from "@/lib/disaster/risk";
import { findRoute } from "@/lib/disaster/routing";
import { buildSampleScenario } from "@/lib/disaster/sample-scenario";
import type { Resource, Site } from "@/lib/disaster/types";

const site = (over: Partial<Site>): Site => ({ id: "s", name: "S", lat: 10, lon: 78, peopleExposed: 0, damageSeverity: 1, roadAccess: "open", areaKm2: 0, origin: "manual", evidenceId: null, ...over });
const pool = (type: Resource["type"], available: number, total = available): Resource => ({ id: type, name: type, type, total, available, baseId: null, origin: "manual" });

describe("risk scoring", () => {
  it("maps scores to Critical / High / Medium / Low at the configured thresholds", () => {
    const t = DEFAULT_RISK_CONFIG.thresholds;
    expect(priorityFor(75, t)).toBe("Critical");
    expect(priorityFor(74.9, t)).toBe("High");
    expect(priorityFor(50, t)).toBe("High");
    expect(priorityFor(25, t)).toBe("Medium");
    expect(priorityFor(24.9, t)).toBe("Low");
  });

  it("scores 100 when every factor is at its maximum and 0 when all are at their minimum", () => {
    const worst = scoreSite(site({ peopleExposed: 500, damageSeverity: 5, roadAccess: "blocked", areaKm2: 50 }), [], [], DEFAULT_RISK_CONFIG);
    expect(worst.score).toBe(100);
    const best = scoreSite(site({}), [{ id: "f", name: "F", type: "hospital", lat: 10, lon: 78, origin: "manual" }], [pool("boat", 2)], DEFAULT_RISK_CONFIG);
    expect(best.score).toBe(0);
    expect(best.priority).toBe("Low");
  });

  it("factor points add up to the score and the explanation names the top factor", () => {
    const r = scoreSite(site({ peopleExposed: 25, damageSeverity: 3 }), [], [pool("boat", 1, 2)], DEFAULT_RISK_CONFIG);
    expect(r.factors.reduce((s, f) => s + f.points, 0)).toBeCloseTo(r.score, 1);
    expect(r.explanation).toContain("people potentially affected");
  });

  it("changes ranking when weights change", () => {
    const sites = [site({ id: "people", name: "People", peopleExposed: 50 }), site({ id: "damage", name: "Damage", damageSeverity: 5 })];
    const onlyDamage = { ...DEFAULT_RISK_CONFIG, weights: { people: 0, damage: 100, distance: 0, access: 0, resources: 0, extent: 0 } };
    expect(rankSites(sites, [], [pool("boat", 1)], DEFAULT_RISK_CONFIG)[0]?.siteId).toBe("people");
    expect(rankSites(sites, [], [pool("boat", 1)], onlyDamage)[0]?.siteId).toBe("damage");
  });
});

describe("response planning", () => {
  it("derives requirements from people, damage and access", () => {
    const reqs = requirementsFor(site({ peopleExposed: 34, damageSeverity: 4, roadAccess: "blocked" }));
    const by = Object.fromEntries(reqs.map((r) => [r.type, r.needed]));
    expect(by).toEqual({ rescue_team: 4, relief_kit: 34, medical_team: 2, boat: 5, equipment: 1 });
  });

  it("allocates to the highest priority first and records shortfalls", () => {
    const sites = [site({ id: "hi", name: "Hi", peopleExposed: 40, damageSeverity: 5 }), site({ id: "lo", name: "Lo", peopleExposed: 20 })];
    const resources = [pool("rescue_team", 5), pool("relief_kit", 100), pool("medical_team", 5), pool("rescue_vehicle", 10), pool("equipment", 1)];
    const ranked = rankSites(sites, [], resources, DEFAULT_RISK_CONFIG);
    const plan = planResponse(ranked, sites, [], resources, { nodes: [], edges: [] });
    const team = (id: string) => plan.plans.find((p) => p.siteId === id)?.lines.find((l) => l.type === "rescue_team");
    expect(team("hi")).toMatchObject({ needed: 4, allocated: 4, shortfall: 0 });
    expect(team("lo")).toMatchObject({ needed: 2, allocated: 1, shortfall: 1 });
    expect(plan.totals.rescue_team.shortfall).toBe(1);
  });

  it("never routes over blocked road segments", () => {
    const { roads, facilities, sites } = buildSampleScenario();
    const base = facilities.find((f) => f.type === "response_base")!;
    const market = sites.find((s) => s.id === "site-b")!;
    const route = findRoute(roads, base, market)!;
    expect(route.edgeNames).toEqual(["Base Road", "Main Street", "Market Road"]);
    const riverside = sites.find((s) => s.id === "site-a")!;
    expect(findRoute(roads, base, riverside)).toBeNull();
  });
});
