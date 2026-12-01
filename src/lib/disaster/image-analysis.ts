/** Pixel-level image analysis. These are transparent heuristics, not trained models, and the
 *  UI labels their output as HEURISTIC. */
import type { DamageGrid, Severity } from "./types";

export interface Raster {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

/** Colour rule for water-like pixels: blue-dominant open water, or low-contrast muddy
 *  brown/grey floodwater. Vegetation (green-dominant) and bright roofs are excluded. */
export function isWaterLike(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const brightness = (r + g + b) / 3;
  if (brightness < 45 || brightness > 215) return false;
  if (g > r + 8 && g > b + 8) return false;
  const saturation = max === 0 ? 0 : (max - min) / max;
  const blueWater = b >= r + 10 && b >= g - 5;
  const muddyWater = r >= g && g >= b && r - b >= 15 && r - b <= 95 && saturation < 0.55;
  const greyWater = saturation < 0.12 && brightness > 80 && brightness < 180;
  return blueWater || muddyWater || greyWater;
}

/** Share of water-like pixels per grid cell, damped where the cell is highly textured
 *  (roofs, rubble and trees are textured; standing water is smooth). */
export function waterGrid(raster: Raster, cols = 12, rows = 8): DamageGrid {
  const cells: number[] = [];
  const { data, width, height } = raster;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x0 = Math.floor((col * width) / cols);
      const x1 = Math.floor(((col + 1) * width) / cols);
      const y0 = Math.floor((row * height) / rows);
      const y1 = Math.floor(((row + 1) * height) / rows);
      let n = 0;
      let water = 0;
      let sum = 0;
      let sumSq = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4;
          const r = data[i] ?? 0;
          const g = data[i + 1] ?? 0;
          const b = data[i + 2] ?? 0;
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          sum += lum;
          sumSq += lum * lum;
          n++;
          if (isWaterLike(r, g, b)) water++;
        }
      }
      if (n === 0) {
        cells.push(0);
        continue;
      }
      const std = Math.sqrt(Math.max(0, sumSq / n - (sum / n) ** 2));
      const smoothness = std <= 18 ? 1 : std >= 45 ? 0.35 : 1 - ((std - 18) / 27) * 0.65;
      cells.push(Math.round((water / n) * smoothness * 1000) / 1000);
    }
  }
  return { cols, rows, cells };
}

export function gridMean(grid: DamageGrid): number {
  if (grid.cells.length === 0) return 0;
  return grid.cells.reduce((s, c) => s + c, 0) / grid.cells.length;
}

/** Maps water coverage to a suggested severity band. Thresholds are shown in the UI. */
export const WATER_SEVERITY_BANDS: Array<{ upTo: number; severity: Severity }> = [
  { upTo: 0.05, severity: 1 },
  { upTo: 0.2, severity: 2 },
  { upTo: 0.4, severity: 3 },
  { upTo: 0.65, severity: 4 },
  { upTo: 1.01, severity: 5 },
];

export function severityFromWater(fraction: number): Severity {
  for (const band of WATER_SEVERITY_BANDS) if (fraction < band.upTo) return band.severity;
  return 5;
}

export interface ChangeResult {
  changedFraction: number;
  grid: DamageGrid;
}

/** Before/after change detection: share of pixels whose luminance differs by more than
 *  `threshold` (0-255). Both rasters must have identical dimensions. */
export function changeDetection(before: Raster, after: Raster, threshold = 40, cols = 12, rows = 8): ChangeResult {
  if (before.width !== after.width || before.height !== after.height) {
    throw new Error("Before and after images must be resampled to the same size");
  }
  const { width, height } = before;
  const counts = new Array<number>(cols * rows).fill(0);
  const totals = new Array<number>(cols * rows).fill(0);
  let changed = 0;
  for (let y = 0; y < height; y++) {
    const row = Math.min(rows - 1, Math.floor((y * rows) / height));
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const la = 0.299 * (before.data[i] ?? 0) + 0.587 * (before.data[i + 1] ?? 0) + 0.114 * (before.data[i + 2] ?? 0);
      const lb = 0.299 * (after.data[i] ?? 0) + 0.587 * (after.data[i + 1] ?? 0) + 0.114 * (after.data[i + 2] ?? 0);
      const cell = row * cols + Math.min(cols - 1, Math.floor((x * cols) / width));
      totals[cell] = (totals[cell] ?? 0) + 1;
      if (Math.abs(la - lb) > threshold) {
        changed++;
        counts[cell] = (counts[cell] ?? 0) + 1;
      }
    }
  }
  const cells = counts.map((c, i) => {
    const t = totals[i] ?? 0;
    return t === 0 ? 0 : Math.round((c / t) * 1000) / 1000;
  });
  return { changedFraction: width * height === 0 ? 0 : changed / (width * height), grid: { cols, rows, cells } };
}
