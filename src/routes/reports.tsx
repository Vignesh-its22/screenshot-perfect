import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Notice, PageHeader, Panel, Stat, Tag } from "@/components/dx/ui";
import { Button } from "@/components/ui/button";
import { buildReport, detectionsCsv, detectionsGeoJson, downloadBlob, downloadText, riskCsv } from "@/lib/disaster/exports";
import { pageHead } from "@/lib/disaster/format";
import { useAssessment } from "@/lib/disaster/hooks";
import { useStore } from "@/lib/disaster/store";

export const Route = createFileRoute("/reports")({
  head: () => pageHead("Reports and Exports", "Download detections, coordinates, risk priorities and the full situation report as CSV, GeoJSON, JSON or PDF."),
  component: ReportsPage,
});

function ReportsPage() {
  const { state, sites, actions } = useStore();
  const { ranked } = useAssessment();
  const [busy, setBusy] = useState(false);
  const located = state.detections.filter((d) => d.position).length;
  const report = () => buildReport({ incident: state.incident, evidence: state.evidence, detections: state.detections, damage: state.damage, sites, ranked, pipeline: state.pipeline, generatedAt: new Date().toISOString() });
  const done = (what: string) => { actions.log("export", `${what} exported`); toast.success(`${what} downloaded`); };

  const exports = [
    { title: "Detection records", format: "CSV", text: `${state.detections.length} records with class, confidence, box, origin and position.`, run: () => { downloadText(detectionsCsv(state.detections, state.evidence), "disasterx-detections.csv", "text/csv"); done("Detections CSV"); } },
    { title: "Georeferenced detections", format: "GeoJSON", text: `${located} positioned detections. Records without a position are left out, never given guessed coordinates.`, run: () => { downloadText(JSON.stringify(detectionsGeoJson(state.detections), null, 2), "disasterx-detections.geojson", "application/geo+json"); done("Detections GeoJSON"); } },
    { title: "Risk priorities", format: "CSV", text: `${ranked.length} ranked locations with scores and explanations.`, run: () => { downloadText(riskCsv(ranked), "disasterx-risk-priorities.csv", "text/csv"); done("Risk CSV"); } },
    { title: "Full situation report", format: "JSON", text: "Incident, evidence, detections, damage, coordinates, priorities, agent findings and recommendations.", run: () => { downloadText(JSON.stringify(report(), null, 2), "disasterx-report.json", "application/json"); done("Report JSON"); } },
    {
      title: "Situation report",
      format: "PDF",
      text: "Printable summary of the same report for briefings.",
      run: async () => {
        setBusy(true);
        try {
          const { buildReportPdf } = await import("@/lib/disaster/pdf");
          downloadBlob(await buildReportPdf(report()), "disasterx-report.pdf");
          done("Report PDF");
        } catch {
          toast.error("The PDF could not be created");
        } finally {
          setBusy(false);
        }
      },
    },
  ];

  return (
    <>
      <PageHeader title="Reports and Exports" description="Every export states where each record came from, so sample and heuristic data can never be mistaken for model output." />
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Evidence files" value={state.evidence.length} />
        <Stat label="Detections" value={state.detections.length} sub={`${state.detections.filter((d) => d.origin === "model").length} from the model`} tone="info" />
        <Stat label="With coordinates" value={located} tone="success" />
        <Stat label="Agent pipeline" value={state.pipeline ? "Run" : "Not run"} sub={state.pipeline ? "Findings included" : "Findings will be empty"} tone={state.pipeline ? "success" : "warning"} />
      </div>
      {!state.pipeline ? (
        <div className="mb-5">
          <Notice tone="warning" title="Agent findings are not in the report yet">Run the pipeline in the <Link to="/agents" className="underline">Agentic AI Control Centre</Link> to include agent findings and recommendations.</Notice>
        </div>
      ) : null}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {exports.map((e) => (
          <li key={e.title + e.format}>
            <Panel className="h-full">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-medium">{e.title}</h2>
                <Tag tone="info">{e.format}</Tag>
              </div>
              <p className="mt-1.5 min-h-12 text-sm text-muted-foreground">{e.text}</p>
              <Button className="mt-3" variant="outline" disabled={busy && e.format === "PDF"} onClick={() => void e.run()}>Download {e.format}</Button>
            </Panel>
          </li>
        ))}
        <li>
          <Panel className="h-full">
            <div className="flex items-center justify-between gap-2"><h2 className="font-medium">Annotated images</h2><Tag tone="info">PNG</Tag></div>
            <p className="mt-1.5 min-h-12 text-sm text-muted-foreground">Available per image once the model has run on it. Annotated video export is not available.</p>
            <Button asChild className="mt-3" variant="outline"><Link to="/detection">Open object detection</Link></Button>
          </Panel>
        </li>
      </ul>
    </>
  );
}
