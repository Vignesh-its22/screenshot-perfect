import { describe, expect, it } from "vitest";
import { evaluateAccuracy, georeferenceBBox, haversineM, offsetLatLon, parseGroundTruthCsv, poseFromMeta, projectPixel, type CameraPose } from "@/lib/disaster/geo";
import { EMPTY_META } from "@/lib/disaster/types";

const pose: CameraPose = { lat: 10, lon: 78, altitudeM: 100, headingDeg: 0, pitchDeg: 0, hfovDeg: 90, imageWidth: 1000, imageHeight: 1000 };

describe("georeferencing", () => {
  it("projects the image centre of a nadir view to the UAV position", () => {
    const hit = projectPixel(pose, 500, 500);
    expect(hit).not.toBeNull();
    expect(haversineM(hit!, pose)).toBeLessThan(0.01);
  });

  it("projects the right image edge 100 m east at 100 m altitude with a 90° field of view", () => {
    const hit = projectPixel(pose, 1000, 500)!;
    const expected = offsetLatLon(pose, 0, 100);
    expect(haversineM(hit, expected)).toBeLessThan(0.05);
  });

  it("rotates offsets with the heading: the image top points east at heading 90°", () => {
    const hit = projectPixel({ ...pose, headingDeg: 90 }, 500, 0)!;
    expect(haversineM(hit, offsetLatLon(pose, 0, 100))).toBeLessThan(0.05);
  });

  it("projects the centre of a 45° tilted view one altitude ahead", () => {
    const hit = projectPixel({ ...pose, pitchDeg: 45 }, 500, 500)!;
    expect(haversineM(hit, offsetLatLon(pose, 100, 0))).toBeLessThan(0.05);
  });

  it("returns no position for pixels at or above the horizon", () => {
    expect(projectPixel({ ...pose, pitchDeg: 80 }, 500, 0)).toBeNull();
  });

  it("reports uncertainty that grows with distance from the UAV", () => {
    const near = projectPixel(pose, 500, 500)!;
    const far = projectPixel(pose, 1000, 0)!;
    expect(far.uncertaintyM).toBeGreaterThan(near.uncertaintyM);
    expect(near.uncertaintyM).toBeGreaterThanOrEqual(3);
  });

  it("lists missing metadata instead of guessing a position", () => {
    const { pose: none, missing } = poseFromMeta({ ...EMPTY_META, lat: 10, lon: 78 }, 1000, 1000);
    expect(none).toBeNull();
    expect(missing).toEqual(["UAV altitude", "camera heading", "camera tilt", "field of view"]);
  });

  it("georeferences a box by its centre in nadir views", () => {
    const pos = georeferenceBBox(pose, [900, 400, 200, 200])!;
    expect(haversineM(pos, offsetLatLon(pose, 0, 100))).toBeLessThan(0.05);
    expect(pos.method).toContain("box centre");
  });
});

describe("accuracy evaluation", () => {
  it("computes mean positional error and checks the 10 m target", () => {
    const truth = [{ id: "a", lat: 10, lon: 78 }, { id: "b", lat: 10, lon: 78 }];
    const estimates = [{ id: "a", ...offsetLatLon(truth[0]!, 6, 0) }, { id: "b", ...offsetLatLon(truth[1]!, 0, 10) }];
    const result = evaluateAccuracy(estimates, truth)!;
    expect(result.meanErrorM).toBeCloseTo(8, 1);
    expect(result.meetsTarget).toBe(true);
  });

  it("fails the target when the mean error exceeds 10 m and reports unmatched ids", () => {
    const result = evaluateAccuracy([{ id: "a", ...offsetLatLon({ lat: 10, lon: 78 }, 25, 0) }], [{ id: "a", lat: 10, lon: 78 }, { id: "zz", lat: 1, lon: 1 }])!;
    expect(result.meetsTarget).toBe(false);
    expect(result.unmatched).toEqual(["zz"]);
  });

  it("returns null when nothing matches, so no accuracy is claimed", () => {
    expect(evaluateAccuracy([], [{ id: "a", lat: 1, lon: 1 }])).toBeNull();
  });

  it("parses ground-truth CSV and reports invalid lines", () => {
    const { rows, errors } = parseGroundTruthCsv("id,lat,lon\na,10.5,78.1\nb,999,5\nc,,\n");
    expect(rows).toEqual([{ id: "a", lat: 10.5, lon: 78.1 }]);
    expect(errors).toHaveLength(2);
  });
});
