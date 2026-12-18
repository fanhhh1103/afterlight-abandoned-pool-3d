import { describe, expect, it } from "vitest";
import * as T from "three";
import { randomSeed } from "./assets";
import { flakeProfile, impacts } from "./detail/deposits";
import { Build } from "../scene/build";
import { poolDetails } from "../scene/hall";
import { plant } from "../scene/plant";
import { floorHeight } from "./player";

describe("Phase 4 geometry", () => {
  it("keeps ceramic chips within the real thickness and tilt range", () => {
    const rand = randomSeed(19841015);
    const sample = Array.from({ length: 1000 }, () => flakeProfile(rand));
    expect(sample.every((p) => p.thickness >= 0.005 && p.thickness <= 0.009)).toBe(true);
    expect(sample.every((p) => p.tilt >= (4 * Math.PI) / 180 && p.tilt <= (13 * Math.PI) / 180)).toBe(true);
    for (const [x, z, w, h] of impacts) {
      expect(Math.abs(x) + w).toBeLessThan(3.2);
      expect(Math.abs(z) + h).toBeLessThan(6.5);
      expect(floorHeight(x, z)).toBeCloseTo(-1.45 + z / 13);
    }
  });

  it("meets the coping along both sides at the top, middle and toe of the ramp", () => {
    const scene = new T.Scene(),
      build = new Build(scene, new T.ShaderMaterial({ side: T.DoubleSide }));
    poolDetails(build);
    scene.updateMatrixWorld();
    for (const x of [-1.847, -1.751])
      for (const z of [4.16, 5.3, 6.44]) {
        const ray = new T.Raycaster(new T.Vector3(x, 1, z), new T.Vector3(0, -1, 0));
        const hit = ray.intersectObjects(build.colliders)[0];
        expect(hit.point.y).toBeCloseTo(floorHeight(-2.1, z) + 0.178, 4);
      }
  });

  it("has six separate gauges with recessed dials and 125 mm outer bezels", () => {
    const scene = new T.Scene(),
      build = new Build(scene, new T.ShaderMaterial({ side: T.DoubleSide }));
    plant(build);
    scene.updateMatrixWorld();
    for (const [i, x] of [7.6, 9.9, 12.2].entries())
      for (const side of [-1, 1]) {
        const yaw = side > 0 ? -Math.PI * 0.75 : -Math.PI * 0.25;
        const axis = new T.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        const center = new T.Vector3(x, 1.49 + 0.043 * side + 0.047 * Math.sin(i * 2.4), 1.24 * side);
        function depth(dx: number) {
          const origin = center
            .clone()
            .addScaledVector(axis, 0.74)
            .addScaledVector(new T.Vector3(axis.z, 0, -axis.x), dx);
          return new T.Raycaster(origin, axis.clone().negate()).intersectObjects(build.colliders)[0].distance;
        }
        expect(depth(0.056)).toBeLessThan(depth(0.03));
        expect(depth(0.03)).toBeCloseTo(0.2, 2);
        expect(depth(0.069)).toBeGreaterThan(0.24);
      }
  });
});
