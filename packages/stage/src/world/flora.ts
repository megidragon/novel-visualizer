/** Plants. Trunks are tubes, crowns are hundreds of small leaves that catch the light like one soft volume. */
import type { FloraId, Rng } from '@nv/core';
import { Color } from 'three';
import { clamp, noise2 } from '../gfx/noise.ts';
import { Mesher, unit, type P2, type P3 } from '../gfx/mesher.ts';

export interface Season {
  snow: boolean;
  autumn: boolean;
  /** Night scenes let magical plants glow more. */
  night: number;
  /** Tints flowers and magical plants. */
  colors: string[];
}

export interface FloraKind {
  kind: 'tree' | 'shrub' | 'cover' | 'water';
  /** Room it needs around its stem, in metres. */
  radius: number;
  height: number;
  /** How many a typical place shows. */
  count: number;
  variants: number;
  make(m: Mesher, random: Rng, season: Season): void;
}

const TAU = Math.PI * 2;
const GREEN = ['#4f7f3a', '#6c9a48', '#3f6b34', '#86a94f'];
const AUTUMN = ['#c8702c', '#d99a35', '#a84a26', '#b5852f'];

/* ------------------------------------------------------------------ */
/* Leaves                                                              */
/* ------------------------------------------------------------------ */

interface Cluster {
  at: P3;
  r: P3;
}

interface LeafOptions {
  count: number;
  size: number;
  colors: string[];
  /** Width against length. */
  wide?: number;
  core?: boolean;
  droop?: number;
  sway?: number;
  snow?: boolean;
}

function leaves(m: Mesher, random: Rng, clusters: Cluster[], options: LeafOptions): void {
  const { size, wide = 0.62, droop = 0, sway = 0.3 } = options;
  const dyes = options.colors.map(c => new Color(c));
  const tint = new Color(), dark = new Color(), white = new Color('#eef4f8');
  const volume = clusters.reduce((sum, c) => sum + c.r[0] * c.r[1] + c.r[1] * c.r[2], 0);
  for (const { at, r } of clusters) {
    if (options.core !== false) {
      dark.copy(dyes[0]).multiplyScalar(0.62);
      m.paint({ mat: 'leaf', color: dark, sway });
      m.at(at[0], at[1], at[2], () => void m.ball(r[0] * 0.8, r[1] * 0.78, r[2] * 0.8, { lump: 0.3, seg: 10, seed: Math.round(random() * 99) }));
    }
    const n = Math.max(6, Math.round((options.count * (r[0] * r[1] + r[1] * r[2])) / volume));
    for (let i = 0; i < n; i++) {
      // Even spread over the ellipsoid, a little denser on top where light falls.
      const y = 1 - 2 * ((i + random()) / n), a = i * 2.39996 + random() * 0.6, s = Math.sqrt(Math.max(0, 1 - y * y));
      const out: P3 = [Math.sin(a) * s, y, Math.cos(a) * s];
      const k = random.range(0.78, 1.08);
      const p: P3 = [at[0] + out[0] * r[0] * k, at[1] + out[1] * r[1] * k, at[2] + out[2] * r[2] * k];
      const nn = unit([out[0], out[1] * 0.9 + 0.35, out[2]]);
      const along = unit([out[0] * 0.5 + random.range(-0.8, 0.8), out[1] * 0.3 + random.range(-0.5, 0.7) - droop, out[2] * 0.5 + random.range(-0.8, 0.8)]);
      const shade = 0.72 + 0.34 * clamp(out[1] * 0.5 + 0.5, 0, 1) + random.range(-0.07, 0.07);
      tint.copy(random.pick(dyes)).multiplyScalar(shade);
      if (options.snow && out[1] > 0.1) tint.lerp(white, clamp(out[1] * 1.5, 0, 0.95));
      m.paint({ mat: 'leaf', color: tint, sway });
      leaf(m, p, along, nn, size * random.range(0.75, 1.3), wide);
    }
  }
}

/** One leaf-shaped card: base, two sides and a tip, all sharing the soft normal of the crown. */
function leaf(m: Mesher, p: P3, along: P3, n: P3, length: number, wide: number): void {
  const side = unit([along[1] * n[2] - along[2] * n[1], along[2] * n[0] - along[0] * n[2], along[0] * n[1] - along[1] * n[0]]);
  const w = length * wide * 0.5;
  const base = m.vert(p[0], p[1], p[2], n[0], n[1], n[2], 0, 0);
  m.vert(p[0] + along[0] * length * 0.45 + side[0] * w, p[1] + along[1] * length * 0.45 + side[1] * w, p[2] + along[2] * length * 0.45 + side[2] * w, n[0], n[1], n[2], w, length * 0.45);
  m.vert(p[0] + along[0] * length, p[1] + along[1] * length, p[2] + along[2] * length, n[0], n[1], n[2], 0, length);
  m.vert(p[0] + along[0] * length * 0.45 - side[0] * w, p[1] + along[1] * length * 0.45 - side[1] * w, p[2] + along[2] * length * 0.45 - side[2] * w, n[0], n[1], n[2], -w, length * 0.45);
  m.tri(base, base + 1, base + 2);
  m.tri(base, base + 2, base + 3);
}

/** A blade of grass that bends over: rooted at the ground, free at the tip. */
function blade(m: Mesher, x: number, z: number, height: number, width: number, lean: number, yaw: number, y = 0, sway = 1): void {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const px = Math.cos(yaw) * width * 0.5, pz = -Math.sin(yaw) * width * 0.5;
  const nx = s * 0.35, nz = c * 0.35;
  const levels: [t: number, w: number][] = [[0, 1], [0.5, 0.8], [1, 0]];
  const start = m.count;
  for (const [t, w] of levels) {
    const bend = lean * t * t;
    m.setSway(t * t * sway);
    const cx = x + s * bend, cy = y + height * t * (1 - Math.abs(lean / height) * 0.25 * t), cz = z + c * bend;
    if (w > 0) {
      m.vert(cx - px * w, cy, cz - pz * w, nx, 0.93, nz, 0, t * height);
      m.vert(cx + px * w, cy, cz + pz * w, nx, 0.93, nz, width, t * height);
    } else m.vert(cx, cy, cz, nx, 0.93, nz, 0, height);
  }
  m.tri(start, start + 1, start + 3);
  m.tri(start, start + 3, start + 2);
  m.tri(start + 2, start + 3, start + 4);
}

/* ------------------------------------------------------------------ */
/* Branches                                                            */
/* ------------------------------------------------------------------ */

interface Growth {
  from: P3;
  dir: P3;
  length: number;
  radius: number;
  depth: number;
  /** How far branches turn away from their parent. */
  spread: number;
  /** Wander of each branch. */
  gnarl: number;
  /** Positive lifts tips to the sky, negative weighs them down. */
  lift: number;
  children: [number, number];
  shrink?: number;
}

/** Grows a branch and its children. Returns the tips, where leaves go. */
function grow(m: Mesher, random: Rng, g: Growth, tips: P3[] = []): P3[] {
  const steps = g.depth > 1 ? 4 : 3;
  const path: P3[] = [g.from];
  let p = g.from, d = g.dir;
  for (let i = 0; i < steps; i++) {
    d = unit([d[0] + random.range(-1, 1) * g.gnarl, d[1] + random.range(-0.6, 0.6) * g.gnarl + g.lift * 0.3, d[2] + random.range(-1, 1) * g.gnarl]);
    p = [p[0] + (d[0] * g.length) / steps, p[1] + (d[1] * g.length) / steps, p[2] + (d[2] * g.length) / steps];
    path.push(p);
  }
  const thin = g.depth === 0 ? 0.25 : 0.62;
  m.tube(path, t => g.radius * (1 - (1 - thin) * t), { sides: g.radius > 0.12 ? 8 : 5, seg: steps * (g.radius > 0.12 ? 3 : 1), caps: g.depth === 0 });
  if (g.depth === 0) {
    tips.push(p);
    return tips;
  }
  const n = random.int(...g.children);
  const turn = random() * TAU;
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * TAU + random.range(-0.4, 0.4);
    const start = i === 0 ? path[steps] : path[random.int(Math.ceil(steps * 0.5), steps)];
    const side: P3 = Math.abs(d[1]) > 0.8 ? [Math.sin(a), 0, Math.cos(a)] : unit([Math.sin(a) + d[2] * 0.6, Math.abs(Math.cos(a)) * 0.6, Math.cos(a) - d[0] * 0.6]);
    const k = g.spread * random.range(0.7, 1.2);
    grow(m, random, {
      ...g, from: start, dir: unit([d[0] + side[0] * k, d[1] + side[1] * k + g.lift * 0.2, d[2] + side[2] * k]),
      length: g.length * (g.shrink ?? 0.72) * random.range(0.8, 1.15), radius: g.radius * thin * 0.82, depth: g.depth - 1,
    }, tips);
  }
  return tips;
}

const roots = (m: Mesher, random: Rng, r: number, reach: number, n = 5): void => {
  const turn = random() * TAU;
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * TAU, s = Math.sin(a), c = Math.cos(a), k = reach * random.range(0.7, 1.2);
    m.tube([[s * r * 0.6, r * 1.6, c * r * 0.6], [s * r * 1.1, r * 0.5, c * r * 1.1], [s * k * 0.7, 0.05, c * k * 0.7], [s * k, -0.15, c * k]], t => r * (0.42 - 0.32 * t), { sides: 6 });
  }
};

/** Gathers neighbouring tips so that a crown is a few masses instead of confetti. */
function crown(tips: P3[], random: Rng, size: number, flat = 0.72): Cluster[] {
  return tips.map(p => {
    const k = size * random.range(0.8, 1.25);
    return { at: [p[0], p[1] + k * 0.15, p[2]] as P3, r: [k, k * flat, k] as P3 };
  });
}

const leafDyes = (season: Season, green = GREEN): string[] => (season.autumn ? AUTUMN : green);

/* ------------------------------------------------------------------ */
/* Species                                                             */
/* ------------------------------------------------------------------ */

const flowerDyes = (season: Season): string[] => [...season.colors.filter(c => saturation(c) > 0.25), '#e8586a', '#f2c14a', '#f4f0e4', '#9a6bd0', '#f08ab0'];
const saturation = (hex: string): number => new Color(hex).getHSL({ h: 0, s: 0, l: 0 }).s;

export const FLORA_KINDS: Record<FloraId, FloraKind> = {
  oak: {
    kind: 'tree', radius: 1.9, height: 6.4, count: 14, variants: 3,
    make(m, random, season) {
      m.object().paint('bark', '#5d4735');
      roots(m, random, 0.3, 0.75);
      const tips = grow(m, random, { from: [0, -0.1, 0], dir: [random.range(-0.08, 0.08), 1, random.range(-0.08, 0.08)], length: random.range(2, 2.6), radius: 0.3, depth: 2, spread: 0.95, gnarl: 0.13, lift: 0.16, children: [3, 4], shrink: 0.74 });
      m.object();
      leaves(m, random, [...crown(tips, random, 0.95), { at: [0, 4.9, 0], r: [1.5, 0.95, 1.5] }], { count: 1500, size: 0.3, colors: leafDyes(season), snow: season.snow });
    },
  },
  birch: {
    kind: 'tree', radius: 1.2, height: 6.6, count: 18, variants: 3,
    make(m, random, season) {
      m.object().paint('plaster', '#e6e0d4');
      const lean = random.range(-0.4, 0.4);
      const path: P3[] = [[0, -0.1, 0], [lean * 0.2, 2, 0.05], [lean * 0.6, 4, -0.05], [lean, 6, 0]];
      m.tube(path, t => 0.13 - 0.09 * t, { sides: 8 });
      m.paint('plain', '#2c2926');
      for (let i = 0; i < 12; i++) {
        const y = random.range(0.3, 4.6), a = random() * TAU, r = 0.132 - 0.018 * y, x = lean * 0.6 * (y / 4) ** 1.4;
        m.at(x + Math.sin(a) * r * 0.9, y, Math.cos(a) * r * 0.9, () => void m.box(0.09, 0.025, 0.012), (a * 180) / Math.PI);
      }
      m.paint('bark', '#a89c8a');
      const tips: P3[] = [];
      for (let i = 0; i < 7; i++) {
        const y = 2.6 + i * 0.5, a = i * 2.4 + random(), k = 1.25 - i * 0.1;
        const tip: P3 = [lean * (y / 6) + Math.sin(a) * k, y + 0.7, Math.cos(a) * k];
        m.tube([[lean * (y / 6), y, 0], [lean * (y / 6) + Math.sin(a) * k * 0.6, y + 0.5, Math.cos(a) * k * 0.6], tip], t => 0.03 - 0.02 * t, { sides: 4, seg: 3 });
        tips.push(tip);
      }
      m.object();
      leaves(m, random, crown([...tips, [lean, 6.2, 0]], random, 0.72, 0.9), { count: 1000, size: 0.19, colors: season.autumn ? ['#e0b03a', '#eac65a', '#cf9430'] : ['#8fb04e', '#a9c25f', '#6f9640'], core: false, sway: 0.5, snow: season.snow });
    },
  },
  pine: {
    kind: 'tree', radius: 1.5, height: 8, count: 22, variants: 3,
    make(m, random, season) {
      const h = random.range(6.4, 9.2);
      m.object().paint('bark', '#5a4030').cyl(0.2, 0.05, h, 8);
      m.object();
      const tiers = Math.round(h * 1.15);
      const deep = new Color('#24492f'), light = new Color('#4d7a45'), white = new Color('#eef4f8'), tint = new Color();
      for (let i = 0; i < tiers; i++) {
        const t = i / (tiers - 1), y = 1 + t * (h - 1.2), r = (1 - t) ** 0.85 * 1.75 + 0.16, n = Math.round(9 + (1 - t) * 11);
        m.paint({ mat: 'leaf', color: deep.clone().multiplyScalar(0.75), sway: 0.08 });
        m.at(0, y - r * 0.2, 0, () => void m.cyl(r * 0.74, r * 0.08, r * 0.62, 10, false));
        for (let k = 0; k < n; k++) {
          const a = (k / n) * TAU + i * 1.7 + random.range(-0.12, 0.12), s = Math.sin(a), c = Math.cos(a), len = r * random.range(0.86, 1.18);
          // Each bough is a pair of drooping cards with a lit top.
          for (let j = 0; j < 3; j++) {
            const from = len * (0.2 + j * 0.27), up = y + r * 0.26 - from * 0.42 + random.range(-0.03, 0.03);
            tint.copy(deep).lerp(light, 0.25 + j * 0.28 + random.range(-0.1, 0.1));
            if (season.snow) tint.lerp(white, 0.3 + 0.55 * random());
            m.paint({ mat: 'leaf', color: tint, sway: 0.18 });
            leaf(m, [s * from, up, c * from], unit([s, -0.42 - random() * 0.2, c]), unit([s * 0.45, 0.85, c * 0.45]), len * 0.5, 0.78);
          }
        }
      }
    },
  },
  cypress: {
    kind: 'tree', radius: 0.9, height: 7, count: 10, variants: 2,
    make(m, random, season) {
      const h = random.range(5.6, 8);
      m.object().paint('bark').cyl(0.13, 0.1, 0.9, 8);
      m.object();
      leaves(m, random, [{ at: [0, h * 0.34, 0], r: [0.72, h * 0.27, 0.72] }, { at: [0.03, h * 0.58, 0], r: [0.55, h * 0.27, 0.55] }, { at: [0, h * 0.8, 0], r: [0.3, h * 0.2, 0.3] }], { count: 1000, size: 0.3, wide: 0.42, colors: ['#2f5236', '#43683c', '#26452f'], sway: 0.16, snow: season.snow, droop: -0.8 });
    },
  },
  willow: {
    kind: 'tree', radius: 2.4, height: 5.8, count: 7, variants: 2,
    make(m, random, season) {
      m.object().paint('bark', '#57483a');
      roots(m, random, 0.3, 0.8);
      const tips = grow(m, random, { from: [0, -0.1, 0], dir: [0.12, 1, 0], length: 2.3, radius: 0.3, depth: 2, spread: 0.9, gnarl: 0.16, lift: 0.2, children: [3, 4], shrink: 0.78 });
      m.object();
      const dyes = leafDyes(season, ['#8aa64e', '#a3b95c', '#6f9042']);
      const masses = crown(tips, random, 0.7, 0.6);
      leaves(m, random, masses, { count: 500, size: 0.24, wide: 0.35, colors: dyes, snow: season.snow });
      const tint = new Color();
      for (const { at, r } of masses) {
        for (let i = 0; i < 9; i++) {
          const a = random() * TAU, s = Math.sin(a), c = Math.cos(a), x = at[0] + s * r[0], z = at[2] + c * r[2], drop = Math.min(at[1] - 0.35, random.range(1.4, 3.1));
          const n = Math.round(drop / 0.16);
          for (let k = 0; k < n; k++) {
            const t = k / n;
            tint.set(random.pick(dyes)).multiplyScalar(0.98 - t * 0.12);
            m.paint({ mat: 'leaf', color: tint, sway: 0.3 + t * 1.3 });
            const y = at[1] - t * drop, bow = Math.sin(t * 2.2) * 0.32;
            leaf(m, [x + s * bow, y, z + c * bow], unit([s * 0.25 + (k % 2 ? 0.55 : -0.55) * c, -1, c * 0.25 - (k % 2 ? 0.55 : -0.55) * s]), unit([s, 0.4, c]), 0.25, 0.3);
          }
        }
      }
    },
  },
  cherry: {
    kind: 'tree', radius: 2.1, height: 5, count: 10, variants: 3,
    make(m, random, season) {
      m.object().paint('bark', '#3d2c2b');
      roots(m, random, 0.24, 0.6);
      const tips = grow(m, random, { from: [0, -0.1, 0], dir: [random.range(-0.25, 0.25), 1, random.range(-0.15, 0.15)], length: 1.7, radius: 0.24, depth: 3, spread: 1.05, gnarl: 0.24, lift: 0.1, children: [2, 3], shrink: 0.76 });
      m.object();
      leaves(m, random, crown(tips, random, 0.62, 0.7), { count: 1500, size: 0.17, wide: 0.9, colors: ['#f4b6c8', '#fad3de', '#ee9db6', '#fbe6ec'], core: false, sway: 0.4, snow: season.snow });
      leaves(m, random, crown(tips.filter((_, i) => i % 2 === 0), random, 0.5, 0.65), { count: 100, size: 0.2, wide: 0.9, colors: ['#e58aa8'], sway: 0.3 });
    },
  },
  maple: {
    kind: 'tree', radius: 2, height: 5.4, count: 10, variants: 3,
    make(m, random, season) {
      m.object().paint('bark', '#4b372c');
      roots(m, random, 0.24, 0.6);
      const tips = grow(m, random, { from: [0, -0.1, 0], dir: [random.range(-0.2, 0.2), 1, 0], length: 1.9, radius: 0.24, depth: 2, spread: 1.1, gnarl: 0.2, lift: 0.08, children: [3, 4], shrink: 0.8 });
      m.object();
      leaves(m, random, crown(tips, random, 0.85, 0.5), { count: 1500, size: 0.21, wide: 0.95, colors: ['#c03a26', '#dd6a2c', '#9c2a24', '#e8923a'], sway: 0.4, snow: season.snow });
    },
  },
  bamboo: {
    kind: 'tree', radius: 1, height: 8, count: 30, variants: 3,
    make(m, random, season) {
      const n = random.int(5, 8);
      for (let i = 0; i < n; i++) {
        const a = random() * TAU, d = random.range(0.1, 0.85), x = Math.sin(a) * d, z = Math.cos(a) * d, h = random.range(5, 9), r = random.range(0.035, 0.06);
        const lean = random.range(0.2, 1), la = random() * TAU;
        const at = (t: number): P3 => [x + Math.sin(la) * lean * t * t, h * t, z + Math.cos(la) * lean * t * t];
        const color = random.pick(['#7f9a3f', '#93a94a', '#68853a', '#a4ab58']);
        m.object().paint({ mat: 'plain', color, gloss: 0.25 });
        const joints = Math.round(h / 0.5);
        m.tube(Array.from({ length: 6 }, (_, k) => at(k / 5)), t => r * (1 - 0.6 * t), { sides: 7, seg: 14 });
        m.paint('plain', '#5a6b30');
        for (let k = 1; k < joints; k++) {
          const p = at(k / joints);
          m.at(p[0], p[1], p[2], () => void m.ring(r * (1 - (0.6 * k) / joints) * 1.04, 0.009, { seg: 8, sides: 4 }));
        }
        const dyes = season.autumn ? ['#b8a648', '#cbb95a'] : ['#6f9a3c', '#86ac48', '#557f34'];
        const tint = new Color();
        for (let k = 0; k < 46; k++) {
          const t = random.range(0.42, 1), p = at(t), b = random() * TAU, out = random.range(0.1, 0.75);
          tint.set(random.pick(dyes)).multiplyScalar(random.range(0.8, 1.1));
          m.paint({ mat: 'leaf', color: tint, sway: 0.4 * t });
          leaf(m, [p[0] + Math.sin(b) * out, p[1] + random.range(-0.1, 0.25), p[2] + Math.cos(b) * out], unit([Math.sin(b), -0.45, Math.cos(b)]), unit([Math.sin(b) * 0.4, 0.8, Math.cos(b) * 0.4]), random.range(0.26, 0.42), 0.22);
        }
      }
    },
  },
  palm: {
    kind: 'tree', radius: 1.3, height: 6.2, count: 9, variants: 3,
    make(m, random) {
      const lean = random.range(0.5, 1.8), h = random.range(4.6, 6.6), a = random() * TAU, s = Math.sin(a), c = Math.cos(a);
      const top: P3 = [s * lean, h, c * lean];
      m.object().paint('thatch', '#9a7f5a').tube([[0, -0.2, 0], [s * lean * 0.15, h * 0.35, c * lean * 0.15], [s * lean * 0.55, h * 0.72, c * lean * 0.55], top], t => 0.2 - 0.09 * t, { sides: 9, seg: 14 });
      m.paint('plain', '#6b4a2c');
      for (let i = 0; i < 4; i++) m.at(top[0] + Math.sin(i * 1.7) * 0.15, top[1] - 0.14, top[2] + Math.cos(i * 1.7) * 0.15, () => void m.ball(0.12, 0.14, 0.12, { seg: 8 }));
      m.object();
      const n = 12, tint = new Color();
      for (let i = 0; i < n; i++) {
        const b = (i / n) * TAU + random.range(-0.2, 0.2), sb = Math.sin(b), cb = Math.cos(b), l = random.range(2, 2.7), rise = random.range(0.25, 0.75);
        const mid = (t: number): P3 => [top[0] + sb * l * t, top[1] + rise * Math.sin(t * 2.2) - t * t * 1.5, top[2] + cb * l * t];
        m.paint({ mat: 'plain', color: '#7a8a3a', sway: 0.5 }).tube([mid(0), mid(0.35), mid(0.7), mid(1)], t => 0.028 * (1 - t * 0.8), { sides: 4, seg: 6 });
        for (let k = 1; k < 20; k++) {
          const t = k / 20, p = mid(t), w = 0.62 * Math.sin(Math.min(1, t * 1.3 + 0.12) * Math.PI) ** 0.6 + 0.12;
          for (const side of [-1, 1]) {
            tint.set(random.pick(['#5f9440', '#7aa84c', '#4b7c38'])).multiplyScalar(random.range(0.85, 1.08));
            m.paint({ mat: 'leaf', color: tint, sway: 0.4 + t * 0.6 });
            leaf(m, p, unit([sb * 0.75 + cb * side, -0.55, cb * 0.75 - sb * side]), unit([cb * side * 0.3, 0.92, -sb * side * 0.3]), w, 0.17);
          }
        }
      }
    },
  },
  baobab: {
    kind: 'tree', radius: 2.2, height: 7, count: 5, variants: 2,
    make(m, random, season) {
      m.object().paint('bark', '#8d7560');
      m.grid(18, 10, (u, v) => {
        const a = u * TAU, r = (1.25 - 0.55 * v ** 1.6 + 0.16 * Math.sin(v * 7)) * (1 + 0.12 * Math.sin(a * 5 + v * 2) + 0.06 * noise2(a, v * 3));
        return [Math.sin(a) * r, v * 4.2 - 0.1, Math.cos(a) * r];
      }, { closed: true });
      const tips: P3[] = [];
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + random.range(-0.2, 0.2);
        grow(m, random, { from: [Math.sin(a) * 0.4, 4, Math.cos(a) * 0.4], dir: unit([Math.sin(a), 0.75, Math.cos(a)]), length: 1.3, radius: 0.2, depth: 1, spread: 0.8, gnarl: 0.2, lift: 0.2, children: [2, 3], shrink: 0.7 }, tips);
      }
      m.object();
      leaves(m, random, crown(tips, random, 0.55, 0.5), { count: 700, size: 0.24, colors: leafDyes(season, ['#6a8a3c', '#8aa34c', '#55742f']) });
    },
  },
  'dead-tree': {
    kind: 'tree', radius: 1.3, height: 5.6, count: 9, variants: 3,
    make(m, random, season) {
      m.object().paint('bark', season.snow ? '#6d6660' : '#574b42');
      roots(m, random, 0.22, 0.7);
      grow(m, random, { from: [0, -0.1, 0], dir: [random.range(-0.2, 0.2), 1, random.range(-0.2, 0.2)], length: 2, radius: 0.22, depth: 3, spread: 0.85, gnarl: 0.3, lift: 0.12, children: [2, 4], shrink: 0.68 });
    },
  },
  twisted: {
    kind: 'tree', radius: 1.9, height: 5.6, count: 8, variants: 3,
    make(m, random) {
      m.object().paint('bark', '#3c332f');
      roots(m, random, 0.42, 1.4, 7);
      const tips = grow(m, random, { from: [0, -0.1, 0], dir: [random.range(-0.4, 0.4), 1, random.range(-0.3, 0.3)], length: 2.1, radius: 0.4, depth: 3, spread: 1.2, gnarl: 0.62, lift: -0.02, children: [2, 3], shrink: 0.74 });
      m.object();
      leaves(m, random, crown(tips.filter((_, i) => i % 3 === 0), random, 0.55, 0.45), { count: 220, size: 0.22, wide: 0.4, colors: ['#3a4a38', '#4a5a3c', '#2f3b34'], droop: 0.8, core: false });
      // Hanging moss.
      for (const p of tips.filter((_, i) => i % 2)) {
        for (let k = 0; k < 4; k++) {
          m.paint({ mat: 'leaf', color: '#5c6650', sway: 0.9 });
          leaf(m, [p[0] + random.range(-0.2, 0.2), p[1], p[2] + random.range(-0.2, 0.2)], [0, -1, 0], unit([random.range(-1, 1), 0.3, random.range(-1, 1)]), random.range(0.4, 1.1), 0.1);
        }
      }
    },
  },
  'giant-tree': {
    kind: 'tree', radius: 4.2, height: 20, count: 5, variants: 2,
    make(m, random, season) {
      m.object().paint('bark', '#5a4636');
      m.grid(22, 14, (u, v) => {
        const a = u * TAU, flare = Math.exp(-v * 7), r = (1.5 - 0.5 * v) * (1 + flare * (0.9 + 0.55 * Math.sin(a * 6)) + 0.08 * Math.sin(a * 9 + v * 5) + 0.1 * noise2(a * 2, v * 6));
        return [Math.sin(a) * r + Math.sin(v * 2.4) * 0.5, v * 12 - 0.3, Math.cos(a) * r];
      }, { closed: true });
      roots(m, random, 1.5, 4.6, 7);
      const tips: P3[] = [];
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + random.range(-0.3, 0.3), y = 7 + (i % 3) * 2;
        grow(m, random, { from: [Math.sin(a) * 0.8 + 0.4, y, Math.cos(a) * 0.8], dir: unit([Math.sin(a), 0.55, Math.cos(a)]), length: 4, radius: 0.55, depth: 1, spread: 0.8, gnarl: 0.2, lift: 0.15, children: [3, 4], shrink: 0.7 }, tips);
      }
      m.object();
      leaves(m, random, crown([...tips, [0.4, 15, 0]], random, 2.2, 0.62), { count: 3000, size: 0.62, colors: leafDyes(season, ['#3f6b38', '#55813f', '#2f5531', '#6d9446']), snow: season.snow });
      m.paint({ mat: 'plain', color: '#6b7a44', sway: 0.4 });
      for (let i = 0; i < 12; i++) {
        const p = random.pick(tips), l = random.range(2, 5);
        m.tube([p, [p[0] + 0.2, p[1] - l * 0.5, p[2]], [p[0], p[1] - l, p[2] + 0.1]], 0.025, { sides: 4, seg: 4 });
      }
    },
  },
  'giant-mushroom': {
    kind: 'tree', radius: 1.8, height: 4.6, count: 9, variants: 4,
    make(m, random, season) {
      const h = random.range(2.2, 4.8), r = h * random.range(0.36, 0.52), dye = random.pick([...season.colors.filter(c => saturation(c) > 0.3), '#b8402e', '#7a4aa8', '#2f8f8a', '#d98a35']);
      const bend = random.range(-0.4, 0.4);
      m.object().paint('plain', '#e6d8bd').tube([[0, -0.1, 0], [bend * 0.3, h * 0.4, 0], [bend, h * 0.9, 0]], t => h * (0.085 - 0.03 * t + 0.03 * (1 - t) ** 3), { sides: 12, seg: 10 });
      m.paint('cloth', '#d9c8a6').at(bend * 0.75, h * 0.68, 0, () => void m.cyl(h * 0.12, h * 0.055, h * 0.07, 14, false));
      m.at(bend, h * 0.8, 0, () => {
        const cap: P2[] = [[r * 0.96, -0.02], [r * 1.02, h * 0.04], [r * 0.9, h * 0.14], [r * 0.6, h * 0.24], [r * 0.25, h * 0.29], [0, h * 0.3]];
        m.object().paint({ mat: 'plain', color: dye, gloss: 0.3, glow: season.night * 0.35 }).lathe(cap, 26);
        m.paint({ mat: 'cloth', color: '#f0dfbe', glow: 0.15 + season.night * 0.9 }).lathe([[0.06, h * 0.06], [r * 0.5, h * 0.03], [r * 0.96, -0.02]], 40);
        m.paint({ mat: 'plain', color: '#f6ecd6', glow: season.night * 0.8 });
        for (let i = 0; i < 13; i++) {
          const a = random() * TAU, t = random.range(0.15, 0.86), k = Math.sin(t * Math.PI * 0.5), size = random.range(0.04, 0.1) * r;
          m.at(Math.sin(a) * r * k, h * (0.3 - 0.27 * t ** 2.4), Math.cos(a) * r * k, () => void m.ball(size, size * 0.4, size, { seg: 8 }), [Math.cos(a) * t * 52, 0, -Math.sin(a) * t * 52]);
        }
      });
    },
  },
  mushrooms: {
    kind: 'cover', radius: 0.4, height: 0.4, count: 34, variants: 4,
    make(m, random, season) {
      const dye = random.pick(['#c2402e', '#d98a35', '#a8794a', ...(season.night > 0.5 ? ['#3fb8c0', '#9a6bd0'] : [])]);
      for (let i = 0; i < random.int(4, 8); i++) {
        const a = random() * TAU, d = random.range(0, 0.35), h = random.range(0.1, 0.32), r = h * random.range(0.35, 0.6);
        m.at(Math.sin(a) * d, 0, Math.cos(a) * d, () => {
          m.object().paint('plain', '#ecdfc6').cyl(h * 0.14, h * 0.1, h * 0.85, 6);
          m.paint({ mat: 'plain', color: dye, glow: season.night * 0.9 }).at(0, h * 0.78, 0, () => void m.dome(r, h * 0.36, 10));
        }, [random.range(-9, 9), 0, random.range(-9, 9)]);
      }
    },
  },
  cactus: {
    kind: 'tree', radius: 0.9, height: 3.4, count: 11, variants: 4,
    make(m, random) {
      const stem = (path: P3[], r: number): void => {
        m.tube(path, t => r * (0.86 + 0.14 * Math.sin(Math.min(1, t * 4) * 1.57)), { sides: 12, seg: 12 });
        const top = path[path.length - 1];
        m.at(top[0], top[1], top[2], () => void m.dome(r, r * 1.1, 12));
      };
      const color = random.pick(['#5a8a4c', '#6b9a55', '#4b7a4a']);
      m.object().paint('plain', color);
      if (random.chance(0.3)) {
        for (let i = 0; i < 4; i++) m.at(random.range(-0.4, 0.4), 0.24, random.range(-0.4, 0.4), () => void m.ball(0.3, 0.32, 0.3, { seg: 12 }));
      } else {
        const h = random.range(2.2, 3.8);
        stem([[0, -0.1, 0], [0, h * 0.5, 0], [0.03, h, 0]], 0.22);
        for (const side of random.shuffle([-1, 1]).slice(0, random.int(1, 2))) {
          const y = h * random.range(0.3, 0.5), up = random.range(0.7, 1.3);
          stem([[0, y, 0], [side * 0.45, y + 0.06, 0], [side * 0.62, y + 0.3, 0], [side * 0.62, y + 0.3 + up, 0]], 0.14);
        }
        m.paint('plain', '#e8586a').at(0.03, h + 0.26, 0, () => void m.ball(0.09, 0.06, 0.09, { seg: 8 }));
      }
      m.paint('plain', '#e8e0c0');
      const n = m.count;
      for (let i = 0; i < 46; i++) {
        const k = Math.floor(random() * n) * 3, p: P3 = [m.positions[k], m.positions[k + 1], m.positions[k + 2]], nn: P3 = [m.normals[k], m.normals[k + 1], m.normals[k + 2]];
        leaf(m, p, nn, unit([nn[2], 0.5, -nn[0]]), 0.09, 0.09);
      }
    },
  },
  fern: {
    kind: 'shrub', radius: 0.7, height: 0.8, count: 70, variants: 3,
    make(m, random, season) {
      m.object();
      const n = random.int(9, 12), tint = new Color();
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + random.range(-0.25, 0.25), s = Math.sin(a), c = Math.cos(a), l = random.range(0.6, 1), h = random.range(0.4, 0.75);
        const at = (t: number): P3 => [s * l * t, h * Math.sin(t * 2.3) * 0.95, c * l * t];
        for (let k = 1; k < 13; k++) {
          const t = k / 13, p = at(t), w = 0.21 * (1 - t) ** 0.7 + 0.03;
          for (const side of [-1, 1]) {
            tint.set(random.pick(season.autumn ? ['#b5812f', '#9a6a2a'] : ['#4f8038', '#679646', '#3c6a30'])).multiplyScalar(0.75 + 0.4 * t);
            m.paint({ mat: 'leaf', color: tint, sway: t * 0.4 });
            leaf(m, p, unit([s * 0.55 + c * side, 0.12, c * 0.55 - s * side]), [s * 0.2, 0.95, c * 0.2], w, 0.36);
          }
        }
      }
    },
  },
  bush: {
    kind: 'shrub', radius: 0.9, height: 1.1, count: 26, variants: 3,
    make(m, random, season) {
      m.object();
      const n = random.int(3, 5);
      const masses: Cluster[] = Array.from({ length: n }, (_, i) => {
        const a = (i / n) * TAU + random(), d = i === 0 ? 0 : random.range(0.3, 0.6), k = random.range(0.42, 0.72);
        return { at: [Math.sin(a) * d, k * 0.7, Math.cos(a) * d], r: [k, k * 0.86, k] };
      });
      leaves(m, random, masses, { count: 420, size: 0.2, colors: leafDyes(season), snow: season.snow, sway: 0.16 });
      if (!season.snow && random.chance(0.6)) leaves(m, random, masses.map(c => ({ at: c.at, r: [c.r[0] * 1.08, c.r[1] * 1.08, c.r[2] * 1.08] as P3 })), { count: 34, size: 0.11, wide: 1, colors: [random.pick(flowerDyes(season))], core: false, sway: 0.16 });
    },
  },
  reeds: {
    kind: 'water', radius: 0.5, height: 1.8, count: 60, variants: 3,
    make(m, random, season) {
      m.object();
      const dyes = (season.autumn ? ['#b89a54', '#a38446'] : ['#8a9a52', '#a8a862', '#6f8644']).map(c => new Color(c));
      for (let i = 0; i < 20; i++) {
        const a = random() * TAU, d = random.range(0, 0.45);
        m.paint({ mat: 'grass', color: random.pick(dyes) }).pattern_('leaf');
        blade(m, Math.sin(a) * d, Math.cos(a) * d, random.range(1, 1.9), 0.035, random.range(0.1, 0.6), random() * TAU, -0.2, 0.7);
      }
      for (let i = 0; i < 4; i++) {
        const a = random() * TAU, d = random.range(0, 0.4), x = Math.sin(a) * d, z = Math.cos(a) * d, h = random.range(1.3, 1.9);
        m.paint({ mat: 'plain', color: '#8a8a4a', sway: 0.4 }).at(x, -0.2, z, () => void m.cyl(0.01, 0.008, h, 4));
        m.paint({ mat: 'fur', color: '#5e3d24', sway: 0.5 }).at(x, h - 0.32, z, () => void m.cyl(0.032, 0.03, 0.24, 7));
      }
    },
  },
  grass: {
    kind: 'cover', radius: 0.35, height: 0.6, count: 700, variants: 4,
    make(m, random, season) {
      m.object();
      const dyes = (season.snow ? ['#b8b894', '#a3a585'] : season.autumn ? ['#b99a4c', '#a07f3a', '#c4a85a'] : ['#6f9a42', '#87ad4e', '#557f38']).map(c => new Color(c));
      for (let i = 0; i < 18; i++) {
        const a = random() * TAU, d = random.range(0, 0.34);
        m.paint({ mat: 'grass', color: random.pick(dyes) }).pattern_('leaf');
        blade(m, Math.sin(a) * d, Math.cos(a) * d, random.range(0.3, 0.72), 0.036, random.range(0.05, 0.36), random() * TAU, -0.03, 0.8);
      }
    },
  },
  flowers: {
    kind: 'cover', radius: 0.35, height: 0.5, count: 340, variants: 6,
    make(m, random, season) {
      m.object();
      const dye = random.pick(flowerDyes(season)), tint = new Color();
      for (let i = 0; i < 7; i++) {
        const a = random() * TAU, d = random.range(0, 0.32);
        m.paint({ mat: 'leaf', color: '#5f8a3e' });
        blade(m, Math.sin(a) * d, Math.cos(a) * d, random.range(0.16, 0.34), 0.034, random.range(0.05, 0.2), random() * TAU, -0.02, 0.5);
      }
      for (let i = 0; i < random.int(4, 7); i++) {
        const a = random() * TAU, d = random.range(0, 0.3), x = Math.sin(a) * d, z = Math.cos(a) * d, h = random.range(0.22, 0.5), r = random.range(0.045, 0.085), petals = random.int(5, 7);
        m.paint({ mat: 'leaf', color: '#5f8a3e' });
        blade(m, x, z, h, 0.016, 0.02, a, -0.02, 0.6);
        tint.set(dye).multiplyScalar(random.range(0.88, 1.12));
        for (let k = 0; k < petals; k++) {
          const b = (k / petals) * TAU;
          m.paint({ mat: 'leaf', color: tint, sway: 0.6, glow: season.night * 0.25 });
          leaf(m, [x, h, z], unit([Math.sin(b), 0.32, Math.cos(b)]), [0, 1, 0.05], r, 0.8);
        }
        m.paint({ mat: 'plain', color: '#e8b83a', sway: 0.6 }).at(x, h + 0.012, z, () => void m.ball(r * 0.3, r * 0.24, r * 0.3, { seg: 6 }));
      }
    },
  },
  wheat: {
    kind: 'cover', radius: 0.3, height: 0.95, count: 900, variants: 4,
    make(m, random) {
      m.object();
      const dyes = ['#d8b04a', '#e6c465', '#c1923a'].map(c => new Color(c));
      for (let i = 0; i < 12; i++) {
        const a = random() * TAU, d = random.range(0, 0.3), x = Math.sin(a) * d, z = Math.cos(a) * d, h = random.range(0.7, 1), yaw = random() * TAU, lean = random.range(0.04, 0.22);
        const tint = random.pick(dyes);
        m.paint({ mat: 'leaf', color: tint });
        blade(m, x, z, h, 0.016, lean, yaw, -0.02, 0.9);
        const tx = x + Math.sin(yaw) * lean, tz = z + Math.cos(yaw) * lean;
        for (let k = 0; k < 6; k++) {
          const b = k * 2.4;
          m.paint({ mat: 'leaf', color: tint.clone().multiplyScalar(1.08), sway: 0.9 });
          leaf(m, [tx, h * 0.86 + k * 0.026, tz], unit([Math.sin(b) * 0.5 + Math.sin(yaw) * 0.3, 1, Math.cos(b) * 0.5 + Math.cos(yaw) * 0.3]), unit([Math.sin(b), 0.5, Math.cos(b)]), 0.085, 0.36);
        }
      }
    },
  },
  lotus: {
    kind: 'water', radius: 0.7, height: 0.4, count: 26, variants: 4,
    make(m, random) {
      for (let i = 0; i < random.int(3, 5); i++) {
        const a = random() * TAU, d = random.range(0.1, 0.8), r = random.range(0.18, 0.36), turn = random() * TAU;
        m.object().paint('plain', random.pick(['#4f7f4a', '#5f9150', '#3f6d48']));
        m.at(Math.sin(a) * d, 0.012 + i * 0.004, Math.cos(a) * d, () => void m.grid(16, 1, (u, v) => {
          const b = turn + u * TAU * 0.93;
          return [Math.sin(b) * r * v, 0.015 * v * v, Math.cos(b) * r * v];
        }, { invert: true }));
      }
      if (random.chance(0.7)) {
        const x = random.range(-0.3, 0.3), z = random.range(-0.3, 0.3), pink = random.pick(['#f0a0bc', '#f6cfdc', '#f8eef0']);
        m.object();
        for (const [ring, tilt, size] of [[9, 0.35, 0.2], [7, 0.9, 0.18], [5, 1.8, 0.14]] as const) {
          for (let k = 0; k < ring; k++) {
            const b = (k / ring) * TAU + tilt;
            m.paint({ mat: 'plain', color: new Color(pink).multiplyScalar(0.92 + tilt * 0.06), glow: 0.08 });
            leaf(m, [x, 0.06, z], unit([Math.sin(b), tilt, Math.cos(b)]), unit([Math.sin(b) * 0.5, 0.8, Math.cos(b) * 0.5]), size, 0.62);
          }
        }
        m.paint('plain', '#e8c04a').at(x, 0.07, z, () => void m.cyl(0.02, 0.035, 0.05, 8));
      }
    },
  },
  crystals: {
    kind: 'shrub', radius: 0.8, height: 1.6, count: 24, variants: 4,
    make(m, random, season) {
      const dye = random.pick([...season.colors.filter(c => saturation(c) > 0.3), '#6fc8e8', '#a988f0', '#7fe0c0']);
      const n = random.int(5, 9);
      m.object().paint('rock').ball(0.5, 0.14, 0.45, { lump: 0.5, seg: 10 });
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + random(), tilt = i === 0 ? 4 : random.range(14, 48), h = (i === 0 ? 1.5 : random.range(0.4, 1.1)) * random.range(0.8, 1.2), r = h * random.range(0.1, 0.16);
        m.object().paint({ mat: 'crystal', color: dye, glow: 0.35 + season.night * 0.6, gloss: 0.96 });
        m.at(Math.sin(a) * 0.14, 0, Math.cos(a) * 0.14, () => void m.lathe([[r * 0.8, -0.05], [r, h * 0.72], [0, h]], 6), [Math.cos(a) * tilt, 0, -Math.sin(a) * tilt]);
      }
    },
  },
  coral: {
    kind: 'shrub', radius: 0.9, height: 1.5, count: 28, variants: 6,
    make(m, random) {
      const dye = random.pick(['#e8685a', '#f09a4a', '#e07ab0', '#8a6bd0', '#e8c85a']);
      const kind = random.int(0, 2);
      m.object().paint({ mat: 'plain', color: dye, glow: 0.12 });
      if (kind === 0) {
        for (let i = 0; i < 4; i++) grow(m, random, { from: [random.range(-0.15, 0.15), -0.05, random.range(-0.15, 0.15)], dir: unit([random.range(-0.5, 0.5), 1, random.range(-0.5, 0.5)]), length: 0.5, radius: 0.06, depth: 2, spread: 0.7, gnarl: 0.2, lift: 0.3, children: [2, 3], shrink: 0.74 });
      } else if (kind === 1) {
        for (let i = 0; i < 6; i++) {
          const a = random() * TAU, d = random.range(0.05, 0.4), h = random.range(0.4, 1.2), r = random.range(0.07, 0.13);
          m.at(Math.sin(a) * d, -0.05, Math.cos(a) * d, () => void m.lathe([[r * 0.6, 0], [r, h * 0.9], [r * 1.1, h], [r * 0.8, h], [r * 0.7, h * 0.6]], 10), [random.range(-10, 10), 0, random.range(-10, 10)]);
        }
      } else {
        m.at(0, 0, 0, () => void m.grid(20, 8, (u, v) => {
          const a = (u - 0.5) * 2.4, r = v * 1.2;
          return [Math.sin(a) * r, Math.cos(a) * r * 0.95, 0.12 * Math.sin(a * 5 + v * 3) * v];
        }, { double: true }));
      }
    },
  },
  alien: {
    kind: 'tree', radius: 1.2, height: 3.6, count: 14, variants: 5,
    make(m, random, season) {
      const dyes = [...season.colors.filter(c => saturation(c) > 0.3), '#d84a9a', '#3fc8b8', '#7a5ae0', '#e8a83a'];
      const stem = random.pick(['#3a4a6a', '#5a3a62', '#2f5a58']), glow = random.pick(dyes);
      const h = random.range(1.8, 3.8), n = random.int(2, 4);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + random(), k = random.range(0.4, 1.1), top: P3 = [Math.sin(a) * k, h * random.range(0.6, 1), Math.cos(a) * k];
        m.object().paint({ mat: 'scales', color: stem, sway: 0.1 }).tube([[0, -0.1, 0], [top[0] * -0.2, top[1] * 0.45, top[2] * -0.2], [top[0] * 0.6, top[1] * 0.85, top[2] * 0.6], top], t => 0.13 * (1 - 0.65 * t), { sides: 8, seg: 12 });
        m.object().paint({ mat: 'plain', color: glow, glow: 0.7 + season.night, sway: 0.2 }).at(...top, () => void m.ball(0.26, 0.32, 0.26, { seg: 14 }));
        m.paint({ mat: 'plain', color: random.pick(dyes), sway: 0.25 });
        for (let j = 0; j < 7; j++) {
          const b = (j / 7) * TAU;
          leaf(m, [top[0], top[1] - 0.12, top[2]], unit([Math.sin(b), 0.15, Math.cos(b)]), unit([Math.sin(b) * 0.3, 0.9, Math.cos(b) * 0.3]), 0.7, 0.34);
        }
      }
      m.paint({ mat: 'plain', color: glow, glow: 0.4 + season.night * 0.6 });
      for (let j = 0; j < 9; j++) {
        const b = (j / 9) * TAU, l = random.range(0.4, 0.8);
        leaf(m, [0, 0.02, 0], unit([Math.sin(b), 0.45, Math.cos(b)]), unit([Math.sin(b) * 0.4, 0.8, Math.cos(b) * 0.4]), l, 0.26);
      }
    },
  },
};

/* ------------------------------------------------------------------ */
/* Far away, trees are just shapes                                     */
/* ------------------------------------------------------------------ */

export function farTree(m: Mesher, random: Rng, kind: 'round' | 'conifer', dyes: string[]): void {
  const h = random.range(5, 8), tint = new Color(random.pick(dyes)).multiplyScalar(random.range(0.85, 1.1));
  m.object();
  if (kind === 'conifer') {
    for (let i = 0; i < 4; i++) {
      const t = i / 4, r = (1 - t) * 1.7 + 0.3;
      m.paint({ mat: 'leaf', color: tint.clone().multiplyScalar(0.8 + t * 0.35) }).at(0, 0.6 + t * h * 0.82, 0, () => void m.cyl(r, 0.02, h * 0.4, 9, false));
    }
    return;
  }
  const wide = random.range(1.5, 2.3), top = h * 0.62;
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + random(), t = i / 6, d = i === 0 ? 0 : wide * (0.95 - t * 0.55), r = random.range(0.75, 1.1) * wide * (0.72 - t * 0.12);
    m.paint({ mat: 'leaf', color: tint.clone().multiplyScalar(0.82 + t * 0.3) });
    m.at(Math.sin(a) * d, top - wide * 0.4 + t * wide * 1.25, Math.cos(a) * d, () => void m.ball(r, r * 0.82, r, { lump: 0.42, seg: 8, seed: i }));
  }
  m.paint('bark').cyl(0.24, 0.16, h * 0.55, 5, false);
}

/** Small things that cover the ground so that it never looks like a carpet. */
export function groundTuft(m: Mesher, random: Rng, colors: string[], height: number): void {
  m.object();
  const dyes = colors.map(c => new Color(c));
  for (let i = 0; i < 8; i++) {
    const a = random() * TAU, d = random.range(0, 0.16);
    m.paint({ mat: 'leaf', color: random.pick(dyes) });
    blade(m, Math.sin(a) * d, Math.cos(a) * d, height * random.range(0.6, 1.3), height * 0.17, height * random.range(0.1, 0.7), random() * TAU, -0.02, 0.5);
  }
}

export function fallenLeaves(m: Mesher, random: Rng, colors: string[]): void {
  m.object();
  for (let i = 0; i < 9; i++) {
    const a = random() * TAU, d = random.range(0, 0.5), b = random() * TAU;
    m.paint({ mat: 'leaf', color: new Color(random.pick(colors)).multiplyScalar(random.range(0.85, 1.15)) });
    leaf(m, [Math.sin(a) * d, 0.02 + random() * 0.02, Math.cos(a) * d], unit([Math.sin(b), random.range(0, 0.25), Math.cos(b)]), [0, 1, 0.1], random.range(0.08, 0.15), 0.75);
  }
}
