/** Agent orchestrator. Six specialised agents run in sequence over a shared blackboard:
 *  each reads the structured output of the agents before it and writes its own. The logic is
 *  deterministic (no LLM required), so results are reproducible and testable. */
import { haversineM } from "./geo";
import { planResponse, type ResponsePlan } from "./response";
import { rankSites, severityIndex, type RiskConfig, type RiskResult } from "./risk";
import { findRoute } from "./routing";
import {
  SEVERITY_LABELS,
  type DamageAssessment,
  type Detection,
  type EvidenceItem,
  type Facility,
  type Incident,
  type ObjectCategory,
  type Resource,
  type RoadNetwork,
  type Severity,
  type Site,
} from "./types";

export interface AgentContext {
  incident: Incident;
  evidence: EvidenceItem[];
  detections: Detection[];
  damage: DamageAssessment[];
  sites: Site[];
  facilities: Facility[];
  resources: Resource[];
  roads: RoadNetwork;
  riskConfig: RiskConfig;
}

export type AgentId = "image" | "damage" | "geo" | "risk" | "response" | "report";
export type AgentStatus = "idle" | "running" | "completed" | "degraded" | "failed";

export interface GeoFinding {
  siteId: string;
  nearestHospital: { name: string; km: number } | null;
  nearestShelter: { name: string; km: number } | null;
  roadRouteKm: number | null;
}

/** Shared structured data passed between agents. */
export interface Blackboard {
  imagery?: {
    counts: Record<ObjectCategory, number>;
    byOrigin: Record<Detection["origin"], number>;
    pendingEvidence: string[];
    georeferenced: number;
  };
  damage?: { worst: Severity | null; distribution: Record<Severity, number>; unassessedSites: string[] };
  geo?: { findings: GeoFinding[]; blockedSegments: number };
  risk?: { ranked: RiskResult[]; index: number | null };
  response?: ResponsePlan;
  report?: { summary: string; recommendations: string[] };
}

export interface AgentOutcome {
  inputSummary: string;
  outputSummary: string;
  findings: string[];
  /** Set when the agent finished with reduced input and used a fallback. */
  degradedReason?: string;
}

export interface AgentDefinition {
  id: AgentId;
  name: string;
  purpose: string;
  run: (ctx: AgentContext, board: Blackboard) => AgentOutcome;
}

export interface AgentReport {
  id: AgentId;
  name: string;
  purpose: string;
  status: AgentStatus;
  inputSummary: string;
  outputSummary: string;
  findings: string[];
  durationMs: number | null;
  error: string | null;
}

export interface LogEntry {
  at: string;
  agent: string;
  level: "info" | "warn" | "error";
  message: string;
}

export interface PipelineResult {
  startedAt: string;
  finishedAt: string;
  reports: AgentReport[];
  log: LogEntry[];
  ranked: RiskResult[];
  index: number | null;
  plan: ResponsePlan;
  summary: string;
  recommendations: string[];
}

const plural = (n: number, word: string) => `${n} ${n === 1 ? word : word.endsWith("y") ? `${word.slice(0, -1)}ies` : `${word}s`}`;

const imageAgent: AgentDefinition = {
  id: "image",
  name: "Image Intelligence Agent",
  purpose: "Reviews satellite and UAV evidence and consolidates what was detected in it.",
  run(ctx, board) {
    const counts: Record<ObjectCategory, number> = { person: 0, vehicle: 0, building: 0, infrastructure: 0, other: 0 };
    const byOrigin: Record<Detection["origin"], number> = { model: 0, sample: 0, import: 0 };
    for (const d of ctx.detections) {
      counts[d.category]++;
      byOrigin[d.origin]++;
    }
    const visual = ctx.evidence.filter((e) => e.kind !== "geodata");
    const pending = visual.filter((e) => e.status !== "analysed").map((e) => e.name);
    const georeferenced = ctx.detections.filter((d) => d.position).length;
    board.imagery = { counts, byOrigin, pendingEvidence: pending, georeferenced };
    const findings = [
      `${plural(counts.person, "person")}, ${plural(counts.vehicle, "vehicle")}, ${plural(counts.building, "building")} and ${plural(counts.infrastructure, "infrastructure item")} on record.`,
      `Origin of records: ${byOrigin.model} from the detection model, ${byOrigin.sample} sample, ${byOrigin.import} imported.`,
      `${georeferenced} of ${ctx.detections.length} detections have a geographic position.`,
    ];
    if (pending.length > 0) findings.push(`${plural(pending.length, "evidence file")} not yet analysed: ${pending.slice(0, 4).join(", ")}.`);
    const outcome: AgentOutcome = {
      inputSummary: `${plural(visual.length, "image/video file")}, ${plural(ctx.detections.length, "detection record")}`,
      outputSummary: `Object counts by class and origin; ${pending.length} pending`,
      findings,
    };
    if (ctx.detections.length === 0) outcome.degradedReason = "No detections available yet";
    return outcome;
  },
};

const damageAgent: AgentDefinition = {
  id: "damage",
  name: "Damage Assessment Agent",
  purpose: "Evaluates damage severity for each location from assessments and analyst labels.",
  run(ctx, board) {
    const distribution: Record<Severity, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let worst: Severity | null = null;
    for (const s of ctx.sites) {
      distribution[s.damageSeverity]++;
      if (worst === null || s.damageSeverity > worst) worst = s.damageSeverity;
    }
    const assessedEvidence = new Set(ctx.damage.map((d) => d.evidenceId));
    const unassessed = ctx.sites.filter((s) => s.origin === "evidence" && !assessedEvidence.has(s.evidenceId)).map((s) => s.name);
    board.damage = { worst, distribution, unassessedSites: unassessed };
    const severe = ctx.sites.filter((s) => s.damageSeverity >= 4);
    const findings = [
      worst === null ? "No locations to assess." : `Worst recorded damage: ${SEVERITY_LABELS[worst]} (level ${worst}).`,
      `${plural(severe.length, "location")} at severe or destroyed level${severe.length ? `: ${severe.map((s) => s.name).join(", ")}` : ""}.`,
      `${ctx.damage.filter((d) => d.origin === "heuristic").length} heuristic, ${ctx.damage.filter((d) => d.origin === "manual").length} analyst and ${ctx.damage.filter((d) => d.origin === "sample").length} sample assessments on record. No trained damage model is configured.`,
    ];
    if (unassessed.length) findings.push(`Not yet assessed (treated as no visible damage): ${unassessed.join(", ")}.`);
    const outcome: AgentOutcome = {
      inputSummary: `${plural(ctx.sites.length, "location")}, ${plural(ctx.damage.length, "damage assessment")}`,
      outputSummary: `Severity distribution; worst level ${worst ?? "n/a"}`,
      findings,
    };
    if (ctx.sites.length === 0) outcome.degradedReason = "No locations to assess";
    return outcome;
  },
};

const geoAgent: AgentDefinition = {
  id: "geo",
  name: "Geospatial Intelligence Agent",
  purpose: "Measures distances to hospitals and shelters and checks road access for each location.",
  run(ctx, board) {
    const nearest = (site: Site, type: Facility["type"]) => {
      let best: { name: string; km: number } | null = null;
      for (const f of ctx.facilities) {
        if (f.type !== type) continue;
        const km = haversineM(site, f) / 1000;
        if (!best || km < best.km) best = { name: f.name, km };
      }
      return best;
    };
    const base = ctx.facilities.find((f) => f.type === "response_base") ?? null;
    const findings: GeoFinding[] = ctx.sites.map((site) => {
      const route = base && ctx.roads.nodes.length > 0 ? findRoute(ctx.roads, base, site) : null;
      return {
        siteId: site.id,
        nearestHospital: nearest(site, "hospital"),
        nearestShelter: nearest(site, "shelter"),
        roadRouteKm: route ? route.distanceM / 1000 : null,
      };
    });
    const blocked = ctx.roads.edges.filter((e) => e.status === "blocked").length;
    board.geo = { findings, blockedSegments: blocked };
    const cutOff = ctx.sites.filter((s) => s.roadAccess === "blocked");
    const farthest = findings
      .flatMap((f) => (f.nearestHospital ? [{ id: f.siteId, km: f.nearestHospital.km }] : []))
      .sort((a, b) => b.km - a.km)[0];
    const text = [
      `${plural(ctx.facilities.length, "facility")} and ${plural(ctx.roads.edges.length, "road segment")} on record; ${blocked} blocked.`,
      `${plural(cutOff.length, "location")} cut off by road${cutOff.length ? `: ${cutOff.map((s) => s.name).join(", ")}` : ""}.`,
    ];
    if (farthest) {
      const site = ctx.sites.find((s) => s.id === farthest.id);
      text.push(`Farthest from a hospital: ${site?.name ?? farthest.id} at ${farthest.km.toFixed(1)} km (straight line).`);
    }
    const outcome: AgentOutcome = {
      inputSummary: `${plural(ctx.sites.length, "location")}, ${plural(ctx.facilities.length, "facility")}, ${plural(ctx.roads.edges.length, "road segment")}`,
      outputSummary: `Nearest hospital/shelter and road route per location`,
      findings: text,
    };
    if (ctx.facilities.length === 0) outcome.degradedReason = "No facilities loaded; distances unavailable";
    else if (ctx.roads.nodes.length === 0) outcome.degradedReason = "No road data loaded; routes unavailable";
    return outcome;
  },
};

const riskAgent: AgentDefinition = {
  id: "risk",
  name: "Risk Prioritisation Agent",
  purpose: "Scores every location with the configured weights and explains each priority.",
  run(ctx, board) {
    const ranked = rankSites(ctx.sites, ctx.facilities, ctx.resources, ctx.riskConfig);
    const index = severityIndex(ranked, ctx.sites);
    board.risk = { ranked, index };
    const count = (p: RiskResult["priority"]) => ranked.filter((r) => r.priority === p).length;
    const findings = [
      `Priorities: ${count("Critical")} critical, ${count("High")} high, ${count("Medium")} medium, ${count("Low")} low.`,
      ...ranked.slice(0, 3).map((r, i) => `#${i + 1} ${r.siteName}: ${r.explanation}`),
    ];
    const outcome: AgentOutcome = {
      inputSummary: `${plural(ctx.sites.length, "location")} with outputs of the damage and geospatial agents`,
      outputSummary: `Ranked list; severity index ${index ?? "n/a"}`,
      findings,
    };
    if (!board.geo) outcome.degradedReason = "Geospatial agent output missing; distances recomputed directly";
    else if (ranked.length === 0) outcome.degradedReason = "No locations to score";
    return outcome;
  },
};

const responseAgent: AgentDefinition = {
  id: "response",
  name: "Emergency Response Agent",
  purpose: "Recommends resources and accessible routes for each location, highest priority first.",
  run(ctx, board) {
    let degraded: string | undefined;
    let ranked = board.risk?.ranked;
    if (!ranked) {
      ranked = rankSites(ctx.sites, ctx.facilities, ctx.resources, ctx.riskConfig);
      degraded = "Risk agent output missing; priorities recomputed with default ordering";
    }
    const plan = planResponse(ranked, ctx.sites, ctx.facilities, ctx.resources, ctx.roads);
    board.response = plan;
    const shortfalls = Object.entries(plan.totals).filter(([, t]) => t.shortfall > 0);
    const findings = [
      `${plural(plan.plans.filter((p) => p.lines.length > 0).length, "location")} need a response; all outputs are recommendations, not dispatches.`,
      shortfalls.length
        ? `Shortfalls: ${shortfalls.map(([type, t]) => `${t.shortfall} × ${type.replace("_", " ")}`).join(", ")}.`
        : "Available resources cover every recommendation.",
      ...plan.plans.slice(0, 2).map((p) => `${p.siteName}: ${p.routeNote}`),
    ];
    const outcome: AgentOutcome = {
      inputSummary: `${plural(ranked.length, "ranked location")}, ${plural(ctx.resources.length, "resource pool")}`,
      outputSummary: `${plural(plan.plans.length, "site plan")} with routes and shortfalls`,
      findings,
    };
    if (degraded) outcome.degradedReason = degraded;
    else if (ctx.resources.length === 0) outcome.degradedReason = "No resources on record";
    return outcome;
  },
};

const reportAgent: AgentDefinition = {
  id: "report",
  name: "Report Generation Agent",
  purpose: "Consolidates all agent outputs into a situation summary and recommendations.",
  run(ctx, board) {
    const missing = (["imagery", "damage", "geo", "risk", "response"] as const).filter((k) => !board[k]);
    const people = ctx.sites.reduce((s, x) => s + x.peopleExposed, 0);
    const top = board.risk?.ranked[0];
    const parts = [
      `${ctx.incident.name} (${ctx.incident.disasterType})${ctx.incident.isSample ? " — SAMPLE SCENARIO" : ""}.`,
      `${plural(ctx.sites.length, "location")} assessed with about ${people} people potentially exposed.`,
    ];
    if (board.imagery) parts.push(`${board.imagery.byOrigin.model} detections came from the model and ${board.imagery.byOrigin.sample} are sample records.`);
    if (board.damage?.worst) parts.push(`Worst damage level: ${SEVERITY_LABELS[board.damage.worst]}.`);
    if (board.risk?.index !== null && board.risk?.index !== undefined) parts.push(`Disaster severity index ${board.risk.index}/100.`);
    if (top) parts.push(`Highest priority: ${top.siteName} (${top.priority}).`);
    const recommendations = (board.response?.plans ?? [])
      .filter((p) => p.lines.length > 0)
      .slice(0, 5)
      .map((p) => `${p.priority} — ${p.siteName}: recommend ${p.lines.map((l) => `${l.needed} × ${l.type.replace("_", " ")}`).join(", ")}. ${p.summary}`);
    board.report = { summary: parts.join(" "), recommendations };
    const outcome: AgentOutcome = {
      inputSummary: `Outputs of ${5 - missing.length} of 5 upstream agents`,
      outputSummary: `Summary and ${plural(recommendations.length, "recommendation")}`,
      findings: [parts.join(" "), ...recommendations],
    };
    if (missing.length) outcome.degradedReason = `Missing upstream output: ${missing.join(", ")}`;
    return outcome;
  },
};

export const AGENTS: AgentDefinition[] = [imageAgent, damageAgent, geoAgent, riskAgent, responseAgent, reportAgent];

export function idleReports(agents: AgentDefinition[] = AGENTS): AgentReport[] {
  return agents.map((a) => ({
    id: a.id,
    name: a.name,
    purpose: a.purpose,
    status: "idle",
    inputSummary: "",
    outputSummary: "",
    findings: [],
    durationMs: null,
    error: null,
  }));
}

export interface PipelineOptions {
  agents?: AgentDefinition[];
  onProgress?: (reports: AgentReport[], log: LogEntry[]) => void;
  /** Pause between agents so a UI can render progress; 0 in tests. */
  stepDelayMs?: number;
  now?: () => Date;
  clock?: () => number;
}

/** Runs all agents in order. A failing agent is logged and isolated: downstream agents fall
 *  back to recomputing what they need, and the pipeline always returns a consolidated result. */
export async function runPipeline(ctx: AgentContext, options: PipelineOptions = {}): Promise<PipelineResult> {
  const agents = options.agents ?? AGENTS;
  const now = options.now ?? (() => new Date());
  const clock = options.clock ?? (() => performance.now());
  const board: Blackboard = {};
  const reports = idleReports(agents);
  const log: LogEntry[] = [];
  const startedAt = now().toISOString();
  const emit = () => options.onProgress?.(reports.map((r) => ({ ...r })), [...log]);
  const write = (agent: string, level: LogEntry["level"], message: string) => log.push({ at: now().toISOString(), agent, level, message });

  write("Orchestrator", "info", `Pipeline started with ${agents.length} agents`);
  for (const [i, agent] of agents.entries()) {
    const report = reports[i];
    if (!report) continue;
    report.status = "running";
    write(agent.name, "info", "Started");
    emit();
    if (options.stepDelayMs) await new Promise((resolve) => setTimeout(resolve, options.stepDelayMs));
    const t0 = clock();
    try {
      const outcome = agent.run(ctx, board);
      report.inputSummary = outcome.inputSummary;
      report.outputSummary = outcome.outputSummary;
      report.findings = outcome.findings;
      report.status = outcome.degradedReason ? "degraded" : "completed";
      if (outcome.degradedReason) write(agent.name, "warn", outcome.degradedReason);
      write(agent.name, "info", `Finished: ${outcome.outputSummary}`);
    } catch (err) {
      report.status = "failed";
      report.error = err instanceof Error ? err.message : "Unknown error";
      write(agent.name, "error", `Failed: ${report.error}. Downstream agents will use fallbacks.`);
    }
    report.durationMs = Math.round((clock() - t0) * 100) / 100;
    emit();
  }

  // Consolidation never depends on any single agent having succeeded.
  const ranked = board.risk?.ranked ?? rankSites(ctx.sites, ctx.facilities, ctx.resources, ctx.riskConfig);
  const plan = board.response ?? planResponse(ranked, ctx.sites, ctx.facilities, ctx.resources, ctx.roads);
  const failed = reports.filter((r) => r.status === "failed").length;
  write("Orchestrator", failed ? "warn" : "info", `Pipeline finished: ${reports.length - failed} of ${reports.length} agents succeeded`);
  emit();
  return {
    startedAt,
    finishedAt: now().toISOString(),
    reports,
    log,
    ranked,
    index: board.risk?.index ?? severityIndex(ranked, ctx.sites),
    plan,
    summary: board.report?.summary ?? "Report agent did not complete; see agent findings.",
    recommendations: board.report?.recommendations ?? [],
  };
}
