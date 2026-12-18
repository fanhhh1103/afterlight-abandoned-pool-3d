import * as T from "three";
import type { XYZ } from "../engine/assets";
import { Build, copper, cream, iron, rubber, steel, zinc, type Part } from "./build";
import { plate } from "./enamel";

const pi = Math.PI;
const graphite: Part = ["iron", 0x3c4240],
  enamel: Part = ["paint", 0x9e3324],
  brass: Part = ["brass", 0xb68a51];
const black: Part = ["rubber", 0x171919],
  olive: Part = ["paint", 0x595e53];
const green: Part = ["bulb", 0x479959],
  amber: Part = ["bulb", 0xb3732b],
  red: Part = ["bulb", 0x9d2818];

// Local coordinates in the plane of the pressure dial. Both banks face the approaching operator.
function instruments(b: Build, x: number, side: number, index: number) {
  const yaw = side > 0 ? -pi * 0.75 : -pi * 0.25,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  const p = (r: number, y: number, u = 0): XYZ => [x + s * r + c * u, y, side * 1.24 + c * r - s * u];
  b.box(p(0.424, 1.13), [0.418, 0.093, 0.063], graphite, [0, yaw, 0]);
  plate(b, side === 1 ? 5 : 4, p(0.459, 1.13), 0.432, 0.08, yaw);
  const y = 1.49 + 0.043 * side + 0.047 * Math.sin(index * 2.4);
  const radius = 0.108 * 0.58;
  b.pipe([p(0.413, y - 0.157), p(0.486, y - 0.157), p(0.502, y - 0.122), p(0.502, y - 0.044)], 0.008, copper);
  b.rod(p(0.502, y - 0.082), p(0.502, y - 0.05), 0.016, brass, 6);
  b.rod(p(0.473, y), p(0.527, y), radius, graphite, 24);
  b.rod(p(0.524, y), p(0.539, y), radius, brass, 32);
  b.add(new T.TorusGeometry(0.056, 0.0065, 8, 32), brass, p(0.54, y), [0, yaw, 0]);
  b.add(new T.CircleGeometry(0.054, 40), ["dial", 0xd6cbaa], p(0.54, y), [0, yaw, 0]);
  for (let i = 0; i <= 24; i++) {
    const a = pi * (i / 18 - 2 / 3),
      r = i % 4 === 0 ? 0.036 : 0.043;
    const tick = (rad: number, w: number) =>
      p(0.5406, y + rad * Math.cos(a) - w * Math.sin(a), rad * Math.sin(a) + w * Math.cos(a));
    b.face(
      [tick(0.048, -0.0011), tick(0.048, 0.0011), tick(r, 0.00075), tick(r, -0.00075)],
      i > 19 ? enamel : rubber,
    );
  }
  const angle = -0.46 + 0.44 * index + side * 0.27;
  b.rod(p(0.542, y), p(0.542, y + 0.041 * Math.cos(angle), 0.041 * Math.sin(angle)), 0.00145, enamel, 5);
  b.rod(p(0.541, y), p(0.545, y), 0.005, steel, 9);
  b.rod(p(0.428, y - 0.156), p(0.466, y - 0.156), 0.018, zinc, 6);
}

function filter(b: Build, x: number, side: number, index: number) {
  const z = 1.24 * side;
  const cast: Part = ["iron", [0x596b63, 0x657477, 0x7b6a54][(index + (side > 0 ? 1 : 0)) % 3]];
  const profile = [
    [0, 0.12],
    [0.23, 0.12],
    [0.36, 0.19],
    [0.424, 0.28],
    [0.45, 0.42],
    [0.45, 1.77],
    [0.43, 1.87],
    [0.38, 1.97],
    [0.29, 2.06],
    [0.15, 2.115],
    [0, 2.115],
  ].map(([r, y]) => new T.Vector2(r, y));
  b.add(new T.LatheGeometry(profile, 24), cast, [x, 0, z]);
  for (const offset of [-0.25, 0.25]) {
    b.box([x + offset, 0.127, z], [0.11, 0.254, 0.53], graphite);
    b.box([x + offset, 0.03, z], [0.18, 0.06, 0.61], iron);
  }
  for (const y of [0.42, 1.76]) {
    b.rod([x, y - 0.023, z], [x, y + 0.023, z], 0.463, steel, 24);
    b.rod([x, y - 0.005, z], [x, y + 0.005, z], 0.47, graphite, 24);
    for (let j = -4; j <= 4; j++) {
      const u = x + 0.457 * Math.sin((j * pi) / 9),
        v = z - side * 0.457 * Math.cos((j * pi) / 9);
      b.rod([u, y - 0.032, v], [u, y + 0.034, v], 0.011, zinc, 6);
    }
  }
  b.rod([x, 2.087, z], [x, 2.15, z], 0.175, steel, 16);
  b.rod([x, 2.15, z], [x, 2.55, z], 0.07, copper, 12);
  b.rod([x, 2.27, z], [x, 2.323, z], 0.112, iron, 14);
  instruments(b, x, side, index);

  // Bypass riser, flanged isolation valve and cast handwheel.
  const u = x + 0.66;
  b.rod([u, 0.24, z], [u, 2.54, z], 0.065, copper, 12);
  b.rod([x + 0.39, 0.64, z], [u, 0.64, z], 0.075, cast, 10);
  b.rod([u, 0.88, z], [u, 1.21, z], 0.114, cast, 12);
  for (const y of [0.89, 1.2, 2.18]) {
    b.rod([u, y - 0.036, z], [u, y + 0.036, z], 0.129, steel, 14);
    b.rod([u, y - 0.006, z], [u, y + 0.006, z], 0.132, rubber, 14);
    for (const dx of [-0.077, 0, 0.077]) {
      const dz = side * Math.sqrt(0.105 ** 2 - dx ** 2);
      b.rod([u + dx, y + 0.036, z - dz], [u + dx, y + 0.05, z - dz], 0.013, brass, 6);
    }
  }
  const wheelZ = 0.788 * side,
    y = 1.04;
  b.rod([u, y, z], [u, y, 0.992 * side], 0.096, cast, 12, 0.055);
  b.rod([u, y, side], [u, y, wheelZ], 0.022, brass, 9);
  b.add(new T.TorusGeometry(0.155, 0.016, 6, 20), enamel, [u, y, wheelZ]);
  for (let k = 0; k < 3; k++) {
    const angle = (k * pi) / 3 + index * 0.19;
    b.box([u, y, wheelZ], [0.306, 0.019, 0.016], enamel, [0, 0, angle]);
  }
  b.rod([u, y, 0.815 * side], [u, y, 0.763 * side], 0.039, enamel, 12);
  b.rod([u, y, 0.763 * side], [u, y, 0.75 * side], 0.023, brass, 6);
}

function mains(b: Build, side: number) {
  for (const [y, z, r, mat] of [
    [0.24, 1.24, 0.098, graphite],
    [2.54, 1.24, 0.103, copper],
    [2.75, 1.46, 0.073, iron],
    [2.86, 1.14, 0.042, zinc],
    [2.84, 0.99, 0.033, copper],
  ] as const) {
    b.rod([5.91, y, z * side], [15.4, y, z * side], r, mat, 12);
    for (const x of [6.72, 9.1, 11.41, 13.68]) {
      b.rod([x - 0.033, y, z * side], [x + 0.033, y, z * side], r * 1.33, steel, 12);
    }
  }
  for (const x of [6.72, 9.1, 11.41, 13.68]) {
    b.box([x, 2.368, side * 1.24], [0.06, 0.074, 0.92], graphite);
    b.rod([x, 2.36, side * 0.81], [x, 3.2, side * 0.81], 0.013, zinc, 6);
    b.box([x, 2.37, side * 1.675], [0.14, 0.31, 0.044], iron);
    b.box([x, 2.989, side * 0.575], [0.051, 0.04, 0.345], steel);
    b.rod([x, 3, side * 0.56], [x, 3.2, side * 0.56], 0.015, iron, 6);
  }
  for (const z of [0.44, 0.695]) b.box([10.56, 3.026, z * side], [9.32, 0.09, 0.024], iron);
  if (side < 0) {
    // The return bank has an extra loop to the pressure relief line.
    b.pipe(
      [
        [8.25, 2.55, -1.24],
        [8.56, 2.37, -1.06],
        [8.59, 1.13, -0.97],
        [8.8, 0.88, -0.93],
        [9.1, 0.91, -1.13],
        [9.18, 1.7, -1.24],
        [9.36, 1.92, -1.26],
      ],
      0.032,
      copper,
    );
    for (const y of [1.55, 2.04]) b.rod([8.59, y, -0.96], [8.59, y + 0.04, -0.96], 0.049, brass, 8);
  }
  for (let i = 0; i < (side < 0 ? 3 : 4); i++) {
    const points: XYZ[] = [];
    for (let j = 0; j <= 16; j++) {
      const x = 5.95 + 0.575 * j;
      const drop =
        Math.sin(j * pi * 0.25 + side * 0.14 * i) ** 2 * (side > 0 ? 0.075 + i * 0.033 : 0.136 + i * 0.074);
      points.push([x, 3.033 - drop, (0.479 + i * 0.061) * side]);
    }
    b.pipe(points, 0.019, i === 1 ? copper : rubber, 5);
  }
  b.pipe(
    [
      [10.6, 3, 0.57 * side],
      [10.84, 2.75, 0.59 * side],
      [11.28, 2.53, 0.72 * side],
      [11.7, 2.8, side],
      [11.86, 3.17, 1.24 * side],
    ],
    0.016,
    rubber,
    6,
  );
  b.rod([13.63, 0.05, 1.49 * side], [13.63, 2.78, 1.49 * side], 0.088, iron, 12);
  b.box([13.63, 1.78, 1.39 * side], [0.5, 0.073, 0.076], graphite);
  plate(b, 13, [13.63, 1.78, 1.346 * side], 0.55, 0.097, side === 1 ? pi : 0);
}

function fittings(b: Build) {
  for (const [x, w] of [
    [6.275, 0.45],
    [13.55, 0.5],
  ]) {
    b.box([x, 0.002, 0], [w, 0.004, 1.48], black);
    for (const z of [-0.72, -0.36, 0, 0.36, 0.72]) b.box([x, 0.008, z], [w, 0.012, 0.022], steel);
    for (let j = 0; j < 14; j++) b.box([x + ((j - 6.5) * w) / 14, 0.012, 0], [0.016, 0.016, 1.48], iron);
  }
  for (const x of [7.3, 10.4, 13.5]) {
    b.rod([x, 3.088, 0], [x, 3.2, 0], 0.033, iron, 10);
    b.rod([x, 3.035, 0], [x, 3.136, 0], 0.156, graphite, 16, 0.065);
    b.rod([x, 3.013, 0], [x, 3.035, 0], 0.175, zinc, 16);
    b.ball([x, 2.944, 0], [0.087, 0.111, 0.087], ["bulb", x === 10.4 ? 0xffbd75 : 0xc9ecf4]);
    b.rod([x, 2.821, 0], [x, 2.845, 0], 0.086, steel, 12);
    for (let j = 0; j < 8; j++) {
      const c = Math.cos((j * pi) / 4),
        s = Math.sin((j * pi) / 4);
      b.rod([x + c * 0.08, 2.83, s * 0.08], [x + c * 0.127, 3.015, s * 0.127], 0.006, graphite, 5);
    }
    b.add(new T.TorusGeometry(0.108, 0.005, 5, 16), graphite, [x, 2.933, 0], [pi / 2, 0, 0]);
  }
}

const rows = [1.286, 1.891],
  columns = [-0.69, 0, 0.69];
function tubeCabinet(b: Build, y: number, z: number, index: number) {
  const frame: Part = index === 2 || index === 3 ? olive : ["paint", index === 4 ? 0x464947 : 0x333735];
  b.box([14.755, y - 0.02, z], [0.608, 0.572, 0.664], frame, undefined, 0.022);
  // A raised bezel, a dark inner gasket and a ventilated metal hood.
  b.box([14.44, y, z], [0.067, 0.458, 0.614], graphite, undefined, 0.026);
  b.box([14.408, y, z], [0.024, 0.426, 0.579], black, undefined, 0.019);
  b.box([14.402, y + 0.237, z], [0.113, 0.018, 0.62], frame);
  for (const side of [-1, 1]) {
    b.box([14.419, y, z + side * 0.315], [0.079, 0.451, 0.014], frame);
    b.rod([14.431, y - 0.266, z + side * 0.306], [14.451, y - 0.266, z + side * 0.306], 0.006, zinc, 6);
  }
  const panel = y - 0.261;
  for (let i = 0; i < 10; i++) b.box([14.448, panel, z - 0.235 + i * 0.012], [0.011, 0.038, 0.005], black);
  b.box([14.436, panel, z - 0.058], [0.029, 0.038, 0.066], black);
  b.box([14.412, panel, z - 0.058], [0.02, 0.018, 0.047], zinc);
  b.rod([14.429, panel, z + 0.004], [14.45, panel, z + 0.004], 0.008, index % 3 === 0 ? amber : green, 9);
  for (let j = 0; j < 3; j++) {
    const u = z + 0.111 + j * 0.064;
    b.rod([14.401, panel, u], [14.454, panel, u], 0.022, rubber, 12);
    b.rod([14.399, panel, u], [14.404, panel, u], 0.017, iron, 12);
    b.box([14.397, panel, u], [0.003, 0.025, 0.002], cream, [0.47 * (index - j), 0, 0]);
  }
}

function rack(b: Build) {
  b.box([15.119, 1.138, 0], [0.344, 2.198, 2.16], graphite);
  for (const z of [-1.085, 1.085]) b.box([14.854, 1.138, z], [0.847, 2.198, 0.023], graphite);
  b.box([14.737, 0.07, 0], [0.97, 0.14, 2.19], rubber);
  for (const z of [-1.061, -0.345, 0.345, 1.061]) {
    b.box([14.418, 1.144, z], [0.095, 2.218, 0.026], steel);
    for (const y of [0.205, 0.639, 0.978, 1.574, 2.164]) b.rod([14.36, y, z], [14.375, y, z], 0.009, zinc, 6);
  }
  for (const y of [0.146, 0.957, 1.57, 2.19]) b.box([14.656, y, 0], [0.674, 0.026, 2.181], iron);
  b.box([14.66, 2.227, 0], [0.79, 0.038, 2.204], zinc);
  for (const [row, y] of rows.entries())
    for (const [col, z] of columns.entries()) tubeCabinet(b, y, z, row * 3 + col);

  // Three tape decks above a bank of pull-out filter panels.
  for (const [index, z] of columns.entries()) {
    const panel: Part = index === 1 ? ["paint", 0x979081] : olive;
    b.box([14.422, 0.436, z], [0.121, 0.535, 0.638], panel);
    b.box([14.422, 0.824, z], [0.142, 0.224, 0.638], graphite);
    b.box([14.349, 0.849, z - 0.113], [0.02, 0.091, 0.326], black);
    b.box([14.337, 0.854, z - 0.113], [0.012, 0.06, 0.298], rubber);
    b.box([14.329, 0.848, z - 0.113], [0.006, 0.01, 0.289], steel);
    for (let i = 0; i < 6; i++) {
      b.box([14.334, 0.767, z - 0.247 + 0.044 * i], [0.042, 0.023, 0.036], i === 4 ? enamel : zinc);
      b.box(
        [14.338, 0.857, z + 0.106 + 0.026 * i],
        [0.033, 0.018, 0.011],
        (index + i) % 4 === 0 ? amber : green,
      );
    }
    b.box([14.342, 0.79, z + 0.17], [0.023, 0.038, 0.186], black);
    for (let j = 0; j < 9; j++) b.box([14.356, 0.31 + j * 0.032, z], [0.017, 0.013, 0.454], rubber);
    for (const side of [-1, 1]) {
      const u = z + side * 0.276;
      b.rod([14.268, 0.319, u], [14.268, 0.559, u], 0.018, iron, 8);
      for (const y of [0.319, 0.559]) b.rod([14.268, y, u], [14.37, y, u], 0.017, zinc, 8);
    }
    if (index === 1) {
      plate(b, 14, [14.344, 0.633, z], 0.385, 0.065);
    } else {
      for (let j = 0; j < 4; j++)
        b.rod(
          [14.34, 0.632, z + 0.169 - j * 0.055],
          [14.37, 0.632, z + 0.169 - j * 0.055],
          0.012,
          j === 0 ? red : black,
          9,
        );
    }
  }
  for (const side of [-1, 1]) {
    // Trunk feeds entering the cabinet, plus the loose service loop beside the decks.
    for (let i = 0; i < 3; i++) {
      const z = side * (0.47 + 0.063 * i);
      b.pipe(
        [
          [14.51, 3.035, z],
          [14.914, 3, z],
          [15.116, 2.79, z],
          [14.94, 2.24, z + 0.115 * side],
        ],
        0.023,
        rubber,
        6,
      );
    }
    b.pipe(
      [
        [14.78, 1.92, 1.074 * side],
        [14.61, 1.67, 1.22 * side],
        [14.39, 0.66, 1.27 * side],
        [14.57, 0.411, 1.17 * side],
        [14.73, 0.61, 1.076 * side],
      ],
      0.022,
      black,
      6,
    );
  }
}

function screens(b: Build) {
  const tints = [0xc8f6e1, 0xbaf2ca, 0xffc573, 0xe8b66d, 0xcdffdf, 0xb1dfcc];
  for (const [row, y] of rows.entries())
    for (const [col, z] of columns.entries()) {
      const g = new T.PlaneGeometry(1, 1, 16, 12);
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) * 2,
          v = p.getY(i) * 2;
        // Squared-off glass corners and a shallow compound curve. Leave UVs intact.
        p.setXYZ(
          i,
          0.273 * u * (1 - 0.056 * v ** 6),
          0.198 * v * (1 - 0.077 * u ** 6),
          0.031 * (1 - 0.56 * u * u - 0.44 * v * v),
        );
      }
      g.computeVertexNormals();
      b.add(g, ["screen", tints[row * 3 + col]], [14.39, y, z], [0, -pi / 2, 0]);
    }
}

export function plant(b: Build) {
  for (const side of [-1, 1]) {
    for (const [i, x] of [7.6, 9.9, 12.2].entries()) filter(b, x, side, i);
    mains(b, side);
    b.flush("Sand filters and pressure mains " + side);
  }
  fittings(b);
  b.flush("Grates and cage lamps");
  rack(b);
  b.flush("Video switchboard and tube housings");
  screens(b);
  const monitors = b.flush("CRT screens", false, false);
  return monitors;
}
