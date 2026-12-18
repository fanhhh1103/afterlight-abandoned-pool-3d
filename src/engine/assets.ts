/// <reference types="vite/client" />
import * as T from "three";
import { probeVolume, type Grid } from "./gi/volume";

declare global {
  const Trial: {
    step(value: number, label: string, detail?: string): void;
    paint(): Promise<void>;
    signal: AbortSignal;
    bytes(url: string, onChunk?: (bytes: number) => void): Promise<ArrayBuffer>;
    ready(): Promise<void>;
    fail(error: unknown): void;
  };
}
export type XYZ = [number, number, number];
export type Atlas = {
  surfaces: { name: string; kind: string; positions: number[]; uv: number[]; indices: number[] }[];
  props: { center: XYZ; size: XYZ; yaw: number; kind: string }[];
};
export async function loadAssets() {
  let done = 0;
  const mark = (name: string) => {
    Trial.step(5 + 4 * ++done, "读取材质与离线光照", name + "  " + done + " / 7");
  };
  async function json<A>(name: string): Promise<A> {
    const j = JSON.parse(new TextDecoder().decode(await Trial.bytes("./baked/" + name + ".json")));
    mark(name);
    return j;
  }
  async function texture(name: string, atlas = false) {
    const url = atlas ? "./baked/" + name + ".png" : "./textures/" + name + "_albedo.png";
    const raw = await Trial.bytes(url);
    const image = await createImageBitmap(new Blob([raw], { type: "image/png" }), {
      colorSpaceConversion: "none",
    });
    const tex = new T.Texture(image);
    tex.flipY = false;
    if (atlas) {
      tex.generateMipmaps = false;
      tex.minFilter = T.LinearFilter;
    } else {
      tex.wrapS = tex.wrapT = T.RepeatWrapping;
      tex.anisotropy = 4;
    }
    tex.needsUpdate = true;
    mark(name);
    return tex;
  }
  const [atlas, grid, sky, bounce, ceramic, concrete, rust] = await Promise.all([
    json<Atlas>("atlas"),
    json<Grid>("light_probes"),
    texture("sky", true),
    texture("bounce", true),
    texture("ceramic"),
    texture("concrete_plaster"),
    texture("rust_stain"),
  ]);
  return { atlas, gi: probeVolume(grid), sky, bounce, ceramic, concrete, rust };
}
export type Assets = Awaited<ReturnType<typeof loadAssets>>;
export function randomSeed(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
