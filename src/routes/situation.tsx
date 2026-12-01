import { createFileRoute, Link } from "@tanstack/react-router";
import { Empty, Notice, OriginTag, PageHeader, Panel, PriorityTag, SELECT, SeverityTag, Stat, Tag, TD, TH } from "@/components/dx/ui";
import { fmtTime, pageHead } from "@/lib/disaster/format";
import { useAssessment } from "@/lib/disaster/hooks";
import { useStore } from "@/lib/disaster/store";
import type { RoadAccess } from "@/lib/disaster/types";

export const Route = createFileRoute("/situation")({
  head: () => pageHead("Live Disaster Situation", "Status board of affected locations, road access and facilities for the current incident."),
  component: Situation,
});

const ACCESS: RoadAccess[] = ["open", "restricted", "blocked", "unknown"];

function Situation() {
  const { state, sites, actions } = useStore();
  const { ranked } = useAssessment();
  const bySite = new Map(ranked.map((r) => [r.siteId, r]));
  const ordered = [...sites].sort((a, b) => (bySite.get(b.id)?.score ?? 0) - (bySite.get(a.id)?.score ?? 0));
  const blocked = state.roads.edges.filter((e) => e.status === "blocked");
  return (
    <>
      <PageHeader title="Live Disaster Situation" description="The current status of every recorded location. Changing road access here immediately re-scores risk and the response plan." />
      <div className="mb-5">
        <Notice title="How live is this?">
          This board reflects evidence and field updates entered in this session. No external live feed is connected.
        </Notice>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Incident" value={<span className="font-display text-2xl uppercase">{state.incident.disasterType}</span>} sub={state.incident.name} tone="info" />
        <Stat label="Started" value={<span className="text-lg">{fmtTime(state.incident.startedAt || null)}</span>} sub={state.incident.isSample ? "Sample incident" : "As entered"} />
        <Stat label="People exposed" value={sites.reduce((s, x) => s + x.peopleExposed, 0)} sub={`across ${sites.length} locations`} tone="warning" />
        <Stat label="Blocked road segments" value={blocked.length} sub={`of ${state.roads.edges.length} on record`} tone={blocked.length ? "critical" : "success"} />
      </div>

      <Panel title="Affected locations" aside="Highest risk first" className="mt-5">
        {ordered.length === 0 ? (
          <Empty title="No locations yet">Analyse GPS-tagged evidence or load the sample scenario in <Link to="/settings" className="underline">Settings</Link>.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse">
              <thead><tr className="border-b"><th className={TH}>Location</th><th className={TH}>Priority</th><th className={TH}>People</th><th className={TH}>Damage</th><th className={TH}>Road access</th><th className={TH}>Nearest facility</th></tr></thead>
              <tbody>
                {ordered.map((s) => {
                  const r = bySite.get(s.id);
                  return (
                    <tr key={s.id} className="border-b last:border-0">
                      <td className={TD}><span className="font-medium">{s.name}</span><span className="ml-2"><OriginTag origin={s.origin} /></span></td>
                      <td className={TD}>{r ? <span className="inline-flex items-center gap-2"><PriorityTag priority={r.priority} /><span className="font-mono text-xs">{r.score}</span></span> : "—"}</td>
                      <td className={`${TD} font-mono`}>{s.peopleExposed}</td>
                      <td className={TD}><SeverityTag severity={s.damageSeverity} /></td>
                      <td className={TD}>
                        <label className="sr-only" htmlFor={`access-${s.id}`}>Road access for {s.name}</label>
                        <select id={`access-${s.id}`} className={`${SELECT} w-36 capitalize`} value={s.roadAccess} onChange={(e) => actions.setSiteAccess(s.id, e.target.value as RoadAccess)}>
                          {ACCESS.map((a) => <option key={a} value={a}>{a}</option>)}
                        </select>
                      </td>
                      <td className={TD}>{r?.nearestFacility ? `${r.nearestFacility.name} · ${r.nearestFacility.distanceKm.toFixed(1)} km` : "None on record"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Road network status">
          {state.roads.edges.length === 0 ? <p className="text-sm text-muted-foreground">No road data loaded, so routes cannot be suggested.</p> : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {state.roads.edges.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2 rounded-sm border px-2 py-1.5 text-sm">
                  <span className="truncate">{e.name}</span>
                  <Tag tone={e.status === "blocked" ? "critical" : "success"}>{e.status}</Tag>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Emergency facilities">
          {state.facilities.length === 0 ? <p className="text-sm text-muted-foreground">No facilities on record. Import a GeoJSON file with hospitals or shelters in Evidence Intake.</p> : (
            <ul className="space-y-2">
              {state.facilities.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate">{f.name}</span>
                  <span className="flex shrink-0 items-center gap-2"><Tag tone="info">{f.type.replace("_", " ")}</Tag><OriginTag origin={f.origin} /></span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
