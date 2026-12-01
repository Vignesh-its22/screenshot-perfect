/** Object detection runs on-device in the browser with a pretrained COCO-SSD network
 *  (TensorFlow.js). The model is fetched on demand; if that fails the app reports
 *  MODEL NOT CONFIGURED instead of inventing results. Browser-only: call from handlers/effects. */
import type { BBox, ObjectCategory } from "./types";

export type DetectorStatus = "not_loaded" | "loading" | "ready" | "unavailable";

export const MODEL_INFO = {
  name: "COCO-SSD (lite MobileNet v2)",
  runtime: "TensorFlow.js, in-browser",
  classes: "80 COCO classes incl. person, car, truck, bus, motorcycle, bicycle, boat",
  unsupported: "Buildings and damaged infrastructure are not classes of this model",
};

const VEHICLES = new Set(["car", "truck", "bus", "motorcycle", "bicycle", "boat", "train", "airplane"]);

export function categoryFor(label: string): ObjectCategory {
  if (label === "person") return "person";
  if (VEHICLES.has(label)) return "vehicle";
  return "other";
}

export interface RawDetection {
  label: string;
  confidence: number;
  bbox: BBox;
}

interface Model {
  detect: (input: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement, maxBoxes?: number, minScore?: number) => Promise<Array<{ bbox: [number, number, number, number]; class: string; score: number }>>;
}

let status: DetectorStatus = "not_loaded";
let lastError: string | null = null;
let modelPromise: Promise<Model> | null = null;
const listeners = new Set<() => void>();

function setStatus(next: DetectorStatus, error: string | null = null) {
  status = next;
  lastError = error;
  listeners.forEach((l) => l());
}

export const detectorStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getStatus: () => status,
  getServerStatus: (): DetectorStatus => "not_loaded",
  getError: () => lastError,
};

export function loadDetector(): Promise<Model> {
  if (modelPromise) return modelPromise;
  setStatus("loading");
  modelPromise = (async () => {
    await import("@tensorflow/tfjs");
    const cocoSsd = await import("@tensorflow-models/coco-ssd");
    const model = await cocoSsd.load({ base: "lite_mobilenet_v2" });
    setStatus("ready");
    return model as Model;
  })().catch((err: unknown) => {
    modelPromise = null;
    setStatus("unavailable", err instanceof Error ? err.message : "Model could not be loaded");
    throw err;
  });
  return modelPromise;
}

export async function detectObjects(
  input: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
  minScore: number,
): Promise<RawDetection[]> {
  const model = await loadDetector();
  const results = await model.detect(input, 60, minScore);
  return results.map((r) => ({ label: r.class, confidence: r.score, bbox: r.bbox }));
}
