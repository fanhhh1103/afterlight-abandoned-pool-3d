import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { randomSeed, type XYZ } from "../engine/assets";
import { Build, iron, steel, copper, zinc, plaster, turquoise, cream, rubber, type Part } from "./build";
import { plate } from "./enamel";

const pi = Math.PI;
const rust: Part = ["iron", 0x775439],
  dark: Part = ["iron", 0x443f36],
  gold: Part = ["railing", 0xbb8a32];
const roof = (x: number) => 6.2 - 1.6 * (x / 5.5) ** 2;
function windowBay(b: Build, c: number, west: boolean, panes: boolean, random: () => number) {
  const r = west ? 1.48 : 1.32,
    cy = west ? 2.99 : 3.04,
    bottom = 1.15;
  const pt = (u: number, y: number, d = 0): XYZ => (west ? [-5.5 + d, y, c + u] : [c + u, y, -9 + d]);
  const beam = (a: number, y: number, e: number, h: number, w: number, t: number, p: Part, d = 0.024) =>
    b.box(pt((a + e) / 2, (h + y) / 2, d), west ? [t, h - y + w, e - a + w] : [e - a + w, h - y + w, t], p);
  const top = (x: number) => cy + Math.sqrt(Math.max(0, r * r - x * x));
  const step = r / 3;
  if (panes) {
    const glass: Part = ["glass", 0xe0e5d8];
    for (let j = -3; j < 3; j++)
      for (let v = 0; v < 5; v++) {
        const x = j * step,
          y = bottom + ((cy - bottom) * v) / 3;
        const h = Math.min(y + (cy - bottom) / 3, top(x)),
          k = Math.min(y + (cy - bottom) / 3, top(x + step));
        if (Math.min(h, k) < y || random() < 0.13) continue;
        const a = pt(x, y),
          d = pt(x, h),
          f = pt(x + step, k),
          g = pt(x + step, y);
        if (random() < 0.09) b.face([a, d, pt(x + step * 0.7, h - 0.14)], glass);
        else b.face([a, d, f, g], glass);
      }
    return;
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * step;
    beam(x, bottom, x, top(x), i % 3 === 0 ? 0.056 : 0.027, 0.061, dark);
  }
  for (let i = 0; i < 6; i++) {
    const y = bottom + ((cy - bottom) * i) / 3;
    const a = Math.sqrt(Math.max(0, r * r - Math.max(y - cy, 0) ** 2));
    beam(-a, y, a, y, i % 3 === 0 ? 0.058 : 0.026, 0.069, dark);
  }
  for (const s of [-1, 1]) {
    const u = s * (r + 0.087);
    beam(u, 1.15, u, cy, 0.17, 0.23, plaster);
    beam(u, cy, u, cy, 0.235, 0.31, plaster);
    beam(u, 0, u, 1.1, 0.137, 0.24, ["wallTile", 0xc8c0a9]);
  }
  beam(-r - 0.21, bottom - 0.052, r + 0.21, bottom - 0.052, 0.098, 0.42, plaster, 0.09);
  beam(-r, 0.98, r, 0.98, 0.045, 0.052, iron, 0.028);
  for (const [rad, w, mat] of [
    [r, 0.035, dark],
    [r + 0.098, 0.08, plaster],
    [r + 0.18, 0.024, plaster],
  ] as const) {
    const points = Array.from({ length: 21 }, (_, i) =>
      pt(rad * Math.cos((pi * i) / 20), cy + rad * Math.sin((pi * i) / 20), 0.065),
    );
    b.pipe(points, w, mat, 7);
  }
}
export function roofAndWindows(b: Build) {
  const random = randomSeed(7913);
  const bays = (glass: boolean) => {
    for (const west of [true, false])
      for (const c of west ? [-7.2, -3.6, 0, 3.6, 7.2] : [-3.4, 0, 3.4]) windowBay(b, c, west, glass, random);
  };
  bays(false);
  b.box([-6.4, 4.59, -0.5], [1.8, 0.14, 19], plaster);
  for (const x of [-3.4, 0, 3.4]) b.box([x - 1.43, 2.7, -9.73], [0.2, 5.4, 1.46], plaster);
  b.flush("Masonry, arched transoms");
  const p = (x: number, z: number, offset: number): XYZ => [x, roof(x) - offset, z];
  for (let i = 0; i <= 20; i++) {
    const x = -5.5 + 0.55 * i;
    const skylight = Math.abs(x) < 1.11;
    if (Math.abs(Math.abs(x) - 1.1) < 0.00001) {
      b.box([x, 6.08, 0], [0.057, 0.16, 18.02], steel);
      continue;
    }
    b.box(
      p(x, 0, 0.056),
      [skylight ? 0.057 : 0.09, skylight ? 0.075 : 0.13, 18.02],
      skylight ? steel : ["wood", 0x644a36],
    );
  }
  for (let k = 0; k <= 5; k++) {
    const z = k * 3.6 - 9;
    for (let i = 0; i < 24; i++) {
      const x = -5.5 + (11 * i) / 24,
        x1 = x + 11 / 24;
      const sag = (a: number) => 0.38 + 0.52 * (a / 5.5) ** 6;
      b.rod(p(x, z, 0.1), p(x1, z, 0.1), 0.048, iron, 6);
      b.rod(p(x, z, sag(x)), p(x1, z, sag(x1)), 0.038, iron, 8);
      b.rod(p(x, z, sag(x)), p(x, z, 0.1), 0.016, iron, 6);
      b.rod(p(x, z, i % 2 ? sag(x) : 0.1), p(x1, z, i % 2 ? 0.1 : sag(x1)), 0.018, rust, 6);
      if (i % 4 === 0) b.box(p(x, z, sag(x)), [0.092, 0.12, 0.072], iron);
    }
    for (const x of [-5.32, 5.32]) {
      b.box([x, 3.93, z], [0.17, 1.55, 0.17], plaster);
      b.box([x, 3.69, z], [0.34, 0.15, 0.32], plaster);
      b.rod([x, 3.58, z], [x * 0.77, 4.84, z], 0.05, rust);
    }
  }
  for (let j = 0; j < 26; j++) b.box([0, 6.105, j * 0.704 - 8.9], [2.2, 0.053, 0.032], steel);
  b.flush("Riveted bow trusses and purlins");
  const cloth = [0x993f31, 0x9e8656, 0x345257, 0x8b9781, 0xb9a578];
  for (const z of [-5.65, 4.92]) {
    const rope = (x: number): XYZ => [x, 3.73 + 0.86 * (x / 5.5) ** 2, z + 0.18 * Math.cos(0.6 * x)];
    b.pipe(
      Array.from({ length: 20 }, (_, i) => rope(-5.5 + (i * 11) / 19)),
      0.009,
      rubber,
      5,
    );
    for (let i = 0; i < 25; i++) {
      if (random() < 0.22) continue;
      const x = -5.28 + i * 0.43;
      const tip = rope(x + 0.16);
      tip[1] -= 0.23 + random() * 0.21;
      tip[2] += 0.23 * (random() - 0.5);
      b.face([rope(x), rope(x + 0.32), tip], ["cloth", cloth[Math.floor(random() * 5)]]);
    }
  }
  b.flush("Faded pennants", true, false);
  bays(true);
  for (let j = 0; j < 25; j++)
    for (const x of [-0.825, -0.275, 0.275, 0.825]) {
      if (random() > 0.19) b.box([x, 6.16, j * 0.704 - 8.548], [0.54, 0.007, 0.7], ["glass", 0xf2eee0]);
    }
  const { defines, vertexShader, fragmentShader, uniforms, side, vertexColors } = b.mat;
  const gl = new T.ShaderMaterial({ defines, vertexShader, fragmentShader, uniforms, side, vertexColors });
  gl.transparent = true;
  gl.depthWrite = false;
  gl.forceSinglePass = true;
  b.flush("Cloudy glazing", false, false, gl);
}
export function eastWing(b: Build) {
  for (const z of [-8, -5, -1.4, 1.4, 5, 8]) {
    b.box([3.5, 1.475, z], [0.32, 2.95, 0.32], plaster, undefined, 0.015);
    b.box([3.5, 0.09, z], [0.35, 0.18, 0.35], ["wallTile", 0x69988d]);
    b.box([3.5, 2.8, z], [0.53, 0.295, 0.5], plaster);
    b.box([4.41, 2.84, z], [2.17, 0.205, 0.29], plaster);
    b.rod([3.4, 3.2, z], [3.4, 4.01, z], 0.032, iron);
  }
  b.box([3.4, 4.01, 0], [0.075, 0.07, 18], ["wood", 0x524135]);
  for (let i = -65; i <= 65; i++) b.rod([3.4, 3.2, i * 0.137], [3.4, 3.99, i * 0.137], 0.012, steel, 6);
  for (const z of [-3.25, 3.25]) {
    for (const y of [0.49, 1.01]) b.rod([5.391, y, z - 1.19], [5.391, y, z + 1.26], 0.044, rust);
    for (let i = -16; i <= 16; i++) {
      const u = z + i * 0.071;
      b.box([5.389, 0.755, u], [0.17, 0.62, 0.054], cream, undefined, 0.023);
      b.rod([5.302, 0.492, u], [5.302, 1.01, u], 0.019, cream, 8);
      for (const y of [0.49, 1.01]) b.rod([5.32, y, u - 0.029], [5.32, y, u + 0.029], 0.035, iron, 8);
    }
    b.pipe(
      [
        [5.392, 0.49, z + 1.22],
        [5.39, 0.49, z + 1.36],
        [5.39, 0.57, z + 1.39],
        [5.39, 1.16, z + 1.39],
      ],
      0.023,
      copper,
    );
    const brass: Part = ["brass", 0xb08a4e],
      tap = z + 1.39;
    b.rod([5.39, 1.01, z + 1.235], [5.39, 1.01, tap], 0.024, copper);
    b.rod([5.39, 1.026, tap], [5.39, 1.13, tap], 0.043, brass, 8);
    b.rod([5.39, 1.128, tap], [5.39, 1.155, tap], 0.03, brass, 6);
    b.rod([5.39, 1.078, tap], [5.265, 1.078, tap], 0.014, brass, 10);
    b.add(new T.TorusGeometry(0.074, 0.008, 7, 24), brass, [5.277, 1.078, tap], [0, pi / 2, 0]);
    for (let i = 0; i < 5; i++) {
      const a = (pi * 2 * i) / 5;
      b.rod(
        [5.27, 1.078, tap],
        [5.277, 1.078 + 0.071 * Math.cos(a), tap + 0.071 * Math.sin(a)],
        0.005,
        brass,
        6,
      );
    }
    b.rod([5.258, 1.078, tap], [5.287, 1.078, tap], 0.019, iron, 6);
    // Two wall brackets sit behind the castings, leaving the skirting visible.
    for (const offset of [-0.86, 0.86]) b.box([5.47, 0.84, z + offset], [0.06, 0.43, 0.06], steel);
    plate(b, 0, [5.475, 1.94, z - 0.57], 0.94, 0.238);
    plate(b, 1, [5.475, 1.94, z + 0.61], 0.965, 0.238);
  }
  for (const z of [-0.757, 0.757]) {
    b.box([5.69, 1.185, z], [0.455, 2.37, 0.108], ["paint", 0x405652], undefined, 0.009);
    for (const y of [0.22, 1.17, 2.11]) {
      b.rod([5.47, y, z], [5.47, y + 0.112, z], 0.024, copper);
      b.rod([5.44, y + 0.065, z], [5.51, y + 0.065, z], 0.012, iron);
    }
  }
  b.box([5.69, 2.4, 0], [0.46, 0.1, 1.62], steel);
  b.box([6.57, 1.169, 0.785], [1.34, 2.3, 0.058], ["paint", 0x39635d], undefined, 0.016);
  for (const y of [0.1, 1.14, 2.24]) b.box([6.58, y, 0.743], [1.29, 0.078, 0.029], iron);
  b.rod([7, 1.02, 0.626], [7, 1.02, 0.77], 0.031, iron);
  b.rod([6.82, 1.02, 0.62], [7.01, 1.02, 0.62], 0.023, zinc);
  plate(b, 6, [5.46, 2.575, 0], 1.14, 0.204);
  plate(b, 3, [5.469, 1.92, 6.66], 1.93, 0.26);
  for (let i = 0; i < 3; i++)
    for (const z of [-6.6, 6.6]) {
      b.box([5.3 - i * 0.39, (3 - i) * 0.167, z], [0.38, (3 - i) * 0.334, 2.73], ["wallTile", 0x91b2a4]);
      b.box([5.29 - i * 0.39, (3 - i) * 0.334, z], [0.405, 0.031, 2.72], ["wood", 0x755844]);
    }
  b.flush("East arcade, radiators and open door");
}

export function poolDetails(b: Build) {
  for (const s of [-1, 1]) {
    b.box([s * 3.26, 0.025, 0], [0.154, 0.071, 13.01], turquoise, undefined, 0.014);
    for (const z of [-4.6, 4.6]) {
      if (s < 0 && z > 0) continue;
      for (const u of [z - 0.28, z + 0.28]) {
        b.pipe(
          [
            [s * 3.56, 0.015, u],
            [s * 3.56, 0.436, u],
            [s * 3.514, 0.58, u],
            [s * 3.299, 0.666, u],
            [s * 3.08, 0.562, u],
            [s * 3.046, 0.158, u],
            [s * 3.046, -0.66, u],
            [s * 3.061, -1.002, u],
            [s * 3.19, -1.007, u],
          ],
          0.0205,
          gold,
          12,
        );
        b.rod([s * 3.56, 0.009, u], [s * 3.56, 0.056, u], 0.069, rust);
      }
      for (let i = 0; i < 5; i++)
        b.box([s * 3.04, 0.14 - i * 0.252, z], [0.101, 0.04, 0.556], iron, undefined, 0.013);
    }
    for (let i = -2; i <= 2; i++) {
      const z = i * 2.43,
        y = -0.732 + z * 0.027;
      b.rod([s * 3.151, y, z], [s * 3.2, y, z], 0.126, copper, 28);
      b.rod([s * 3.143, y, z], [s * 3.156, y, z], 0.092, rubber, 28);
      for (let j = -3; j <= 3; j++) {
        const dz = j * 0.023,
          half = Math.sqrt(0.09 ** 2 - dz ** 2);
        b.rod([s * 3.14, y - half, z + dz], [s * 3.14, y + half, z + dz], 0.005, iron, 5);
      }
    }
    plate(b, 2, [s * 3.18, -0.16, -5.6], 0.35, 0.155, (-s * pi) / 2);
  }
  b.box([0, 0.021, -6.56], [6.52, 0.071, 0.154], turquoise);
  b.box([0.71, 0.021, 6.56], [5.05, 0.071, 0.154], turquoise);
  for (let j = -2; j <= 2; j++) {
    const x = 1.2 * j;
    b.box([x, 0.044, -6.86], [0.48, 0.083, 0.54], plaster);
    b.box([x, 0.277, -6.86], [0.22, 0.405, 0.32], ["paint", 0x477d78], undefined, 0.027);
    b.box([x, 0.539, -6.811], [0.495, 0.12, 0.589], cream, [0.06, 0, 0], 0.013);
    plate(b, 10 + j, [x, 0.271, -6.683], 0.162, 0.16, 0);
    b.rod([x - 0.18, 0.417, -6.602], [x + 0.18, 0.417, -6.602], 0.014, steel);
  }
  // The parapet follows the actual sloping tread. A vertical shear keeps
  // both end faces plumb, as in the triangles used by the light baker.
  for (const [width, height, rise, bevel] of [
    [0.12, 0.12, 0.06, 0.003],
    [0.15, 0.058, 0.149, 0.012],
  ]) {
    const piece = new RoundedBoxGeometry(width, height, 2.4, 2, bevel);
    const gradient = (1.45 - 4.1 / 13) / 2.4;
    piece.applyMatrix4(new T.Matrix4().set(1, 0, 0, 0, 0, 1, gradient, 0, 0, 0, 1, 0, 0, 0, 0, 1));
    b.add(piece, width > 0.12 ? turquoise : ["wallTile", 0x84afa3], [-1.8, rise - 1.2 * gradient, 5.3]);
  }

  const random = randomSeed(923);
  // Broken cork floats and a twisted, partly buried lane rope.
  for (let j = 0; j < 34; j++) {
    const x = -1.7 + j * 0.1,
      z = -5.87 + 0.17 * Math.sin(4 * x),
      floor = -1.45 + z / 13;
    const height = 0.017 + 0.027 * random();
    const float = new T.SphereGeometry(1, 10, 6).scale(0.064, height, 0.05);
    b.add(
      float,
      ["paint", j % 6 < 3 ? 0x894535 : 0xc9b990],
      [x, floor + height * 0.65, z],
      [-0.077, 0.3 * Math.cos(4 * x), random() * 0.17],
    );
    if (j % 5 === 0)
      b.rod([x, floor + 0.01, z], [x + 0.17, floor + 0.017, z + 0.06 * Math.cos(4 * x)], 0.009, rubber, 5);
  }
  // Bent remnants of the spectator rail and damp rubble on the old carton footprints.
  for (const [index, x] of [-4.7, -4.02].entries()) {
    b.pipe(
      [
        [x - 0.23, 0.016, 1.21],
        [x - 0.09, 0.048, 1.14],
        [x + 0.13, 0.203 - index * 0.09, 1.18],
        [x + 0.2, 0.16, 1.26],
        [x + 0.08, 0.048, 1.35],
        [x + 0.17, 0.018, 1.46],
      ],
      0.016,
      rust,
    );
    for (let i = 0; i < 12; i++) {
      const h = 0.039 + random() * 0.092;
      const g = new T.DodecahedronGeometry(1).scale(0.052 + random() * 0.11, h, 0.082);
      b.add(
        g,
        ["stone", i % 3 ? 0x958672 : 0x764734],
        [x + (random() - 0.5) * 0.45, h * 0.39, 1.28 + (random() - 0.5) * 0.32],
        [random(), random() * 3, random()],
      );
    }
  }
  for (const [x, z] of [
    [-0.83, 2.18],
    [2.18, -3.06],
    [-2.84, -2.4],
    [2.15, 4.9],
  ]) {
    const y = -1.45 + z / 13;
    b.pipe(
      [
        [x - 0.32, y - 0.01, z - 0.17],
        [x - 0.16, y + 0.039, z - 0.08],
        [x + 0.17, y + 0.044, z + 0.02],
        [x + 0.21, y + 0.082, z + 0.055],
        [x + 0.172, y + 0.095, z + 0.13],
        [x + 0.11, y + 0.015, z + 0.25],
      ],
      0.012,
      rust,
      7,
    );
    for (let i = 0; i < 19; i++) {
      const a = x + (random() - 0.5) * 0.48,
        c = z + (random() - 0.5) * 0.32;
      const mound = new T.DodecahedronGeometry(1, 1);
      const pos = mound.getAttribute("position");
      for (let j = 0; j < pos.count; j++) {
        const px = pos.getX(j),
          pz = pos.getZ(j);
        pos.setY(j, pos.getY(j) * (0.79 + 0.16 * Math.sin(px * 10 + pz * 9) + 0.19 * Math.sin(pz * 8)));
      }
      mound.scale(0.029 + random() * 0.102, 0.009 + random() * 0.027, 0.04 + random() * 0.059);
      mound.computeVertexNormals();
      b.add(mound, ["mud", 0x372c22], [a, -1.45 + c / 13 - 0.004, c], [-0.07677, random() * pi, 0]);
    }
  }
  b.flush("Enamel, ladders and starting blocks");
}
