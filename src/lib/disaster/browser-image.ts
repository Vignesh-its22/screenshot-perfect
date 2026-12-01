/** Browser-only canvas helpers. Call from event handlers or effects. */
import type { Raster } from "./image-analysis";
import type { BBox } from "./types";

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image could not be decoded"));
    img.src = url;
  });
}

/** Decodes an image and resamples it to at most `maxWidth` (or an exact size) for analysis. */
export async function loadRaster(url: string, maxWidth = 480, exact?: { width: number; height: number }): Promise<Raster> {
  const img = await loadImage(url);
  const scale = Math.min(1, maxWidth / img.naturalWidth);
  const width = exact?.width ?? Math.max(1, Math.round(img.naturalWidth * scale));
  const height = exact?.height ?? Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not available in this browser");
  ctx.drawImage(img, 0, 0, width, height);
  return { data: ctx.getImageData(0, 0, width, height).data, width, height };
}

export interface BoxLabel {
  bbox: BBox;
  text: string;
  color: string;
}

/** Renders an image with detection boxes burnt in, for download. */
export async function renderAnnotated(url: string, boxes: BoxLabel[]): Promise<Blob> {
  const img = await loadImage(url);
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser");
  ctx.drawImage(img, 0, 0);
  const lw = Math.max(2, Math.round(img.naturalWidth / 450));
  const font = Math.max(12, Math.round(img.naturalWidth / 80));
  ctx.lineWidth = lw;
  ctx.font = `600 ${font}px sans-serif`;
  ctx.textBaseline = "top";
  for (const b of boxes) {
    const [x, y, w, h] = b.bbox;
    ctx.strokeStyle = b.color;
    ctx.strokeRect(x, y, w, h);
    const tw = ctx.measureText(b.text).width + 8;
    const ty = Math.max(0, y - font - 6);
    ctx.fillStyle = b.color;
    ctx.fillRect(x, ty, tw, font + 6);
    ctx.fillStyle = "#0b1730";
    ctx.fillText(b.text, x + 4, ty + 3);
  }
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Export failed"))), "image/png"));
}

export const CATEGORY_COLORS: Record<string, string> = {
  person: "#f5b83d",
  vehicle: "#3fd0d8",
  building: "#a5b4fc",
  infrastructure: "#f87171",
  other: "#cbd5e1",
};
