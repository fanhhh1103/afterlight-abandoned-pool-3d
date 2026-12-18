import * as T from "three";
import { randomSeed, type XYZ } from "../engine/assets";
import { Build, steel } from "./build";

export function artwork() {
  const random = randomSeed(1979);
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 2048;
  const ctx = canvas.getContext("2d")!;
  // Painted lettering and corrosion only. Grout, normals and roughness are evaluated after paint.
  const labels = [
    "BAIGNADE INTERDITE",
    "PROFONDEUR 1m80",
    "2m20",
    "PISCINE MUNICIPALE — ARRÊTÉ 1984",
    "FILTRE À SABLE  N°1",
    "FILTRE À SABLE  N°2",
    "LOCAL TECHNIQUE",
    "BASSIN   1",
    "1",
    "2",
    "3",
    "4",
    "5",
    "RETOUR  •  4 BAR",
    "V I D É O     /     1984",
    "PRESSION",
  ];
  labels.forEach((s, i) => {
    ctx.save();
    ctx.translate((i % 2) * 1024, Math.floor(i / 2) * 168);
    ctx.fillStyle = i === 6 ? "#252f31" : "#e0d3ad";
    ctx.fillRect(0, 0, 1024, 168);
    ctx.strokeStyle = ctx.fillStyle = i === 6 ? "#e4ce97" : "#1d2733";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(10, 9, 1004, 150, 15);
    ctx.stroke();
    ctx.font =
      i === 6 ? 'bold 116px "Baskerville",Georgia,serif' : '900 119px "Arial Narrow",Arial,sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s, 512, 90, 924);
    for (let k = 0; k < 800; k++) {
      const u = random(),
        v = random();
      ctx.fillStyle = k % 2 ? "#5b2c1488" : "#82421f55";
      ctx.fillRect(u * 1024, (k % 3 ? Math.pow(v, 4) : v) * 168, random() * 6, random() * 3);
    }
    for (const x of [24, 1000])
      for (const y of [23, 145]) {
        for (let j = 0; j < 44; j++) {
          ctx.fillStyle = j % 2 ? "#6b3417a6" : "#bc773589";
          ctx.fillRect(x + (random() - 0.5) * 28, y + (random() - 0.41) * 27, random() * 5, random() * 5);
        }
        ctx.beginPath();
        ctx.arc(x, y, 8, 0, Math.PI * 2);
        ctx.fillStyle = "#483325";
        ctx.fill();
      }
    ctx.restore();
  });
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 1348, 2048, 700);
  ctx.clip();
  ctx.translate(0, 1344);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // A loose vermilion hand on the north side. The opposite bay has a
  // separate silver outlined throw-up, with bare lime around the doorway.
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.translate(i * 118 + random() * 86, 222 + random() * 318);
    ctx.rotate((random() - 0.5) * 0.66);
    ctx.scale(0.6 + random(), 0.5 + random());
    ctx.strokeStyle = ["#381d18", "#a03a21", "#1e2828", "#814026", "#304457"][i % 5];
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 10;
    ctx.globalAlpha = 0.32 + random() * 0.44;
    for (let j = 0; j < 5; j++) {
      ctx.lineWidth = 4 + random() * 13;
      ctx.beginPath();
      ctx.moveTo(j * 50, 50);
      ctx.bezierCurveTo(j * 50 - 80, -130, j * 50 + 147, -159, j * 50 + 65, -27);
      ctx.lineTo(j * 50 - 10, random() * 129);
      ctx.lineTo(j * 50 + 100, random() * 120);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-24, 152);
    ctx.quadraticCurveTo(170, 95, 348, 120);
    ctx.stroke();
    ctx.restore();
  }
  ctx.translate(1225, 388);
  ctx.transform(1, -0.15, -0.21, 1, 0, 0);
  for (let i = 0; i < 5; i++) {
    const width = 97 + random() * 38,
      h = 130 + random() * 144;
    ctx.beginPath();
    ctx.moveTo(-5, 49);
    ctx.quadraticCurveTo(-74, -h, 11, -h * 0.8);
    ctx.bezierCurveTo(width, -h * 1.19, width + 64, -44, width * 0.66, -35);
    ctx.bezierCurveTo(width + 83, 58, 31, 153, -5, 49);
    ctx.closePath();
    ctx.fillStyle = "#8a98947d";
    ctx.fill();
    ctx.strokeStyle = "#262e32bd";
    ctx.lineWidth = 16;
    ctx.stroke();
    ctx.strokeStyle = "#bcc3ad99";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.translate(width * 0.87, random() * 57 - 33);
  }
  ctx.restore();
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
// Front surfaces of the small enamel plates use one shared lettering atlas.
export function plate(b: Build, id: number, at: XYZ, w: number, h: number, yaw = -Math.PI / 2) {
  b.box(at, [w + 0.014, h + 0.014, 0.018], steel, [0, yaw, 0], 0.008);
  const g = new T.PlaneGeometry(w, h),
    uv = g.getAttribute("uv");
  for (let i = 0; i < 4; i++)
    uv.setXY(
      i,
      ((id % 2) * 1024 + 3 + 1018 * uv.getX(i)) / 2048,
      1 - (Math.floor(id / 2) * 168 + 2 + 164 * (1 - uv.getY(i))) / 2048,
    );
  b.add(
    g,
    ["sign", 0xffffff],
    [at[0] + Math.sin(yaw) * 0.011, at[1], at[2] + Math.cos(yaw) * 0.011],
    [0, yaw, 0],
  );
}
