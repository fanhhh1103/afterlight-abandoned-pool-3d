import * as T from "three";
import type { XYZ } from "../assets";
type Faces = Record<string, XYZ>;
export type Grid = { grid: XYZ; bounds_min: XYZ; bounds_max: XYZ; probes: { sky: Faces; bounce: Faces }[] };

// In one 3D texture: six direct volumes then six indirect volumes.
// The vertex shader clamps each slab to the inside texel centres.
export function probeVolume(g: Grid) {
  const [w, h, d] = g.grid,
    count = w * h * d;
  if (g.probes.length !== count) throw Error("光照探针尺寸不符");
  const data = new Uint16Array(count * 12 * 4);
  const fields = ["sky", "bounce"] as const;
  for (const [j, field] of fields.entries()) {
    for (const [f, key] of ["+x", "-x", "+y", "-y", "+z", "-z"].entries()) {
      for (const [i, p] of g.probes.entries()) {
        p[field][key].forEach(
          (v, c) => (data[((6 * j + f) * count + i) * 4 + c] = T.DataUtils.toHalfFloat(v)),
        );
      }
    }
  }
  const volume = new T.Data3DTexture(data, w, h, 12 * d);
  volume.type = T.HalfFloatType;
  volume.minFilter = volume.magFilter = T.LinearFilter;
  volume.needsUpdate = true;
  const min = new T.Vector3(...g.bounds_min);
  return { volume, min, span: new T.Vector3(...g.bounds_max).sub(min), dims: new T.Vector3(...g.grid) };
}

// Both charts have their own gutters. Stacking keeps the same precision but
// leaves texture units for normal detail and true mirror cameras on WebGL2.
export function stackIrradiance(direct: T.Texture, bounce: T.Texture) {
  const canvas = document.createElement("canvas");
  const { width, height } = direct.image;
  canvas.width = width;
  canvas.height = height * 2;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(direct.image, 0, 0);
  ctx.drawImage(bounce.image, 0, height);
  direct.image.close();
  bounce.image.close();
  const texture = new T.CanvasTexture(canvas);
  texture.flipY = false;
  texture.generateMipmaps = false;
  texture.minFilter = T.LinearFilter;
  return texture;
}
