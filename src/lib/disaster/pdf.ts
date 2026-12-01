/** PDF report builder. jsPDF is loaded on demand so it never weighs on first page load. */
import type { buildReport } from "./exports";

type Report = ReturnType<typeof buildReport>;

export async function buildReportPdf(report: Report): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 48;
  const width = doc.internal.pageSize.getWidth() - margin * 2;
  const bottom = doc.internal.pageSize.getHeight() - margin;
  let y = margin;

  const line = (text: string, size = 10, bold = false, gap = 4) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    for (const part of doc.splitTextToSize(text, width) as string[]) {
      if (y + size > bottom) {
        doc.addPage();
        y = margin;
      }
      doc.text(part, margin, y);
      y += size + gap;
    }
  };
  const heading = (text: string) => {
    y += 10;
    line(text, 13, true, 6);
  };

  line("DisasterX AI - Situation Report", 18, true, 8);
  line(`Generated ${report.generated_at}`, 9);
  line(report.disclaimer, 9);

  heading("Incident");
  line(`${report.incident.name} (${report.incident.disasterType})${report.incident.isSample ? " - SAMPLE SCENARIO" : ""}`);
  line(report.incident.description || "No description entered.");
  line(`Started: ${report.incident.startedAt}`);

  heading("Evidence");
  if (report.evidence_summary.length === 0) line("No evidence on record.");
  for (const e of report.evidence_summary) {
    line(`- ${e.name} | ${e.kind} | ${e.status}${e.is_sample ? " | SAMPLE" : ""} | GPS: ${e.has_gps ? "yes" : "no"}`);
  }

  heading("Object detection");
  const d = report.detection_summary;
  line(`Total records: ${d.total} (model: ${d.from_model}, sample: ${d.from_sample}, imported: ${d.from_import}). Georeferenced: ${d.georeferenced}.`);

  heading("Damage assessment");
  if (report.damage_assessment.length === 0) line("No assessments on record.");
  for (const a of report.damage_assessment) line(`- ${a.subject}: level ${a.severity} (${a.origin.toUpperCase()}). ${a.explanation}`);

  heading("Risk priorities");
  if (report.risk_priorities.length === 0) line("No locations scored.");
  report.risk_priorities.forEach((r, i) => line(`${i + 1}. ${r.location} - ${r.priority} (${r.score}/100). ${r.explanation}`));

  heading("Agent findings");
  if (report.agent_findings.length === 0) line("The agent pipeline has not been run.");
  for (const a of report.agent_findings) {
    line(`${a.agent} [${a.status}]`, 10, true);
    for (const f of a.findings) line(`- ${f}`);
  }

  heading("Emergency recommendations (not dispatches)");
  if (report.emergency_recommendations.length === 0) line("Run the agent pipeline to generate recommendations.");
  for (const r of report.emergency_recommendations) {
    line(`${r.location} - ${r.priority}`, 10, true);
    for (const res of r.resources) line(`- ${res.recommended} x ${res.type.replace("_", " ")} (available now: ${res.available_now}); ${res.reason}`);
    line(`Route: ${r.route.replace(/→/g, "->")}`);
  }
  return doc.output("blob");
}
