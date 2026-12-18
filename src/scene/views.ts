import type { DimillianThresholdSpec, DimillianViewSpec } from "../../dimillian-studio/probe/dimillian-probe";
import { floorHeight, roomAt } from "../engine/player";

export const thresholds: DimillianThresholdSpec[] = [
  {
    name: "pool_to_filter_door",
    pos: [5.7, 1.65, 0],
    normal: [1, 0, 0],
    pitch: -0.03,
    maxMae: 2.5,
    maxDiffExclusive: 45,
  },
];
const east = -Math.PI / 2;
function view(
  name: string,
  x: number,
  z: number,
  yaw: number,
  pitch: number,
  compareBounce = false,
  reflections = false,
  fov = 65,
): DimillianViewSpec {
  return {
    name,
    fov,
    room: roomAt(x),
    pose: { x, y: floorHeight(x, z) + 1.65, z, yaw, pitch },
    fixedExposure: 0,
    compareBounce,
    compareToggles: reflections ? ["reflections"] : [],
  };
}
export const views = [
  view("opening", 1.79, 8.56, 0.364, -0.127, true, true),
  view("underfoot", 2.14, 4.38, 1.355, -0.934, false, true, 49),
  view("reverse_bounce", 3.45, -2.16, east + 0.029, -0.083, true, false, 75),
  view("doorway_approach", 3.9, 0, east, -0.02, false, false, 70),
  view("filter_corridor", 8.23, 0.052, east + 0.038, -0.096, true),
  view("crt_monitors", 12.77, 0.22, east + 0.124, -0.128),
];
