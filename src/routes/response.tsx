import { createFileRoute, Link } from "@tanstack/react-router";
import { Empty, Notice, PageHeader, Panel, PriorityTag, Stat, Tag, TD, TH } from "@/components/dx/ui";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/disaster/format";
import { useAssessment } from "@/lib/disaster/hooks";
import { RESOURCE_LABELS } from "@/lib/disaster/types";

export const Route = createFileRoute("/response")({
  head: () => pageHead("Emergency Response Planner", "Recommended resources and accessible routes for each priority location, with the reasoning shown."),
  component: ResponsePage,
});

function ResponsePage() {
  const { plan } = useAssessment();
  const active = plan.plans.filter((p) => p.lines.length > 0);
  const shortfalls = Object.values(plan.totals).reduce((s, t) => s + t.shortfall, 0);
  const routed = active.filter((p) => p.route).length;
  return (
    <>
      <PageHeader title="Emergency Response Planner" description="For each location, in priority order: what to send, why, and how to get there." actions={<Button asChild variant="outline"><Link to="/map">View routes on map</Link></Button>} />
      <div className="mb-5">
        <Notice tone="warning" title="Recommendations, not dispatches">
          Nothing on this page has been sent or confirmed. Resources are allocated on paper to the highest priority first so shortfalls are visible; a responsible officer decides what is actually deployed.
        </Notice>
      </div>
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat label="Locations needing response" value={active.length} sub={`of ${plan.plans.length} assessed`} tone="warning" />
        <Stat label="Reachable by open road" value={`${routed}/${active.length}`} sub="From the nearest response base" tone="info" />
        <Stat label="Resource units short" value={shortfalls} sub="Across all recommendations" tone={shortfalls ? "critical" : "success"} />
      </div>
      {plan.plans.length === 0 ? <Empty title="No locations to plan for">Add GPS-tagged evidence or load the sample scenario.</Empty> : (
        <ol className="space-y-4">
          {plan.plans.map((p, i) => (
            <li key={p.siteId}>
              <Panel title={`${i + 1} · ${p.siteName}`} aside={<span className="flex items-center gap-2"><PriorityTag priority={p.priority} /><Tag tone="warning">Recommendation</Tag></span>}>
                {p.lines.length === 0 ? <p className="text-sm text-muted-foreground">{p.summary}</p> : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[620px] border-collapse">
                        <thead><tr className="border-b"><th className={TH}>Resource</th><th className={TH}>Recommended</th><th className={TH}>Available now</th><th className={TH}>Short</th><th className={TH}>Why</th></tr></thead>
                        <tbody>
                          {p.lines.map((l) => (
                            <tr key={l.type} className="border-b last:border-0">
                              <td className={TD}>{RESOURCE_LABELS[l.type]}</td>
                              <td className={`${TD} font-mono`}>{l.needed}</td>
                              <td className={`${TD} font-mono`}>{l.allocated}</td>
                              <td className={`${TD} font-mono ${l.shortfall ? "text-critical" : "text-muted-foreground"}`}>{l.shortfall}</td>
                              <td className={`${TD} text-xs text-muted-foreground`}>{l.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                      <div><dt className="text-xs text-muted-foreground">Deploy from</dt><dd>{p.base?.name ?? "No response base on record"}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Suggested route</dt><dd className={p.route ? "" : "text-warning"}>{p.routeNote}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Status</dt><dd>{p.summary}</dd></div>
                    </dl>
                  </>
                )}
              </Panel>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
