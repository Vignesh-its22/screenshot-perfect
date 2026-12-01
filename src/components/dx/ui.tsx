import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Priority } from "@/lib/disaster/risk";
import { SEVERITY_LABELS, type Severity } from "@/lib/disaster/types";

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-3xl font-semibold uppercase tracking-wide text-foreground">{title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p>
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function Panel({ title, aside, children, className }: { title?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-md border bg-card text-card-foreground shadow-sm", className)}>
      {title ? (
        <div className="flex items-center justify-between gap-3 border-b px-4 py-2.5">
          <h2 className="label-caps min-w-0 truncate text-sm text-foreground">{title}</h2>
          {aside ? <div className="shrink-0 text-xs text-muted-foreground">{aside}</div> : null}
        </div>
      ) : null}
      <div className="p-4">{children}</div>
    </section>
  );
}

type Tone = "default" | "info" | "warning" | "critical" | "success";
const TONE: Record<Tone, string> = {
  default: "border-border bg-muted text-foreground",
  info: "border-info/40 bg-info/10 text-info",
  warning: "border-warning/50 bg-warning/10 text-warning",
  critical: "border-critical/50 bg-critical/10 text-critical",
  success: "border-success/40 bg-success/10 text-success",
};

export function Tag({ tone = "default", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-sm border px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wide", TONE[tone], className)}>
      {children}
    </span>
  );
}

const ORIGIN: Record<string, { tone: Tone; label: string; title: string }> = {
  model: { tone: "success", label: "Model", title: "Produced by the detection model in this session" },
  sample: { tone: "warning", label: "Sample", title: "Sample data for demonstration; not AI output" },
  heuristic: { tone: "info", label: "Heuristic", title: "Rule-based image analysis; not a trained model" },
  manual: { tone: "default", label: "Analyst", title: "Entered by an analyst" },
  import: { tone: "default", label: "Imported", title: "Imported from a file" },
  evidence: { tone: "success", label: "Evidence", title: "Derived from analysed evidence" },
};

export function OriginTag({ origin }: { origin: string }) {
  const o = ORIGIN[origin] ?? { tone: "default" as Tone, label: origin, title: origin };
  return (
    <span title={o.title}>
      <Tag tone={o.tone}>{o.label}</Tag>
    </span>
  );
}

const PRIORITY_TONE: Record<Priority, Tone> = { Critical: "critical", High: "warning", Medium: "info", Low: "default" };
export function PriorityTag({ priority }: { priority: Priority }) {
  return <Tag tone={PRIORITY_TONE[priority]}>{priority}</Tag>;
}

export function SeverityTag({ severity }: { severity: Severity }) {
  const tone: Tone = severity >= 4 ? "critical" : severity === 3 ? "warning" : severity === 2 ? "info" : "default";
  return <Tag tone={tone}>{`L${severity} · ${SEVERITY_LABELS[severity]}`}</Tag>;
}

export function Stat({ label, value, sub, tone = "default" }: { label: string; value: ReactNode; sub?: ReactNode; tone?: Tone }) {
  const bar = { default: "bg-border", info: "bg-info", warning: "bg-warning", critical: "bg-critical", success: "bg-success" }[tone];
  return (
    <div className="relative overflow-hidden rounded-md border bg-card p-4 shadow-sm">
      <span className={cn("absolute inset-y-0 left-0 w-1", bar)} aria-hidden="true" />
      <p className="label-caps text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-mono text-3xl font-semibold tabular-nums text-foreground">{value}</p>
      {sub ? <p className="mt-1 text-xs text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-md border border-dashed bg-muted/40 px-4 py-8 text-center">
      <p className="font-medium text-foreground">{title}</p>
      {children ? <div className="mt-2 text-sm text-muted-foreground">{children}</div> : null}
    </div>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: Tone; title: string; children?: ReactNode }) {
  return (
    <div role="note" className={cn("rounded-md border px-3 py-2 text-sm", TONE[tone])}>
      <p className="font-semibold">{title}</p>
      {children ? <div className="mt-0.5 text-foreground/90">{children}</div> : null}
    </div>
  );
}

export function StatusDot({ tone, pulse }: { tone: Tone; pulse?: boolean }) {
  const color = { default: "bg-muted-foreground", info: "bg-info", warning: "bg-warning", critical: "bg-critical", success: "bg-success" }[tone];
  return <span aria-hidden="true" className={cn("inline-block size-2 rounded-full", color, pulse && "status-pulse")} />;
}

export const TH = "label-caps px-3 py-2 text-left text-xs text-muted-foreground";
export const TD = "px-3 py-2 align-top text-sm";

export const SELECT =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground shadow-xs focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";

export function Field({ label, htmlFor, hint, error, children }: { label: string; htmlFor: string; hint?: string; error?: string | undefined; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className="mb-1 block text-xs font-medium text-foreground">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="mt-1 text-xs text-critical">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
