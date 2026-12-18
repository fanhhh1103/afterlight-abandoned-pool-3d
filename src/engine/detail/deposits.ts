// Metre-scale broken areas. The worker and the mortar shader share centres
// and extents so a heap of loose porcelain exposes its parent bed.
export const impacts = [
  [-2.67, -2.57, 0.39, 0.78],
  [-1.65, 1.82, 0.57, 0.4],
  [-0.66, 4.71, 0.66, 0.35],
  [1.22, 4.46, 0.58, 0.41],
  [1.93, 2.48, 0.32, 0.64],
  [0.66, 1.47, 0.6, 0.27],
  [2.52, -3.18, 0.38, 0.55],
  [-0.39, -4.41, 0.52, 0.36],
  [0.83, -5.64, 0.67, 0.46],
] as const;
export function flakeProfile(seed: () => number) {
  return { thickness: 0.005 + seed() * 0.004, tilt: ((4 + 9 * seed()) * Math.PI) / 180 };
}
