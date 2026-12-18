import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { kinds, type Surface } from "../engine/materials/kinds";
import { randomSeed, type XYZ, type Atlas } from "../engine/assets";

export type Part = [Surface, number | T.Color];
export const iron: Part = ["iron", 0x776853],
  rubber: Part = ["rubber", 0x292626],
  copper: Part = ["brass", 0xae6844],
  steel: Part = ["iron", 0x584e41],
  cream: Part = ["paint", 0xe0d5b7],
  zinc: Part = ["iron", 0x89928b],
  plaster: Part = ["plaster", 0xb9b09b],
  turquoise: Part = ["tile", 0x8abeb2];
const base: Record<string, number> = {
  poolFloor: 0xa1d0c1,
  poolWall: 0x9ecdc0,
  deck: 0xcabda3,
  west: 0xc6bda9,
  east: 0xb9c8b0,
  end: 0xcac0ab,
  ceiling: 0xb7a891,
  balcony: 0xb9b6a6,
  door: 0x657776,
  corridorFloor: 0x818884,
  corridorWall: 0x9fa4a0,
  corridorCeiling: 0x888888,
  ramp: 0xb9d9c9,
};
const Y = new T.Vector3(0, 1, 0);
const vec = (p: XYZ) => new T.Vector3(...p);
export class Build {
  private pieces: T.BufferGeometry[] = [];
  readonly colliders: T.Mesh[] = [];
  constructor(
    readonly scene: T.Scene,
    readonly mat: T.ShaderMaterial,
  ) {}
  add(g: T.BufferGeometry, part: Part, at?: XYZ, rotation?: XYZ | T.Quaternion) {
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    if (rotation)
      g.applyQuaternion(
        rotation instanceof T.Quaternion
          ? rotation
          : new T.Quaternion().setFromEuler(new T.Euler(...rotation)),
      );
    if (at) g.translate(...at);
    const n = g.getAttribute("position").count,
      color = new T.Color(part[1]);
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.toArray(colors, i * 3);
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    g.setAttribute("surface", new T.BufferAttribute(new Float32Array(n).fill(kinds[part[0]]), 1));
    for (const key of ["uv", "uv2"])
      if (!g.getAttribute(key)) g.setAttribute(key, new T.BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
    this.pieces.push(g);
  }
  box(at: XYZ, size: XYZ, part: Part, rotation?: XYZ, bevel = 0) {
    const g = bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new T.BoxGeometry(...size);
    this.add(g, part, at, rotation);
  }
  rod(a: XYZ, b: XYZ, r: number, part: Part, count = 9, end = r) {
    const axis = vec(b).sub(vec(a));
    const mid = vec(a).lerp(vec(b), 0.5).toArray();
    this.add(
      new T.CylinderGeometry(end, r, axis.length(), count),
      part,
      mid,
      new T.Quaternion().setFromUnitVectors(Y, axis.normalize()),
    );
  }
  pipe(points: XYZ[], r: number, part: Part, sides = 9) {
    const curve = new T.CatmullRomCurve3(points.map(vec));
    this.add(new T.TubeGeometry(curve, Math.max(8, points.length * 4), r, sides), part);
  }
  ball(at: XYZ, scale: XYZ, part: Part) {
    this.add(new T.SphereGeometry(1, 14, 10).scale(...scale), part, at);
  }
  face(points: XYZ[], part: Part) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(points.flat(), 3));
    g.setIndex(points.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]);
    this.add(g, part);
  }
  // Opaque static parts are drawn in regional batches. Shadow and radio-ray
  // membership is independent of the player's room and portal position.
  flush(name: string, shadow = true, solid = true, material = this.mat) {
    if (!this.pieces.length) throw Error("Empty batch " + name);
    const m = new T.Mesh(mergeGeometries(this.pieces), material);
    m.name = name;
    if (shadow) m.layers.enable(1);
    if (solid) this.colliders.push(m);
    m.geometry.computeBoundingSphere();
    this.scene.add(m);
    this.pieces = [];
    return m;
  }
  architecture(atlas: Atlas) {
    const floor = (s: Atlas["surfaces"][number]) =>
      Number(s.kind === "poolFloor" || s.kind === "corridorFloor");
    for (const s of [...atlas.surfaces].sort((a, b) => floor(b) - floor(a))) {
      if (!(s.kind in base)) throw Error("未绑定光照表面 " + s.kind);
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(s.positions, 3));
      g.setAttribute("uv2", new T.Float32BufferAttribute(s.uv, 2));
      g.setIndex(s.indices);
      this.add(g, [s.kind as Surface, base[s.kind]]);
      // Separate receiver batches so a mirror never sees its own underside.
      if (s.kind === "poolFloor" || s.kind === "corridorFloor") this.flush(s.kind);
    }
    this.flush("Baked shell");
    const rand = randomSeed(1984);
    for (const p of atlas.props) {
      const wood = p.kind === "wood";
      const [w, h, d] = p.size;
      const slope = p.center[1] < 0 ? -0.07677 : 0;
      if (wood) {
        const beam = new RoundedBoxGeometry(w, h, d, 1, 0.007),
          v = beam.getAttribute("position");
        for (let i = 0; i < v.count; i++) {
          const x = v.getX(i),
            y = v.getY(i),
            z = v.getZ(i);
          v.setXYZ(i, x + Math.sign(x) * (0.28 * z + 0.47 * y), y + 0.009 * Math.sin(x * 12), z);
        }
        beam.computeVertexNormals();
        this.add(beam, ["wood", 0x534130], p.center, [slope, p.yaw, 0.032]);
        continue;
      }
      // Use the bake volume as a proxy for an irregular brick remnant, not
      // as the visible mesh. Separate crumbled faces keep the edges angular.
      const footprint = [
        [-0.48, -0.32],
        [-0.16, -0.49],
        [0.41, -0.4],
        [0.49, 0.04],
        [0.21, 0.49],
        [-0.31, 0.39],
        [-0.5, 0.18],
      ];
      const shape = new T.Shape(
        footprint.map(
          ([x, z]) => new T.Vector2(w * x * (0.58 + rand() * 0.47), d * z * (0.53 + rand() * 0.52)),
        ),
      );
      const chip = new T.ExtrudeGeometry(shape, {
        depth: h * 0.66,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 1,
      });
      chip.rotateX(-Math.PI / 2).translate(0, -h * 0.47, 0);
      const tint = new T.Color(rand() > 0.5 ? 0x7d5441 : 0x837968).multiplyScalar(0.58 + rand() * 0.48);
      this.add(chip, ["stone", tint], p.center, [slope, p.yaw, (rand() - 0.5) * 0.28]);
      for (let i = 0; i < 4; i++) {
        const a = p.yaw + rand() * 5,
          scale = h * (0.1 + rand() * 0.43);
        const dx = Math.cos(a) * w * 0.47,
          dz = Math.sin(a) * d * 0.68;
        const at: XYZ = [
          p.center[0] + dx,
          p.center[1] - h * 0.5 + scale * 0.18 - slope * dz,
          p.center[2] + dz,
        ];
        this.add(
          new T.IcosahedronGeometry(1).scale(scale * 1.55, scale * 0.74, scale),
          ["stone", i % 2 ? 0x877562 : 0x75513c],
          at,
          [rand(), a, rand()],
        );
      }
      const bed = new T.DodecahedronGeometry(1, 1).scale(w * 0.91, 0.016, d * 0.92);
      this.add(
        bed,
        ["mud", 0x382d23],
        [p.center[0], p.center[1] - h * 0.5 - 0.009, p.center[2]],
        [slope, p.yaw, 0],
      );
    }
    this.flush("Rubble");
  }
}
