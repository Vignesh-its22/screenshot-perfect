import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { Empty, Notice, PageHeader, Panel, PriorityTag, StatusDot, Tag } from "@/components/dx/ui";
import { Button } from "@/components/ui/button";
import { idleReports, runPipeline, type AgentReport, type AgentStatus, type LogEntry } from "@/lib/disaster/agents";
import { fmtClock, pageHead } from "@/lib/disaster/format";
import { useStore } from "@/lib/disaster/store";

export const Route = createFileRoute("/agents")({
  head: () => pageHead("Agentic AI Control Centre", "Six coordinated agents turn evidence into priorities, a response plan and a report."),
  component: AgentsPage,
});

const STATUS: Record<AgentStatus, { tone: "default" | "warning" | "success" | "critical" | "info"; label: string }> = {
  idle: { tone: "default", label: "Idle" },
  running: { tone: "info", label: "Running" },
  completed: { tone: "success", label: "Completed" },
  degraded: { tone: "warning", label: "Completed with fallback" },
  failed: { tone: "critical", label: "Failed" },
};

function AgentsPage() {
  const { state, sites, actions } = useStore();
  const [live, setLive] = useState<{ reports: AgentReport[]; log: LogEntry[] } | null>(null);
  const [running, setRunning] = useState(false);
  const reports = live?.reports ?? state.pipeline?.reports ?? idleReports();
  const log = live?.log ?? state.pipeline?.log ?? [];
  const result = running ? null : state.pipeline;

  async function run() {
    setRunning(true);
    try {
      const outcome = await runPipeline(
        { incident: state.incident, evidence: state.evidence, detections: state.detections, damage: state.damage, sites, facilities: state.facilities, resources: state.resources, roads: state.roads, riskConfig: state.riskConfig },
        { stepDelayMs: 350, onProgress: (r, l) => setLive({ reports: r, log: l }) },
      );
      actions.setPipeline(outcome);
    } finally {
      setLive(null);
      setRunning(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Agentic AI Control Centre"
        description="An orchestrator runs six specialised agents in sequence. Each agent reads the structured output of the ones before it, so the report is built from the same data as the priorities."
        actions={<Button onClick={() => void run()} disabled={running}>{running ? "Pipeline running…" : state.pipeline ? "Run pipeline again" : "Run agent pipeline"}</Button>}
      />
      <div className="mb-5">
        <Notice title="How the agents reason">
          Agents use deterministic rules over the session data, so every run is reproducible and explainable. No language model is connected; if one agent fails, the orchestrator logs it and the following agents fall back to recomputing what they need.
        </Notice>
      </div>

      <ol className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Agent pipeline">
        {reports.map((a, i) => {
          const s = STATUS[a.status];
          return (
            <li key={a.id} className="relative flex flex-col rounded-md border bg-card p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="label-caps text-xs text-muted-foreground">Agent {i + 1} of {reports.length}</p>
                  <h2 className="font-display text-xl font-semibold uppercase tracking-wide">{a.name}</h2>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 text-xs">
                  <StatusDot tone={s.tone} pulse={a.status === "running"} />
                  {s.label}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{a.purpose}</p>
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2"><dt className="text-xs text-muted-foreground">Input</dt><dd>{a.inputSummary || "—"}</dd></div>
                <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2"><dt className="text-xs text-muted-foreground">Output</dt><dd>{a.outputSummary || "—"}</dd></div>
                <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2"><dt className="text-xs text-muted-foreground">Time</dt><dd className="font-mono text-xs">{a.durationMs === null ? "—" : `${a.durationMs} ms`}</dd></div>
              </dl>
              {a.error ? <p className="mt-2 text-xs text-critical">Error: {a.error}</p> : null}
              {a.findings.length > 0 ? (
                <ul className="mt-3 list-disc space-y-1 border-t pt-3 pl-4 text-xs text-foreground/90">
                  {a.findings.map((f) => <li key={f}>{f}</li>)}
                </ul>
              ) : <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">Findings appear after the pipeline has run.</p>}
              {i < reports.length - 1 ? <ArrowRight aria-hidden="true" className="absolute -right-3.5 top-1/2 z-10 hidden size-6 -translate-y-1/2 rounded-full border bg-background p-1 text-primary xl:block" /> : null}
            </li>
          );
        })}
      </ol>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Consolidated response" aside={result ? `Finished ${fmtClock(result.finishedAt)}` : undefined}>
          {!result ? <Empty title={running ? "Agents are working…" : "The pipeline has not been run yet"}>{running ? null : "Run it to produce a situation summary and recommendations."}</Empty> : (
            <>
              <p className="text-sm">{result.summary}</p>
              <h3 className="label-caps mb-2 mt-4 text-sm">Top priorities</h3>
              <ul className="space-y-1.5">
                {result.ranked.slice(0, 5).map((r) => <li key={r.siteId} className="flex flex-wrap items-center gap-2 text-sm"><PriorityTag priority={r.priority} /><span className="font-medium">{r.siteName}</span><span className="font-mono text-xs text-muted-foreground">{r.score}/100</span></li>)}
              </ul>
              <h3 className="label-caps mb-2 mt-4 flex items-center gap-2 text-sm">Recommendations <Tag tone="warning">Not dispatched</Tag></h3>
              {result.recommendations.length === 0 ? <p className="text-sm text-muted-foreground">No response is needed for the recorded locations.</p> : (
                <ul className="list-disc space-y-1.5 pl-4 text-sm">{result.recommendations.map((r) => <li key={r}>{r}</li>)}</ul>
              )}
            </>
          )}
        </Panel>
        <Panel title="Orchestrator execution log" aside={`${log.length} entries`}>
          {log.length === 0 ? <p className="text-sm text-muted-foreground">No runs yet.</p> : (
            <ol className="max-h-96 space-y-1 overflow-y-auto font-mono text-xs" aria-live="polite">
              {log.map((l, i) => (
                <li key={i} className={l.level === "error" ? "text-critical" : l.level === "warn" ? "text-warning" : "text-foreground/90"}>
                  <span className="text-muted-foreground">{l.at.slice(11, 23)}</span> [{l.agent}] {l.message}
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </>
  );
}
