import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { AXIS, ChartBox, TOOLTIP_STYLE } from "@/components/dx/chart";
import { Empty, Field, Notice, PageHeader, Panel, SELECT, Stat } from "@/components/dx/ui";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { CATEGORY_COLORS } from "@/lib/disaster/browser-image";
import { categoryFor, detectObjects } from "@/lib/disaster/detector";
import { pageHead } from "@/lib/disaster/format";
import { useDetectorStatus } from "@/lib/disaster/hooks";
import { useStore } from "@/lib/disaster/store";
import type { Detection } from "@/lib/disaster/types";

export const Route = createFileRoute("/uav")({
  head: () => pageHead("UAV Video Analytics", "Sample frames from drone video, run object detection on each and review counts over time."),
  component: UavPage,
});

const MAX_FRAMES = 24;

function seek(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => { video.removeEventListener("seeked", done); resolve(); };
    video.addEventListener("seeked", done);
    video.addEventListener("error", () => reject(new Error("Video error")), { once: true });
    video.currentTime = time;
  });
}

function UavPage() {
  const { state, actions } = useStore();
  const status = useDetectorStatus();
  const videos = state.evidence.filter((e) => e.kind === "uav_video" && e.url);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const item = videos.find((v) => v.id === selectedId) ?? videos[0] ?? null;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [interval, setIntervalS] = useState(2);
  const [progress, setProgress] = useState<number | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, Array<{ t: number; url: string; count: number }>>>({});

  const detections = useMemo(() => (item ? state.detections.filter((d) => d.evidenceId === item.id && d.origin === "model") : []), [state.detections, item]);
  const frames = useMemo(() => {
    const map = new Map<number, { time: string; People: number; Vehicles: number; Other: number }>();
    for (const d of detections) {
      const t = d.frameTimeS ?? 0;
      const row = map.get(t) ?? { time: `${t.toFixed(1)}s`, People: 0, Vehicles: 0, Other: 0 };
      if (d.category === "person") row.People++;
      else if (d.category === "vehicle") row.Vehicles++;
      else row.Other++;
      map.set(t, row);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
  }, [detections]);
  const peak = Math.max(0, ...frames.map((f) => f.People));

  async function run() {
    const video = videoRef.current;
    if (!video || !item) return;
    setProgress(0);
    actions.updateEvidence(item.id, { status: "processing" });
    try {
      video.pause();
      if (video.readyState < 1) await new Promise((r) => video.addEventListener("loadedmetadata", r, { once: true }));
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const times: number[] = [];
      for (let t = 0; t < duration && times.length < MAX_FRAMES; t += interval) times.push(Math.round(t * 10) / 10);
      if (times.length === 0) throw new Error("Video has no readable duration");
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 480 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const ctx = canvas.getContext("2d");
      const out: Detection[] = [];
      const shots: Array<{ t: number; url: string; count: number }> = [];
      const at = new Date().toISOString();
      for (const [i, t] of times.entries()) {
        await seek(video, t);
        const raw = await detectObjects(video, 0.35);
        raw.forEach((r, j) => out.push({ id: `${item.id}-f${i + 1}-d${j + 1}`, evidenceId: item.id, label: r.label, category: categoryFor(r.label), confidence: r.confidence, bbox: r.bbox, frameTimeS: t, detectedAt: at, origin: "model", position: null, positionNote: "" }));
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          ctx.lineWidth = 2;
          for (const r of raw) {
            ctx.strokeStyle = CATEGORY_COLORS[categoryFor(r.label)] ?? "#cbd5e1";
            ctx.strokeRect(r.bbox[0] * scale, r.bbox[1] * scale, r.bbox[2] * scale, r.bbox[3] * scale);
          }
          shots.push({ t, url: canvas.toDataURL("image/jpeg", 0.7), count: raw.length });
        }
        setProgress(Math.round(((i + 1) / times.length) * 100));
      }
      actions.setModelDetections(item.id, out);
      setThumbs((prev) => ({ ...prev, [item.id]: shots }));
      toast.success(`Analysed ${times.length} frames: ${out.length} detections`);
    } catch (err) {
      actions.updateEvidence(item.id, { status: "failed" });
      toast.error(err instanceof Error ? err.message : "Video analysis failed");
    } finally {
      setProgress(null);
    }
  }

  return (
    <>
      <PageHeader title="UAV Video Analytics" description="Frames are sampled from the video at a fixed interval and each one is run through the detection model on this device." />
      {videos.length === 0 || !item ? (
        <Empty title="No UAV video yet">
          Add an MP4, WebM or MOV file as “UAV video” in <Link to="/evidence" className="underline">Evidence Intake</Link>. No sample video is bundled, so nothing is shown here until a real video is analysed.
        </Empty>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Panel title="Video">
            <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:items-end">
              <Field label="Video evidence" htmlFor="uav-video">
                <select id="uav-video" className={SELECT} value={item.id} onChange={(e) => setSelectedId(e.target.value)}>
                  {videos.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              </Field>
              <Field label="Sample every" htmlFor="uav-interval">
                <select id="uav-interval" className={SELECT} value={interval} onChange={(e) => setIntervalS(Number(e.target.value))}>
                  {[1, 2, 5, 10].map((s) => <option key={s} value={s}>{s} second{s > 1 ? "s" : ""}</option>)}
                </select>
              </Field>
              <Button onClick={() => void run()} disabled={progress !== null || status === "unavailable"}>{progress !== null ? "Analysing…" : "Analyse video"}</Button>
            </div>
            <video ref={videoRef} key={item.id} src={item.url ?? undefined} controls muted playsInline preload="metadata" className="w-full rounded-md border bg-muted" aria-label={`UAV video ${item.name}`} />
            {progress !== null ? <Progress value={progress} className="mt-3 h-2" aria-label="Video analysis progress" /> : null}
            <p className="mt-2 text-xs text-muted-foreground">Up to {MAX_FRAMES} frames per run. Counts are per frame; objects are not tracked between frames, so the same person can appear in several frames.</p>
          </Panel>
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Frames analysed" value={frames.length} tone="info" />
              <Stat label="Peak people in a frame" value={peak} sub="Used as people exposed" tone="warning" />
            </div>
            <Panel title="Detections per frame">
              {frames.length === 0 ? <p className="text-sm text-muted-foreground">Run the analysis to see detections over time.</p> : (
                <ChartBox label="Stacked bar chart of detections per sampled frame">
                  <BarChart data={frames}>
                    <CartesianGrid stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="time" {...AXIS} />
                    <YAxis allowDecimals={false} {...AXIS} />
                    <Tooltip {...TOOLTIP_STYLE} cursor={{ fill: "var(--muted)" }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar isAnimationActive={false} dataKey="People" stackId="a" fill="var(--chart-2)" />
                    <Bar isAnimationActive={false} dataKey="Vehicles" stackId="a" fill="var(--chart-1)" />
                    <Bar isAnimationActive={false} dataKey="Other" stackId="a" fill="var(--chart-4)" />
                  </BarChart>
                </ChartBox>
              )}
            </Panel>
            <Notice title="What is not available">Object tracking and annotated video export are not supported by the configured model. Annotated key frames are shown below after a run.</Notice>
          </div>
          <Panel title="Annotated key frames" className="xl:col-span-2" aside={`${thumbs[item.id]?.length ?? 0} frames`}>
            {(thumbs[item.id]?.length ?? 0) === 0 ? <p className="text-sm text-muted-foreground">No frames yet.</p> : (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                {(thumbs[item.id] ?? []).map((f) => (
                  <li key={f.t}>
                    <img src={f.url} alt={`Frame at ${f.t} seconds with ${f.count} detected objects outlined`} className="w-full rounded-sm border" />
                    <p className="mt-1 font-mono text-xs text-muted-foreground">{f.t.toFixed(1)}s · {f.count} objects</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
