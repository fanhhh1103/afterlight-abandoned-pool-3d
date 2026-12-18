import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DataUtils } from "three";
import { randomSeed } from "./assets";
import { probeVolume, type Grid } from "./gi/volume";
import { views, thresholds } from "../scene/views";
import { floorHeight, roomAt } from "./player";

describe("Deterministic scene inputs", () => {
  it("replays the same sequence used by the scatter worker", () => {
    const sequence = (seed: number) => Array.from({ length: 128 }, randomSeed(seed));
    const values = sequence(19841015);
    expect(values).toEqual(sequence(19841015));
    expect(values).not.toEqual(sequence(19841016));
    expect(values.every((x) => x >= 0 && x < 1)).toBe(true);
  });
  it("packs all six directional sky and bounce slabs without bleeding between channels", () => {
    const g: Grid = JSON.parse(readFileSync("public/baked/light_probes.json", "utf8"));
    const packed = probeVolume(g);
    expect(packed.volume.image.depth).toBe(120);
    const data = packed.volume.image.data;
    if (!(data instanceof Uint16Array)) throw Error("Expected half-float probe storage");
    for (const [k, field] of (["sky", "bounce"] as const).entries()) {
      for (const [j, axis] of ["+x", "-x", "+y", "-y", "+z", "-z"].entries()) {
        for (const i of [0, 133, 165, 316]) {
          const idx = ((k * 6 + j) * g.probes.length + i) * 4;
          for (let c = 0; c < 3; c++) {
            const value = data[idx + c];
            expect(value).toBe(DataUtils.toHalfFloat(g.probes[i][field][axis][c]));
          }
        }
      }
    }
  });
  it("keeps six grounded camera poses and a test plane at the physical steel doorway", () => {
    expect(views.map((v) => v.name)).toEqual([
      "opening",
      "underfoot",
      "reverse_bounce",
      "doorway_approach",
      "filter_corridor",
      "crt_monitors",
    ]);
    for (const { pose, room, fixedExposure } of views) {
      expect(roomAt(pose.x)).toBe(room);
      expect(pose.y - floorHeight(pose.x, pose.z)).toBeCloseTo(1.65, 6);
      expect(fixedExposure).toBe(0);
    }
    expect(thresholds).toEqual([
      {
        name: "pool_to_filter_door",
        pos: [5.7, 1.65, 0],
        normal: [1, 0, 0],
        pitch: -0.03,
        maxMae: 2.5,
        maxDiffExclusive: 45,
      },
    ]);
  });
});
