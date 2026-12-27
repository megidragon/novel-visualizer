/** Land: height, colour and water for every landform. */
import type { LandformId, Rng, SurfaceId, WaterId } from '@nv/core';
import { Color } from 'three';
import type { MaterialId } from '@nv/core';
import { clamp, fbm2, mix, noise2, ridge2, smoothstep } from '../gfx/noise.ts';
import { Mesher, type P2, type P3 } from '../gfx/mesher.ts';

export interface SurfaceLook {
  mat: MaterialId;
  color: string;
  alt: string;
  /** Man-made floors only cover the acting area; the land around keeps its own surface. */
  built?: boolean;
}

export const SURFACE_LOOKS: Record<SurfaceId, SurfaceLook> = {
  grass: { mat: 'grass', color: '#6f9448', alt: '#8fa653' },
  meadow: { mat: 'grass', color: '#7da04c', alt: '#a9b65e' },
  moss: { mat: 'grass', color: '#4d6e3d', alt: '#6b7f45' },
  autumn: { mat: 'grass', color: '#b5702f', alt: '#8c5a2b' },
  dirt: { mat: 'dirt', color: '#8a6b4a', alt: '#75583b' },
  mud: { mat: 'dirt', color: '#5c4936', alt: '#4a3c2e' },
  sand: { mat: 'sand', color: '#d6b980', alt: '#c39f66' },
  redsand: { mat: 'sand', color: '#c8743f', alt: '#a9552e' },
  rock: { mat: 'rock', color: '#8b8780', alt: '#6f6b66' },
  snow: { mat: 'snow', color: '#dde5ee', alt: '#c6d4e2' },
  ice: { mat: 'ice', color: '#b9dcea', alt: '#94c3d8' },
  ash: { mat: 'dirt', color: '#6b6769', alt: '#524e52' },
  lava: { mat: 'lava', color: '#ff6a1f', alt: '#ff8a2c' },
  cobble: { mat: 'plain', color: '#8f8a82', alt: '#7a756e', built: true },
  flagstone: { mat: 'plain', color: '#a39d90', alt: '#8c8678', built: true },
  marble: { mat: 'marble', color: '#e2dccf', alt: '#cfc7b8', built: true },
  planks: { mat: 'plank', color: '#97704a', alt: '#7f5b39', built: true },
  tatami: { mat: 'plain', color: '#c2b782', alt: '#b5a974', built: true },
  carpet: { mat: 'carpet', color: '#8e2f36', alt: '#7a262d', built: true },
  checker: { mat: 'plain', color: '#e6dfd0', alt: '#e6dfd0', built: true },
  metal: { mat: 'panel', color: '#7e8892', alt: '#6c757e', built: true },
  asphalt: { mat: 'asphalt', color: '#55575c', alt: '#46484d', built: true },
  crystal: { mat: 'crystal', color: '#8fb8e8', alt: '#b99be8' },
};

/** Natural ground of each landform when the design does not say, or under a built floor. */
const WILD: Record<LandformId, SurfaceId> = {
  plain: 'grass', hills: 'grass', valley: 'grass', peaks: 'rock', karst: 'moss', canyon: 'redsand', dunes: 'sand', cliff: 'grass', island: 'sand', shore: 'sand',
  riverbank: 'grass', terraces: 'grass', crater: 'ash', floating: 'grass', swamp: 'mud', cavern: 'rock',
};

export interface Water {
  level: number;
  kind: Exclude<WaterId, 'none' | 'puddles'>;
}

export interface Land {
  height(x: number, z: number): number;
  /** Distance from the centre where the land simply ends (floating islands). */
  radius: number;
  water: Water | null;
  wild: SurfaceId;
  surface: SurfaceId;
  underWater(x: number, z: number): boolean;
}

/** The stage: everyone acts inside this radius on nearly flat ground. */
export const STAGE_RADIUS = 5.4;

export function shapeLand(landform: LandformId, surface: SurfaceId | undefined, water: WaterId, seed: number): Land {
  const flat = (x: number, z: number, margin = 4.5): number => smoothstep(STAGE_RADIUS, STAGE_RADIUS + margin, Math.hypot(x, z * 1.15));
  const river = (x: number): number => -7.6 + Math.sin(x * 0.11 + seed) * 2.2 + Math.sin(x * 0.27) * 0.6;

  let height: (x: number, z: number) => number;
  let radius = Infinity;
  let level = -0.55;
  switch (landform) {
    case 'plain': height = (x, z) => fbm2(x * 0.06, z * 0.06, 3, seed) * 0.7 * flat(x, z); break;
    case 'hills': height = (x, z) => (fbm2(x * 0.045, z * 0.045, 4, seed) * 5.2 + 1.3 + Math.max(0, -z - 8) * 0.07) * flat(x, z, 11); break;
    case 'valley': height = (x, z) => (Math.pow(Math.max(0, Math.abs(x) - 5) * 0.13, 1.7) * 3.4 + fbm2(x * 0.08, z * 0.05, 4, seed) * 1.8 * Math.min(1, Math.abs(x) / 14)) * flat(x, z, 7); break;
    case 'peaks': height = (x, z) => {
      const r = Math.hypot(x, z), out = smoothstep(7, 19, r);
      const crag = ridge2(x * 0.045, z * 0.045, 4, seed);
      const back = smoothstep(4, -16, z) * smoothstep(8, 24, r);
      return mix(fbm2(x * 0.2, z * 0.2, 3, seed) * 0.35 * flat(x, z), -13 + crag * 17 + back * 9 * crag, out);
    }; break;
    case 'karst': height = (x, z) => {
      const r = Math.hypot(x, z) + noise2(x * 0.25, z * 0.25, seed) * 1.6;
      return mix(fbm2(x * 0.2, z * 0.2, 3, seed) * 0.4 * flat(x, z), -26, smoothstep(8.4, 12.5, r));
    }; break;
    case 'canyon': height = (x, z) => {
      const w = Math.abs(x + noise2(z * 0.07, 1, seed) * 3.4) - 8.5;
      const step = (t: number): number => Math.floor(t) + smoothstep(0.55, 1, t - Math.floor(t));
      return Math.max(0, step(clamp(w * 0.55, 0, 5)) * 2.9 + fbm2(x * 0.15, z * 0.15, 3, seed) * 0.8) * flat(x, z, 3);
    }; break;
    case 'dunes': height = (x, z) => {
      const p = x * 0.07 + z * 0.11 + fbm2(x * 0.03, z * 0.03, 3, seed) * 2.4;
      const f = p - Math.floor(p);
      return (f < 0.72 ? smoothstep(0, 0.72, f) : 1 - smoothstep(0.72, 1, f)) * 3.6 * flat(x, z, 9);
    }; break;
    case 'cliff': height = (x, z) => {
      const edge = -5.4 + noise2(x * 0.16, 3, seed) * 1.5 + Math.abs(x) * 0.05;
      const land = fbm2(x * 0.08, z * 0.08, 3, seed) * 1.4 * flat(x, z) + Math.max(0, Math.abs(x) - 9) * 0.12;
      return mix(-17 + ridge2(x * 0.1, z * 0.1, 3, seed) * 4, land, smoothstep(edge - 1.4, edge + 0.4, z));
    }; level = -13; break;
    case 'island': height = (x, z) => {
      const r = Math.hypot(x, z * 1.1) + noise2(x * 0.18, z * 0.18, seed) * 2;
      return mix(fbm2(x * 0.15, z * 0.15, 3, seed) * 0.7 * flat(x, z) + 0.05, -3.4, smoothstep(9, 17, r));
    }; break;
    case 'shore': height = (x, z) => {
      const line = -4.6 + noise2(x * 0.07, 5, seed) * 1.8;
      return z > line ? fbm2(x * 0.1, z * 0.1, 3, seed) * 0.7 * flat(x, z) + Math.max(0, z - 7) * 0.05 : (z - line) * 0.2;
    }; level = -0.42; break;
    case 'riverbank': height = (x, z) => {
      const d = Math.abs(z - river(x));
      const bank = fbm2(x * 0.07, z * 0.07, 4, seed) * 2.2 * flat(x, z, 7) + smoothstep(-11, -26, z) * 3;
      return mix(-1.5, bank, smoothstep(1.7, 3.6, d));
    }; break;
    case 'terraces': height = (x, z) => {
      const rise = Math.max(0, -z - 5) * 0.3 + Math.max(0, Math.abs(x) - 8) * 0.1 + fbm2(x * 0.06, z * 0.06, 3, seed) * 0.7;
      const k = rise / 1.15;
      return Math.max(0, (Math.floor(k) + smoothstep(0.86, 1, k - Math.floor(k))) * 1.15) * flat(x, z, 2);
    }; break;
    case 'crater': height = (x, z) => {
      const r = Math.hypot(x, z);
      return (Math.exp(-Math.pow((r - 19) / 4.4, 2)) * 7.5 - smoothstep(22, 40, r) * 2 + fbm2(x * 0.16, z * 0.16, 4, seed) * 1.6) * flat(x, z, 6);
    }; break;
    case 'floating': radius = 10.5; height = (x, z) => fbm2(x * 0.14, z * 0.14, 4, seed) * 1.5 * flat(x, z, 4) + 0.02; break;
    case 'swamp': height = (x, z) => (fbm2(x * 0.16, z * 0.16, 4, seed) * 1.7 - 0.35) * flat(x, z, 3) + 0.02; level = -0.18; break;
    case 'cavern': height = (x, z) => (fbm2(x * 0.14, z * 0.14, 4, seed) * 1.4 + smoothstep(15, 26, Math.hypot(x, z)) * 9) * flat(x, z, 5); break;
  }

  // Bodies of water carve their own bed unless the landform already has one.
  const base = height;
  const natural = landform === 'shore' || landform === 'island' || landform === 'riverbank' || landform === 'swamp' || landform === 'cliff';
  const want = water === 'none' && (landform === 'shore' || landform === 'island' || landform === 'cliff') ? 'sea' : water === 'none' && landform === 'riverbank' ? 'river' : water === 'none' && landform === 'swamp' ? 'pond' : water;
  if (!natural && want !== 'none' && want !== 'puddles') {
    if (want === 'river' || want === 'canal' || want === 'lava' || want === 'toxic') {
      height = (x, z) => {
        const d = Math.abs(z - (want === 'canal' ? -7.4 : river(x)));
        const bed = smoothstep(want === 'canal' ? 1.9 : 1.6, want === 'canal' ? 2.05 : 3.4, d);
        return mix(-1.5, Math.max(base(x, z), -0.1) * smoothstep(2.5, 6, d) + base(x, z) * 0, bed) + (d > 6 ? base(x, z) * (1 - smoothstep(2.5, 6, d)) : 0);
      };
    } else if (want === 'sea' || want === 'lake') {
      height = (x, z) => {
        const line = (want === 'sea' ? -6.5 : -7.5) + noise2(x * 0.09, 8, seed) * 1.8;
        const far = want === 'lake' ? smoothstep(-34, -44, z) * 6 : 0;
        return z > line ? base(x, z) * smoothstep(line, line + 5, z) : Math.max(-3, (z - line) * 0.32) + far;
      };
    } else {
      // pond or the pool of a waterfall
      const cx = want === 'waterfall' ? 0 : -6.2, cz = want === 'waterfall' ? -9 : -4.6, r0 = want === 'waterfall' ? 4.4 : 3.1;
      height = (x, z) => {
        const d = Math.hypot(x - cx, (z - cz) * 1.25) + noise2(x * 0.5, z * 0.5, seed) * 0.5;
        const wall = want === 'waterfall' ? smoothstep(-10.5, -13, z - Math.abs(x) * 0.12) * (9 + noise2(x * 0.3, z * 0.3, seed) * 2.2) : 0;
        return mix(-1.3, base(x, z) * smoothstep(r0, r0 + 4, d), smoothstep(r0 - 0.9, r0 + 0.5, d)) + wall;
      };
    }
  }

  const wild = surface && !SURFACE_LOOKS[surface].built ? surface : WILD[landform];
  const body: Water | null = want === 'none' || want === 'puddles' ? null : { level, kind: want };
  const h = height;
  return {
    height: h, radius, wild, surface: surface ?? wild, water: body,
    underWater: (x, z) => body !== null && h(x, z) < body.level + 0.06,
  };
}

const WATER_LOOK: Record<Water['kind'], [deep: string, shallow: string]> = {
  pond: ['#2f6170', '#6fa59a'], river: ['#2f6f86', '#79b3ae'], lake: ['#2a5f80', '#6fb0b4'], sea: ['#1f5c84', '#63b6bb'], waterfall: ['#3a7f96', '#a6d8d8'], canal: ['#335f62', '#5f8f86'],
  lava: ['#ff5a14', '#ffa030'], toxic: ['#5f9a1f', '#b6e23c'],
};

/** Squeezes grid lines together near the stage, where the camera is. */
const warp = (t: number, size: number): number => Math.sign(t) * Math.pow(Math.abs(t), 1.75) * size;

export function buildTerrain(mesher: Mesher, land: Land, options: { size?: number; tint?: Color | string; /** How much of the tint the ground takes. */ stain?: number; worn?: (x: number, z: number) => number } = {}): void {
  const size = Number.isFinite(land.radius) ? land.radius : options.size ?? 95;
  const look = SURFACE_LOOKS[land.wild];
  const rock = SURFACE_LOOKS[land.wild === 'snow' || land.wild === 'ice' ? 'rock' : land.wild === 'sand' || land.wild === 'redsand' ? land.wild : land.wild === 'lava' ? 'ash' : 'rock'];
  const a = new Color(look.color), b = new Color(look.alt), stone = new Color(rock.color), wet = new Color(land.water && land.water.kind !== 'lava' ? '#8d7a5c' : look.alt);
  if (options.tint) {
    const t = new Color(options.tint), k = options.stain ?? 0.18;
    a.lerp(t, k);
    b.lerp(t, k);
    if (options.stain) stone.lerp(t, k);
  }
  const path = new Color(land.wild === 'autumn' ? '#8a6440' : '#a08258');
  const n = 116;
  const round = Number.isFinite(land.radius);
  mesher.setId(1);
  const point = (u: number, v: number): P3 => {
    let x: number, z: number;
    if (round) {
      const r = Math.pow(v, 0.9) * size * (0.86 + 0.14 * noise2(Math.sin(u * Math.PI * 2) * 2.2, Math.cos(u * Math.PI * 2) * 2.2, 4) + 0.08), an = u * Math.PI * 2;
      x = Math.sin(an) * r;
      z = Math.cos(an) * r;
    } else {
      x = warp(u * 2 - 1, size);
      z = -warp(v * 2 - 1, size);
    }
    return [x, land.height(x, z), z];
  };
  // Emitted by hand so that each vertex gets its own colour and pattern.
  const nu = round ? 72 : n, nv = round ? 26 : n;
  const pts: P3[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(point(i / nu, round ? j / nv : j / nv));
  const base = mesher.count;
  const c = new Color();
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const [x, y, z] = pts[j * (nu + 1) + i];
      const e = 0.35;
      const dx = land.height(x + e, z) - land.height(x - e, z), dz = land.height(x, z + e) - land.height(x, z - e);
      const l = Math.hypot(dx, 2 * e, dz);
      const steep = 1 - (2 * e) / l;
      const cliffy = smoothstep(0.2, 0.42, steep + noise2(x * 0.4, z * 0.4) * 0.06);
      c.copy(a).lerp(b, clamp(fbm2(x * 0.12, z * 0.12, 3) * 0.9 + 0.5, 0, 1));
      if (land.water) c.lerp(wet, (1 - smoothstep(0.05, 0.9, y - land.water.level)) * 0.6);
      const worn = options.worn && look.mat === 'grass' ? options.worn(x, z) : 0;
      if (worn > 0) c.lerp(path, worn);
      c.lerp(stone, cliffy);
      mesher.paint(cliffy > 0.5 ? rock.mat : look.mat, c);
      mesher.vert(x, y, z, -dx / l, (2 * e) / l, -dz / l, x, z);
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const p = base + j * (nu + 1) + i, q = p + 1, r = p + nu + 2, s = p + nu + 1;
      if (round) {
        mesher.tri(p, s, q);
        mesher.tri(q, s, r);
      } else {
        mesher.tri(p, q, r);
        mesher.tri(p, r, s);
      }
    }
  }
  if (round) {
    // The underside of a floating island: an upturned mountain.
    mesher.object().paint('rock', stone);
    mesher.grid(48, 12, (u, v) => {
      const an = u * Math.PI * 2;
      const rim = point(u, 1);
      const k = Math.pow(1 - v, 0.75) * (0.82 + 0.3 * noise2(Math.sin(an) * 3 + v * 3, Math.cos(an) * 3 - v * 4, 7));
      return [rim[0] * (v === 0 ? 1 : k), rim[1] - v * size * 0.95 - (v > 0 ? noise2(Math.sin(an) * 5, Math.cos(an) * 5 + v, 9) * 1.2 : 0), rim[2] * (v === 0 ? 1 : k)];
    }, { closed: true, invert: true });
  }
}

/** The floor people act on when it is made by hands: paving, boards, carpets. */
export function buildFloor(mesher: Mesher, land: Land, outline: (angle: number) => number, options: { path?: (z: number) => number } = {}): void {
  const look = SURFACE_LOOKS[land.surface];
  if (!look.built) return;
  const a = new Color(look.color), b = new Color(look.alt), c = new Color();
  const mat: MaterialId = look.mat;
  const pattern = land.surface;
  mesher.object();
  const rings = 14, sides = 56;
  const base = mesher.count;
  for (let j = 0; j <= rings; j++) {
    for (let i = 0; i <= sides; i++) {
      const an = (i / sides) * Math.PI * 2;
      const r = outline(an) * (j / rings);
      const x = Math.sin(an) * r, z = Math.cos(an) * r;
      c.copy(a).lerp(b, clamp(fbm2(x * 0.3, z * 0.3, 3) + 0.5, 0, 1));
      mesher.paint(mat, c);
      paintFloorPattern(mesher, pattern);
      mesher.vert(x, land.height(x, z) + 0.025, z, 0, 1, 0, x, z);
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < sides; i++) {
      const p = base + j * (sides + 1) + i, q = p + 1, r = p + sides + 2, s = p + sides + 1;
      mesher.tri(p, s, q);
      mesher.tri(q, s, r);
    }
  }
  if (options.path) {
    const from = 14, to = -30, steps = 44;
    mesher.grid(4, steps, (u, v) => {
      const z = mix(from, to, v), x = options.path!(z) + (u - 0.5) * 2.6 * (1 + noise2(z, u) * 0.15);
      return [x, land.height(x, z) + 0.022, z];
    }, { uv: (u, v) => [u * 2.6, v * 44] as P2 });
  }
}

/** Floor patterns that are not materials of their own. */
export function paintFloorPattern(mesher: Mesher, surface: SurfaceId): void {
  if (surface === 'cobble') mesher.pattern_('cobble');
  else if (surface === 'flagstone') mesher.pattern_('flagstone');
  else if (surface === 'tatami') mesher.pattern_('tatami');
  else if (surface === 'checker') mesher.pattern_('checker', 0.4);
}

export function buildWater(mesher: Mesher, land: Land, size = 95): void {
  if (!land.water) return;
  const { level, kind } = land.water;
  const [deepHex, shallowHex] = WATER_LOOK[kind];
  const deep = new Color(deepHex), shallow = new Color(shallowHex), foam = new Color(kind === 'lava' ? '#ffd080' : kind === 'toxic' ? '#e6ff9a' : '#f0f7f4'), c = new Color();
  const n = 96;
  mesher.object();
  const base = mesher.count;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = warp((i / n) * 2 - 1, size), z = -warp((j / n) * 2 - 1, size);
      const depth = level - land.height(x, z);
      c.copy(shallow).lerp(deep, smoothstep(0.05, 1.5, depth));
      if (kind !== 'pond') c.lerp(foam, (1 - smoothstep(0, 0.32, depth)) * 0.75);
      if (kind === 'lava') mesher.paint({ mat: 'flame', color: c, glow: 1.5 });
      else mesher.paint({ mat: 'water', color: c, glow: kind === 'toxic' ? 0.5 : 0 });
      mesher.vert(x, level, z, 0, 1, 0, x, z);
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const p = base + j * (n + 1) + i, q = p + 1, r = p + n + 2, s = p + n + 1;
      mesher.tri(p, q, r);
      mesher.tri(p, r, s);
    }
  }
}

/** Mirror-flat patches left by the rain. */
export function buildPuddles(mesher: Mesher, land: Land, random: Rng): void {
  for (let i = 0; i < 9; i++) {
    const a = random.range(0, Math.PI * 2), d = random.range(1.2, 9), x = Math.sin(a) * d, z = Math.cos(a) * d * 0.8;
    const r = random.range(0.4, 1.3), seed = random.int(0, 99);
    mesher.object().paint({ mat: 'glass', color: '#4a5a66', gloss: 0.98 });
    mesher.grid(22, 1, (u, v) => {
      const an = u * Math.PI * 2, k = v * r * (0.75 + 0.35 * noise2(Math.sin(an) * 1.4 + seed, Math.cos(an) * 1.4, seed));
      return [x + Math.sin(an) * k * 1.5, land.height(x, z) + 0.034, z + Math.cos(an) * k];
    }, { closed: true, invert: true });
  }
}
