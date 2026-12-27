/**
 * How each culture builds: materials, roofs, windows and columns.
 *
 * Structures (`structures.ts`) only say "walls here, a roof there, a door in
 * the middle"; this file decides what that looks like in Kyoto or in Prague.
 */
import type { CultureId, Rng } from '@nv/core';
import { Color } from 'three';
import { mix } from '../gfx/noise.ts';
import { Mesher, type P2, type P3, type Paint } from '../gfx/mesher.ts';

export type RoofKind = 'gable' | 'curved' | 'hip' | 'flat' | 'dome' | 'steep' | 'battlement' | 'thatch' | 'shell';
export type WindowKind = 'square' | 'arch' | 'pointed' | 'lattice' | 'slit' | 'round' | 'wide' | 'strip' | 'none';

export interface Architecture {
  wall: Paint;
  wallAlt: Paint;
  base: Paint;
  frame: Paint;
  roof: Paint;
  trim: Paint;
  door: Paint;
  glass: Paint;
  column: Paint;
  roofKind: RoofKind;
  window: WindowKind;
  /** Exposed timber or painted posts on the walls. */
  posts: boolean;
  floor: number;
}

const lit = (color = '#ffcf7a'): Paint => ({ mat: 'window', color });

const STYLES: Record<CultureId, Architecture> = {
  chinese: {
    wall: { mat: 'plaster', color: '#e4d6bd' }, wallAlt: { mat: 'plaster', color: '#b5463a' }, base: { mat: 'stone', color: '#a39e94' }, frame: { mat: 'wood', color: '#8c2f28' }, roof: { mat: 'rooftile', color: '#3f5a5c' }, trim: { mat: 'gold' },
    door: { mat: 'wood', color: '#7a2420' }, glass: lit('#f6d79a'), column: { mat: 'plain', color: '#a5342a', gloss: 0.35 }, roofKind: 'curved', window: 'lattice', posts: true, floor: 3.2,
  },
  japanese: {
    wall: { mat: 'plaster', color: '#eee6d4' }, wallAlt: { mat: 'plank', color: '#5b4030' }, base: { mat: 'stone', color: '#8b8880' }, frame: { mat: 'wood', color: '#4a3226' }, roof: { mat: 'rooftile', color: '#39434d' }, trim: { mat: 'wood', color: '#3a2820' },
    door: { mat: 'shoji' }, glass: { mat: 'shoji', color: '#f6ecd2' }, column: { mat: 'wood', color: '#5a3d2c' }, roofKind: 'curved', window: 'lattice', posts: true, floor: 2.9,
  },
  medieval: {
    wall: { mat: 'plaster', color: '#e2d3b2' }, wallAlt: { mat: 'stone', color: '#948d80' }, base: { mat: 'stone', color: '#837d72' }, frame: { mat: 'wood', color: '#4d3626' }, roof: { mat: 'shingle', color: '#a04e36' }, trim: { mat: 'wood', color: '#5c4230' },
    door: { mat: 'plank', color: '#6d4a2e' }, glass: lit(), column: { mat: 'stone' }, roofKind: 'gable', window: 'square', posts: true, floor: 2.8,
  },
  gothic: {
    wall: { mat: 'stone', color: '#7b7880' }, wallAlt: { mat: 'stone', color: '#656270' }, base: { mat: 'stone', color: '#57555e' }, frame: { mat: 'stone', color: '#4a4852' }, roof: { mat: 'shingle', color: '#3c4252' }, trim: { mat: 'iron' },
    door: { mat: 'plank', color: '#3b2a24' }, glass: lit('#ffb45a'), column: { mat: 'stone', color: '#6c6974' }, roofKind: 'steep', window: 'pointed', posts: false, floor: 3.6,
  },
  classical: {
    wall: { mat: 'marble', color: '#e8e1d2' }, wallAlt: { mat: 'plaster', color: '#d9a680' }, base: { mat: 'marble', color: '#d3cbb9' }, frame: { mat: 'marble', color: '#f0eadc' }, roof: { mat: 'rooftile', color: '#b9623f' }, trim: { mat: 'gold' },
    door: { mat: 'wood', color: '#6a4028' }, glass: { mat: 'plain', color: '#3a3f48' }, column: { mat: 'marble', color: '#f0eadc' }, roofKind: 'hip', window: 'square', posts: false, floor: 3.6,
  },
  arabic: {
    wall: { mat: 'plaster', color: '#e8cf9f' }, wallAlt: { mat: 'plaster', color: '#d4a56a' }, base: { mat: 'stone', color: '#c4a676' }, frame: { mat: 'wood', color: '#7a4e2c' }, roof: { mat: 'plain', color: '#2f8a94', gloss: 0.5 }, trim: { mat: 'gold' },
    door: { mat: 'wood', color: '#2f6a78' }, glass: { mat: 'window', color: '#ffb860' }, column: { mat: 'marble', color: '#efe0c0' }, roofKind: 'dome', window: 'arch', posts: false, floor: 3.2,
  },
  nordic: {
    wall: { mat: 'plank', color: '#7a5a3e' }, wallAlt: { mat: 'plank', color: '#93382e' }, base: { mat: 'rock', color: '#77736c' }, frame: { mat: 'wood', color: '#4b3425' }, roof: { mat: 'grass', color: '#6d8246' }, trim: { mat: 'wood', color: '#c79a4a' },
    door: { mat: 'plank', color: '#5c3d28' }, glass: lit(), column: { mat: 'wood', color: '#6a4a32' }, roofKind: 'steep', window: 'square', posts: true, floor: 2.7,
  },
  victorian: {
    wall: { mat: 'brick', color: '#8f4a3a' }, wallAlt: { mat: 'brick', color: '#a98560' }, base: { mat: 'stone', color: '#8c877c' }, frame: { mat: 'plaster', color: '#dcd2bd' }, roof: { mat: 'shingle', color: '#454a55' }, trim: { mat: 'plaster', color: '#e6dcc6' },
    door: { mat: 'wood', color: '#23433a' }, glass: lit('#ffd48a'), column: { mat: 'plaster', color: '#e6dcc6' }, roofKind: 'steep', window: 'square', posts: false, floor: 3.2,
  },
  rustic: {
    wall: { mat: 'plaster', color: '#ddcaa4' }, wallAlt: { mat: 'rock', color: '#9b9182' }, base: { mat: 'rock', color: '#8a8175' }, frame: { mat: 'wood', color: '#6b4a30' }, roof: { mat: 'thatch', color: '#c09a55' }, trim: { mat: 'wood', color: '#7d5738' },
    door: { mat: 'plank', color: '#4d6b52' }, glass: lit(), column: { mat: 'wood' }, roofKind: 'thatch', window: 'square', posts: false, floor: 2.6,
  },
  egyptian: {
    wall: { mat: 'stone', color: '#d8b880' }, wallAlt: { mat: 'plaster', color: '#e6cf9c' }, base: { mat: 'stone', color: '#c2a06a' }, frame: { mat: 'plain', color: '#2f6f86' }, roof: { mat: 'plaster', color: '#d9bc85' }, trim: { mat: 'gold' },
    door: { mat: 'plain', color: '#1c1512' }, glass: { mat: 'plain', color: '#2a1f18' }, column: { mat: 'plain', color: '#c9744a' }, roofKind: 'flat', window: 'slit', posts: false, floor: 3.4,
  },
  modern: {
    wall: { mat: 'concrete', color: '#cfcac0' }, wallAlt: { mat: 'brick', color: '#9c5a48' }, base: { mat: 'concrete', color: '#8f8d88' }, frame: { mat: 'plain', color: '#3a3d44' }, roof: { mat: 'concrete', color: '#7d7c7a' }, trim: { mat: 'plain', color: '#e4e0d6' },
    door: { mat: 'plain', color: '#33475b' }, glass: { mat: 'window', color: '#ffe0a0' }, column: { mat: 'concrete' }, roofKind: 'flat', window: 'wide', posts: false, floor: 3,
  },
  industrial: {
    wall: { mat: 'brick', color: '#7c4538' }, wallAlt: { mat: 'rust', color: '#80685a' }, base: { mat: 'concrete', color: '#74706a' }, frame: { mat: 'iron' }, roof: { mat: 'rust', color: '#5c5a5c' }, trim: { mat: 'iron', color: '#33353a' },
    door: { mat: 'rust', color: '#4a5a5e' }, glass: lit('#ffc06a'), column: { mat: 'iron' }, roofKind: 'gable', window: 'wide', posts: true, floor: 3.4,
  },
  scifi: {
    wall: { mat: 'panel', color: '#b9c2c9' }, wallAlt: { mat: 'panel', color: '#59646f' }, base: { mat: 'panel', color: '#3d4650' }, frame: { mat: 'steel', color: '#7c8792' }, roof: { mat: 'panel', color: '#e2e7ea' }, trim: { mat: 'neon', color: '#38e0ff' },
    door: { mat: 'panel', color: '#2b323a' }, glass: { mat: 'neon', color: '#9fe8ff', glow: 0.9 }, column: { mat: 'steel' }, roofKind: 'shell', window: 'strip', posts: false, floor: 3.2,
  },
  fairytale: {
    wall: { mat: 'plaster', color: '#f3e4c8' }, wallAlt: { mat: 'plaster', color: '#e8b9a0' }, base: { mat: 'rock', color: '#a59a8c' }, frame: { mat: 'wood', color: '#7a4a36' }, roof: { mat: 'shingle', color: '#6a5aa8' }, trim: { mat: 'plain', color: '#e8b84a' },
    door: { mat: 'plank', color: '#b8475a' }, glass: lit('#ffdc8a'), column: { mat: 'plaster', color: '#f3e4c8' }, roofKind: 'steep', window: 'round', posts: true, floor: 2.6,
  },
  primitive: {
    wall: { mat: 'thatch', color: '#b08e5a' }, wallAlt: { mat: 'dirt', color: '#a5764c' }, base: { mat: 'rock' }, frame: { mat: 'bark', color: '#6b5038' }, roof: { mat: 'thatch', color: '#a5854a' }, trim: { mat: 'bone' },
    door: { mat: 'leather', color: '#7a5236' }, glass: { mat: 'plain', color: '#1f1712' }, column: { mat: 'bark' }, roofKind: 'thatch', window: 'none', posts: true, floor: 2.4,
  },
};

const muted = (paint: Paint, amount: number, dust: string): Paint => ({ ...paint, color: new Color(paint.color as string).lerp(new Color(dust), amount), glow: paint.mat === 'window' || paint.mat === 'neon' || paint.mat === 'shoji' ? 0 : paint.glow });

/** The style of a culture, nudged towards the colours of the place. No two houses are quite the same. */
export function architecture(culture: CultureId, random: Rng, options: { colors?: string[]; ruined?: boolean; night?: number } = {}): Architecture {
  const base = STYLES[culture];
  const vary = (paint: Paint, amount = 0.05): Paint => {
    const c = new Color((paint.color as string | undefined) ?? '#c9bda8');
    c.offsetHSL(random.range(-0.012, 0.012), random.range(-amount, amount), random.range(-amount, amount) * 0.7);
    return paint.color ? { ...paint, color: c } : paint;
  };
  const result: Architecture = { ...base, wall: vary(base.wall), wallAlt: vary(base.wallAlt), roof: vary(base.roof), door: vary(base.door), frame: vary(base.frame, 0.03) };
  const own = options.colors?.filter(c => new Color(c).getHSL({ h: 0, s: 0, l: 0 }).s > 0.18) ?? [];
  if (own.length && base.roof.mat !== 'thatch' && base.roof.mat !== 'grass') {
    const roof = new Color(own[0]);
    const hsl = roof.getHSL({ h: 0, s: 0, l: 0 });
    roof.setHSL(hsl.h, Math.min(0.55, hsl.s), Math.min(0.42, Math.max(0.2, hsl.l)));
    result.roof = { ...result.roof, color: new Color(result.roof.color as Color).lerp(roof, 0.55) };
    result.door = { ...result.door, color: new Color(result.door.color as Color).lerp(new Color(own[own.length - 1]), 0.45) };
  }
  if (options.night !== undefined && result.glass.mat === 'window') result.glass = { ...result.glass, glow: 0.15 + options.night * 1.1 };
  if (options.ruined) {
    for (const key of ['wall', 'wallAlt', 'base', 'frame', 'roof', 'trim', 'door', 'column'] as const) result[key] = muted(result[key], 0.34, '#6f6c62');
    result.glass = { mat: 'plain', color: '#15120f' };
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Roofs                                                               */
/* ------------------------------------------------------------------ */

/**
 * The East Asian hip-and-gable roof: a slope that starts steep and flattens
 * towards eaves that lift at the corners. `w` and `d` are the wall sizes.
 */
export function curvedRoof(m: Mesher, w: number, d: number, h: number, style: Architecture, options: { overhang?: number; lift?: number; ridge?: boolean } = {}): void {
  const o = options.overhang ?? Math.min(1.5, 0.55 + Math.min(w, d) * 0.12), lift = options.lift ?? 0.32 + Math.min(w, d) * 0.045;
  const long = w >= d;
  const hx = w / 2 + o, hz = d / 2 + o;
  // Half length of the ridge along the longer side.
  const rx = long ? Math.max(0, w / 2 - d * 0.28) : 0, rz = long ? 0 : Math.max(0, d / 2 - w * 0.28);
  const profile = (v: number): number => h * (1 - v) ** 1.62;
  const corner = (u: number, v: number): number => lift * Math.abs(u * 2 - 1) ** 3.2 * v ** 2.4;
  m.object().paint(style.roof);
  const face = (point: (u: number, v: number) => P3): void => void m.grid(14, 8, (u, v) => point(u, 1 - v), { uv: (u, v) => { const p = point(u, 1 - v); return [point === sideL || point === sideR ? p[2] : p[0], v * Math.hypot(h, Math.min(hx, hz))]; } });
  const front = (u: number, v: number): P3 => [mix(mix(-rx, rx, u), mix(-hx, hx, u), v), profile(v) + corner(u, v), mix(rz, hz, v)];
  const back = (u: number, v: number): P3 => { const p = front(1 - u, v); return [p[0], p[1], -p[2]]; };
  const sideR = (u: number, v: number): P3 => [mix(rx, hx, v), profile(v) + corner(u, v), mix(mix(rz, -rz, u), mix(hz, -hz, u), v)];
  const sideL = (u: number, v: number): P3 => { const p = sideR(1 - u, v); return [-p[0], p[1], p[2]]; };
  for (const f of [front, back, sideR, sideL]) face(f);
  // Underside and the thick edge of the eaves.
  m.paint({ ...style.frame, color: new Color((style.frame.color as string | Color | undefined) ?? '#5a3d2c').multiplyScalar(0.8) });
  for (const f of [front, back, sideR, sideL]) m.grid(14, 2, (u, v) => { const p = f(u, 1 - v * 0.4); return [p[0], p[1] - 0.12, p[2]]; }, { invert: true });
  m.object().paint(style.roof);
  for (const f of [front, back, sideR, sideL]) m.tube(Array.from({ length: 9 }, (_, i) => { const p = f(i / 8, 1); return [p[0], p[1] - 0.04, p[2]] as P3; }), 0.09, { sides: 6, seg: 16 });
  if (options.ridge === false) return;
  // Ridges sweep down to the corners and end in a curl.
  m.object().paint({ ...style.roof, color: new Color(style.roof.color as string | Color).multiplyScalar(0.78) });
  const r = 0.09 + h * 0.022;
  if (rx > 0 || rz > 0) {
    m.tube([[-rx - (long ? 0.12 : 0), h + 0.34, -rz - (long ? 0 : 0.12)], [-rx * 0.5, h + 0.06, -rz * 0.5], [rx * 0.5, h + 0.06, rz * 0.5], [rx + (long ? 0.12 : 0), h + 0.34, rz + (long ? 0 : 0.12)]], r * 1.25, { sides: 6, seg: 14 });
  } else {
    m.paint(style.trim).at(0, h, 0, () => void m.lathe([[r * 1.6, -0.1], [r * 1.2, 0.12], [r * 2, 0.26], [r * 1.1, 0.42], [0.02, 0.85]], 10));
    m.paint({ ...style.roof, color: new Color(style.roof.color as string | Color).multiplyScalar(0.78) });
  }
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const path = [0, 0.25, 0.5, 0.75, 1].map(v => { const p = front(1, v); return [p[0] * sx, p[1] + r * 0.6, p[2] * sz] as P3; });
    const end = path[path.length - 1];
    path.push([end[0] + sx * 0.16, end[1] + 0.22, end[2] + sz * 0.16]);
    m.tube(path, t => r * (1 - 0.45 * t), { sides: 6, seg: 16 });
  }
}

/** Covers walls of w × d whose top is at y = 0. Returns the height it adds. */
export function roofOver(m: Mesher, style: Architecture, w: number, d: number, random: Rng, options: { kind?: RoofKind; height?: number } = {}): number {
  const kind = options.kind ?? style.roofKind;
  const s = Math.min(w, d);
  switch (kind) {
    case 'curved': {
      const h = options.height ?? s * 0.42 + 0.3;
      curvedRoof(m, w, d, h, style);
      return h;
    }
    case 'gable':
    case 'steep':
    case 'thatch': {
      const h = options.height ?? s * (kind === 'steep' ? 0.82 : kind === 'thatch' ? 0.6 : 0.5);
      const o = kind === 'thatch' ? 0.5 : 0.36, t = kind === 'thatch' ? 0.3 : 0.12;
      const turn = w >= d ? 90 : 0;
      const [span, length] = w >= d ? [d, w] : [w, d];
      const slope = h / (span / 2);
      m.at(0, 0, 0, () => {
        m.object().paint(style.wall).slab([[-span / 2, 0], [span / 2, 0], [0, h]], length - 0.02);
        if (style.posts) {
          m.paint(style.frame);
          for (const z of [length / 2 + 0.02, -length / 2 - 0.02]) {
            m.at(0, 0, z, () => {
              m.box(0.14, h * 0.96, 0.08);
              m.at(0, h * 0.42, 0, () => void m.box(span * 0.52, 0.12, 0.08));
            });
          }
        }
        m.object().paint(style.roof).at(0, -o * slope, 0, () => void m.roof(span + o * 2, h + o * slope + t, length + o * 1.6, t));
        m.paint(style.trim).at(0, h + t - 0.02, 0, () => void m.box(0.2, 0.12, length + o * 1.64, { bevel: 0.03 }));
      }, turn);
      return h + t;
    }
    case 'hip': {
      const h = options.height ?? s * 0.3;
      m.object().paint(style.roof);
      const x = w / 2 + 0.4, z = d / 2 + 0.4, rx = w >= d ? (w - d) / 2 + 0.2 : 0.02, rz = w >= d ? 0.02 : (d - w) / 2 + 0.2;
      m.quad([-x, 0, z], [x, 0, z], [rx, h, rz], [-rx, h, rz]);
      m.quad([x, 0, -z], [-x, 0, -z], [-rx, h, -rz], [rx, h, -rz]);
      m.quad([x, 0, z], [x, 0, -z], [rx, h, -rz], [rx, h, rz]);
      m.quad([-x, 0, -z], [-x, 0, z], [-rx, h, rz], [-rx, h, -rz]);
      m.paint(style.frame).at(0, -0.22, 0, () => void m.box(w + 0.7, 0.24, d + 0.7, { bevel: 0.05 }));
      return h;
    }
    case 'dome': {
      m.object().paint(style.wall).at(0, -0.05, 0, () => void m.box(w + 0.16, 0.5, d + 0.16));
      parapet(m, style, w + 0.16, d + 0.16, 0.45);
      const r = s * 0.36;
      if (random.chance(0.72) || options.height) {
        m.object().paint(style.wall).at(0, 0.4, 0, () => void m.cyl(r * 0.96, r * 0.96, r * 0.36, 24));
        m.paint(style.roof).at(0, 0.4 + r * 0.36, 0, () => void onion(m, r, r * 1.35));
        m.paint(style.trim).at(0, 0.4 + r * 1.7, 0, () => void m.lathe([[0.05, 0], [0.03, 0.2], [0.1, 0.3], [0.02, 0.42], [0.012, 0.9]], 8));
        return r * 2 + 0.6;
      }
      return 0.6;
    }
    case 'battlement': {
      parapet(m, style, w + 0.3, d + 0.3, 0.7);
      return 0.7;
    }
    case 'shell': {
      m.object().paint(style.roof).at(0, 0, 0, () => void m.box(w + 0.3, 0.4, d + 0.3, { bevel: 0.16 }));
      m.paint(style.trim).at(0, -0.06, 0, () => void m.box(w + 0.34, 0.06, d + 0.34));
      if (random.chance(0.6)) m.paint(style.wallAlt).at(random.range(-0.2, 0.2) * w, 0.4, random.range(-0.2, 0.2) * d, () => void m.box(w * 0.4, random.range(0.5, 1.2), d * 0.4, { bevel: 0.1 }));
      if (random.chance(0.5)) m.paint({ mat: 'steel' }).at(w * 0.3, 0.4, 0, () => void m.cyl(0.05, 0.02, random.range(1.5, 3.4), 6));
      return 0.5;
    }
    case 'flat': {
      m.object().paint(style.trim).at(0, 0, 0, () => void m.box(w + 0.3, 0.22, d + 0.3, { bevel: 0.03 }));
      parapet(m, style, w + 0.1, d + 0.1, 0.34, false);
      if (style.window === 'wide' && random.chance(0.7)) {
        m.object().paint({ mat: 'plank', color: '#6a4a34' }).at(w * 0.22, 0.95, -d * 0.18, () => void m.cyl(0.62, 0.62, 1.2, 14));
        m.paint({ mat: 'shingle', color: '#4a4a50' }).at(w * 0.22, 2.15, -d * 0.18, () => void m.cyl(0.7, 0.02, 0.5, 14));
        m.paint('iron').at(w * 0.22, 0.2, -d * 0.18, () => void m.box(0.9, 0.75, 0.9));
      }
      return 0.6;
    }
  }
}

export const onion = (m: Mesher, r: number, h: number): Mesher => {
  const profile: P2[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    profile.push([r * (t < 0.36 ? 0.94 + 0.14 * Math.sin((t / 0.36) * 1.57) : 1.08 * Math.cos(((t - 0.36) / 0.64) * 1.571) ** 0.82 * (1 - 0.12 * Math.sin(((t - 0.36) / 0.64) * 3.14))), h * t]);
  }
  profile[14][0] = 0;
  return m.lathe(profile, 26);
};

/** A low wall around a roof, with or without teeth. */
export function parapet(m: Mesher, style: Architecture, w: number, d: number, h: number, teeth = true): void {
  m.object().paint(style.wall);
  const t = 0.24;
  for (const [x, z, bw, bd] of [[0, d / 2, w + t, t], [0, -d / 2, w + t, t], [w / 2, 0, t, d], [-w / 2, 0, t, d]]) {
    m.at(x, 0, z, () => void m.box(bw, h, bd));
    if (!teeth) continue;
    const length = Math.max(bw, bd), n = Math.max(2, Math.round(length / 0.85));
    for (let i = 0; i < n; i++) {
      const k = ((i + 0.5) / n - 0.5) * length;
      m.at(x + (bw > bd ? k : 0), h, z + (bw > bd ? 0 : k), () => void m.box(bw > bd ? 0.42 : t, 0.42, bw > bd ? t : 0.42));
    }
  }
}

/* ------------------------------------------------------------------ */
/* Openings                                                            */
/* ------------------------------------------------------------------ */

const outline = (kind: WindowKind, w: number, h: number): P2[] => {
  const x = w / 2;
  if (kind === 'arch' || kind === 'round') {
    const r = kind === 'round' ? Math.min(w, h) / 2 : x;
    if (kind === 'round') return Array.from({ length: 18 }, (_, i) => [Math.sin((i / 18) * Math.PI * 2) * r, h / 2 + Math.cos((i / 18) * Math.PI * 2) * r] as P2);
    return [[-x, 0], [x, 0], ...Array.from({ length: 9 }, (_, i) => [Math.cos((i / 8) * Math.PI) * x, h - r + Math.sin((i / 8) * Math.PI) * r] as P2)];
  }
  if (kind === 'pointed') return [[-x, 0], [x, 0], [x, h * 0.6], [x * 0.74, h * 0.8], [0, h], [-x * 0.74, h * 0.8], [-x, h * 0.6]];
  return [[-x, 0], [x, 0], [x, h], [-x, h]];
};

/** A window on the plane z = 0 facing +Z, centred on x = 0, sill at y = 0. */
export function windowAt(m: Mesher, style: Architecture, w: number, h: number, options: { kind?: WindowKind; shutters?: Paint; dark?: boolean } = {}): void {
  const kind = options.kind ?? style.window;
  if (kind === 'none') return;
  m.object().paint(style.frame).at(0, -0.06, 0.02, () => void m.slab(outline(kind, w + 0.18, h + 0.16), 0.1));
  m.paint(options.dark ? { ...style.glass, glow: 0, color: '#1d2228', mat: 'glass' } : style.glass).at(0, 0, 0.045, () => void m.slab(outline(kind, w, h), 0.08));
  m.paint(style.frame);
  if (kind === 'square' || kind === 'wide') {
    m.at(0, 0, 0.09, () => void m.box(0.05, h, 0.03));
    m.at(0, h * 0.55, 0.09, () => void m.box(w, 0.05, 0.03));
    m.at(0, -0.12, 0.08, () => void m.box(w + 0.3, 0.08, 0.2));
  } else if (kind === 'arch' || kind === 'pointed') m.at(0, 0, 0.09, () => void m.box(0.05, h * 0.94, 0.03));
  else if (kind === 'round') {
    m.at(0, h / 2 - Math.min(w, h) / 2, 0.09, () => void m.box(0.05, Math.min(w, h), 0.03));
    m.at(0, h / 2 - 0.025, 0.09, () => void m.box(Math.min(w, h), 0.05, 0.03));
  }
  if (options.shutters && kind === 'square') {
    m.object().paint(options.shutters);
    for (const s of [-1, 1]) m.at(s * (w / 2 + w * 0.26 + 0.06), -0.02, 0.05, () => void m.box(w * 0.48, h + 0.04, 0.06, { bevel: 0.012 }));
  }
}

/** A door on the plane z = 0 facing +Z. */
export function doorAt(m: Mesher, style: Architecture, w = 1.1, h = 2.1, options: { double?: boolean; step?: boolean } = {}): void {
  const kind: WindowKind = style.window === 'arch' || style.window === 'round' ? 'arch' : style.window === 'pointed' ? 'pointed' : 'square';
  m.object().paint(style.frame).at(0, 0, 0.03, () => void m.slab(outline(kind, w + 0.26, h + 0.14), 0.14));
  m.paint(style.door).at(0, 0, 0.07, () => void m.slab(outline(kind, w, h), 0.12));
  m.paint(style.trim);
  if (options.double || w > 1.4) {
    m.at(0, 0.02, 0.135, () => void m.box(0.03, h * 0.94, 0.02));
    for (const s of [-1, 1]) m.at(s * 0.12, h * 0.46, 0.15, () => void m.ring(0.07, 0.014, { seg: 12, sides: 5 }), [90, 0, 0]);
  } else m.at(w * 0.34, h * 0.46, 0.15, () => void m.ball(0.045, 0.045, 0.03, { seg: 8 }));
  if (options.step !== false) m.object().paint(style.base).at(0, -0.02, 0.35, () => void m.box(w + 0.5, 0.14, 0.7, { bevel: 0.02 }));
}

/* ------------------------------------------------------------------ */
/* Walls                                                               */
/* ------------------------------------------------------------------ */

export interface BodyOptions {
  floors?: number;
  floorHeight?: number;
  door?: 'front' | 'none';
  doorWidth?: number;
  windows?: boolean;
  alt?: boolean;
  shutters?: boolean;
  /** Upper floors stick out over the street, as in medieval towns. */
  jetty?: number;
  sides?: boolean;
}

/** A storeyed block standing on y = 0. Returns [height, top width, top depth]. */
export function body(m: Mesher, style: Architecture, w: number, d: number, random: Rng, options: BodyOptions = {}): [number, number, number] {
  const floors = options.floors ?? 1, fh = options.floorHeight ?? style.floor;
  const plinth = 0.28;
  m.object().paint(style.base).box(w + 0.18, plinth, d + 0.18, { bevel: 0.03 });
  let y = plinth, cw = w, cd = d;
  const shutters = options.shutters ? { ...style.door } : undefined;
  for (let f = 0; f < floors; f++) {
    if (f > 0 && options.jetty) {
      cw += options.jetty * 2;
      cd += options.jetty * 2;
      m.object().paint(style.frame).at(0, y - 0.1, 0, () => void m.box(cw + 0.06, 0.2, cd + 0.06));
    }
    const wall = options.alt && f === 0 ? style.wallAlt : style.wall;
    m.object().paint(wall).at(0, y, 0, () => void m.box(cw, fh, cd));
    if (style.posts) {
      m.object().paint(style.frame);
      const t = 0.15, n = Math.max(1, Math.round(cw / 1.7)), nd = Math.max(1, Math.round(cd / 1.7));
      for (const side of [1, -1]) {
        for (let i = 0; i <= n; i++) m.at((i / n - 0.5) * (cw - t * 0.4), y, side * (cd / 2 + 0.02), () => void m.box(t, fh, 0.09));
        for (let i = 0; i <= nd; i++) m.at(side * (cw / 2 + 0.02), y, (i / nd - 0.5) * (cd - t * 0.4), () => void m.box(0.09, fh, t));
        for (const h of [0, fh - 0.16]) {
          m.at(0, y + h, side * (cd / 2 + 0.03), () => void m.box(cw + 0.1, 0.16, 0.09));
          m.at(side * (cw / 2 + 0.03), y + h, 0, () => void m.box(0.09, 0.16, cd + 0.1));
        }
      }
      if (style.roofKind === 'gable') {
        for (let i = 0; i < n; i++) if (random.chance(0.4)) m.at(((i + 0.5) / n - 0.5) * cw, y + fh * 0.5, cd / 2 + 0.035, () => void m.at(0, -fh * 0.5, 0, () => void m.box(0.11, fh * 1.04, 0.06)), [0, 0, (random.chance(0.5) ? 1 : -1) * Math.atan2(cw / n, fh) * 57.3]);
      }
    }
    if (options.windows !== false) {
      const ww = style.window === 'slit' ? 0.3 : style.window === 'wide' ? 1.5 : style.window === 'strip' ? 0 : style.window === 'pointed' ? 0.7 : 0.86;
      const wh = style.window === 'slit' ? 1 : style.window === 'pointed' ? 1.7 : style.window === 'arch' ? 1.4 : Math.min(1.3, fh * 0.46);
      const sill = fh * 0.34;
      const faces: [turn: number, width: number, depth: number, front: boolean][] = [[0, cw, cd / 2, true], [180, cw, cd / 2, false], ...(options.sides === false ? [] : ([[90, cd, cw / 2, false], [-90, cd, cw / 2, false]] as [number, number, number, boolean][]))];
      for (const [turn, width, depth, front] of faces) {
        m.at(0, y, 0, () => {
          m.at(0, 0, depth, () => {
            if (style.window === 'strip') {
              m.object().paint(style.glass).at(0, sill + 0.2, 0.01, () => void m.box(width * 0.82, 0.55, 0.08));
              m.paint(style.trim).at(0, 0.12, 0.02, () => void m.box(width * 0.94, 0.05, 0.08));
              return;
            }
            const n = Math.max(1, Math.floor((width - 0.4) / (ww * 2.1)));
            for (let i = 0; i < n; i++) {
              const x = ((i + 0.5) / n - 0.5) * (width - 0.3);
              if (front && f === 0 && options.door !== 'none' && Math.abs(x) < (options.doorWidth ?? 1.1) * 0.5 + ww * 0.62) continue;
              if (random.chance(0.08)) continue;
              m.at(x, sill, 0, () => windowAt(m, style, ww, wh, { shutters, dark: random.chance(0.3) }));
            }
          });
        }, turn);
      }
    }
    if (f === 0 && options.door !== 'none') m.at(0, y - plinth + 0.02, cd / 2, () => doorAt(m, style, options.doorWidth ?? 1.1, Math.min(2.2, fh * 0.76)));
    y += fh;
  }
  return [y, cw, cd];
}

export function columnAt(m: Mesher, style: Architecture, r: number, h: number): void {
  m.object().paint(style.base).box(r * 2.9, 0.16, r * 2.9, { bevel: 0.02 });
  m.paint(style.column);
  if (style.column.mat === 'marble') {
    // Fluted shaft with a slight swelling.
    m.grid(32, 5, (u, v) => {
      const a = u * Math.PI * 2, k = r * (1 - 0.16 * v ** 1.6) * (1 - 0.06 * Math.abs(Math.sin(a * 8)));
      return [Math.sin(a) * k, 0.16 + v * (h - 0.42), Math.cos(a) * k];
    }, { closed: true });
    m.at(0, h - 0.27, 0, () => void m.lathe([[r * 0.86, 0], [r * 1.3, 0.12], [r * 1.3, 0.15]], 18));
    m.at(0, h - 0.13, 0, () => void m.box(r * 2.8, 0.13, r * 2.8));
    return;
  }
  m.at(0, 0.16, 0, () => void m.cyl(r, r * 0.92, h - 0.3, 14));
  m.paint(style.trim).at(0, h - 0.24, 0, () => void m.box(r * 2.9, 0.24, r * 2.9, { bevel: 0.03, taper: 1.25 }));
}

/** Steps going up towards -Z, starting at z = 0. */
export function steps(m: Mesher, paint: Paint, w: number, n: number, rise = 0.17, run = 0.32): void {
  m.object().paint(paint);
  for (let i = 0; i < n; i++) m.at(0, 0, -(i + 0.5) * run, () => void m.box(w, rise * (i + 1), run));
}
