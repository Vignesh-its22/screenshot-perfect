import { describe, expect, it } from "vitest";
import { AGENTS, runPipeline, type AgentContext } from "@/lib/disaster/agents";
import { DEFAULT_RISK_CONFIG } from "@/lib/disaster/risk";
import { buildSampleScenario } from "@/lib/disaster/sample-scenario";

function context(): AgentContext {
  const s = buildSampleScenario();
  return { ...s, riskConfig: DEFAULT_RISK_CONFIG };
}

describe("agent orchestrator", () => {
  it("runs all six agents in order and produces a consolidated result", async () => {
    const result = await runPipeline(context());
    expect(result.reports.map((r) => r.id)).toEqual(["image", "damage", "geo", "risk", "response", "report"]);
    expect(result.reports.every((r) => r.status === "completed")).toBe(true);
    expect(result.ranked).toHaveLength(5);
    expect(result.ranked[0]?.siteName).toContain("Sector A");
    expect(result.summary).toContain("SAMPLE SCENARIO");
    expect(result.recommendations.length).toBeGreaterThan(0);
  });

  it("passes structured data downstream: the report reflects the risk agent's top priority", async () => {
    const result = await runPipeline(context());
    expect(result.summary).toContain(`Highest priority: ${result.ranked[0]?.siteName}`);
    expect(result.plan.plans[0]?.siteId).toBe(result.ranked[0]?.siteId);
  });

  it("isolates a failing agent, logs it and still returns priorities and a plan", async () => {
    const agents = AGENTS.map((a) => (a.id === "risk" ? { ...a, run: () => { throw new Error("boom"); } } : a));
    const result = await runPipeline(context(), { agents });
    const status = Object.fromEntries(result.reports.map((r) => [r.id, r.status]));
    expect(status["risk"]).toBe("failed");
    expect(status["response"]).toBe("degraded");
    expect(status["report"]).toBe("degraded");
    expect(result.ranked).toHaveLength(5);
    expect(result.plan.plans).toHaveLength(5);
    expect(result.log.some((l) => l.level === "error" && l.message.includes("boom"))).toBe(true);
  });

  it("marks agents degraded when there is no data instead of inventing findings", async () => {
    const empty: AgentContext = { ...context(), evidence: [], detections: [], damage: [], sites: [], facilities: [], resources: [], roads: { nodes: [], edges: [] } };
    const result = await runPipeline(empty);
    expect(result.reports.find((r) => r.id === "image")?.status).toBe("degraded");
    expect(result.ranked).toEqual([]);
    expect(result.index).toBeNull();
  });

  it("reports progress for each agent", async () => {
    const seen = new Set<string>();
    await runPipeline(context(), { onProgress: (reports) => reports.forEach((r) => r.status === "running" && seen.add(r.id)) });
    expect(seen.size).toBe(6);
  });
});
