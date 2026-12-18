import { describe, expect, it, vi } from "vitest";
import { Soundscape } from "./audio";
import { doorBlend, floorHeight, inPuddle, Player, roomAt, surfaceAt } from "./player";

const audio = new Soundscape(); // Web Audio is unavailable before a gesture and in Node.
const forward = new Set(["KeyW"]);
const east = -Math.PI / 2;
function stand(x: number, z: number, yaw = 0) {
  return new Player({ x, y: 1.65 + floorHeight(x, z), z, yaw, pitch: -0.02 });
}

describe("service door", () => {
  it("assigns rooms at x=5.7 but keeps the acoustic blend continuous over 10 μm", () => {
    const l = 5.7 - 5e-6,
      r = 5.7 + 5e-6;
    expect(roomAt(l)).toBe("pool_hall");
    expect(roomAt(5.7)).toBe("filter_corridor");
    expect(doorBlend(r) - doorBlend(l)).toBeGreaterThan(0);
    expect(doorBlend(r) - doorBlend(l)).toBeLessThan(1e-5);
    expect([doorBlend(3.9), doorBlend(5.7), doorBlend(7.5)]).toEqual([0, 0.5, 1]);
  });

  it("fades symmetrically over 1.35 m with continuous slopes at both edges and joins", () => {
    expect([doorBlend(5.7 - 0.675), doorBlend(5.7 + 0.675)]).toEqual([0, 1]);
    const h = 1e-6;
    for (const offset of [0, 0.675 - 1.35 * 1.5 * (1 - 1 / 1.26), 0.675]) {
      const x = 5.7 + offset;
      const left = (doorBlend(x) - doorBlend(x - h)) / h;
      const right = (doorBlend(x + h) - doorBlend(x)) / h;
      expect(left).toBeCloseTo(right, 5);
      expect(right).toBeCloseTo(offset === 0.675 ? 0 : 1.26 / 1.35, 5);
    }
    for (let i = 0; i < 675; i++) {
      const x = 5.7 + i / 1000;
      expect(doorBlend(x) + doorBlend(5.7 - i / 1000)).toBeCloseTo(1, 10);
      const delta = doorBlend(x + 5e-6) - doorBlend(x - 5e-6);
      expect(delta).toBeGreaterThan(0);
      expect(delta).toBeLessThan(1e-5);
    }
  });

  it("walks through both ways and can reach the CRT rack without passing through it", () => {
    const p = stand(3.9, 0, east);
    p.update(1.4, forward, audio);
    expect(p.pose.x).toBeCloseTo(6.77);
    expect(p.footstepCount).toBe(2);
    expect(roomAt(p.pose.x)).toBe("filter_corridor");
    p.update(4, forward, audio);
    expect(p.pose.x).toBeCloseTo(14.03);
    const steps = p.footstepCount;
    p.update(1.2, forward, audio);
    expect(p.footstepCount).toBe(steps);
    p.update(4.4, new Set(["KeyS"]), audio);
    expect(roomAt(p.pose.x)).toBe("pool_hall");
  });
});

describe("walking and bodycam", () => {
  it("does not count a step or add head motion while pushing into the west wall for 1200 ms", () => {
    const p = stand(-4.2, 0, -east);
    p.update(0.6, forward, audio);
    const contact = { ...p.pose };
    expect(contact.x).toBeCloseTo(-5.28);
    const count = p.footstepCount;
    expect(count).toBeGreaterThan(0);
    expect(p.cameraPose(0, true)).not.toEqual(contact);
    expect(p.cameraPose(0, false)).toEqual(contact);
    for (let i = 0; i < 72; i++) p.update(1 / 60, forward, audio);
    expect(p.pose).toEqual(contact);
    expect(p.footstepCount).toBe(count);
    expect(p.cameraPose(0, true).y).toBeCloseTo(contact.y, 6);
    expect(p.cameraPose(100, false)).toEqual(contact);
  });

  it("scuffs just once as real movement stops, without adding strides at rest or against a wall", () => {
    const world = new Soundscape();
    const scuff = vi.spyOn(world, "scuff");
    const p = stand(-5.28, 0, -east);
    p.update(1.2, forward, world);
    expect(scuff).not.toHaveBeenCalled();
    expect(p.footstepCount).toBe(0);
    p.update(0.5, new Set(["KeyS"]), world);
    expect(p.footstepCount).toBe(1);
    expect(scuff).not.toHaveBeenCalled();
    const rest = new Set<string>();
    for (let i = 0; i < 72; i++) p.update(1 / 60, rest, world);
    expect(scuff.mock.calls).toEqual([["gravel", 1]]);
    expect(p.footstepCount).toBe(1);
  });

  it("keeps a 0.98 m stride at 2.05 m/s across frame rates", () => {
    for (const fps of [24, 60, 120]) {
      const p = stand(0, 5.9);
      for (let i = 1; i <= 5 * fps; i++) {
        p.update(1 / fps, forward, audio);
        expect(p.pose.z).toBeCloseTo(5.9 - (2.05 * i) / fps, 8);
        expect(p.footstepCount).toBe(Math.floor((2.05 * i) / (fps * 0.98)));
      }
    }
  });

  it("takes a continuous ramp down to wet tile and back up, with no exit through the deep end", () => {
    const p = stand(-2.5, 7.5);
    for (const yaw of [0, Math.PI]) {
      p.pose.yaw = yaw;
      for (let i = 0; i < 129; i++) {
        const y = p.pose.y;
        p.update(1 / 60, forward, audio);
        expect(Math.abs(p.pose.y - y)).toBeLessThan(0.02);
      }
      expect(p.pose.y).toBeCloseTo(yaw === 0 ? 0.2 + 3.1 / 13 : 1.65);
    }
    const deep = stand(0, 1);
    deep.update(6, forward, audio);
    expect(deep.pose.z).toBeCloseTo(-6.28);
    expect(deep.pose.y).toBeCloseTo(0.2 - 6.28 / 13);
  });

  it.each([
    [0, 8, 0, "z", 6.72],
    [-2.5, 5, east, "x", -2.095],
    [-1, 5, -east, "x", -1.505],
    [4.6, 1.4, -east, "x", 3.88],
    [4.35, 1, east, "x", 5.28],
    [4.35, 3.25, east, "x", 5.08],
    [9.9, 0, 0, "z", -0.57],
    [10.56, 0, 0, "z", -0.53],
    [3.95, 6, east, "x", 4.095],
    [-4.7, 3, 0, "z", 1.708],
  ] as const)("stops at a solid surface from (%s, %s)", (x, z, yaw, axis, limit) => {
    const p = stand(x, z, yaw);
    p.update(2, forward, audio);
    expect(p.pose[axis]).toBeCloseTo(limit);
  });

  it("normalizes diagonals and slides along a wall without accumulating the blocked distance", () => {
    const p = stand(-5.28, 3);
    p.update(1, new Set(["KeyW", "KeyA"]), audio);
    expect(p.pose.x).toBeCloseTo(-5.28);
    expect(p.pose.z).toBeCloseTo(3 - 2.05 / Math.SQRT2);
    expect(p.footstepCount).toBe(1);
  });

  it("selects the contact material for each landing, alternating left and right before audio unlock", () => {
    const world = new Soundscape();
    const step = vi.spyOn(world, "footstep");
    const p = stand(0, 5.9);
    world.update(p.pose);
    expect(world.stream).toBeNull();
    p.update(1, forward, world);
    expect(step.mock.calls).toEqual([
      ["tile", -1],
      ["water", 1],
    ]);
    expect(inPuddle(1.05, -4.35)).toBe(true);
    expect([4.3, 5.9, 6.25, 10, 13.7].map((x) => surfaceAt(x, 0))).toEqual([
      "gravel",
      "concrete",
      "grate",
      "water",
      "grate",
    ]);
  });
});

describe("Space jump", () => {
  const rest = new Set<string>();

  it("follows a 0.6125 m parabola at different frame rates and cannot jump again in midair", () => {
    for (const fps of [10, 24, 60, 120]) {
      const p = stand(1.79, 8.56);
      const startY = p.pose.y;
      p.requestJump();
      for (let i = 1; i <= fps; i++) {
        const t = i / fps;
        if (t >= 0.2 && t <= 0.5) p.requestJump();
        p.update(1 / fps, rest, audio);
        expect(p.pose.y - startY).toBeCloseTo(Math.max(0, 3.5 * t - 5 * t ** 2), 7);
        if (t < 0.7) expect(p.grounded).toBe(false);
      }
      expect(p.grounded).toBe(true);
      expect(p.footstepCount).toBe(1);
    }
  });

  it("silences strides, stop scuffs and camera gait while airborne and lands exactly once", () => {
    const world = new Soundscape();
    const step = vi.spyOn(world, "footstep");
    const scuff = vi.spyOn(world, "scuff");
    const landing = vi.spyOn(world, "landing");
    const p = stand(-4, -2);
    p.update(0.4, forward, world);
    p.requestJump();
    p.update(0.6, forward, world);
    expect(p.grounded).toBe(false);
    expect(p.pose.z).toBeCloseTo(-4.05);
    expect(p.cameraPose(1, true)).toEqual(p.pose);
    expect(p.footstepCount).toBe(0);
    expect(step).not.toHaveBeenCalled();
    expect(scuff).not.toHaveBeenCalled();
    expect(landing).not.toHaveBeenCalled();
    p.update(0.15, rest, world);
    expect(p.grounded).toBe(true);
    expect(p.footstepCount).toBe(1);
    expect(landing).toHaveBeenCalledTimes(1);
    expect(landing.mock.calls[0][0]).toBe("gravel");
    expect(landing.mock.calls[0][1]).toBeCloseTo(3.5, 1);
    expect(p.cameraPose(0, true).y).toBeLessThan(p.pose.y - 0.025);
    expect(p.cameraPose(0, false)).toEqual(p.pose);
    p.update(0.12, rest, world);
    expect(p.cameraPose(0, true).y).toBeGreaterThan(p.pose.y);
  });

  it.each([
    [5.7, 0, 2.15],
    [8.23, 0.052, 2.13],
  ])("arrests upward motion under the lintel or pipes at x=%s", (x, z, limit) => {
    const p = stand(x, z);
    p.requestJump();
    let peak = 0;
    for (let i = 0; i < 80; i++) {
      const previous = p.pose.y;
      p.update(1 / 120, rest, audio);
      if (previous >= limit - 1e-6) expect(p.pose.y).toBeLessThan(previous);
      expect(p.cameraPose(i / 120, true).y).toBeLessThanOrEqual(limit + 1e-6);
      peak = Math.max(peak, p.pose.y);
    }
    expect(peak).toBeCloseTo(limit, 6);
    expect(p.grounded).toBe(true);
    expect(p.footstepCount).toBe(1);
  });

  it("resolves a moving head before entering the frame, and cannot pass through the wall beside it", () => {
    for (const z of [0, 1]) {
      const p = stand(4.6, z, east);
      p.requestJump();
      for (let i = 0; i < 12; i++) {
        p.update(0.1, forward, audio);
        if (p.pose.x >= 5.24) expect(p.pose.y).toBeLessThanOrEqual(2.15 + 1e-6);
      }
      expect(p.pose.x).toBeCloseTo(z === 0 ? 7.06 : 5.28);
    }
  });

  it("clears the coping into deep water, absorbs a harder impact and cannot jump out through the wall", () => {
    const world = new Soundscape();
    const landing = vi.spyOn(world, "landing");
    const p = stand(3.5, -3.8, -east);
    p.requestJump();
    for (let i = 0; i < 150; i++) {
      p.update(1 / 120, forward, world);
      expect(p.pose.y).toBeGreaterThanOrEqual(1.65 + floorHeight(p.pose.x, p.pose.z));
      if (p.grounded) break;
      expect(p.footstepCount).toBe(0);
    }
    expect(p.pose.x).toBeLessThan(1.5);
    expect(p.pose.y).toBeCloseTo(0.2 - 3.8 / 13);
    expect(p.footstepCount).toBe(1);
    expect(landing.mock.calls[0][0]).toBe("water");
    expect(landing.mock.calls[0][1]).toBeGreaterThan(6.8);
    p.update(0.05, rest, world);
    expect(p.cameraPose(0, true).y).toBeLessThan(p.pose.y - 0.06);
    p.pose.yaw = east;
    p.update(1, forward, world);
    p.requestJump();
    p.update(1, forward, world);
    expect(p.pose.x).toBeCloseTo(2.98);
    expect(p.grounded).toBe(true);
  });

  it.each([0, Math.PI])("lands on the sloping ramp travelling at yaw %s", (yaw) => {
    const p = stand(-2.5, yaw === 0 ? 6.22 : 4.55, yaw);
    p.requestJump();
    p.update(0.25, forward, audio);
    expect(p.grounded).toBe(false);
    for (let i = 0; i < 120 && !p.grounded; i++) p.update(1 / 120, forward, audio);
    expect(p.grounded).toBe(true);
    expect(p.pose.z).toBeGreaterThan(4.1);
    expect(p.pose.z).toBeLessThan(6.5);
    expect(p.pose.y).toBeCloseTo(1.65 + floorHeight(p.pose.x, p.pose.z), 8);
    expect(p.footstepCount).toBe(1);
  });

  it("buffers only the last 90 ms before contact without granting a second impulse in flight", () => {
    for (const lead of [0.07, 0.11]) {
      const p = stand(0, 8);
      p.requestJump();
      p.update(0.7 - lead, rest, audio);
      p.requestJump();
      p.update(lead + 0.04, rest, audio);
      expect(p.footstepCount).toBe(1);
      expect(p.grounded).toBe(lead > 0.09);
      p.update(1, rest, audio);
      expect(p.footstepCount).toBe(lead > 0.09 ? 1 : 2);
    }
  });

  it("allows one late jump only within 90 ms of walking off the raised coping", () => {
    for (const delay of [0.06, 0.11]) {
      const p = stand(0, 7.92);
      p.requestJump();
      p.update(0.7, forward, audio);
      expect(p.grounded).toBe(true);
      expect(p.pose.y).toBeCloseTo(1.71);
      for (let i = 0; i < 20 && p.grounded; i++) p.update(1 / 120, forward, audio);
      expect(p.grounded).toBe(false);
      p.update(delay, forward, audio);
      const before = p.pose.y;
      p.requestJump();
      p.update(0.025, rest, audio);
      expect(p.pose.y > before).toBe(delay < 0.09);
      p.update(1.5, rest, audio);
      expect(p.footstepCount).toBe(2);
    }
  });

  it("clears flight, buffered jumps and landing motion on pose reset and deterministic freeze", () => {
    const p = stand(1.79, 8.56);
    const start = { ...p.pose };
    for (const reset of [() => p.setPose(start), () => p.freeze()]) {
      for (const elapsed of [0.23, 0.75]) {
        p.requestJump();
        p.update(elapsed, rest, audio);
        p.requestJump();
        const count = p.footstepCount;
        reset();
        expect(p.grounded).toBe(true);
        expect(p.cameraPose(0, true)).toEqual(start);
        p.update(0.8, rest, audio);
        expect(p.pose).toEqual(start);
        expect(p.footstepCount).toBe(count);
      }
    }
  });
});
