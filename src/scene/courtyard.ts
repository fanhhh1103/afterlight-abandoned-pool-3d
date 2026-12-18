import * as T from "three";
import { randomSeed, type XYZ } from "../engine/assets";
import { Build, iron, rubber, steel, zinc, type Part } from "./build";

const coping: Part = ["stone", 0xb7ad91];
const clay: Part = ["brick", 0x9f573d];
const bark: Part = ["bark", 0x685541];
const tau = Math.PI * 2;

// Local coordinates along either boundary, with depth increasing outwards.
function frontage(b: Build, west: boolean, random: () => number) {
  const point = (u: number, y: number, d: number): XYZ => (west ? [-d, y, u] : [u, y, -d]);
  const box = (u: number, y: number, d: number, w: number, h: number, t: number, mat: Part) =>
    b.box(point(u, y, d), west ? [t, h, w] : [w, h, t], mat);
  const depth = west ? 12.9 : 15.6;
  const start = west ? -15.6 : -12.9;
  const span = west ? 31 : 25;
  const center = start + span * 0.5;
  box(center, 0.62, depth, span, 1.84, 0.31, clay);
  box(center, 0.01, depth, span, 0.5, 0.36, ["stone", 0x796b55]);
  box(center, 1.58, depth, span, 0.12, 0.43, coping);
  for (let u = start; u < start + span; u += 3.35) {
    box(u, 0.77, depth, 0.41, 2.04, 0.46, ["brick", 0x844632]);
    box(u, 1.83, depth, 0.54, 0.1, 0.57, coping);
    box(u, 1.94, depth, 0.4, 0.13, 0.43, coping);
  }
  // Keep two storeys on the west sun path. Set the slate ridges back
  // behind the eaves so the low sun still clears the facing terrace.
  const slate: Part = ["stone", 0x38404a],
    trim: Part = ["stone", 0xc2b69e],
    gutter: Part = ["iron", 0x464846];
  const bricks = [0x914936, 0xa65c43, 0x814037, 0xb66a49, 0x924634, 0x6d3930];
  for (let i = 0; i < 6; i++) {
    const u = -25 + 9 * i,
      d = (west ? 26 : 24) + random();
    const floors = west && i > 0 && i < 4 ? 2 : random() < 0.5 ? 3 : 4;
    const top = 2.85 * floors + 0.4,
      ridge = top + 1.85 + 0.8 * random(),
      facade: Part = ["brick", bricks[west ? i : 5 - i]];
    box(u, top / 2 - 0.25, d + 3, 9, top + 0.5, 6, facade);
    box(u, top - 0.08, d + 2.89, 9, 0.18, 6.26, trim);
    box(u, top, d - 0.26, 9, 0.12, 0.18, gutter);
    box(u - 4.26, top / 2, d - 0.1, 0.094, top, 0.11, gutter);
    for (const side of [-1, 1]) {
      const x = u + side * 4.5;
      b.face([point(x, top, d), point(x, ridge, d + 3), point(x, top, d + 6)], facade);
      const eave = d + 3 + side * 3.29;
      b.face(
        [
          point(u - 4.5, top, eave),
          point(u + 4.5, top, eave),
          point(u + 4.5, ridge, d + 3),
          point(u - 4.5, ridge, d + 3),
        ],
        slate,
      );
    }
    box(u, ridge, d + 3, 9, 0.085, 0.145, gutter);
    const chimney = u + (i % 2 ? -3.8 : 3.8);
    box(chimney, (ridge + top) / 2, d + 2.45, 0.72, ridge - top + 0.96, 0.81, facade);
    box(chimney, ridge + 0.51, d + 2.45, 0.81, 0.12, 0.91, trim);
    for (const shift of [-0.18, 0.18]) box(chimney + shift, ridge + 0.79, d + 2.45, 0.2, 0.46, 0.21, clay);
    const shutter: Part = ["wood", i % 2 ? 0x496258 : 0x4d5661];
    for (let floor = 0; floor < floors; floor++) {
      const y = floor * 2.85 + 1.71;
      if (floor === 1) box(u, y - 1.36, d - 0.054, 9, 0.13, 0.18, trim);
      for (let j = -1; j <= 1; j++) {
        const x = u + j * 2.68;
        const pane: Part = ["paint", random() < 0.2 ? 0xa99879 : random() < 0.48 ? 0x34434b : 0x20272d];
        box(x, y, d - 0.028, 1.18, 1.88, 0.07, pane);
        box(x, y, d - 0.105, 0.066, 1.88, 0.069, trim);
        box(x, y + 0.41, d - 0.106, 1.18, 0.063, 0.067, trim);
        box(x, y - 1, d - 0.125, 1.5, 0.15, 0.31, trim);
        box(x, y + 1, d - 0.09, 1.43, 0.16, 0.22, trim);
        const shutters = random() < 0.33;
        for (const side of [-1, 1]) {
          box(x + side * 0.61, y, d - 0.073, 0.091, 1.91, 0.17, trim);
          if (shutters) box(x + side * 0.935, y, d - 0.074, 0.52, 1.89, 0.12, shutter);
        }
      }
    }
    // Recessed dormer cheeks meet the sloping front plane.
    for (const shift of i % 2 ? [-2.68, 0, 2.68] : [-1.73, 1.73]) {
      const x = u + shift;
      box(x, top + 0.7, d + 1.14, 1.08, 1.19, 1.81, slate);
      box(x, top + 0.78, d + 0.2, 0.81, 0.94, 0.12, trim);
      box(x, top + 0.78, d + 0.12, 0.66, 0.81, 0.053, ["paint", 0x2d363a]);
      box(x, top + 1.31, d + 1.03, 1.22, 0.105, 2.01, gutter);
    }
  }
}

function lightingRig(b: Build) {
  const z = -13.9,
    height = 6.05;
  for (const x of [-9, 6]) {
    for (const offset of [-0.18, 0.18])
      b.rod([x + offset, -0.25, z], [x + offset, height, z], 0.061, steel, 6);
    for (let k = 0; k < 9; k++) {
      const s = k % 2 ? 0.18 : -0.18;
      b.rod([x + s, k * 0.67, z], [x - s, (k + 1) * 0.67, z], 0.024, iron, 5);
    }
  }
  for (const [y, d] of [
    [height, z - 0.2],
    [height, z + 0.2],
    [height + 0.46, z],
  ]) {
    b.rod([-9.35, y, d], [6.35, y, d], 0.046, zinc, 7);
  }
  for (let i = 0; i < 25; i++) {
    const x = -9 + i * 0.6;
    for (const d of [-0.2, 0.2]) {
      const a: XYZ = [x, height + (i % 2 ? 0.46 : 0), z + (i % 2 ? 0 : d)];
      const end: XYZ = [x + 0.6, height + (i % 2 ? 0 : 0.46), z + (i % 2 ? d : 0)];
      b.rod(a, end, 0.02, zinc, 5);
    }
  }
  for (const x of [-7.3, -4, 1.2, 4.3]) {
    b.rod([x, height, z + 0.18], [x, height - 0.52, z + 0.18], 0.035, iron);
    b.rod([x, height - 0.39, z - 0.1], [x, height - 0.65, z + 0.42], 0.13, steel, 10, 0.26);
    b.rod([x, height - 0.65, z + 0.42], [x, height - 0.66, z + 0.44], 0.21, ["paint", 0xbeb698], 10);
    b.box([x, height - 0.35, z + 0.33], [0.54, 0.028, 0.47], steel);
  }
  b.pipe(
    [
      [-9, height, z],
      [-4, 5.02, z],
      [1.2, 4.8, z],
      [6, height, z],
    ],
    0.023,
    rubber,
    5,
  );
}

// Keep foliage and thin shoots indexed in a single batch.
function trees(b: Build, random: () => number) {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const twigs: number[] = [];
  const twig = (base: T.Vector3, tip: T.Vector3, width: number) => {
    const side = new T.Vector3()
      .subVectors(tip, base)
      .cross(new T.Vector3(0.67, 0.1, 0.73))
      .setLength(width);
    twigs.push(...base.clone().add(side).toArray(), ...base.clone().sub(side).toArray(), ...tip.toArray());
  };
  const shades = [0x39462a, 0x676e2b, 0x77843b, 0x827838, 0x425528, 0x516439, 0x91a34c].map(
    (c) => new T.Color(c),
  );
  const autumn = [0xae7028, 0xb89839, 0x975127].map((c) => new T.Color(c));
  const ivy = [0x354e30, 0x586a2a, 0x243d23].map((c) => new T.Color(c));
  const leaf = (
    base: T.Vector3,
    length: number,
    angle: number,
    tilt: number,
    tint: T.Color,
    broad = false,
  ) => {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const reach = length / Math.hypot(1, tilt);
    const radius = length * ((broad ? 0.36 : 0.19) + random() * 0.12);
    const roll = random() * 1.3 - 0.65;
    const bend = 0.09 + random() * 0.29;
    const value = 0.63 + random() * 0.57;
    const i = positions.length / 3;
    // A bent asymmetric blade with a tapered tip, still four triangles.
    const edge = (t: number, side: number) => {
      const w = radius * side;
      positions.push(
        base.x + c * reach * t - s * w,
        base.y + tilt * reach * t + roll * w - length * (bend * t * t + 0.05 * Math.abs(side)),
        base.z + s * reach * t + c * w,
      );
      const light = value * (0.58 + 0.56 * t + 0.18 * side);
      colors.push(tint.r * light, tint.g * light, tint.b * light);
    };
    const shoulder = broad ? 0.12 : 0.21 + random() * 0.11;
    edge(0, 0);
    edge(shoulder, 0.9);
    edge(0.54 + random() * 0.17, 0.82);
    edge(1, 0);
    edge(0.67 + random() * 0.09, -0.67);
    edge(shoulder + 0.09, -1);
    indices.push(i, i + 1, i + 5, i + 1, i + 2, i + 5, i + 5, i + 2, i + 4, i + 2, i + 3, i + 4);
  };
  // Groups of leaves share a shoot and a colour family. Keep a broad slot
  // between the canopies opposite the middle west window for the setting sun.
  const grove = [
    [-8.4, -10.6, 4.9, 1.76],
    [-10.5, -5.8, 5.6, 2.34],
    [-8.7, 1.46, 4.65, 1.8],
    [-11.4, 7.58, 5.27, 2.4],
    [-7.43, 9.48, 4.2, 1.54],
    [-4.82, -12.5, 4.32, 1.86],
    [0.84, -12.26, 5.12, 2.13],
    [5.3, -11.9, 4.01, 1.65],
    // Young trees between the windows and the taller crowns.
    [-6.98, -6.37, 3.06, 0.82],
    [-7.12, 3.59, 2.34, 0.99],
    [-6.83, 7.48, 2.73, 0.75],
    [-2.54, -10.48, 2.62, 0.87],
  ];
  for (const [x, z, h, radius] of grove) {
    const young = h < 3.5,
      scale = young ? 0.29 : 1;
    const base = new T.Vector3(x, -0.31, z);
    const knee = new T.Vector3(x + random() * 0.4 - 0.2, h * 0.33, z + random() * 0.56 - 0.28);
    const fork = new T.Vector3(knee.x + random() * 0.45 - 0.225, h * 0.5, knee.z - 0.2);
    b.rod(base.toArray(), knee.toArray(), 0.19 * scale, bark, 8, 0.119 * scale);
    b.rod(knee.toArray(), fork.toArray(), 0.122 * scale, bark, 8, 0.093 * scale);
    for (let j = 0; j < 8; j += young ? 2 : 1) {
      const azimuth = j * 2.39996 + random() * 0.4;
      const outward = new T.Vector3(Math.sin(azimuth), 0, Math.cos(azimuth));
      const origin = knee.clone().lerp(fork, 0.41 + j * 0.08);
      const middle = origin.clone().addScaledVector(outward, radius * (0.22 + random() * 0.28));
      middle.y += h * (0.1 + j * 0.025);
      b.rod(origin.toArray(), middle.toArray(), 0.068 * scale, bark, 6, 0.039 * scale);
      for (let k = 0; k < 3; k += young ? 2 : 1) {
        const branch = outward.clone().applyAxisAngle(new T.Vector3(0, 1, 0), (k - 1) * 0.72);
        const end = middle.clone().addScaledVector(branch, radius * (0.26 + random() * 0.32));
        end.y += h * (0.09 + random() * 0.16);
        b.rod(middle.toArray(), end.toArray(), 0.039 * scale, bark, 5, 0.009 * scale);
        const palette = random() < 0.15 ? autumn : shades;
        const shoots = young ? 4 : 5 + Math.floor(3 * random());
        for (let shoot = 0; shoot < shoots; shoot++) {
          const anchor = end
            .clone()
            .add(new T.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(radius * 0.48));
          const angle = Math.atan2(branch.z, branch.x) + (random() - 0.5) * 2.4;
          const tip = anchor
            .clone()
            .addScaledVector(
              new T.Vector3(Math.cos(angle), random() - 0.59, Math.sin(angle)),
              0.21 + 0.21 * random(),
            );
          twig(end, anchor, 0.009);
          twig(anchor, tip, 0.005);
          const tint = palette[Math.floor(random() * palette.length)];
          const count = 6 + Math.floor(3 * random());
          for (let n = 0; n < count; n++) {
            const t = n / (count - 1);
            const p = anchor.clone().lerp(tip, t);
            const fan = (n % 2 ? 1 : -1) * (1.5 - 1.09 * t + 0.4 * random());
            leaf(p, (0.13 + random() * 0.12) * (1 - 0.27 * t), angle + fan, random() * 1.56 - 0.47, tint);
          }
        }
      }
    }
  }
  // Climbing stems hug the masonry, while lighter tendrils hang from
  // broken upper panes. Leave the centre of the west light path open.
  const vine = (west: boolean, u: number, y: number, steps: number, direction: number) => {
    const phase = random() * tau;
    const point = (depth: number) => (west ? new T.Vector3(-depth, y, u) : new T.Vector3(u, y, -depth));
    const wall = west ? 5.5 : 9;
    let p = point(wall);
    const tint = ivy[Math.floor(random() * ivy.length)];
    for (let i = 0; i < steps; i++) {
      y += direction * (0.064 + random() * 0.048);
      u += 0.046 * Math.sin(phase + i * 0.43) + 0.077 * (random() - 0.5);
      const next = point(wall + 0.14 + 0.084 * Math.sin(phase + 0.28 * i));
      b.rod(p.toArray(), next.toArray(), 0.009, bark, 4, 0.007);
      const angle = (west ? 0 : Math.PI * 0.5) + (i % 2 ? 1 : -1) * (1.24 + 0.63 * random());
      const tip = next
        .clone()
        .addScaledVector(new T.Vector3(Math.cos(angle), -0.25, Math.sin(angle)), 0.06 + random() * 0.18);
      twig(next, tip, 0.004);
      for (let j = 0; j < 3; j++) {
        const at = next.clone().lerp(tip, j / 2);
        leaf(at, 0.064 + random() * 0.095, angle + (j % 2 ? 0.84 : -0.85), random() - 0.65, tint, true);
      }
      p = next;
    }
  };
  for (const u of [-8.52, -4.94, 1.42, 5.06, 8.44]) vine(true, u, 0.23, 17 + Math.floor(22 * random()), 1);
  for (const u of [-7.82, -2.6, 4.42, 6.38]) vine(true, u, 4.48, 7 + Math.floor(10 * random()), -1);
  vine(false, -4.49, 0.23, 36, 1);
  vine(false, 0.87, 4.37, 15, -1);
  const stems = new T.BufferGeometry();
  stems.setAttribute("position", new T.Float32BufferAttribute(twigs, 3));
  b.add(stems, bark);
  const foliage = new T.BufferGeometry();
  foliage.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  foliage.setIndex(indices);
  b.add(foliage, ["leaf", 0xffffff]);
  foliage.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
}

export function courtyard(b: Build): void {
  const random = randomSeed(197904);
  const path: Part = ["stone", 0x918675];
  b.box([-17, -0.4, 1], [23, 0.26, 30], path);
  b.box([3, -0.4, -17], [17, 0.26, 16], path);
  b.box([-17, -0.4, -19.5], [23, 0.26, 11], path);
  b.box([-9.3, 0.62, 15.4], [7.5, 1.84, 0.31], clay);
  b.box([11.9, 0.62, -12.3], [0.31, 1.84, 6.6], clay);
  frontage(b, true, random);
  frontage(b, false, random);
  lightingRig(b);
  b.flush("Courtyard", true, false);
  trees(b, random);
  b.flush("Plane trees and ivy", true, false);
}
