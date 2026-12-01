import { CATEGORY_COLORS } from "@/lib/disaster/browser-image";
import type { DamageGrid, Detection } from "@/lib/disaster/types";

/** Image with detection boxes and/or an analysis grid drawn over it. */
export function AnnotatedImage({
  src,
  alt,
  width,
  height,
  detections = [],
  grid,
  gridColor = "63, 208, 216",
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  detections?: Detection[];
  grid?: DamageGrid | null;
  gridColor?: string;
}) {
  const stroke = Math.max(2, width / 400);
  const font = Math.max(12, width / 70);
  return (
    <div className="relative overflow-hidden rounded-md border bg-muted">
      <img src={src} alt={alt} width={width} height={height} className="block h-auto w-full" />
      <svg viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 size-full" aria-hidden="true">
        {grid
          ? grid.cells.map((v, i) => {
              const cw = width / grid.cols;
              const ch = height / grid.rows;
              return <rect key={i} x={(i % grid.cols) * cw} y={Math.floor(i / grid.cols) * ch} width={cw} height={ch} fill={`rgba(${gridColor}, ${Math.min(0.7, v * 0.7)})`} stroke="rgba(255,255,255,0.15)" strokeWidth={1} />;
            })
          : null}
        {detections.map((d) => {
          if (!d.bbox) return null;
          const [x, y, w, h] = d.bbox;
          const color = CATEGORY_COLORS[d.category] ?? "#cbd5e1";
          const text = `${d.label}${d.confidence === null ? "" : ` ${(d.confidence * 100).toFixed(0)}%`}`;
          return (
            <g key={d.id}>
              <rect x={x} y={y} width={w} height={h} fill="none" stroke={color} strokeWidth={stroke} />
              <rect x={x} y={Math.max(0, y - font - 6)} width={text.length * font * 0.58 + 8} height={font + 6} fill={color} />
              <text x={x + 4} y={Math.max(0, y - font - 6) + font} fontSize={font} fontWeight={600} fill="#0b1730">
                {text}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
