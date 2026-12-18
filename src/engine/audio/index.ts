import type { DimillianPose } from "../../../dimillian-studio/probe/dimillian-probe";
import { doorBlend, type surfaceAt } from "../player";
import { eventVoice, modulate, noiseBuffer, reverb, roomResponse, turbulence } from "./acoustics";

type Surface = ReturnType<typeof surfaceAt>;

function azimuth(pose: DimillianPose, dx: number, dz: number) {
  const right = dx * Math.cos(pose.yaw) - dz * Math.sin(pose.yaw);
  return right / Math.hypot(1, dx, dz);
}

function emitter(bus: GainNode) {
  const ctx = bus.context;
  const input = ctx.createBiquadFilter();
  const volume = ctx.createGain();
  const stereo = ctx.createStereoPanner();
  volume.gain.value = 0;
  input.connect(volume).connect(stereo).connect(bus);
  return {
    input,
    position(pan: number, gain: number, cutoff: number) {
      const t = ctx.currentTime;
      stereo.pan.setTargetAtTime(pan, t, 0.025);
      volume.gain.setTargetAtTime(gain, t, 0.04);
      input.frequency.setTargetAtTime(cutoff, t, 0.04);
    },
  };
}

class Mix {
  readonly ctx = new AudioContext();
  readonly capture = this.ctx.createMediaStreamDestination();
  private readonly noise = noiseBuffer(this.ctx);
  private readonly bus = this.ctx.createGain();
  private readonly steps = this.ctx.createGain();
  private readonly drops = this.ctx.createGain();
  private readonly dry = this.ctx.createBiquadFilter();
  private readonly master = this.ctx.createGain();
  private readonly chamber = this.ctx.createBiquadFilter();
  private readonly hall = reverb(this.master, roomResponse(this.ctx, 2.55, [17, 29, 42, 58, 81, 113]));
  private readonly corridor = reverb(this.chamber, roomResponse(this.ctx, 0.65, [4, 7, 11, 16, 22, 31]));
  private readonly motor = emitter(this.bus);
  private readonly pipes = emitter(this.bus);
  private readonly wind = emitter(this.bus);
  private nextDrop = 0.92;
  private nextSnap = 4.1;
  private lastStep = -Infinity;

  constructor() {
    const { ctx, master, bus, motor, noise } = this;
    this.steps.gain.value = 0.58;
    this.steps.connect(bus);
    this.dry.type = "highshelf";
    this.dry.frequency.value = 3500;
    bus.connect(this.dry).connect(master);
    bus.connect(this.hall.input);
    this.chamber.type = "peaking";
    this.chamber.frequency.value = 245;
    this.chamber.Q.value = 3;
    this.chamber.gain.value = 4;
    bus.connect(this.corridor.input);
    this.chamber.connect(master);

    // The remote puddles excite the hall directly, even when heard through the door.
    const dropSend = ctx.createGain();
    dropSend.gain.value = 1.8;
    this.drops.connect(this.dry);
    this.drops.connect(dropSend).connect(this.hall.input);
    master.connect(ctx.destination);
    master.connect(this.capture);

    // Shared shaft drift keeps the tank pulse and motor harmonics locked together.
    const shaft = ctx.createGain();
    modulate(shaft.gain, ctx, 0.72, 0.062);
    shaft.connect(motor.input);
    const iron = ctx.createBiquadFilter();
    iron.type = "lowpass";
    iron.frequency.value = 240;
    iron.connect(shaft);
    const detune = ctx.createGain();
    detune.gain.value = 4.5;
    const drift = ctx.createOscillator();
    drift.frequency.value = 0.26;
    drift.connect(detune);
    drift.start();
    for (const [hz, peak] of [
      [39, 0.046],
      [52, 0.084],
      [104, 0.044],
      [156, 0.028],
      [208, 0.012],
    ]) {
      const rotor = ctx.createOscillator();
      const harmonic = hz === 104 || hz === 156;
      rotor.type = harmonic ? "triangle" : "sine";
      rotor.frequency.value = hz;
      detune.connect(rotor.detune);
      const amplitude = ctx.createGain();
      amplitude.gain.value = peak;
      rotor.connect(amplitude).connect(harmonic ? iron : shaft);
      rotor.start();
    }
    turbulence(motor.input, noise, 263, 5.1, 0.56, 0.34);
    turbulence(this.pipes.input, noise, 210, 4.2, 0.42, 0.11);
    turbulence(this.pipes.input, noise, 480, 0.92, 0.29, 0.23);
    turbulence(this.pipes.input, noise, 1840, 0.88, 0.038, 0.61);
    turbulence(this.wind.input, noise, 315, 0.65, 0.11, 0.093);
    turbulence(this.wind.input, noise, 1240, 0.83, 0.028, 0.17);
  }

  update(pose: DimillianPose) {
    const { x, z, yaw } = pose;
    const t = this.ctx.currentTime;
    const mix = doorBlend(x);
    const hall = 1 - mix;
    this.hall.gain.setTargetAtTime(0.49 * Math.sqrt(hall), t, 0.035);
    this.corridor.gain.setTargetAtTime(0.28 * Math.sqrt(mix), t, 0.035);
    this.dry.gain.setTargetAtTime(-2.2 * mix, t, 0.035);

    // In the hall the opening acts as the apparent source. Crossing it gradually
    // reveals the real sources on opposite sides of the aisle.
    const transmission = hall / (1 + 0.44 * Math.hypot(x - 5.7, z)) + mix;
    const motorPan = azimuth(pose, 5.7 + mix * 4.2 - x, -1.24 * mix - z);
    const flowPan = azimuth(pose, 5.7 + mix * 6.5 - x, 1.24 * mix - z);
    this.motor.position(0.52 * motorPan, 0.84 * transmission, 135 + 1410 * transmission ** 2);
    this.pipes.position(0.7 * flowPan, 0.9 * transmission ** 1.3, 310 + (2400 - 310) * transmission ** 2);
    this.wind.position(0.47 * azimuth(pose, -5.5 - x, -z), 0.88 * hall, 3200);

    if (t >= this.nextDrop) {
      this.nextDrop = t + 1.6 + Math.random() * 3.8;
      if (hall > 0) {
        const [px, pz] = Math.random() < 0.58 ? [-0.25, 3.15] : [1.05, -4.35];
        const dx = px - x,
          dz = pz - z;
        const level = hall / (1 + 0.11 * Math.hypot(dx, dz));
        const hit = eventVoice(this.drops, this.noise, azimuth(pose, dx, dz), level, 8600);
        const f = 790 + 390 * Math.random();
        hit(0, 3700, 1800, 0.04, 0.031, 3.5);
        hit(0.003, f * 0.46, f * 0.71, 0.07, 0.064);
        hit(0.007, f, f * 2.15, 0.22, 0.113);
        hit(0.075, f * 1.55, f * 2.1, 0.032, 0.057);
      }
    }
    if (hall > 0 && t >= this.nextSnap && t - this.lastStep > 0.25) {
      this.nextSnap = t + 7 + Math.random() * 9;
      // Two metres away, 30° off the backward axis. The head shadows the high partials.
      const bearing = yaw + ((Math.random() > 0.5 ? 1 : -1) * Math.PI) / 6;
      const pan = azimuth(pose, 2 * Math.sin(bearing), 2 * Math.cos(bearing));
      const hit = eventVoice(this.bus, this.noise, pan, hall, 3350);
      const f = 1350 + 750 * Math.random();
      hit(0, 3560, 1940, 0.23, 0.027, 1.1);
      hit(0, f, f * 0.996, 0.042, 0.15);
      hit(0, f * 1.57, f * 1.56, 0.036, 0.116);
      hit(0.049, f * 1.25, f * 1.21, 0.022, 0.09);
    }
  }

  contact(surface: Surface, side: number, landingSpeed = 0) {
    this.lastStep = this.ctx.currentTime;
    const pitch = 1 + 0.05 * side + (Math.random() - 0.5) * 0.14;
    // Both feet land centrally. Bound the level before the shared room sends.
    const force = Math.min(1, landingSpeed / 7);
    const level = landingSpeed ? 0.6 + 0.5 * force : 0.85 + Math.random() * 0.15;
    const hit = eventVoice(this.steps, this.noise, side * 0.18, level, 7800);
    if (landingSpeed) {
      hit(0, 115 * pitch, 42, 0.11 + 0.14 * force, 0.17);
      hit(0.005, 310 * pitch, 92, 0.38, 0.14, 0.85);
      hit(0.024, 580 * pitch, 190, 0.23, 0.09, 1.1);
    } else {
      // Heel compression, shoe body and delayed forefoot contact.
      hit(0, 132 * pitch, 54, 0.075, 0.055);
      hit(0.004, 255 * pitch, 135, 0.25, 0.065, 0.9);
      hit(0.058, 410 * pitch, 180, 0.14, 0.075, 0.84);
    }
    if (surface === "water") {
      hit(0.003, 2200, 3800, 0.55 + 0.12 * force, 0.028 + 0.05 * force, 2.4);
      for (let i = 0; i < 12; i++) {
        const age = (i + Math.random()) / 12;
        const f = 750 + Math.random() * 1100;
        hit(0.03 + age * 0.29, f, f * (1.24 + Math.random() * 0.27), 0.066 - age * 0.04, 0.048);
      }
    } else if (surface === "tile" || surface === "gravel") {
      if (surface === "tile") {
        hit(0, 1900, 860, 0.39, 0.079, 1.17);
        hit(0.006, 820 * pitch, 760 * pitch, 0.048, 0.126);
        hit(0.093, 1350, 2540, 0.17, 0.086, 2.51);
      } else {
        hit(0.013, 1760, 640, 0.34, 0.11, 0.83);
      }
      // Stagger fractures through the heel-to-toe roll instead of one noisy burst.
      const count = 12 + Math.floor(Math.random() * 5);
      for (let i = 0; i < count; i++) {
        const delay = 0.008 + (0.087 * (i + Math.random())) / count;
        const f = 1600 + 3600 * Math.random();
        hit(
          delay,
          f,
          Math.max(1600, f * 0.92),
          0.14 + 0.14 * Math.random(),
          0.008 + 0.009 * Math.random(),
          4,
        );
      }
    } else if (surface === "grate") {
      hit(0, 2480, 1160, 0.36, 0.068, 1.3);
      for (const f of [363, 625, 1430]) hit(0.004, f, f * 0.998, 0.051, 0.38);
    } else {
      hit(0.013, 1070, 640, 0.34, 0.19, 0.83);
      for (let i = 0; i < 3; i++) {
        const f = 1050 + 1700 * Math.random();
        hit(0.02 + Math.random() * 0.107, f, f * 0.65, 0.19, 0.032, 1.72);
      }
    }
  }

  scuff(surface: Surface, side: number) {
    const hit = eventVoice(this.steps, this.noise, side * 0.18, 10 ** (-14 / 20), 4800);
    hit(0, surface === "water" ? 2450 : 1650, 780, 0.34, 0.09, 1.1);
  }
}

export class Soundscape {
  private mix?: Mix;
  private listener?: DimillianPose;

  get stream() {
    return this.mix?.capture.stream ?? null;
  }

  async start(): Promise<MediaStream> {
    const mix = (this.mix ??= new Mix());
    if (this.listener) mix.update(this.listener);
    await mix.ctx.resume();
    return mix.capture.stream;
  }

  update(pose: DimillianPose) {
    this.listener = pose;
    this.mix?.update(pose);
  }

  footstep(surface: Surface, side: number) {
    this.mix?.contact(surface, side);
  }

  landing(surface: Surface, speed: number) {
    this.mix?.contact(surface, 0, speed);
  }

  scuff(surface: Surface, side: number) {
    this.mix?.scuff(surface, side);
  }
}
