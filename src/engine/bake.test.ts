import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (name: string) => {
  const bytes = readFileSync("public/baked/" + name);
  const mirror = "dimillian-studio/runs/baked/" + name;
  if (existsSync(mirror)) expect(bytes.equals(readFileSync(mirror)), name).toBe(true);
  return bytes;
};
const json = (name: string) => JSON.parse(read(name + ".json").toString());
const positive = (v: number[]) => v.length === 3 && v.every((n) => Number.isFinite(n) && n > 0);
type Surface = {
  name: string;
  kind: string;
  rect: number[];
  uv: number[];
  positions: number[];
  indices: number[];
};
type Faces = Record<string, number[]>;
type Probe = { pos: number[]; samplePos: number[]; direct: Faces; sky: Faces; bounce: Faces };
const axes = ["+x", "-x", "+y", "-y", "+z", "-z"];

describe("双房间 C++ 烘焙", () => {
  it("完整采样后，东廊背墙有反弹光且无阳光直射", () => {
    const stats = json("bake_stats");
    expect(stats).toMatchObject({
      width: 512,
      height: 512,
      spp: 512,
      max_bounces: 5,
      probe_count: 320,
      probe_grid: [8, 4, 10],
      probe_spp: 96,
      shaded_wall_sunlit: 0,
    });
    expect(stats.shaded_wall_texels).toBeGreaterThan(0);
    expect([stats.mean_direct_rgb, stats.mean_bounce_rgb, stats.shaded_wall_bounce_rgb].every(positive)).toBe(
      true,
    );
  });

  it("拱肋处的顶棚在三个通道上均暗于相邻跨中", () => {
    const { vault_at_ribs_rgb: ribs, vault_mid_bay_rgb: bays } = json("bake_stats");
    expect(positive(ribs) && positive(bays)).toBe(true);
    expect(ribs.every((value: number, i: number) => value < bays[i])).toBe(true);
  });

  it("机房顶棚无吊灯直射，平均反弹光能量为正", () => {
    const stats = json("bake_stats");
    const surfaces: Surface[] = json("atlas").surfaces;
    const [, , w, h] = surfaces.find((s) => s.kind === "corridorCeiling")!.rect;
    expect(stats.corridor_ceiling_texels).toBe(w * h);
    expect(stats.corridor_ceiling_lit_by_lamps).toBe(0);
    expect(positive(stats.corridor_ceiling_bounce_rgb)).toBe(true);
  });

  it("机房首灯以 78% 强度向下照到入口探针", () => {
    // At the north edge of the entrance, the first tank blocks the two distant bulbs.
    const probes: Probe[] = json("light_probes").probes;
    const probe = probes.find(({ samplePos: [x, y, z] }) => x > 6 && x < 7 && y < 0.2 && z < -1.5)!;
    const [x, y, z] = probe.samplePos;
    const rise = 2.944 - (y + 0.0004);
    const distance = Math.hypot(7.3 - x, rise, z);
    [0.23, 0.48, 0.56].forEach((intensity, i) => {
      const expected = (0.78 * intensity * rise) / distance ** 3;
      expect(probe.sky["+y"][i]).toBeCloseTo(expected, 5);
    });
  });

  it("直射、反弹和合成贴图的格式、尺寸和能量正确", () => {
    const ppm = (name: string) => {
      const data = read(name + ".ppm");
      const header = "P6\n512 512\n255\n";
      expect(data.subarray(0, header.length).toString()).toBe(header);
      const pixels = data.subarray(header.length);
      expect(pixels.length).toBe(512 * 512 * 3);
      expect(pixels.some((n) => n > 0)).toBe(true);
      const png = read(name + ".png");
      expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([512, 512]);
      if (name !== "sky") {
        const webp = read(name + ".webp");
        expect(webp.subarray(8, 16).toString()).toBe("WEBPVP8L");
        const wh = webp.readUInt32LE(21);
        expect([1 + (wh & 0x3fff), 1 + ((wh >> 14) & 0x3fff)]).toEqual([512, 512]);
      }
      return pixels;
    };
    const [direct, bounce, combined, sky] = ["direct", "bounce", "combined", "sky"].map(ppm);
    // Compare decoded radiance intervals allowing for independent 8-bit rounding.
    const decode = (v: number) => {
      const t = Math.pow(Math.max(0, v) / 255, 2.2);
      return t / (1 - t);
    };
    const low = Array.from({ length: 256 }, (_, i) => decode(i - 0.5));
    const high = Array.from({ length: 256 }, (_, i) => decode(i + 0.5));
    expect(
      combined.every((c, i) => {
        const d = direct[i],
          b = bounce[i];
        return d >= sky[i] && low[d] + low[b] <= high[c] && high[d] + high[b] >= low[c];
      }),
    ).toBe(true);
    expect(direct.some((d, i) => d > sky[i])).toBe(true);
  });

  it("所有建筑主表面的 UV 都在独立图块内，留出双线性采样边距", () => {
    const { surfaces, gutter, width, height } = json("atlas") as {
      surfaces: Surface[];
      gutter: number;
      width: number;
      height: number;
    };
    expect([width, height]).toEqual([512, 512]);
    expect(gutter).toBeGreaterThanOrEqual(2);
    expect(surfaces.map((s) => s.kind)).toEqual(
      expect.arrayContaining([
        "poolFloor",
        "poolWall",
        "deck",
        "ramp",
        "west",
        "east",
        "end",
        "ceiling",
        "balcony",
        "door",
        "corridorFloor",
        "corridorWall",
        "corridorCeiling",
      ]),
    );
    const occupied = new Uint8Array(width * height);
    for (const s of surfaces) {
      const [x, y, w, h] = s.rect;
      expect(x >= gutter && y >= gutter && x + w + gutter <= width && y + h + gutter <= height).toBe(true);
      for (let row = y - gutter; row < y + h + gutter; row++) {
        const line = occupied.subarray(row * width + x - gutter, row * width + x + w + gutter);
        expect(line.includes(1), s.name).toBe(false);
        line.fill(1);
      }
      expect(s.positions.every(Number.isFinite) && s.uv.length * 3 === s.positions.length * 2).toBe(true);
      expect(s.indices.length > 0 && s.indices.length % 3 === 0).toBe(true);
      expect(s.indices.every((i) => Number.isInteger(i) && i >= 0 && i * 2 < s.uv.length)).toBe(true);
      expect(
        s.uv.every((v, i) =>
          i % 2
            ? v * height >= y - 1e-4 && v * height <= y + h + 1e-4
            : v * width >= x - 1e-4 && v * width <= x + w + 1e-4,
        ),
        s.name,
      ).toBe(true);
    }
  });

  it("规则探针按 x 最快顺序存储，六向数据有限、非负，双室均有直射及反弹能量", () => {
    const data = json("light_probes");
    expect(data).toMatchObject({
      format: "dimillian-light-probes-v2",
      grid: [8, 4, 10],
      spp: 96,
      bounds_min: [-5.5, -1.95, -9],
      bounds_max: [15.4, 6.2, 9],
    });
    const probes: Probe[] = data.probes;
    expect(probes.length).toBe(320);
    probes.forEach((p, i) => {
      const coord = [i % 8, Math.floor(i / 8) % 4, Math.floor(i / 32)];
      coord.forEach((n, k) => {
        const start = data.bounds_min[k],
          length = data.bounds_max[k] - start;
        expect(p.pos[k]).toBeCloseTo(start + (length * n) / (data.grid[k] - 1), 4);
      });
      for (const field of [p.direct, p.sky, p.bounce]) {
        expect(
          axes.every((k) => field[k].length === 3 && field[k].every((v) => Number.isFinite(v) && v >= 0)),
        ).toBe(true);
      }
    });
    for (const room of [probes.filter((p) => p.pos[0] < 5.7), probes.filter((p) => p.pos[0] >= 5.7)]) {
      for (const field of ["direct", "bounce"] as const) {
        expect(room.some((p) => axes.some((k) => positive(p[field][k])))).toBe(true);
      }
    }
  });
});
