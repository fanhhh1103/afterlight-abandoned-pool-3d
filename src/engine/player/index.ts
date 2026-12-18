import type { DimillianPose } from "../../../dimillian-studio/probe/dimillian-probe";
import type { Soundscape } from "../audio";

const RADIUS = 0.22;
const SPEED = 2.05;
const EYE = 1.65;
const RIM_Y = EYE + 0.06; // Eye height when supported by the raised pool coping.
const HEAD_CLEARANCE = 0.2;
const JUMP_SPEED = 3.5;
const GRAVITY = 10;
const GRACE = 0.09; // Seconds on either side of ground contact.
const STRIDE = 0.98;
const DOOR_X = 5.7;
const RAMP_CAP_HALF = 0.15 / 2; // The coping overhangs the 0.12 m wall by 15 mm on each side.

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function roomAt(x: number) {
  return x < DOOR_X ? "pool_hall" : "filter_corridor";
}

export function doorBlend(x: number) {
  // Cubic shoulders ease from zero slope into a linear centre. Limiting the
  // maximum slope to 1.26 / 1.35 keeps every 10 µm change below 1e-5.
  const width = 1.35;
  if (x <= DOOR_X - width / 2) return 0;
  if (x >= DOOR_X + width / 2) return 1;
  const d = (x - DOOR_X) / width;
  const slope = 1.26;
  const shoulder = 1.5 * (1 - 1 / slope);
  const t = (0.5 - Math.abs(d)) / shoulder;
  if (t >= 1) return 0.5 + slope * d;
  const edge = slope * shoulder * t * t * (1 - t / 3);
  return d < 0 ? edge : 1 - edge;
}

export function floorHeight(x: number, z: number) {
  if (Math.abs(x) > 3.2 || Math.abs(z) > 6.5) return 0;
  if (x <= -1.8 && z >= 4.1) return ((-1.45 + 4.1 / 13) * (6.5 - z)) / 2.4;
  return -1.45 + z / 13;
}

export function inPuddle(x: number, z: number) {
  return (
    ((x + 0.25) / 2.42) ** 2 + ((z - 3.15) / 1.7) ** 2 < 1 ||
    ((x - 1.05) / 1.8) ** 2 + ((z + 4.35) / 1.42) ** 2 < 1 ||
    ((x - 10.5) / 3.95) ** 2 + (z / 0.72) ** 2 < 1
  );
}

export function surfaceAt(x: number, z: number) {
  if (Math.abs(z) <= 0.74 && ((x >= 6.05 && x <= 6.5) || (x >= 13.3 && x <= 13.8))) return "grate";
  if (inPuddle(x, z)) return "water";
  if (floorHeight(x, z) < 0) return "tile";
  return x < DOOR_X ? "gravel" : "concrete";
}

// A line has a zero extent. A cylinder is a point with an added radius.
type Collider = [x0: number, x1: number, z0: number, z1: number, radius?: number];
const rim: Collider[] = [
  [-3.2, 3.2, -6.5, -6.5],
  [-1.8, 3.2, 6.5, 6.5],
  [-3.2, -3.2, -6.5, 6.5],
  [3.2, 3.2, -6.5, 6.5],
];
const solids: Collider[] = [
  [-1.8 - RAMP_CAP_HALF, -1.8 + RAMP_CAP_HALF, 4.1, 6.5],
  [5.5, 5.9, -9, -0.7],
  [5.5, 5.9, 0.7, 9],
  [5.9, 7.2, 0.74, 0.82],
  [5.9, 15.4, -1.7, -1.0],
  [5.9, 15.4, 1.0, 1.7],
  [4.315, 5.5, -7.965, -5.235],
  [4.315, 5.5, 5.235, 7.965],
];
for (const x of [-4.7, -4.02]) solids.push([x - 0.265, x + 0.265, 1.072, 1.488]);
for (const z of [-8, -5, -1.4, 1.4, 5, 8]) solids.push([3.34, 3.66, z - 0.16, z + 0.16]);
for (const z of [-3.25, 3.25]) solids.push([5.3, 5.5, z - 1.25, z + 1.25]);
for (const x of [-2.4, -1.2, 0, 1.2, 2.4]) solids.push([x - 0.24, x + 0.24, -7.15, -6.57]);
for (const [x, z] of [
  [-3.2, -4.6],
  [3.2, -4.6],
  [3.2, 4.6],
]) {
  solids.push([x - 0.2, x + 0.2, z - 0.28, z + 0.28]);
}
for (const x of [7.6, 9.9, 12.2]) {
  for (const side of [-1, 1]) {
    const z = 1.24 * side;
    solids.push([x, x, z, z, 0.45]);
    solids.push([x + 0.49, x + 0.83, side * 0.75, side * 0.75]);
  }
}

const allSolids = [...rim, ...solids];

// A landing astride the coping is supported until the whole foot clears it.
// Approaching from below still collides with the vertical side of the basin.
function supportY({ x, y, z }: DimillianPose) {
  if (y >= RIM_Y && rim.some(([x0, x1, z0, z1]) =>
    Math.hypot(x - clamp(x, x0, x1), z - clamp(z, z0, z1)) < RADIUS
  )) return RIM_Y;
  return EYE + floorHeight(x, z);
}

function maxEyeY(x: number, z: number) {
  // The plant's 3.2 m ceiling has pipe supports down to 2.331 m. Use the
  // lowest clearance for the aisle, including its sides when strafing.
  if (x >= 5.9) return 2.33 - HEAD_CLEARANCE;
  if (x >= 5.46 - RADIUS && Math.abs(z) <= 0.81 + RADIUS) return 2.35 - HEAD_CLEARANCE;
  // Lowest capital under the east arcade, then the main hall vault.
  return (x >= 3.235 - RADIUS ? 2.65 : 6.2 - 1.6 * (x / 5.5) ** 2) - HEAD_CLEARANCE;
}

function slide(pose: DimillianPose, dx: number, dz: number) {
  const obstacles = pose.y >= RIM_Y ? solids : allSolids;
  let x = clamp(pose.x + dx, -5.5 + RADIUS, 14.25 - RADIUS);
  let z = clamp(pose.z + dz, -9 + RADIUS, 9 - RADIUS);
  // Only remove penetration along the contact normal. Recheck adjacent faces in corners.
  for (let pass = 0; pass < 3; pass++) {
    let hit = false;
    for (const [x0, x1, z0, z1, radius = 0] of obstacles) {
      const nx = x - clamp(x, x0, x1);
      const nz = z - clamp(z, z0, z1);
      const d2 = nx * nx + nz * nz;
      const limit = RADIUS + radius;
      if (d2 >= limit * limit || d2 === 0) continue;
      const push = limit / Math.sqrt(d2) - 1;
      x += nx * push;
      z += nz * push;
      hit = true;
    }
    if (!hit) break;
  }
  const moved = Math.hypot(x - pose.x, z - pose.z);
  if (moved < 1e-5) return 0;
  pose.x = x;
  pose.z = z;
  return moved;
}

export class Player {
  pose: DimillianPose;
  footstepCount = 0;
  grounded = true;
  private vy = 0;
  private jumpBuffer = 0;
  private coyote = 0;
  private landingSpeed = 0;
  private landingAge = 0;
  private stride = 0;
  private gait = 0;
  private impact = 0;

  constructor(pose: DimillianPose) {
    this.pose = { ...pose };
  }

  setPose(pose: DimillianPose) {
    this.pose = { ...pose };
    this.grounded = true;
    this.vy = this.jumpBuffer = this.coyote = 0;
    this.landingSpeed = this.landingAge = 0;
    this.stride = this.gait = this.impact = 0;
  }

  freeze() {
    if (!this.grounded) this.pose.y = supportY(this.pose);
    this.setPose(this.pose);
  }

  requestJump() {
    this.jumpBuffer = GRACE;
  }

  update(dt: number, keys: ReadonlySet<string>, audio: Soundscape) {
    if (dt <= 0) return;
    const forward = Number(keys.has("KeyW")) - Number(keys.has("KeyS"));
    const right = Number(keys.has("KeyD")) - Number(keys.has("KeyA"));
    const input = Math.hypot(forward, right);
    const { yaw } = this.pose;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    // Resolve vertical and horizontal contacts together, even on slow frames.
    const steps = Math.ceil(dt * 120);
    const h = dt / steps;
    const scale = input ? (SPEED * h) / input : 0;
    const dx = (right * cos - forward * sin) * scale;
    const dz = (-forward * cos - right * sin) * scale;
    for (let i = 0; i < steps; i++) {
      this.landingAge += h;
      if (this.jumpBuffer > 0 && (this.grounded || this.coyote > 0)) {
        this.vy = JUMP_SPEED;
        this.grounded = false;
        this.jumpBuffer = this.coyote = this.landingSpeed = 0;
      }
      this.jumpBuffer = Math.max(0, this.jumpBuffer - h);
      const moved = input ? slide(this.pose, dx, dz) : 0;
      if (this.grounded && moved) {
        const floor = supportY(this.pose);
        // Follow slopes and small steps. Only a real drop starts a free fall.
        if (this.pose.y - floor > 0.07) {
          this.grounded = false;
          this.coyote = GRACE;
        } else {
          this.pose.y = floor;
        }
      }
      if (!this.grounded) {
        this.stride = this.gait = this.impact = 0;
        this.airborne(h, audio);
      } else {
        this.walk(h, moved, audio);
      }
    }
  }

  private airborne(dt: number, audio: Soundscape) {
    const p = this.pose;
    const floor = supportY(p);
    const ceiling = maxEyeY(p.x, p.z);
    this.coyote = Math.max(0, this.coyote - dt);
    p.y += (this.vy - GRAVITY * dt * 0.5) * dt;
    this.vy -= GRAVITY * dt;
    if (p.y >= ceiling) {
      p.y = ceiling;
      this.vy = Math.min(this.vy, 0);
    }
    if (p.y <= floor) {
      p.y = floor;
      this.grounded = true;
      this.landingSpeed = Math.max(0, -this.vy);
      this.landingAge = this.vy = this.coyote = 0;
      this.footstepCount++;
      audio.landing(surfaceAt(p.x, p.z), this.landingSpeed);
    }
  }

  private walk(dt: number, moved: number, audio: Soundscape) {
    this.impact *= Math.exp(-21 * dt);
    this.stride += moved;
    if (this.stride >= STRIDE) {
      this.stride -= STRIDE;
      this.footstepCount++;
      this.impact = 1;
      audio.footstep(surfaceAt(this.pose.x, this.pose.z), this.footstepCount % 2 ? -1 : 1);
    }
    const effort = Math.min(1, moved / (SPEED * dt));
    const previousGait = this.gait;
    this.gait += (effort - this.gait) * (1 - Math.exp(-14 * dt));
    if (previousGait >= 0.18 && this.gait < 0.18) {
      audio.scuff(surfaceAt(this.pose.x, this.pose.z), this.footstepCount % 2 ? 1 : -1);
    }
  }

  cameraPose(time: number, motion: boolean): DimillianPose {
    const p = this.pose;
    if (!motion || !this.grounded) return { ...p };
    // Knee compression peaks after 46 ms, then rebounds with a short decay.
    const jolt = this.landingSpeed * 0.019 * Math.sin(24 * this.landingAge) * Math.exp(-12 * this.landingAge);
    const phase = Math.PI * ((this.footstepCount % 2) + this.stride / STRIDE);
    const sway = this.gait * Math.cos(phase);
    const rise = -this.gait * Math.cos(phase * 2);
    const breath = Math.sin(time * 1.55) * (1 - this.gait);
    return {
      x: p.x + 0.016 * Math.cos(p.yaw) * sway,
      z: p.z - 0.016 * Math.sin(p.yaw) * sway,
      y: p.y + 0.016 * rise - 0.006 * this.impact + 0.003 * breath - jolt,
      yaw: p.yaw + 0.0018 * sway,
      pitch: p.pitch + 0.0024 * rise - 0.0018 * this.impact + 0.0006 * breath - 0.24 * jolt,
    };
  }
}
