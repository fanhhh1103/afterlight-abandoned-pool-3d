import { randomSeed } from "../assets";
import { impacts, flakeProfile } from "./deposits";
import { floorHeight } from "../player";
const random = randomSeed(19841015);
const between = (a: number, b: number) => a + (b - a) * random();
const chunks = new Map<string, number[]>();
const count = 100000;
for (let i = 0; i < count; i++) {
  let x: number, z: number;
  const area = random(),
    sign = random() > 0.5 ? 1 : -1;
  const impact = area < 0.154;
  if (impact) {
    const [cx, cz, rx, rz] = impacts[Math.floor(random() * impacts.length)];
    const angle = random() * Math.PI * 2,
      r = Math.sqrt(random());
    x = cx + rx * Math.cos(angle) * r;
    z = cz + rz * Math.sin(angle) * r;
  } else if (area < 0.33) {
    const shallow = random() < 0.66,
      theta = between(0, Math.PI * 2);
    const d = between(0.91, 1.25) + 0.13 * Math.sin(9 * theta);
    x = (shallow ? -0.25 : 1.05) + Math.cos(theta) * d * (shallow ? 2.42 : 1.8);
    z = (shallow ? 3.15 : -4.35) + Math.sin(theta) * d * (shallow ? 1.7 : 1.42);
  } else if (area < 0.55) {
    x = between(-3.16, 3.16);
    z = between(-6.46, 6.46);
    if (random() < 0.55) x = sign * (3.175 - 0.59 * random() ** 3);
  } else if (area < 0.73) {
    x = between(5.96, 15.32);
    z = sign * (1.63 - 1.6 * random() ** 2);
  } else if (area < 0.78) {
    z = between(4.2, 6.48);
    x = -1.8 + sign * 0.4 * random() ** 2;
  } else if (area < 0.793) {
    x = 5.46 - 0.31 * random() ** 2;
    z = sign * between(1.38, 5.03);
  } else if (area < 0.92) {
    x = sign * (5.49 - 2.16 * random() ** 2.3);
    z = between(-8.95, 8.95);
  } else {
    x = between(-5.43, 5.43);
    z = sign * (8.95 - 2.36 * random() ** 2);
  }
  const plaster = area >= 0.78 && area < 0.793;
  const gravel = !plaster && random() < (impact ? 0.73 : 0.864);
  const key = Math.floor(x / 2) + ":" + Math.floor(z / 2) + ":" + Number(gravel);
  if (!chunks.has(key)) chunks.set(key, []);
  const radius = gravel ? between(0.0015, 0.0085) : 0.006 + 0.044 * random() ** 6;
  const profile = gravel ? { thickness: 0.62 * radius, tilt: between(0, 0.044) } : flakeProfile(random);
  const type = plaster ? 9 : gravel ? Math.floor(random() * 4) : 4 + Math.floor(random() * 5);
  chunks
    .get(key)!
    .push(x, floorHeight(x, z), z, radius, profile.thickness, type, between(0, Math.PI * 2), profile.tilt);
  if (i % 10000 === 0) self.postMessage({ done: i });
}
const data = Array.from(chunks.values(), (c) => new Float32Array(c));
self.postMessage({ data, done: count }, { transfer: data.map((a) => a.buffer) });
