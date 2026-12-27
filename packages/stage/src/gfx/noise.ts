/** Small deterministic noises for shaping geometry on the CPU. */
const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function lattice(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483647.5 - 1;
}

/** Value noise in -1..1. */
export function noise3(x: number, y: number, z: number, seed = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const row = (dy: number, dz: number): number => lerp(lattice(xi, yi + dy, zi + dz, seed), lattice(xi + 1, yi + dy, zi + dz, seed), u);
  return lerp(lerp(row(0, 0), row(1, 0), v), lerp(row(0, 1), row(1, 1), v), w);
}

export const noise2 = (x: number, y: number, seed = 0): number => noise3(x, y, 0.5, seed);

/** Layered noise in roughly -1..1. */
export function fbm2(x: number, y: number, octaves = 4, seed = 0): number {
  let sum = 0, amp = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(x, y, seed + i * 17) * amp;
    total += amp;
    amp *= 0.5;
    x = x * 2.03 + 11.3;
    y = y * 2.03 - 7.1;
  }
  return sum / total;
}

/** Sharp ridges in 0..1, for mountains. */
export function ridge2(x: number, y: number, octaves = 4, seed = 0): number {
  let sum = 0, amp = 0.5, total = 0, weight = 1;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(noise2(x, y, seed + i * 31));
    n *= n * weight;
    weight = Math.min(1, n * 1.6);
    sum += n * amp;
    total += amp;
    amp *= 0.5;
    x = x * 2.1 + 3.7;
    y = y * 2.1 + 9.2;
  }
  return sum / total;
}

export const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const mix = lerp;
export const clamp = (x: number, min: number, max: number): number => Math.min(max, Math.max(min, x));
