import { afterEach, describe, expect, it, vi } from "vitest";
import { Soundscape } from "./index";
import * as acoustics from "./acoustics";

// Keep the real routing and event scheduling in Node, replacing only the Web Audio sinks.
class Param {
  value = 0;
  setTargetAtTime(value: number) {
    this.value = value;
  }
}

class Node {
  type = "";
  gain = new Param();
  pan = new Param();
  Q = new Param();
  frequency = new Param();
  detune = new Param();
  outputs: Node[] = [];
  constructor(readonly context: Graph) {}
  connect(output: Node) {
    this.outputs.push(output);
    return output;
  }
  start() {}
}

class Graph {
  currentTime = 0;
  sampleRate = 1000;
  destination = new Node(this);
  filters: Node[] = [];
  oscillators: Node[] = [];
  createGain() {
    return new Node(this);
  }
  createStereoPanner = this.createGain;
  createBufferSource = this.createGain;
  createConvolver = this.createGain;
  createMediaStreamDestination = this.createGain;
  createBiquadFilter() {
    const node = new Node(this);
    this.filters.push(node);
    return node;
  }
  createOscillator() {
    const node = new Node(this);
    this.oscillators.push(node);
    return node;
  }
  createBuffer(_: number, length: number, rate: number) {
    return { duration: length / rate, getChannelData: () => new Float32Array(length) };
  }
  resume() {}
}

const hall = { x: 0, y: 1.65, z: 0, yaw: 0, pitch: 0 };
async function listen() {
  const ctx = new Graph();
  vi.stubGlobal(
    "AudioContext",
    vi.fn(() => ctx),
  );
  const hit = vi.fn<ReturnType<typeof acoustics.eventVoice>>();
  const voice = vi.spyOn(acoustics, "eventVoice").mockReturnValue(hit);
  const sound = new Soundscape();
  sound.update(hall);
  await sound.start();
  return { ctx, hit, voice, sound };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("room acoustics", () => {
  it.each(["tile", "gravel"] as const)("rolls from a short heel to brittle grains on %s", async (surface) => {
    const { sound, hit, voice } = await listen();
    sound.footstep(surface, 1);
    expect((voice.mock.calls[0][0] as GainNode).gain.value).toBe(0.58);
    expect(hit.mock.calls.slice(0, 3).map((layer) => layer.slice(3, 5))).toEqual([
      [0.075, 0.055],
      [0.25, 0.065],
      [0.14, 0.075],
    ]);
    const fractures = hit.mock.calls.filter((layer) => layer[4] < 0.02);
    expect(fractures.length).toBeGreaterThanOrEqual(12);
    expect(fractures.length).toBeLessThanOrEqual(16);
    for (const [delay, start, end] of fractures) {
      expect(delay).toBeGreaterThanOrEqual(0.008);
      expect(delay).toBeLessThanOrEqual(0.095);
      expect(start).toBeLessThanOrEqual(5200);
      expect(end).toBeGreaterThanOrEqual(1600);
    }
    sound.scuff(surface, -1);
    expect(voice.mock.calls[1][0]).toBe(voice.mock.calls[0][0]);
    expect(20 * Math.log10(voice.mock.calls[1][3])).toBeCloseTo(-14);
  });

  it("routes landings through the step bus and caps impact gain while extending wet splashes", async () => {
    const { sound, hit, voice } = await listen();
    sound.footstep("water", 1);
    const bus = voice.mock.calls[0][0];
    hit.mockClear();
    sound.landing("tile", 3.5);
    expect(voice.mock.calls[1].slice(0, 4)).toEqual([bus, expect.anything(), 0, 0.85]);
    expect(hit.mock.calls[0][2]).toBe(42);
    const light = hit.mock.calls[0][3];
    hit.mockClear();
    sound.landing("water", 7.2);
    expect(voice.mock.calls[2].slice(0, 4)).toEqual([bus, expect.anything(), 0, 1.1]);
    expect(hit.mock.calls[0][3]).toBeGreaterThan(light);
    expect(hit.mock.calls[3][4]).toBeCloseTo(0.078);
    expect(hit.mock.calls.slice(4)).toHaveLength(12);
  });

  it("follows a 28 ms splash with twelve rising, tonal droplets", async () => {
    const { sound, hit } = await listen();
    sound.footstep("water", -1);
    expect(hit.mock.calls[3]).toEqual([0.003, 2200, 3800, 0.55, 0.028, 2.4]);
    const droplets = hit.mock.calls.slice(4);
    expect(droplets).toHaveLength(12);
    for (const [delay, start, end, , , q] of droplets) {
      expect(delay).toBeGreaterThanOrEqual(0.03);
      expect(delay).toBeLessThanOrEqual(0.32);
      expect(start).toBeGreaterThanOrEqual(750);
      expect(end).toBeGreaterThan(start);
      expect(end).toBeLessThanOrEqual(2800);
      expect(q).toBeUndefined();
    }
  });

  it("sends distant bubbles to the long response and defers a snap through the 250 ms footfall", async () => {
    const reverb = vi.spyOn(acoustics, "reverb");
    const { ctx, hit, voice, sound } = await listen();
    expect(reverb.mock.calls.map(([, response]) => response.duration)).toEqual([2.55, 0.65]);
    ctx.currentTime = 4;
    sound.update(hall);
    expect(hit.mock.calls[0]).toEqual([0, 3700, 1800, 0.04, 0.031, 3.5]);
    const bubble = hit.mock.calls[2];
    expect(bubble[2] / bubble[1]).toBeCloseTo(2.15);
    expect(bubble[3]).toBe(0.22);
    const drops = voice.mock.calls[0][0] as unknown as Node;
    const send = drops.outputs.find((out) => out.gain.value === 1.8);
    expect(send?.outputs[0]).toBe(reverb.mock.results[0].value.input);
    sound.footstep("tile", -1);
    voice.mockClear();
    ctx.currentTime = 4.25;
    sound.update(hall);
    expect(voice).not.toHaveBeenCalled();
    ctx.currentTime = 4.251;
    sound.update(hall);
    sound.update(hall);
    expect(voice).toHaveBeenCalledTimes(1);
    expect(voice.mock.calls[0][4]).toBe(3350);
  });

  it("filters the shaft harmonics, pipe flow and short room separately", async () => {
    const turbulence = vi.spyOn(acoustics, "turbulence");
    const { ctx, sound } = await listen();
    sound.update({ ...hall, x: 9.9 });
    const rotor = (hz: number) => ctx.oscillators.find((node) => node.frequency.value === hz);
    expect(rotor(39)?.type).toBe("sine");
    for (const hz of [104, 156]) {
      expect(rotor(hz)?.type).toBe("triangle");
      const iron = rotor(hz)?.outputs[0].outputs[0];
      expect(iron?.type).toBe("lowpass");
      expect(iron?.frequency.value).toBe(240);
    }
    const pipe = turbulence.mock.calls.find(([, , hz]) => hz === 1840)!;
    expect(pipe[4]).toBe(0.038);
    expect((pipe[0] as BiquadFilterNode).frequency.value).toBe(2400);
    expect(turbulence.mock.calls.some(([out, , hz, q]) => out === pipe[0] && hz === 210 && q === 4.2)).toBe(
      true,
    );
    const chamber = ctx.filters.find((node) => node.type === "peaking")!;
    expect([chamber.frequency.value, chamber.Q.value, chamber.gain.value]).toEqual([245, 3, 4]);
    expect(ctx.filters.find((node) => node.type === "highshelf")?.gain.value).toBeLessThan(0);
  });
});
