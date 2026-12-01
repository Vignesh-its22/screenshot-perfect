import { createFileRoute, Link } from "@tanstack/react-router";
import { FileUp, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { MetaFields } from "@/components/dx/meta-fields";
import { Empty, Field, Notice, PageHeader, Panel, SELECT, Tag } from "@/components/dx/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { loadImage } from "@/lib/disaster/browser-image";
import { fmtBytes, fmtTime, pageHead } from "@/lib/disaster/format";
import { EMPTY_META_FORM, metaToForm, parseMetaForm, type MetaErrors, type MetaFormValues } from "@/lib/disaster/meta-form";
import { useNewId, useStore } from "@/lib/disaster/store";
import type { DisasterType, EvidenceItem, EvidenceKind } from "@/lib/disaster/types";
import { extensionOf, KIND_RULES, parseGeoJson, parsePointsCsv, sanitizeFileName, validateFile } from "@/lib/disaster/validation";

export const Route = createFileRoute("/evidence")({
  head: () => pageHead("Evidence Intake", "Add UAV images and videos, satellite imagery and geospatial data with capture details for analysis."),
  component: EvidencePage,
});

const SOURCES = ["UAV / drone", "Satellite provider", "Ground team", "Public report", "Other"];
const DISASTERS: DisasterType[] = ["flood", "earthquake", "cyclone", "landslide", "wildfire", "other"];
const STATUS_TONE = { uploaded: "default", processing: "warning", analysed: "success", failed: "critical" } as const;

interface QueueRow {
  id: string;
  name: string;
  progress: number;
  state: string;
  error: string | null;
}

function videoSize(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => resolve({ width: v.videoWidth, height: v.videoHeight });
    v.onerror = () => reject(new Error("Video could not be decoded by this browser"));
    v.src = url;
  });
}

function EvidencePage() {
  const { state, actions } = useStore();
  const newId = useNewId();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<EvidenceKind>("uav_image");
  const [source, setSource] = useState(SOURCES[0] ?? "Other");
  const [notes, setNotes] = useState("");
  const [form, setForm] = useState<MetaFormValues>(EMPTY_META_FORM);
  const [errors, setErrors] = useState<MetaErrors>({});
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [dragging, setDragging] = useState(false);
  const [incident, setIncident] = useState(state.incident);
  const [editing, setEditing] = useState<{ id: string; form: MetaFormValues; errors: MetaErrors } | null>(null);
  const rule = KIND_RULES[kind];

  const patch = (id: string, p: Partial<QueueRow>) => setQueue((q) => q.map((r) => (r.id === id ? { ...r, ...p } : r)));

  async function ingest(files: File[]) {
    const parsed = parseMetaForm(form);
    setErrors(parsed.errors);
    if (Object.keys(parsed.errors).length > 0) {
      toast.error("Fix the capture details before adding files");
      return;
    }
    for (const file of files.slice(0, 20)) {
      const id = newId("ev");
      const name = sanitizeFileName(file.name);
      setQueue((q) => [{ id, name, progress: 15, state: "Validating", error: null }, ...q].slice(0, 12));
      const check = await validateFile(file, kind);
      if (!check.ok) {
        patch(id, { progress: 100, state: "Rejected", error: check.reason });
        continue;
      }
      patch(id, { progress: 55, state: "Reading" });
      const base: EvidenceItem = { id, name, kind, source, mime: file.type || "application/octet-stream", sizeBytes: file.size, url: null, addedAt: new Date().toISOString(), status: "uploaded", isSample: false, width: null, height: null, meta: parsed.meta, notes: notes.trim().slice(0, 500) };
      try {
        const ext = extensionOf(name);
        if (kind === "geodata") {
          const text = await file.text();
          const result = ext === "csv" ? parsePointsCsv(text) : parseGeoJson(text);
          if (!result.ok) throw new Error(result.reason);
          actions.addGeoImport({ id, name, data: result.data });
          actions.addEvidence({ ...base, status: "analysed" });
        } else if (ext === "tif" || ext === "tiff") {
          actions.addEvidence({ ...base, notes: `${base.notes} GeoTIFF stored; browsers cannot preview or analyse TIFF, convert to PNG/JPG for detection.`.trim() });
        } else {
          const url = URL.createObjectURL(file);
          try {
            const size = kind === "uav_video" ? await videoSize(url) : await loadImage(url).then((i) => ({ width: i.naturalWidth, height: i.naturalHeight }));
            actions.addEvidence({ ...base, url, ...size });
          } catch (err) {
            URL.revokeObjectURL(url);
            throw err;
          }
        }
        patch(id, { progress: 100, state: "Ready" });
      } catch (err) {
        patch(id, { progress: 100, state: "Rejected", error: err instanceof Error ? err.message : "File could not be read" });
      }
    }
  }

  const saveEdit = () => {
    if (!editing) return;
    const parsed = parseMetaForm(editing.form);
    if (Object.keys(parsed.errors).length > 0) {
      setEditing({ ...editing, errors: parsed.errors });
      return;
    }
    actions.updateEvidence(editing.id, { meta: parsed.meta });
    setEditing(null);
    toast.success("Capture details saved; positions recalculated");
  };

  return (
    <>
      <PageHeader title="Evidence Intake" description="Add imagery, video and geospatial files. Files are checked and kept in your browser for this session; nothing is sent to a server." />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="1 · Describe the evidence">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Evidence type" htmlFor="ev-kind" hint={`${rule.extensions.map((e) => `.${e}`).join(", ")} · up to ${Math.round(rule.maxBytes / 1024 / 1024)} MB`}>
              <select id="ev-kind" className={SELECT} value={kind} onChange={(e) => setKind(e.target.value as EvidenceKind)}>
                {(Object.keys(KIND_RULES) as EvidenceKind[]).map((k) => <option key={k} value={k}>{KIND_RULES[k].label}</option>)}
              </select>
            </Field>
            <Field label="Evidence source" htmlFor="ev-source">
              <select id="ev-source" className={SELECT} value={source} onChange={(e) => setSource(e.target.value)}>
                {SOURCES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
          </div>
          {kind !== "geodata" ? (
            <div className="mt-4">
              <p className="mb-2 text-xs text-muted-foreground">Capture details are optional, but objects can only be placed on the map when position, altitude, heading, tilt and field of view are all given.</p>
              <MetaFields idPrefix="new" values={form} errors={errors} onChange={setForm} />
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">GeoJSON features and CSV rows with lat/lon columns are added to the map. Point features with a <code className="font-mono">type</code> of hospital, shelter or response_base also become facilities.</p>
          )}
          <div className="mt-3">
            <Field label="Notes" htmlFor="ev-notes" hint="Optional, up to 500 characters">
              <Textarea id="ev-notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </div>

          <h3 className="label-caps mb-2 mt-5 text-sm">2 · Add files</h3>
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); void ingest(Array.from(e.dataTransfer.files)); }}
            className={`flex flex-col items-center gap-3 rounded-md border-2 border-dashed px-4 py-8 text-center transition-colors ${dragging ? "border-primary bg-primary/10" : "border-input bg-muted/40"}`}
          >
            <FileUp className="size-8 text-primary" aria-hidden="true" />
            <p className="text-sm">Drag and drop {rule.label.toLowerCase()} files here, or</p>
            <Button type="button" onClick={() => input.current?.click()}>Browse files</Button>
            <input
              ref={input}
              type="file"
              multiple
              className="sr-only"
              aria-label={`Choose ${rule.label} files`}
              accept={rule.extensions.map((e) => `.${e}`).join(",")}
              onChange={(e) => { void ingest(Array.from(e.target.files ?? [])); e.target.value = ""; }}
            />
          </div>
          {queue.length > 0 ? (
            <ul className="mt-4 space-y-2" aria-live="polite">
              {queue.map((r) => (
                <li key={r.id} className="rounded-sm border px-3 py-2">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate">{r.name}</span>
                    <Tag tone={r.error ? "critical" : r.progress === 100 ? "success" : "warning"}>{r.state}</Tag>
                  </div>
                  <Progress value={r.progress} className="mt-2 h-1.5" aria-label={`Processing ${r.name}`} />
                  {r.error ? <p className="mt-1 text-xs text-critical">{r.error}</p> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </Panel>

        <Panel title="Incident details">
          <form
            className="space-y-3"
            onSubmit={(e) => { e.preventDefault(); actions.setIncident({ ...incident, name: incident.name.trim().slice(0, 80) || "Untitled incident", isSample: false }); toast.success("Incident details saved"); }}
          >
            <Field label="Incident name" htmlFor="inc-name"><Input id="inc-name" maxLength={80} value={incident.name} onChange={(e) => setIncident({ ...incident, name: e.target.value })} /></Field>
            <Field label="Disaster type" htmlFor="inc-type">
              <select id="inc-type" className={`${SELECT} capitalize`} value={incident.disasterType} onChange={(e) => setIncident({ ...incident, disasterType: e.target.value as DisasterType })}>
                {DISASTERS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </Field>
            <Field label="Description" htmlFor="inc-desc"><Textarea id="inc-desc" rows={3} maxLength={600} value={incident.description} onChange={(e) => setIncident({ ...incident, description: e.target.value })} /></Field>
            <Button type="submit" variant="outline">Save incident</Button>
          </form>
        </Panel>
      </div>

      <Panel title="Evidence library" aside={`${state.evidence.length} files`} className="mt-5">
        {state.evidence.length === 0 ? <Empty title="No evidence yet">Add files above to begin.</Empty> : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {state.evidence.map((e) => (
              <li key={e.id} className="flex flex-col overflow-hidden rounded-md border bg-background">
                <div className="aspect-video bg-muted">
                  {e.url && e.kind === "uav_video" ? (
                    <video src={e.url} controls preload="metadata" className="size-full object-contain" aria-label={`Preview of ${e.name}`} />
                  ) : e.url ? (
                    <img src={e.url} alt={`Preview of ${e.name}`} loading="lazy" className="size-full object-cover" />
                  ) : (
                    <div className="flex size-full items-center justify-center text-xs text-muted-foreground">No preview for this file type</div>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Tag tone="info">{KIND_RULES[e.kind].label}</Tag>
                    <Tag tone={STATUS_TONE[e.status]}>{e.status}</Tag>
                    {e.isSample ? <Tag tone="warning">Sample</Tag> : null}
                  </div>
                  <p className="truncate text-sm font-medium" title={e.name}>{e.name}</p>
                  <p className="text-xs text-muted-foreground">{e.source} · {fmtBytes(e.sizeBytes)}{e.width ? ` · ${e.width}×${e.height}` : ""}</p>
                  <p className="text-xs text-muted-foreground">
                    {e.meta.lat !== null && e.meta.lon !== null ? `GPS ${e.meta.lat.toFixed(5)}, ${e.meta.lon.toFixed(5)}` : "No GPS position"} · captured {fmtTime(e.meta.capturedAt)}
                  </p>
                  {e.notes ? <p className="text-xs text-muted-foreground">{e.notes}</p> : null}
                  <div className="mt-auto flex flex-wrap gap-2 pt-2">
                    {e.kind === "uav_video" ? <Button asChild size="sm"><Link to="/uav">Analyse video</Link></Button> : null}
                    {e.url && e.kind !== "uav_video" ? <Button asChild size="sm"><Link to="/detection" search={{ evidence: e.id }}>{e.isSample ? "Analyse sample" : "Analyse"}</Link></Button> : null}
                    {e.kind !== "geodata" ? <Button size="sm" variant="outline" onClick={() => setEditing({ id: e.id, form: metaToForm(e.meta), errors: {} })}>Capture details</Button> : null}
                    <Button size="sm" variant="ghost" aria-label={`Remove ${e.name}`} onClick={() => { actions.removeEvidence(e.id); if (e.kind === "geodata") actions.removeGeoImport(e.id); }}>
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="mt-5">
        <Notice title="Upload safety checks">
          Each file is checked for an allowed extension, a size limit and a matching file signature before it is accepted. File names are cleaned before display, and geodata is parsed as data only.
        </Notice>
      </div>

      <Dialog open={editing !== null} onOpenChange={(open) => { if (!open) setEditing(null); }}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Capture details</DialogTitle>
            <DialogDescription>Saving recalculates the map position of every object detected in this file.</DialogDescription>
          </DialogHeader>
          {editing ? <MetaFields idPrefix="edit" values={editing.form} errors={editing.errors} onChange={(next) => setEditing({ ...editing, form: next })} /> : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={saveEdit}>Save details</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
