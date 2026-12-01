import { createFileRoute } from "@tanstack/react-router";
import { Field, Empty, PageHeader, Panel, PriorityTag, Tag } from "@/components/dx/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { pageHead } from "@/lib/disaster/format";
import { useAssessment } from "@/lib/disaster/hooks";
import { DEFAULT_RISK_CONFIG, FACTOR_LABELS, type RiskConfig, type RiskFactor } from "@/lib/disaster/risk";
import { useStore } from "@/lib/disaster/store";

export const Route = createFileRoute("/risk")({
  head: () => pageHead("Risk Prioritisation", "Transparent, configurable risk scores that show why each location gets its priority."),
  component: RiskPage,
});

const FACTORS = Object.keys(FACTOR_LABELS) as RiskFactor[];

function RiskPage() {
  const { state, actions } = useStore();
  const { ranked } = useAssessment();
  const cfg = state.riskConfig;
  const weightSum = FACTORS.reduce((s, f) => s + cfg.weights[f], 0);
  const set = (patch: Partial<RiskConfig>) => actions.setRiskConfig({ ...cfg, ...patch });
  const setThreshold = (key: keyof RiskConfig["thresholds"], raw: string) => {
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0 && n <= 100) set({ thresholds: { ...cfg.thresholds, [key]: n } });
  };
  const setCap = (key: "peopleCap" | "distanceCapKm" | "areaCapKm2", raw: string) => {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) set({ [key]: n });
  };

  return (
    <>
      <PageHeader title="Risk Prioritisation" description="Each location is scored 0–100 from six factors. Change the weights and the ranking updates immediately." actions={<Button variant="outline" onClick={() => actions.setRiskConfig(DEFAULT_RISK_CONFIG)}>Reset to defaults</Button>} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          <Panel title="Factor weights" aside={`Total ${weightSum}`}>
            <div className="space-y-4">
              {FACTORS.map((f) => (
                <Field key={f} label={`${FACTOR_LABELS[f]} · ${cfg.weights[f]} (${weightSum ? Math.round((cfg.weights[f] / weightSum) * 100) : 0}%)`} htmlFor={`w-${f}`}>
                  <Slider id={`w-${f}`} aria-label={`Weight for ${FACTOR_LABELS[f]}`} min={0} max={50} step={1} value={[cfg.weights[f]]} onValueChange={(v) => set({ weights: { ...cfg.weights, [f]: v[0] ?? 0 } })} className="py-2" />
                </Field>
              ))}
            </div>
          </Panel>
          <Panel title="Method">
            <p className="text-sm text-muted-foreground">Score = Σ (weight × factor value) ÷ Σ weights × 100. Each factor value runs from 0 to 1 and reaches 1 at the limits below.</p>
            <div className="mt-3 grid grid-cols-3 gap-3">
              <Field label="People limit" htmlFor="cap-people"><Input id="cap-people" type="number" min={1} value={cfg.peopleCap} onChange={(e) => setCap("peopleCap", e.target.value)} /></Field>
              <Field label="Distance (km)" htmlFor="cap-dist"><Input id="cap-dist" type="number" min={1} value={cfg.distanceCapKm} onChange={(e) => setCap("distanceCapKm", e.target.value)} /></Field>
              <Field label="Area (km²)" htmlFor="cap-area"><Input id="cap-area" type="number" min={0.1} step={0.1} value={cfg.areaCapKm2} onChange={(e) => setCap("areaCapKm2", e.target.value)} /></Field>
            </div>
            <h3 className="label-caps mb-2 mt-4 text-sm">Priority thresholds</h3>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Critical from" htmlFor="t-critical"><Input id="t-critical" type="number" min={0} max={100} value={cfg.thresholds.critical} onChange={(e) => setThreshold("critical", e.target.value)} /></Field>
              <Field label="High from" htmlFor="t-high"><Input id="t-high" type="number" min={0} max={100} value={cfg.thresholds.high} onChange={(e) => setThreshold("high", e.target.value)} /></Field>
              <Field label="Medium from" htmlFor="t-medium"><Input id="t-medium" type="number" min={0} max={100} value={cfg.thresholds.medium} onChange={(e) => setThreshold("medium", e.target.value)} /></Field>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Anything below the medium threshold is Low. Road access: open 0, restricted or unknown 0.5, blocked 1.</p>
          </Panel>
        </div>
        <Panel title="Ranked locations" aside={`${ranked.length} scored`}>
          {ranked.length === 0 ? <Empty title="No locations to score">Analyse GPS-tagged evidence or load the sample scenario.</Empty> : (
            <ol className="space-y-4">
              {ranked.map((r, i) => (
                <li key={r.siteId} className="rounded-md border bg-background p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm text-muted-foreground">#{i + 1}</span>
                    <h3 className="min-w-0 flex-1 font-medium">{r.siteName}</h3>
                    <PriorityTag priority={r.priority} />
                    <Tag>{r.score} / 100</Tag>
                  </div>
                  <p className="mt-1.5 text-sm text-muted-foreground">{r.explanation}</p>
                  <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                    {r.factors.map((f) => (
                      <li key={f.factor} className="text-xs">
                        <div className="flex justify-between gap-2"><span>{f.label}</span><span className="font-mono">+{f.points.toFixed(1)}</span></div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" role="presentation"><div className="h-full bg-primary" style={{ width: `${Math.round(f.value * 100)}%` }} /></div>
                        <p className="mt-0.5 text-muted-foreground">{f.detail}</p>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </>
  );
}
