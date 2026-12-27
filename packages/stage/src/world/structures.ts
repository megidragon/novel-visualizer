/** Thirty-two kinds of structure, each one able to be built by fifteen cultures. They stand on y = 0 and face +Z. */
import { parseParts, prop, type CultureId, type Rng, type StructureId } from '@nv/core';
import { Color, Vector3 } from 'three';
import { mix, noise2 } from '../gfx/noise.ts';
import { Mesher, type P2, type P3, type Paint } from '../gfx/mesher.ts';
import { body, columnAt, curvedRoof, doorAt, onion, parapet, roofOver, steps, windowAt, type Architecture } from './architecture.ts';

export interface Site {
  random: Rng;
  culture: CultureId;
  style: Architecture;
  night: number;
  ruined: boolean;
  colors: string[];
  light(at: Vector3, color: string, power: number): void;
}

export interface StructureKind {
  /** Ground it covers, in metres. */
  w: number;
  d: number;
  h: number;
  /** Too big to stand next to people: placed further away. */
  big?: boolean;
  /** Somewhere to stand above the ground: [x, y, z]. */
  perch?: P3;
  build(m: Mesher, site: Site): void;
}

const TAU = Math.PI * 2;
const EAST = new Set<CultureId>(['chinese', 'japanese']);
const shade = (paint: Paint, k: number): Paint => ({ ...paint, color: new Color((paint.color as string | Color | undefined) ?? '#8a8a84').multiplyScalar(k) });

const lampAt = (m: Mesher, site: Site, x: number, y: number, z: number, color = '#ffc27a', power = 1.4): void => {
  if (!site.ruined) site.light(m.world(x, y, z), color, power * (0.35 + site.night));
};

const place = (m: Mesher, site: Site, id: string, x: number, y: number, z: number, yaw = 0, scale = 1): void => {
  const item = prop(id);
  if (!item) return;
  m.at(x, y, z, () => {
    m.object();
    m.parts(parseParts(item.parts), (at, color, power) => site.light(at, color, power * (0.35 + site.night)));
  }, yaw, scale);
};

function chimney(m: Mesher, style: Architecture, x: number, y: number, z: number, h: number): void {
  m.object().paint(style.wall.mat === 'plank' || style.wall.mat === 'plaster' ? style.base : style.wall).at(x, y, z, () => void m.box(0.66, h, 0.66));
  m.paint(style.base).at(x, y + h, z, () => void m.box(0.82, 0.14, 0.82, { bevel: 0.03 }));
  m.paint('plain', '#9a5a3a').at(x, y + h + 0.14, z, () => void m.cyl(0.14, 0.11, 0.32, 10));
}

const lantern = (m: Mesher, site: Site, x: number, y: number, z: number): void => {
  m.object().paint({ mat: 'plain', color: site.culture === 'japanese' ? '#f2e2bc' : '#e0402e', glow: 0.35 + site.night, sway: 0.15 }).at(x, y, z, () => void m.ball(0.2, 0.24, 0.2, { seg: 12 }));
  m.paint({ mat: 'gold', sway: 0.15 }).at(x, y + 0.2, z, () => void m.cyl(0.09, 0.09, 0.05, 10)).at(x, y - 0.26, z, () => void m.cyl(0.09, 0.09, 0.05, 10));
  lampAt(m, site, x, y - 0.1, z, '#ff9a5a', 1);
};

/** A round tower with a hat. */
function roundTower(m: Mesher, site: Site, r: number, h: number, options: { roof?: 'cone' | 'battlement' | 'onion'; windows?: boolean; door?: boolean; lean?: number } = {}): void {
  const { style, random } = site;
  const roof = options.roof ?? (style.roofKind === 'dome' ? 'onion' : site.culture === 'medieval' && random.chance(0.5) ? 'battlement' : 'cone');
  const wall = style.wall.mat === 'plank' || style.wall.mat === 'plaster' && site.culture === 'medieval' ? style.wallAlt : style.wall;
  m.object().paint(style.base).cyl(r * 1.16, r * 1.08, h * 0.08 + 0.3, 24);
  m.object().paint(wall).lathe([[r * 1.06, 0.2], [r, h * 0.2], [r * 0.94, h * 0.86], [r * 1.12, h * 0.92], [r * 1.12, h], [0, h]], 24);
  if (options.windows !== false) {
    const n = Math.max(2, Math.floor(h / 2.8));
    for (let i = 0; i < n; i++) {
      const turn = i * 74 - 20 + random.range(-10, 10);
      m.at(0, h * 0.2 + (i / n) * h * 0.66, 0, () => void m.at(0, 0, r * 0.97, () => windowAt(m, style, 0.5, 1.1, { kind: style.window === 'square' || style.window === 'wide' ? 'arch' : undefined })), turn);
    }
  }
  if (options.door) m.at(0, 0, r * 1.02, () => doorAt(m, style, 1.1, 2.1));
  m.at(0, h, 0, () => {
    if (roof === 'battlement') {
      m.object().paint(wall);
      m.lathe([[r * 1.12, 0], [r * 1.12, 0.5], [r * 0.9, 0.5], [r * 0.9, 0]], 24);
      for (let i = 0; i < 10; i++) m.at(0, 0.5, 0, () => void m.at(0, 0, r * 1.01, () => void m.box(r * 0.36, 0.5, r * 0.22)), i * 36);
    } else if (roof === 'onion') {
      m.object().paint(style.roof);
      onion(m, r * 1.05, r * 2);
      m.paint(style.trim).at(0, r * 1.95, 0, () => void m.lathe([[0.08, 0], [0.04, 0.3], [0.13, 0.45], [0.02, 0.6], [0.012, 1.2]], 8));
    } else {
      const k = style.roofKind === 'steep' ? 2.9 : 2.1;
      m.object().paint(style.roof).at(0, -0.12, 0, () => void m.lathe([[r * 1.42, 0], [r * 1.0, r * 0.5], [r * 0.4, r * k * 0.62], [0.02, r * k]], 24));
      m.paint(style.trim).at(0, r * k - 0.2, 0, () => void m.lathe([[0.09, 0], [0.12, 0.12], [0.03, 0.24], [0.015, 0.9]], 8));
      m.paint({ mat: 'cloth', color: 'accent', sway: 1.2 }).at(0.02, r * k + 0.3, 0, () => void m.slab([[0, 0], [0.8, 0.16], [0, 0.36]], 0.015));
    }
  });
}

/** Tiered eastern tower: pagodas, watch towers and Japanese keeps. */
function tiers(m: Mesher, site: Site, w: number, n: number, options: { shrink?: number; floor?: number; base?: boolean; overhang?: number } = {}): number {
  const { style } = site;
  const shrink = options.shrink ?? 0.86;
  let y = 0, k = w, fh = options.floor ?? 2.1;
  if (options.base !== false) {
    m.object().paint(style.base).box(w * 1.5, 0.4, w * 1.5, { bevel: 0.05 }).at(0, 0.4, 0, () => void m.box(w * 1.3, 0.35, w * 1.3, { bevel: 0.05 }));
    y = 0.75;
  }
  for (let i = 0; i < n; i++) {
    m.at(0, y, 0, () => {
      body(m, { ...style, base: style.frame }, k, k, site.random, { floors: 1, floorHeight: fh, door: i === 0 ? 'front' : 'none', windows: true });
      if (i > 0) {
        m.object().paint(style.frame).box(k * 1.24, 0.1, k * 1.24);
        for (const [x, z, bw, bd] of [[0, k * 0.61, k * 1.24, 0.06], [0, -k * 0.61, k * 1.24, 0.06], [k * 0.61, 0, 0.06, k * 1.24], [-k * 0.61, 0, 0.06, k * 1.24]]) m.at(x, 0.42, z, () => void m.box(bw, 0.07, bd)).at(x, 0.24, z, () => void m.box(bw, 0.04, bd));
      }
    });
    y += fh + 0.28;
    const last = i === n - 1;
    m.at(0, y - 0.1, 0, () => curvedRoof(m, k, k, last ? k * 0.62 : k * 0.26 + 0.25, style, { overhang: options.overhang ?? 0.5 + k * 0.17, ridge: last }));
    if (!last && site.night > 0.4 && i % 2 === 0) for (const s of [-1, 1]) lantern(m, site, s * k * 0.74, y + 0.1, k * 0.74);
    y += last ? k * 0.62 : k * 0.1 + 0.16;
    k *= shrink;
    fh *= 0.94;
  }
  return y;
}

function platform(m: Mesher, site: Site, w: number, d: number, h: number, rails = true): void {
  const { style } = site;
  m.object().paint(style.base).box(w, h, d, { bevel: 0.05 }).at(0, h - 0.14, 0, () => void m.box(w + 0.2, 0.14, d + 0.2, { bevel: 0.03 }));
  const n = Math.max(2, Math.round(h / 0.17)), sw = Math.min(3.6, w * 0.34);
  m.at(0, 0, d / 2 + n * 0.3, () => steps(m, style.base, sw, n, h / n, 0.3));
  for (const s of [-1, 1]) m.object().paint(style.base).at(s * (sw / 2 + 0.14), 0, d / 2, () => void m.slab([[0, 0], [n * 0.3 + 0.1, 0], [0, h + 0.14]], 0.26), -90);
  if (!rails) return;
  m.object().paint(shade(style.base, 1.12));
  const post = (x: number, z: number): void => void m.at(x, h, z, () => void m.box(0.16, 0.8, 0.16, { bevel: 0.03 }));
  for (const s of [-1, 1]) {
    for (let x = sw / 2 + 0.3; x <= w / 2 + 0.01; x += (w / 2 - sw / 2 - 0.3) / 3 || 1) post(s * x, d / 2 - 0.1);
    m.at((s * (sw / 2 + 0.3 + w / 2)) / 2, h + 0.52, d / 2 - 0.1, () => void m.box(w / 2 - sw / 2 - 0.2, 0.12, 0.1));
    m.at((s * (sw / 2 + 0.3 + w / 2)) / 2, h + 0.2, d / 2 - 0.1, () => void m.box(w / 2 - sw / 2 - 0.2, 0.08, 0.07));
    m.at(s * (w / 2 - 0.1), h + 0.52, 0, () => void m.box(0.1, 0.12, d - 0.2));
    for (let z = -d / 2 + 0.1; z <= d / 2; z += d / 4) post(s * (w / 2 - 0.1), z);
  }
}

function easternHall(m: Mesher, site: Site, w: number, d: number, options: { platform?: number; double?: boolean } = {}): void {
  const { style } = site;
  const p = options.platform ?? 0.7;
  platform(m, site, w + 2.4, d + 2.6, p, p > 0.5);
  m.at(0, p, 0, () => {
    const fh = 3.4 + (options.double ? 0.5 : 0);
    m.object().paint(style.wall).at(0, 0, -0.3, () => void m.box(w - 1, fh, d - 1.4));
    const n = Math.max(3, Math.round(w / 2.4));
    for (let i = 0; i <= n; i++) m.at((i / n - 0.5) * w, 0, d / 2 - 0.1, () => columnAt(m, style, 0.17, fh));
    for (const s of [-1, 1]) m.at(s * w * 0.5, 0, -d / 2 + 0.2, () => columnAt(m, style, 0.17, fh));
    // Lattice doors between the columns, with the middle one open and dark.
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * w, mid = Math.abs(x) < w / n * 0.6;
      m.at(x, 0.12, d / 2 - 0.98, () => {
        if (mid) m.object().paint({ mat: 'plain', color: '#1c1210', glow: 0 }).box((w / n) * 0.8, fh * 0.74, 0.06);
        else m.object().paint({ ...style.glass, mat: site.culture === 'japanese' ? 'shoji' : 'window', glow: site.ruined ? 0 : 0.15 + site.night * 0.9 }).box((w / n) * 0.8, fh * 0.74, 0.08);
        m.paint(style.frame).at(0, fh * 0.76, 0, () => void m.box(w / n, 0.2, 0.14));
      });
    }
    m.object().paint(site.culture === 'chinese' ? { mat: 'plain', color: '#2f6a72' } : style.frame).at(0, fh - 0.42, d / 2 - 0.1, () => void m.box(w + 0.3, 0.3, 0.2)).at(0, fh - 0.42, -d / 2 + 0.1, () => void m.box(w + 0.3, 0.3, 0.2));
    m.paint(style.trim).at(0, fh - 0.3, d / 2 + 0.02, () => void m.box(w + 0.32, 0.07, 0.06));
    if (site.culture === 'chinese') m.object().paint('darkwood', '#23304a').at(0, fh - 0.1, d / 2 + 0.36, () => void m.box(1.7, 0.62, 0.08, { bevel: 0.02 }), [12, 0, 0]).paint('gold').at(0, fh, d / 2 + 0.42, () => void m.box(1.3, 0.34, 0.03), [12, 0, 0]);
    if (options.double) {
      m.at(0, fh, 0, () => curvedRoof(m, w, d, 0.9, style, { ridge: false, overhang: 1.1 }));
      m.at(0, fh + 0.7, 0, () => {
        m.object().paint(style.frame).box(w * 0.8, 1.1, d * 0.68);
        m.paint(style.trim).at(0, 0.5, 0, () => void m.box(w * 0.81, 0.1, d * 0.69));
        m.at(0, 1.05, 0, () => curvedRoof(m, w * 0.8, d * 0.68, d * 0.34 + 0.8, style, { overhang: 1.2 }));
      });
    } else m.at(0, fh, 0, () => curvedRoof(m, w, d, d * 0.36 + 0.6, style, { overhang: 1.2 }));
    for (const s of [-1, 1]) lantern(m, site, s * w * 0.3, fh - 0.75, d / 2 + 0.35);
  });
}

function classicalTemple(m: Mesher, site: Site, w: number, d: number, h: number): void {
  const { style, ruined, random } = site;
  for (let i = 0; i < 3; i++) m.object().paint(style.base).at(0, i * 0.24, 0, () => void m.box(w + 1.8 - i * 0.6, 0.24, d + 1.8 - i * 0.6));
  m.at(0, 0.72, 0, () => {
    m.object().paint(shade(style.wall, 0.86)).at(0, 0, -0.2, () => void m.box(w * 0.6, h, d * 0.66));
    m.object().paint({ mat: 'plain', color: '#191512' }).at(0, 0, d * 0.33 - 0.18, () => void m.box(1.5, h * 0.7, 0.1));
    const n = Math.max(4, Math.round(w / 1.8)), nd = Math.max(3, Math.round(d / 2));
    const col = (x: number, z: number): void => {
      const broken = ruined && random.chance(0.4);
      m.at(x, 0, z, () => columnAt(m, style, 0.34, broken ? h * random.range(0.25, 0.7) : h));
    };
    for (let i = 0; i < n; i++) for (const s of [1, -1]) col((i / (n - 1) - 0.5) * (w - 0.6), s * (d / 2 - 0.3));
    for (let i = 1; i < nd - 1; i++) for (const s of [1, -1]) col(s * (w / 2 - 0.3), (i / (nd - 1) - 0.5) * (d - 0.6));
    if (ruined && random.chance(0.6)) {
      m.object().paint(style.frame).at(-w * 0.2, h, d / 2 - 0.3, () => void m.box(w * 0.5, 0.6, 0.8), [0, 0, 2]);
      return;
    }
    m.at(0, h, 0, () => {
      m.object().paint(style.frame).box(w + 0.2, 0.36, d + 0.2).at(0, 0.36, 0, () => void m.box(w + 0.1, 0.5, d + 0.1));
      m.paint(style.trim);
      for (let i = 0; i < n * 2; i++) m.at(((i + 0.5) / (n * 2) - 0.5) * w, 0.42, d / 2 + 0.07, () => void m.box(0.32, 0.36, 0.05));
      m.object().paint(style.frame).at(0, 0.86, 0, () => void m.box(w + 0.7, 0.16, d + 0.7));
      m.object().paint(style.roof).at(0, 1.02, 0, () => void m.roof(w + 0.8, w * 0.2, d + 0.8, 0.14));
      m.object().paint(style.frame).at(0, 1, d / 2 + 0.12, () => void m.slab([[-w / 2, 0], [w / 2, 0], [0, w * 0.17]], 0.12));
      m.paint(style.trim).at(0, 1.08, d / 2 + 0.22, () => void m.ball(w * 0.05, w * 0.06, 0.08));
      for (const s of [-1, 1]) m.at(s * w * 0.18, 1.04, d / 2 + 0.22, () => void m.ball(w * 0.07, w * 0.035, 0.07));
    });
  });
}

/** A stepped or smooth pyramid. */
function pyramid(m: Mesher, site: Site, w: number, stepped: boolean): void {
  const { style } = site;
  if (!stepped) {
    m.object().paint({ ...style.wall, mat: 'stone' }).pyramid(w, w * 0.62, w);
    m.paint(style.trim).at(0, w * 0.62 * 0.88 - 0.01, 0, () => void m.pyramid(w * 0.126, w * 0.079, w * 0.126));
    m.object().paint({ mat: 'plain', color: '#17120f' }).at(0, 0, w / 2 - 0.4, () => void m.box(1.6, 2.2, 1.4));
    m.paint(style.base).at(0, 2.2, w / 2 - 0.2, () => void m.box(2.6, 0.5, 1.4));
    return;
  }
  const n = 6;
  for (let i = 0; i < n; i++) {
    const k = w * (1 - (i / n) * 0.76);
    m.object().paint(style.base).at(0, i * w * 0.085, 0, () => void m.box(k, w * 0.085, k, { taper: 0.95 }));
  }
  m.object().paint(shade(style.base, 1.15)).at(0, 0, w * 0.5 + 0.2, () => {
    const count = n * 5;
    for (let i = 0; i < count; i++) m.at(0, 0, -(i / count) * w * 0.4, () => void m.box(w * 0.2, ((i + 1) / count) * n * w * 0.085, (w * 0.4) / count + 0.02));
  });
  m.at(0, n * w * 0.085, 0, () => {
    m.object().paint(style.wallAlt).box(w * 0.2, w * 0.13, w * 0.17);
    m.paint({ mat: 'plain', color: '#17120f' }).at(0, 0, w * 0.087, () => void m.box(w * 0.07, w * 0.09, 0.05));
    m.object().paint(style.roof).at(0, w * 0.13, 0, () => void m.box(w * 0.23, w * 0.06, w * 0.2, { taper: 0.7 }));
    place(m, site, 'brazier', w * 0.14, 0, w * 0.1);
    place(m, site, 'brazier', -w * 0.14, 0, w * 0.1);
  });
}

function church(m: Mesher, site: Site, k = 1): void {
  const { style, random } = site;
  const w = 7 * k, d = 12 * k, h = 5.4 * k, pointed: Architecture = { ...style, window: style.roofKind === 'dome' ? 'arch' : 'pointed' };
  m.object().paint(style.base).box(w + 0.6, 0.5, d + 0.6, { bevel: 0.05 });
  m.object().paint(style.wall).box(w, h, d);
  m.at(0, h, 0, () => void roofOver(m, style, w, d, random, { kind: 'steep', height: w * 0.86 }));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = (i / 3 - 0.5) * (d - 2);
      m.at(s * (w / 2), 1, z, () => void m.at(0, 0, 0.0, () => windowAt(m, pointed, 0.9 * k, 3 * k)), s * 90);
      if (i < 3) m.object().paint(style.base).at(s * (w / 2 + 0.4), 0, z + (d - 2) / 6, () => void m.box(0.9, h * 0.94, 0.5, { taper: 0.6, taperZ: 1 }));
    }
  }
  // Bell tower over the entrance.
  m.at(0, 0, d / 2 + 0.6, () => {
    const t = 3.2 * k, th = 10 * k;
    m.object().paint(style.wall).box(t, th, t);
    for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) m.object().paint(style.base).at((x * t) / 2, 0, (z * t) / 2, () => void m.box(0.5, th * 0.92, 0.5, { taper: 0.8 }));
    m.at(0, 0, t / 2, () => doorAt(m, pointed, 1.5 * k, 2.8 * k, { double: true }));
    m.object().paint(style.frame).at(0, 4.9 * k, t / 2 + 0.02, () => void m.cyl(0.98 * k, 0.98 * k, 0.12, 24), [90, 0, 0]);
    m.paint({ mat: 'glass', color: '#8a3f6a', glow: site.ruined ? 0 : 0.35 + site.night }).at(0, 4.9 * k, t / 2 + 0.06, () => void m.cyl(0.8 * k, 0.8 * k, 0.12, 24), [90, 0, 0]);
    m.paint(style.frame);
    for (let i = 0; i < 6; i++) m.at(0, 4.9 * k, t / 2 + 0.17, () => void m.at(0, -0.8 * k, 0, () => void m.box(0.07, 1.6 * k, 0.05)), [0, 0, i * 30]);
    for (const turn of [0, 90, 180, -90]) m.at(0, th * 0.7, 0, () => void m.at(0, 0, t / 2, () => windowAt(m, { ...pointed, glass: { mat: 'plain', color: '#15120f' } }, 0.8 * k, 1.9 * k)), turn);
    m.object().paint(style.base).at(0, th, 0, () => void m.box(t + 0.4, 0.3, t + 0.4, { bevel: 0.04 }));
    if (style.roofKind === 'dome') { m.object().paint(style.roof).at(0, th + 0.3, 0, () => void onion(m, t * 0.5, t * 1.1)); }
    else {
      m.object().paint(style.roof).at(0, th + 0.3, 0, () => void m.lathe([[t * 0.66, 0], [t * 0.36, t * 0.9], [0.03, t * 2.6]], 8), 22.5);
      for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) m.at((x * t) / 2, th + 0.3, (z * t) / 2, () => void m.lathe([[0.22, 0], [0.18, 0.5], [0.01, 1.7]], 6));
    }
    m.object().paint('gold').at(0, th + t * (style.roofKind === 'dome' ? 1.1 : 2.6) + 0.2, 0, () => { m.box(0.07, 1.1, 0.07).at(0, 0.62, 0, () => void m.box(0.56, 0.08, 0.07)); });
  });
  lampAt(m, site, 0, 2.6, d / 2 + 3, '#ffc27a', 1.4);
}

function curtainWall(m: Mesher, site: Site, length: number, h: number, t = 1.2): void {
  const { style } = site;
  const wall = style.wall.mat === 'plaster' && !EAST.has(site.culture) && site.culture !== 'arabic' ? style.wallAlt : style.wall;
  m.object().paint(style.base).box(length, 0.6, t + 0.3, { bevel: 0.05 });
  m.object().paint(wall).box(length, h, t);
  if (EAST.has(site.culture)) {
    m.object().paint(style.roof).at(0, h, 0, () => void m.roof(t + 0.9, 0.6, length, 0.14), 90);
    return;
  }
  const n = Math.round(length / 1.1);
  for (const s of [1, -1]) {
    m.object().paint(wall).at(0, h, s * (t / 2 - 0.12), () => void m.box(length, 0.4, 0.24));
    for (let i = 0; i < n; i++) m.at(((i + 0.5) / n - 0.5) * length, h + 0.4, s * (t / 2 - 0.12), () => void m.box(0.6, 0.5, 0.24));
  }
}

/** The figure on a pedestal: robed, armed or seated depending on who carved it. */
function colossus(m: Mesher, site: Site, h: number): void {
  const { style, culture } = site;
  const stone: Paint = culture === 'chinese' || culture === 'japanese' ? { mat: 'bronze', color: '#6f8a72' } : culture === 'scifi' ? { mat: 'steel' } : { mat: 'marble', color: site.ruined ? '#9a968c' : '#cfc9bb' };
  const p = h * 0.24;
  m.object().paint(style.base).box(h * 0.52, p, h * 0.52, { bevel: 0.06 }).at(0, p - 0.16, 0, () => void m.box(h * 0.58, 0.18, h * 0.58, { bevel: 0.04 }));
  m.at(0, p, 0, () => {
    const s = (h - p) / 2;
    m.object().paint(stone);
    if (EAST.has(culture)) {
      // A seated Buddha on a lotus.
      for (let i = 0; i < 14; i++) m.at(0, 0, 0, () => void m.at(0, s * 0.12, s * 0.66, () => void m.ball(s * 0.15, s * 0.16, s * 0.1, { seg: 8 }), [24, 0, 0]), i * 25.7);
      m.at(0, s * 0.14, 0, () => {
        m.at(0, s * 0.14, s * 0.1, () => void m.ball(s * 0.74, s * 0.18, s * 0.44)).at(0, s * 0.62, 0, () => void m.ball(s * 0.36, s * 0.5, s * 0.27));
        for (const k of [-1, 1]) m.tube([[k * s * 0.32, s * 0.94, 0], [k * s * 0.5, s * 0.56, s * 0.08], [k * s * 0.14, s * 0.32, s * 0.36]], s * 0.1);
        m.at(0, s * 1.32, s * 0.02, () => void m.ball(s * 0.2, s * 0.25, s * 0.21)).at(0, s * 1.56, 0, () => void m.ball(s * 0.09));
        for (const k of [-1, 1]) m.at(k * s * 0.2, s * 1.26, 0, () => void m.ball(s * 0.03, s * 0.11, s * 0.05));
      });
      m.object().paint('gold').at(0, s * 1.5, -s * 0.26, () => void m.ring(s * 0.42, s * 0.03), [90, 0, 0]);
      return;
    }
    m.grid(26, 10, (u, v) => {
      const a = u * TAU, r = s * (0.42 - 0.2 * v ** 0.7) * (1 + 0.09 * Math.sin(a * 9 + v * 2) * (1 - v));
      return [Math.sin(a) * r, v * s * 1.18, Math.cos(a) * r * 0.8];
    }, { closed: true });
    m.at(0, s * 1.36, 0, () => void m.ball(s * 0.29, s * 0.32, s * 0.2)).at(0, s * 1.62, 0, () => void m.cyl(s * 0.085, s * 0.075, s * 0.12, 10)).at(0, s * 1.84, 0, () => void m.ball(s * 0.135, s * 0.175, s * 0.155));
    const sword = culture !== 'classical' && culture !== 'egyptian';
    if (sword) {
      for (const k of [-1, 1]) m.tube([[k * s * 0.27, s * 1.52, 0], [k * s * 0.36, s * 1.2, s * 0.06], [k * s * 0.04, s * 1.02, s * 0.3]], s * 0.075);
      m.object().paint(shade(stone, 0.86)).at(0, 0, s * 0.33, () => { m.box(s * 0.09, s * 0.92, s * 0.03).at(0, s * 0.92, 0, () => void m.box(s * 0.36, s * 0.05, s * 0.06)).at(0, s * 0.95, 0, () => void m.box(s * 0.05, s * 0.2, s * 0.05)); });
      m.paint(stone).at(0, s * 1.86, -s * 0.02, () => void m.ball(s * 0.17, s * 0.2, s * 0.19, { from: 0.42 }));
    } else {
      m.tube([[s * 0.27, s * 1.52, 0], [s * 0.5, s * 1.7, s * 0.1], [s * 0.52, s * 2.1, s * 0.12]], t => s * (0.08 - 0.02 * t));
      m.tube([[-s * 0.27, s * 1.52, 0], [-s * 0.36, s * 1.2, s * 0.05], [-s * 0.26, s * 0.98, s * 0.22]], t => s * (0.08 - 0.02 * t));
      m.object().paint(culture === 'egyptian' ? 'gold' : stone).at(s * 0.52, s * 2.1, s * 0.12, () => void m.ball(s * 0.12));
      m.paint(stone).at(0, s * 1.92, -s * 0.03, () => void m.ball(s * 0.16, s * 0.15, s * 0.17));
    }
  });
}

function sailingShip(m: Mesher, site: Site): void {
  const { culture } = site;
  const long = culture === 'nordic', junk = culture === 'chinese' || culture === 'japanese';
  const L = long ? 13 : 16, B = long ? 1.5 : 2.4, H = long ? 1.1 : 2.4;
  const wood = junk ? '#7a3f2c' : long ? '#6a4a30' : '#74502f';
  const sheer = (t: number): number => H + (long ? 1.9 * Math.abs(t * 2 - 1) ** 3.4 : 0.5 * (t * 2 - 1) ** 2 + (t > 0.72 ? (t - 0.72) * 6 : 0));
  const half = (t: number): number => B * Math.max(0.03, Math.sin(Math.PI * (0.08 + t * (long ? 0.84 : 0.8))) ** 0.55 * (long ? 1 : t > 0.8 ? 1.05 : 1));
  m.at(0, -0.8, 0, () => {
    // Bow towards -X, stern towards +X.
    const side = (s: number): void => {
      m.object().paint('plank', wood);
      m.grid(26, 8, (u, v) => {
        const top = sheer(u), y = v * top, w = half(u) * Math.sin(Math.min(1, v * 1.25 + 0.12) * Math.PI * 0.5) ** 0.7;
        return [(u - 0.5) * L * (0.86 + 0.14 * v), y, s * w];
      }, { invert: s < 0, double: true });
      m.object().paint('darkwood').tube(Array.from({ length: 12 }, (_, i) => { const u = i / 11; return [(u - 0.5) * L, sheer(u), s * half(u)] as P3; }), 0.09, { sides: 6, seg: 30 });
      m.tube(Array.from({ length: 12 }, (_, i) => { const u = i / 11; return [(u - 0.5) * L * 0.95, sheer(u) * 0.66, s * half(u) * 1.01] as P3; }), 0.06, { sides: 5, seg: 30 });
    };
    side(1);
    side(-1);
    m.object().paint('plank', '#a07a50').grid(26, 2, (u, v) => [(u - 0.5) * L * 0.96, sheer(u) - 0.55, (v - 0.5) * 2 * half(u) * 0.96], { invert: true, double: true });
    if (long) {
      for (const s of [-1, 1]) m.object().paint('darkwood').tube([[s * L * 0.5, sheer(1) - 0.2, 0], [s * L * 0.55, sheer(1) + 0.8, 0], [s * L * 0.51, sheer(1) + 1.4, 0], [s * L * 0.44, sheer(1) + 1.3, 0]], t => 0.16 - 0.09 * t, { sides: 7 });
      for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
        const u = 0.18 + i * 0.08;
        m.object().paint({ mat: 'plain', color: i % 2 ? '#b8382e' : '#d8b04a' }).at((u - 0.5) * L, sheer(u) - 0.1, s * (half(u) + 0.08), () => void m.cyl(0.42, 0.42, 0.07, 16), [90 * s, 0, 0]);
        m.paint('iron').at((u - 0.5) * L, sheer(u) - 0.1, s * (half(u) + 0.16), () => void m.ball(0.12, 0.12, 0.08));
      }
    } else {
      m.object().paint('plank', wood).at(L * 0.36, H + 0.4, 0, () => void m.box(L * 0.22, 1.9, B * 1.8));
      m.paint(junk ? site.style.roof : { mat: 'darkwood' }).at(L * 0.36, H + 2.3, 0, () => void m.box(L * 0.24, 0.16, B * 1.95));
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) m.at(L * (0.3 + i * 0.06), H + 1.1, s * B * 0.9, () => windowAt(m, { ...site.style, window: 'square' }, 0.5, 0.6), s > 0 ? 0 : 180);
      m.object().paint('darkwood').tube([[-L * 0.46, H + 0.6, 0], [-L * 0.66, H + 1.8, 0]], 0.1, { sides: 6, smooth: false });
      place(m, site, 'oil-lamp', L * 0.48, H + 2.4, 0, 0, 1.6);
    }
    const masts = long ? [[0, 6.6]] : junk ? [[-0.26, 7.4], [0.02, 9.6], [0.36, 6.4]] : [[-0.24, 9.4], [0.04, 11.4], [0.34, 7.4]];
    for (const [t, h] of masts) {
      m.object().paint('wood', '#5f4530').at(t * L, H * 0.4, 0, () => void m.cyl(0.14, 0.07, h, 9));
      const sail: Paint = { mat: 'cloth', color: junk ? '#a5432e' : long ? '#c23f30' : '#e6dcc4', sway: 0.12 };
      if (junk) {
        m.object().paint(sail).at(t * L, H + 1.2, 0.12, () => void m.grid(6, 8, (u, v) => [(u - 0.36) * h * 0.5 * (1 - v * 0.25), v * h * 0.66, 0.22 * Math.sin(u * 3.1)], { double: true }));
        m.paint('darkwood');
        for (let i = 0; i <= 6; i++) m.at(t * L + h * 0.07 * (1 - i * 0.03), H + 1.2 + (i / 6) * h * 0.66, 0.2, () => void m.box(h * 0.5 * (1 - (i / 6) * 0.25), 0.05, 0.05));
      } else {
        for (let k = 0; k < (long ? 1 : 2); k++) {
          const y = H + (long ? 2 : 2 + k * h * 0.36), sh = long ? h * 0.52 : h * 0.31, sw = (long ? 5 : 5.4) * (1 - k * 0.22);
          m.object().paint('darkwood').at(t * L, y + sh, 0, () => void m.at(0, 0, -sw / 2, () => void m.cyl(0.06, 0.06, sw, 6), [90, 0, 0]));
          for (let j = 0; j < (long ? 5 : 1); j++) {
            m.object().paint(long && j % 2 ? { ...sail, color: '#efe6d0' } : sail);
            const a = long ? j / 5 : 0, b = long ? (j + 1) / 5 : 1;
            m.at(t * L, y, 0, () => void m.grid(long ? 2 : 8, 8, (u, v) => { const q = mix(a, b, u); return [-0.9 * Math.sin(v * Math.PI) ** 0.8 * (1 - (q * 2 - 1) ** 2 * 0.5), v * sh, (q - 0.5) * sw * (1 - 0.08 * Math.sin(v * 3.1))]; }, { double: true }));
          }
        }
      }
      m.object().paint({ mat: 'cloth', color: 'accent', sway: 1 }).at(t * L, H * 0.4 + h, 0, () => void m.slab([[0, 0], [1.3, 0.18], [0, 0.4]], 0.015));
      m.paint('thatch', '#5a4a36');
      for (const s of [-1, 1]) for (const k of [-1, 1]) m.tube([[t * L, H * 0.4 + h * 0.9, 0], [t * L + k * 1.4, H, s * B * 0.92]], 0.018, { sides: 4, smooth: false });
    }
  });
}

function rubble(m: Mesher, site: Site, r: number, n: number): void {
  const { random, style } = site;
  for (let i = 0; i < n; i++) {
    const a = random() * TAU, d = Math.sqrt(random()) * r, k = random.range(0.2, 0.8);
    m.object().paint(style.base).at(Math.sin(a) * d, -0.1, Math.cos(a) * d, () => void m.box(k, k * random.range(0.5, 0.9), k * random.range(0.6, 1.2), { bevel: 0.05 }), [random.range(-16, 16), random() * 360, random.range(-16, 16)]);
  }
}

/** Walls that time has eaten from the top. */
function brokenWall(m: Mesher, site: Site, w: number, h: number, t = 0.5, arch = false): void {
  const { random } = site, seed = random.int(0, 99);
  const top = (x: number): number => h * (0.55 + 0.6 * noise2(x * 0.5 + seed, 3, seed) + 0.15 * noise2(x * 2.4, 8, seed));
  const pts: P2[] = [[-w / 2, 0]];
  if (arch) {
    pts.push([-0.8, 0], [-0.8, 1.7], [-0.62, 2.2], [-0.3, 2.5], [0, 2.6], [0.3, 2.5], [0.62, 2.2], [0.8, 1.7], [0.8, 0]);
  }
  pts.push([w / 2, 0]);
  const n = Math.round(w * 1.6);
  for (let i = n; i >= 0; i--) {
    const x = (i / n - 0.5) * w, y = Math.max(arch && Math.abs(x) < 1.1 ? 3 : 0.5, top(x));
    pts.push([x, y]);
    if (i > 0 && i % 2) pts.push([x - 0.02, Math.max(arch && Math.abs(x) < 1.1 ? 2.9 : 0.4, y - 0.4)]);
  }
  m.object().paint(site.style.wallAlt.mat === 'plaster' ? site.style.base : site.style.wallAlt).slab(pts, t);
}

/* ------------------------------------------------------------------ */
/* The catalogue                                                       */
/* ------------------------------------------------------------------ */

export const STRUCTURE_KINDS: Record<StructureId, StructureKind> = {
  house: {
    w: 6.4, d: 5.4, h: 6,
    build(m, site) {
      const { style, random, culture } = site;
      const w = random.range(4.8, 6.6), d = random.range(4.4, 5.4);
      if (EAST.has(culture)) {
        m.object().paint(style.base).box(w + 1.6, 0.34, d + 1.8, { bevel: 0.04 });
        m.at(0, 0.34, -0.2, () => {
          const two = random.chance(0.4);
          const [h] = body(m, style, w, d - 0.6, random, { floors: 1, doorWidth: 1.4 });
          for (const s of [-1, 1]) m.at(s * (w / 2 - 0.1), 0, d / 2 + 0.55, () => columnAt(m, style, 0.1, h - 0.1));
          m.at(0, h, 0.2, () => curvedRoof(m, w, d + 0.4, two ? 0.8 : d * 0.4, style, { overhang: 0.9, ridge: !two }));
          if (two) m.at(0, h + 0.5, -0.1, () => { const [h2] = body(m, { ...style, base: style.frame }, w * 0.72, d * 0.66, random, { floors: 1, floorHeight: 2.2, door: 'none' }); m.at(0, h2, 0, () => curvedRoof(m, w * 0.72, d * 0.66, d * 0.32, style)); });
          for (const s of [-1, 1]) if (random.chance(0.6)) lantern(m, site, s * 1.1, h - 0.6, d / 2 + 0.6);
        });
        return;
      }
      if (culture === 'primitive') return STRUCTURE_KINDS.hut.build(m, site);
      const floors = culture === 'rustic' || culture === 'nordic' ? 1 : random.chance(0.75) ? 2 : 1;
      const [h, tw, td] = body(m, style, w, d, random, { floors, alt: random.chance(0.4), shutters: culture === 'medieval' || culture === 'rustic' || culture === 'fairytale', jetty: culture === 'medieval' || culture === 'fairytale' ? 0.22 : 0 });
      m.at(0, h, 0, () => {
        const top = roofOver(m, style, tw, td, random);
        if (['medieval', 'victorian', 'rustic', 'nordic', 'fairytale'].includes(culture)) chimney(m, style, tw * 0.28, top * 0.3, -td * 0.16, top * 0.95);
      });
      if (culture === 'victorian') {
        m.at(-tw * 0.26, 0, d / 2, () => { m.object().paint(style.trim).box(1.9, floors * style.floor, 0.8, { bevel: 0.2 }); for (let f = 0; f < floors; f++) m.at(0, f * style.floor + 0.9, 0.4, () => windowAt(m, style, 1.1, 1.5)); m.object().paint(style.roof).at(0, floors * style.floor, 0, () => void m.box(2.1, 0.5, 1, { taper: 0.4 })); });
      }
      if (culture === 'arabic' && random.chance(0.6)) m.object().paint({ mat: 'cloth', color: 'accent', sway: 0.1 }).at(0, 2.5, d / 2 + 0.7, () => void m.box(2.4, 0.05, 1.6), [16, 0, 0]);
      lampAt(m, site, 0.9, 2.2, d / 2 + 0.8);
      if (random.chance(0.6)) place(m, site, random.pick(['barrel', 'crate', 'bench', 'basket', 'jars']), w * 0.32, 0, d / 2 + 0.7, random.range(-20, 20));
    },
  },
  inn: {
    w: 9, d: 7, h: 9,
    build(m, site) {
      const { style, random, culture } = site;
      if (EAST.has(culture)) {
        m.at(0, 0, 0, () => {
          m.object().paint(style.base).box(9.6, 0.4, 7, { bevel: 0.04 });
          let y = 0.4;
          for (let f = 0; f < 2; f++) {
            m.at(0, y, 0, () => { const [h] = body(m, { ...style, base: style.frame }, 8 - f, 5.2 - f * 0.6, random, { floors: 1, doorWidth: 1.8, door: f ? 'none' : 'front' }); if (!f) for (let i = 0; i < 4; i++) m.at((i / 3 - 0.5) * 8, 0, 3.2, () => columnAt(m, style, 0.12, h)); });
            y += style.floor + 0.28;
            m.at(0, y, 0.2, () => curvedRoof(m, 8 - f, 5.6 - f * 0.6, f ? 2.2 : 0.8, style, { overhang: 1, ridge: f === 1 }));
            y += 0.55;
          }
          for (const x of [-3, -1.2, 1.2, 3]) lantern(m, site, x, 2.9, 3.7);
        });
      } else {
        const [h, tw, td] = body(m, style, 7.6, 5.8, random, { floors: 2, alt: true, jetty: style.posts ? 0.3 : 0, doorWidth: 1.4, shutters: true });
        m.at(0, h, 0, () => { const top = roofOver(m, style, tw, td, random); if (style.roofKind !== 'dome' && style.roofKind !== 'flat') chimney(m, style, -tw * 0.3, top * 0.3, 0, top); });
        lampAt(m, site, 1.2, 2.4, 4);
      }
      m.object().paint('iron').at(2.2, 3.1, 3.5, () => void m.box(0.06, 0.06, 1.4));
      m.object().paint({ mat: 'plank', color: 'accent', sway: 0.12 }).at(2.2, 2.2, 3.9, () => void m.box(0.08, 0.76, 0.9, { bevel: 0.02 }));
      m.paint({ mat: 'gold', sway: 0.12 }).at(2.2, 2.58, 3.9, () => void m.ball(0.07, 0.2, 0.2));
      place(m, site, 'barrels', -3, 0, 3.9, 10);
      place(m, site, 'bench', 0.2 + 2.6, 0, 4, 0);
    },
  },
  hall: {
    w: 12, d: 8, h: 8,
    build(m, site) {
      const { style, random, culture } = site;
      if (EAST.has(culture)) return easternHall(m, site, 10, 6.4, { platform: 0.8 });
      if (culture === 'classical' || culture === 'egyptian') return classicalTemple(m, site, 10, 7, 4);
      const [h] = body(m, style, 11, 6.6, random, { floors: 1, floorHeight: 3.6, doorWidth: 1.9 });
      m.at(0, h, 0, () => {
        const top = roofOver(m, style, 11, 6.6, random);
        if (culture === 'nordic') {
          for (const s of [-1, 1]) for (const k of [-1, 1]) m.object().paint(style.trim).at(s * 5.9, top - 0.5, 0, () => void m.tube([[0, 0, 0], [s * 0.4, 0.8, k * 0.3], [s * 0.9, 1.2, k * 0.2], [s * 1.3, 0.9, k * 0.1]], t => 0.12 - 0.07 * t, { sides: 6 }));
        }
      });
      for (let i = 0; i < 5; i++) if (i !== 2) m.at((i / 4 - 0.5) * 9.6, 0, 4.2, () => columnAt(m, style, 0.2, h));
      m.object().paint(style.frame).at(0, h - 0.1, 4.1, () => void m.box(10.4, 0.3, 0.4));
      place(m, site, 'torch-stand', 1.7, 0, 4.4);
      place(m, site, 'torch-stand', -1.7, 0, 4.4);
    },
  },
  palace: {
    w: 24, d: 16, h: 16, big: true,
    build(m, site) {
      const { style, random, culture } = site;
      if (EAST.has(culture)) {
        m.object().paint(shade(style.base, 1.1));
        platform(m, site, 26, 17, 1.5);
        m.at(0, 1.5, -1, () => {
          platform(m, site, 20, 12, 1.4);
          m.at(0, 1.4, -0.4, () => easternHall(m, site, 14, 8, { platform: 0.3, double: true }));
        });
        for (const s of [-1, 1]) m.at(s * 13.5, 0, 5, () => void tiers(m, site, 2.6, 2));
        return;
      }
      if (culture === 'arabic') {
        const [h] = body(m, style, 18, 9, random, { floors: 2, doorWidth: 2 });
        m.at(0, h, 0, () => { parapet(m, style, 18, 9, 0.6); m.object().paint(style.wall).cyl(3.7, 3.7, 1.6, 28); m.paint(style.roof).at(0, 1.6, 0, () => void onion(m, 3.9, 5.8)); m.paint(style.trim).at(0, 7.2, 0, () => void m.lathe([[0.15, 0], [0.08, 0.6], [0.3, 0.9], [0.05, 1.3], [0.03, 2.4]], 10)); });
        for (const s of [-1, 1]) { m.at(s * 6, h, 0, () => { m.object().paint(style.wall).cyl(1.6, 1.6, 0.8, 20); m.paint(style.roof).at(0, 0.8, 0, () => void onion(m, 1.7, 2.6)); }); for (const z of [-5, 5]) m.at(s * 10.4, 0, z, () => roundTower(m, site, 1, 13, { roof: 'onion' })); }
        m.object().paint(style.wallAlt).at(0, 0, 4.7, () => void m.box(5.4, 7.6, 1, { bevel: 0.1 }));
        m.paint({ mat: 'plain', color: '#1f3a44' }).at(0, 0, 5.24, () => void m.slab([[-1.8, 0], [1.8, 0], [1.8, 4], [1.2, 5.4], [0, 6.4], [-1.2, 5.4], [-1.8, 4]], 0.1));
        return;
      }
      if (culture === 'classical' || culture === 'egyptian') {
        platform(m, site, 24, 15, 1.4, false);
        m.at(0, 1.4, 0, () => classicalTemple(m, site, 17, 10, 5.4));
        if (culture === 'classical') m.at(0, 8.6, -1, () => { m.object().paint(style.wall).cyl(3.4, 3.4, 1.8, 30); m.paint(style.roof).at(0, 1.8, 0, () => void m.dome(3.5, 3, 30)); m.paint(style.trim).at(0, 4.7, 0, () => void m.cyl(0.4, 0.1, 1.2, 10)); });
        return;
      }
      if (culture === 'scifi') {
        for (let i = 0; i < 5; i++) { const k = 1 - i * 0.16; m.object().paint(i % 2 ? style.wallAlt : style.wall).at(0, i * 2.4, 0, () => void m.cyl(9 * k, 8.4 * k, 2.2, 36)); m.paint(style.trim).at(0, i * 2.4 + 2.2, 0, () => void m.cyl(8.6 * k, 8.6 * k, 0.12, 36)); m.paint(style.glass).at(0, i * 2.4 + 0.8, 0, () => void m.cyl(8.78 * k, 8.7 * k, 0.5, 36, false)); }
        m.object().paint('steel').at(0, 12, 0, () => void m.lathe([[1.4, 0], [0.5, 3], [0.2, 10], [0, 14]], 12));
        return;
      }
      const [h] = body(m, style, 18, 8, random, { floors: 3, alt: true, doorWidth: 2 });
      m.at(0, h, 0, () => void roofOver(m, style, 18, 8, random, { kind: 'steep', height: 4.2 }));
      m.at(0, 0, 2.4, () => { const [h2] = body(m, style, 6, 6, random, { floors: 3, floorHeight: style.floor * 1.1, doorWidth: 2.2 }); m.at(0, h2, 0, () => void roofOver(m, style, 6, 6, random, { kind: 'steep', height: 5 })); });
      for (const s of [-1, 1]) for (const z of [-4, 4]) m.at(s * 9.4, 0, z, () => roundTower(m, site, 1.5, h + 1.6, { roof: 'cone' }));
      m.at(0, 0, 5.4 + 1.4, () => steps(m, style.base, 4, 4));
      lampAt(m, site, 0, 3, 7, '#ffc27a', 2.4);
    },
  },
  castle: {
    w: 26, d: 22, h: 18, big: true,
    build(m, site) {
      const { style, random, culture } = site;
      if (culture === 'japanese') {
        m.object().paint({ mat: 'stone', color: '#8a867c' }).grid(4, 8, (u, v) => { const c: P2[] = [[-1, 1], [1, 1], [1, -1], [-1, -1], [-1, 1]], i = Math.min(3, Math.floor(u * 4)), f = u * 4 - i, r = 9 - 3 * v ** 0.6; return [mix(c[i][0], c[i + 1][0], f) * r, v * 4.6, mix(c[i][1], c[i + 1][1], f) * r]; });
        m.paint({ mat: 'dirt' }).at(0, 4.58, 0, () => void m.box(12, 0.05, 12));
        m.at(0, 4.6, 0, () => void tiers(m, { ...site, style: { ...style, wall: { mat: 'plaster', color: '#f1ece0' } } }, 9, 4, { shrink: 0.76, floor: 2.7, base: false, overhang: 1.1 }));
        return;
      }
      if (culture === 'chinese') {
        for (const s of [-1, 1]) m.at(s * 11, 0, 0, () => curtainWall(m, site, 12, 6, 2.4));
        m.object().paint(style.base).box(11, 6.4, 5, { taper: 0.94 });
        m.paint({ mat: 'plain', color: '#1c1512' }).at(0, 0, 2.5, () => void m.slab([[-1.4, 0], [1.4, 0], [1.4, 2.8], [0.9, 3.8], [0, 4.2], [-0.9, 3.8], [-1.4, 2.8]], 0.3));
        m.at(0, 6.4, 0, () => easternHall(m, site, 8.6, 4, { platform: 0.2, double: true }));
        return;
      }
      const wall = 5;
      const gate = 3.4;
      for (const s of [-1, 1]) {
        m.at(s * (gate / 2 + 4.4), 0, 9, () => curtainWall(m, site, 9, wall));
        m.at(s * 11, 0, 0, () => curtainWall(m, site, 18, wall), 90);
        for (const z of [9, -9]) m.at(s * 11, 0, z, () => roundTower(m, site, 1.9, wall + 3.4));
        m.at(s * (gate / 2 + 0.9), 0, 9.4, () => roundTower(m, site, 1.35, wall + 2.4, { windows: false }));
      }
      m.object().paint(style.wallAlt).at(0, 3.4, 9, () => void m.box(gate + 0.4, wall - 2, 1.6));
      m.paint({ mat: 'plain', color: '#1b1512' }).at(0, 0, 9, () => void m.box(gate, 3.4, 1.2));
      m.object().paint('iron').at(0, 0, 9.66, () => { for (let i = -4; i <= 4; i++) m.at(i * 0.38, 1.2, 0, () => void m.box(0.07, 2.2, 0.06)); for (let i = 0; i < 4; i++) m.at(0, 1.3 + i * 0.55, 0, () => void m.box(gate, 0.07, 0.06)); });
      m.at(0, 0, -3, () => {
        const stone: Architecture = { ...style, wall: style.wall.mat === 'plaster' ? style.wallAlt : style.wall, posts: false };
        const [h] = body(m, stone, 9, 8, random, { floors: 3, floorHeight: 3.3 });
        m.at(0, h, 0, () => { parapet(m, stone, 9.4, 8.4, 0.8); });
        for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) m.at(x * 4.6, 0, z * 4, () => roundTower(m, site, 1.3, h + 2.6 + random.range(0, 2.4), { roof: style.roofKind === 'dome' ? 'onion' : 'cone' }));
        m.at(1.4, h, -1, () => { const [h2] = body(m, stone, 4, 4, random, { floors: 1, floorHeight: 4, door: 'none' }); m.at(0, h2, 0, () => void roofOver(m, style, 4, 4, random, { kind: style.roofKind === 'dome' ? 'dome' : 'steep', height: 5 })); });
      });
      place(m, site, 'torch-stand', 2.6, 0, 11);
      place(m, site, 'torch-stand', -2.6, 0, 11);
    },
  },
  tower: {
    w: 5, d: 5, h: 15,
    build(m, site) {
      const { style, random, culture } = site;
      switch (culture) {
        case 'chinese': tiers(m, site, 3.4, 6, { shrink: 0.9 }); return;
        case 'japanese': tiers(m, site, 3.2, 3, { shrink: 0.82, floor: 2.7 }); return;
        case 'arabic': {
          m.object().paint(style.wall).box(3, 5, 3);
          m.at(0, 5, 0, () => { m.object().paint(style.wallAlt).cyl(1.15, 1, 6.6, 20); m.paint(style.trim).at(0, 6.4, 0, () => void m.cyl(1, 1.6, 0.4, 20)); m.object().paint(style.frame).at(0, 6.8, 0, () => void m.lathe([[1.55, 0], [1.55, 0.8], [1.45, 0.8], [1.45, 0]], 20)); m.object().paint(style.wall).at(0, 6.8, 0, () => void m.cyl(0.7, 0.66, 2.6, 16)); m.paint(style.roof).at(0, 9.4, 0, () => void onion(m, 0.86, 1.7)); m.paint(style.trim).at(0, 11, 0, () => void m.lathe([[0.06, 0], [0.12, 0.3], [0.02, 0.5], [0.01, 1.2]], 8)); });
          m.at(0, 0, 1.5, () => doorAt(m, style));
          return;
        }
        case 'scifi': {
          m.object().paint(style.wallAlt).lathe([[2.4, 0], [1.6, 1.4], [0.9, 6], [1.1, 9], [0.4, 15], [0, 17]], 20);
          for (let i = 0; i < 4; i++) m.object().paint(i % 2 ? style.wall : style.trim).at(0, 4 + i * 2.6, 0, () => void m.ring(1.7 - i * 0.24, 0.12), [6 * i, 0, 4]);
          m.object().paint(style.glass).at(0, 8.4, 0, () => void m.lathe([[1.1, 0], [1.5, 0.5], [1.4, 1.1], [1, 1.5]], 20));
          lampAt(m, site, 0, 9, 1.8, '#7fe0ff', 2.4);
          return;
        }
        case 'egyptian': {
          m.object().paint(style.base).box(3, 0.8, 3, { bevel: 0.05 }).paint(style.wall).at(0, 0.8, 0, () => void m.box(1.7, 11, 1.7, { taper: 0.66 }));
          m.paint(style.trim).at(0, 11.8, 0, () => void m.pyramid(1.13, 1.4, 1.13));
          m.paint({ mat: 'runes', color: '#2f6f86', glow: 0.1 }).at(0, 1.4, 0.86, () => void m.box(0.9, 8.6, 0.04, { taper: 0.75 }), [-1.5, 0, 0]);
          return;
        }
        case 'primitive': {
          for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) m.object().paint('bark').tube([[x * 1.5, 0, z * 1.5], [x, 5, z]], 0.12, { smooth: false });
          m.object().paint('plank').at(0, 5, 0, () => void m.box(3, 0.16, 3));
          for (const [x, z, w, d] of [[0, 1.4, 3, 0.08], [0, -1.4, 3, 0.08], [1.4, 0, 0.08, 3], [-1.4, 0, 0.08, 3]]) m.at(x, 5.5, z, () => void m.box(w, 0.5, d));
          for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) m.at(x * 1.3, 5.1, z * 1.3, () => void m.cyl(0.07, 0.06, 2, 6));
          m.object().paint(style.roof).at(0, 7, 0, () => void m.cyl(2.5, 0.05, 1.7, 14));
          m.paint('wood').at(0, 0, 1.7, () => { for (const s of [-1, 1]) m.at(s * 0.3, 0, 0, () => void m.box(0.08, 5.2, 0.08)); for (let i = 1; i < 13; i++) m.at(0, i * 0.4, 0, () => void m.box(0.6, 0.06, 0.06)); }, [-4, 0, 0]);
          return;
        }
        case 'modern':
        case 'industrial':
        case 'victorian': {
          const [h] = body(m, style, 3.6, 3.6, random, { floors: 4, floorHeight: 2.8 });
          m.at(0, h, 0, () => {
            m.object().paint(style.trim).box(4.1, 3, 4.1, { bevel: 0.08 });
            for (const turn of [0, 90, 180, -90]) m.at(0, 1.5, 0, () => void m.at(0, 0, 2.06, () => {
              m.object().paint({ mat: 'plain', color: '#f4ecd6', glow: 0.1 + site.night * 0.8 }).cyl(1.15, 1.15, 0.06, 28);
              m.paint('iron').at(0, 0.08, 0, () => void m.ring(1.15, 0.07));
              for (let i = 0; i < 12; i++) m.at(0, 0.07, 0, () => void m.at(0, 0, 0.95, () => void m.box(0.06, 0.03, 0.2)), i * 30);
              m.at(0, 0.08, 0, () => void m.at(0, 0, 0.3, () => void m.box(0.08, 0.03, 0.62)), 140).at(0, 0.1, 0, () => void m.at(0, 0, 0.4, () => void m.box(0.05, 0.03, 0.86)), -120);
            }, [90, 0, 0]), turn);
            m.at(0, 3, 0, () => void roofOver(m, style, 4.1, 4.1, random, { kind: 'steep', height: 3.6 }));
          });
          return;
        }
        default: {
          const h = random.range(9, 13);
          roundTower(m, site, 1.9, h, { door: true, roof: culture === 'fairytale' || culture === 'gothic' ? 'cone' : undefined });
          if (culture === 'fairytale' || culture === 'gothic') {
            m.at(1.6, h * 0.55, 0.9, () => roundTower(m, site, 0.8, h * 0.34, { roof: 'cone', windows: true }));
            m.object().paint(style.base).at(1.6, h * 0.45, 0.9, () => void m.cyl(0.1, 0.94, h * 0.1, 14));
          }
          lampAt(m, site, 0, 2.6, 2.9);
        }
      }
    },
  },
  temple: {
    w: 14, d: 11, h: 11,
    build(m, site) {
      const { style, random, culture } = site;
      if (EAST.has(culture)) {
        easternHall(m, site, 11, 7, { platform: 1.3, double: culture === 'chinese' || random.chance(0.5) });
        place(m, site, 'incense-burner', 0, 0, 8.4, 0, 1.6);
        return;
      }
      if (culture === 'classical') return classicalTemple(m, site, 11, 9, 4.6);
      if (culture === 'primitive') return pyramid(m, site, 15, true);
      if (culture === 'egyptian') {
        for (const s of [-1, 1]) {
          m.object().paint(style.wall).at(s * 4, 0, 2.6, () => void m.box(5.4, 8, 2.4, { taper: 0.84, taperZ: 0.7 }));
          m.paint(style.frame).at(s * 4, 8, 2.6, () => void m.box(4.9, 0.6, 2, { taper: 1.1 }));
          m.paint({ mat: 'runes', color: '#a5562e', glow: 0.02 }).at(s * 4, 1.5, 3.72, () => void m.box(3.4, 5, 0.04, { taper: 0.94 }), [-2.6, 0, 0]);
          m.at(s * 2.1, 0, 6, () => colossus(m, site, 4.6));
        }
        m.object().paint(style.wallAlt).at(0, 4.4, 2.6, () => void m.box(2.8, 1.4, 2)).paint({ mat: 'plain', color: '#17120f' }).at(0, 0, 2.6, () => void m.box(2.4, 4.4, 1.8));
        m.object().paint(style.wall).at(0, 0, -2.6, () => void m.box(12, 5, 8));
        return;
      }
      if (culture === 'arabic') {
        const [h] = body(m, style, 10, 9, random, { floors: 1, floorHeight: 5, doorWidth: 2 });
        m.at(0, h, 0, () => { parapet(m, style, 10, 9, 0.5); m.object().paint(style.wall).cyl(3.2, 3.2, 1.1, 26); m.paint(style.roof).at(0, 1.1, 0, () => void onion(m, 3.3, 4.6)); m.paint(style.trim).at(0, 5.6, 0, () => void m.lathe([[0.1, 0], [0.22, 0.6], [0.03, 1], [0.02, 1.9]], 8)); });
        for (const s of [-1, 1]) m.at(s * 6.2, 0, 3.6, () => roundTower(m, site, 0.75, 11, { roof: 'onion' }));
        return;
      }
      if (culture === 'nordic') {
        // A stave church: roof upon roof upon roof.
        let w = 8, d = 9, y = 0;
        for (let i = 0; i < 4; i++) {
          m.at(0, y, 0, () => { const [h] = body(m, style, w, d, random, { floors: 1, floorHeight: 2.3, door: i ? 'none' : 'front', windows: i < 3 }); m.at(0, h, 0, () => void roofOver(m, { ...style, roof: { mat: 'shingle', color: '#4a3828' } }, w, d, random, { kind: 'steep', height: w * (i === 3 ? 1.4 : 0.62) })); });
          for (const s of [-1, 1]) m.object().paint(style.trim).at(0, y + 2.5 + w * (i === 3 ? 1.4 : 0.62), s * (d / 2 + 0.4), () => void m.tube([[0, 0, 0], [0, 0.7, s * 0.4], [0, 1, s * 0.9]], t => 0.1 - 0.06 * t));
          y += 2.4 + w * 0.2;
          w *= 0.66;
          d *= 0.72;
        }
        return;
      }
      if (culture === 'scifi') {
        pyramid(m, { ...site, style: { ...style, base: style.wallAlt } }, 13, true);
        m.object().paint(style.trim).at(0, 13, 0, () => void m.ball(1.1));
        lampAt(m, site, 0, 13, 0, '#7fe0ff', 4);
        return;
      }
      church(m, site, 0.95);
    },
  },
  shrine: {
    w: 4, d: 4, h: 4,
    build(m, site) {
      const { style, culture } = site;
      if (culture === 'japanese') {
        m.at(0, 0, 3, () => STRUCTURE_KINDS.gate.build(m, site), 0, 0.62);
      }
      if (EAST.has(culture)) {
        for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) m.object().paint(style.frame).at(x * 0.8, 0, z * 0.7 - 0.6, () => void m.box(0.16, 1, 0.16));
        m.at(0, 0.9, -0.6, () => { m.object().paint(style.frame).box(2.2, 0.14, 2); m.at(0, 0.14, 0, () => { const [h] = body(m, { ...style, base: style.frame }, 1.6, 1.4, site.random, { floors: 1, floorHeight: 1.3, doorWidth: 0.7, windows: false }); m.at(0, h, 0, () => curvedRoof(m, 1.6, 1.4, 0.9, style, { overhang: 0.6 })); }); });
        m.at(0, 0, 1.2, () => steps(m, { mat: 'stone' }, 1.2, 5, 0.18, 0.18));
        for (const s of [-1, 1]) place(m, site, culture === 'japanese' ? 'stone-lantern' : 'incense-burner', s * 1.7, 0, 1);
        return;
      }
      m.object().paint(style.base).box(2.6, 0.4, 2, { bevel: 0.05 }).at(0, 0.4, 0, () => void m.box(2, 0.7, 1.4, { bevel: 0.04 }));
      m.object().paint(style.wall).at(0, 1.1, -0.4, () => void m.box(1.9, 1.9, 0.3));
      for (const s of [-1, 1]) m.at(s * 0.8, 1.1, 0.4, () => columnAt(m, style, 0.1, 1.9));
      m.at(0, 3, 0, () => void roofOver(m, style, 2.1, 1.5, site.random, { kind: style.roofKind === 'dome' || style.roofKind === 'flat' || style.roofKind === 'hip' ? 'gable' : style.roofKind }));
      m.at(0, 1.1, 0, () => colossus(m, site, 1.7));
      place(m, site, 'candle', 0.6, 1.1, 0.5);
      place(m, site, 'candle', -0.6, 1.1, 0.5);
    },
  },
  pagoda: {
    w: 7, d: 7, h: 19,
    build(m, site) {
      const east = EAST.has(site.culture) ? site : { ...site, style: { ...site.style, roofKind: 'curved' as const } };
      const h = tiers(m, east, 4.6, site.random.int(5, 7), { shrink: 0.88, floor: 2.1 });
      m.object().paint('gold').at(0, h + 0.4, 0, () => { m.cyl(0.05, 0.03, 2.6, 8); for (let i = 0; i < 6; i++) m.at(0, 0.3 + i * 0.3, 0, () => void m.ring(0.3 - i * 0.035, 0.035)); m.at(0, 2.7, 0, () => void m.ball(0.12)); });
    },
  },
  church: { w: 9, d: 16, h: 20, big: true, build: (m, site) => (EAST.has(site.culture) ? STRUCTURE_KINDS.temple.build(m, site) : church(m, site)) },
  gate: {
    w: 7, d: 2.4, h: 6.4,
    build(m, site) {
      const { style, culture, random } = site;
      if (culture === 'japanese') {
        const red: Paint = { mat: 'plain', color: site.ruined ? '#8a5a4a' : '#c8402c' };
        for (const s of [-1, 1]) { m.object().paint(red).at(s * 2.2, 0, 0, () => void m.cyl(0.26, 0.21, 5.2, 14), [0, 0, s * 2]); m.paint({ mat: 'plain', color: '#1f1a1c' }).at(s * 2.24, 0, 0, () => void m.cyl(0.32, 0.3, 0.6, 14)); }
        m.object().paint(red).at(0, 4, 0, () => void m.box(5.4, 0.3, 0.26)).at(0, 4.3, 0, () => void m.box(0.3, 0.7, 0.2));
        m.object().paint(red).at(0, 5, 0, () => void m.slab([[-3.2, 0.3], [-1.6, 0.06], [0, 0], [1.6, 0.06], [3.2, 0.3], [3.3, 0.66], [1.6, 0.4], [0, 0.34], [-1.6, 0.4], [-3.3, 0.66]], 0.42));
        m.paint({ mat: 'plain', color: '#1f1a1c' }).at(0, 5.36, 0, () => void m.slab([[-3.36, 0.32], [-1.6, 0.05], [0, 0], [1.6, 0.05], [3.36, 0.32], [3.42, 0.52], [1.6, 0.22], [0, 0.17], [-1.6, 0.22], [-3.42, 0.52]], 0.56));
        m.object().paint({ mat: 'thatch', color: '#d8c79a', sway: 0.06 }).tube([[-2.1, 3.9, 0.2], [-1, 3.5, 0.2], [0, 3.4, 0.2], [1, 3.5, 0.2], [2.1, 3.9, 0.2]], t => 0.05 + 0.07 * Math.sin(t * 3.14));
        m.paint({ mat: 'plain', color: '#f6f2e6', sway: 0.2 });
        for (const x of [-1.2, -0.4, 0.4, 1.2]) m.at(x, 3, 0.24, () => void m.slab([[0, 0.5], [0.2, 0.5], [0.12, 0.26], [0.26, 0.26], [0.12, 0], [0.1, 0.18], [0, 0.18]], 0.01));
        return;
      }
      if (culture === 'chinese') {
        for (const x of [-3.6, -1.6, 1.6, 3.6]) { const tall = Math.abs(x) < 2; m.at(x, 0, 0, () => { m.object().paint(style.base).box(0.8, 0.7, 1.4, { bevel: 0.1 }); m.at(0, 0.5, 0, () => columnAt(m, style, 0.22, tall ? 5 : 3.8)); }); }
        const beam = (x: number, y: number, w: number): void => { m.object().paint({ mat: 'plain', color: '#2f6a72' }).at(x, y, 0, () => void m.box(w, 0.42, 0.34)); m.paint('gold').at(x, y + 0.42, 0, () => void m.box(w, 0.08, 0.4)); m.at(x, y + 0.7, 0, () => curvedRoof(m, w, 0.6, 0.7, style, { overhang: 0.5, lift: 0.35 })); };
        beam(0, 5, 3.2);
        for (const s of [-1, 1]) beam(s * 2.7, 3.7, 1.9);
        m.object().paint('darkwood', '#23304a').at(0, 4.1, 0.1, () => void m.box(2.2, 0.8, 0.12, { bevel: 0.02 })).paint('gold').at(0, 4.25, 0.18, () => void m.box(1.7, 0.46, 0.04));
        lantern(m, site, 1.2, 3.6, 0.3);
        lantern(m, site, -1.2, 3.6, 0.3);
        return;
      }
      if (culture === 'scifi') {
        m.object().paint(style.wallAlt).at(0, 3, 0, () => void m.ring(3, 0.5, { seg: 40 }), [90, 0, 0]);
        m.paint(style.trim).at(0, 3, 0.4, () => void m.ring(2.7, 0.07, { seg: 40 }), [90, 0, 0]).at(0, 3, -0.4, () => void m.ring(2.7, 0.07, { seg: 40 }), [90, 0, 0]);
        lampAt(m, site, 0, 3, 1, '#7fe0ff', 3);
        return;
      }
      if (culture === 'primitive') {
        for (const s of [-1, 1]) m.object().paint('bone').tube([[s * 2.4, -0.2, 0], [s * 3, 2, 0], [s * 2.2, 4, 0], [s * 0.5, 5.2, 0]], t => 0.34 * (1 - 0.85 * t), { sides: 9 });
        place(m, site, 'skull', 0, 4.8, 0, 0, 2.4);
        return;
      }
      if (culture === 'classical') {
        m.object().paint(style.wall).slab([[-3.4, 0], [-1.3, 0], [-1.3, 3], [-0.92, 3.92], [0, 4.3], [0.92, 3.92], [1.3, 3], [1.3, 0], [3.4, 0], [3.4, 5.4], [-3.4, 5.4]], 2);
        m.object().paint(style.frame).at(0, 5.4, 0, () => void m.box(7.4, 0.4, 2.5, { bevel: 0.04 })).at(0, 5.8, 0, () => void m.box(6.6, 1.1, 2));
        for (const s of [-1, 1]) for (const x of [1.7, 3]) m.at(s * x, 0, 1.2, () => columnAt(m, style, 0.2, 5.3));
        return;
      }
      for (const s of [-1, 1]) m.at(s * 2.6, 0, 0, () => roundTower(m, site, 1.05, 5.4 + random.range(0, 0.6), { windows: true }));
      m.object().paint(style.wallAlt.mat === 'plaster' ? style.base : style.wallAlt).slab([[-1.7, 0], [-1.2, 0], [-1.2, 2.4], [-0.84, 3.2], [0, 3.6], [0.84, 3.2], [1.2, 2.4], [1.2, 0], [1.7, 0], [1.7, 4.6], [-1.7, 4.6]], 1.2);
      m.at(0, 4.6, 0, () => parapet(m, style, 3.2, 1, 0.3));
      lampAt(m, site, 0, 3, 1.4);
    },
  },
  wall: {
    w: 18, d: 3, h: 6,
    build(m, site) {
      curtainWall(m, site, 17, 4.2, 1.4);
      for (const s of [-1, 1]) m.at(s * 8.4, 0, 0, () => (EAST.has(site.culture) ? void tiers(m, site, 2.6, 2, { base: false, floor: 2.6 }) : roundTower(m, site, 1.4, 5.6)));
    },
  },
  bridge: {
    w: 3.4, d: 10, h: 2.4,
    build(m, site) {
      const { style, culture } = site;
      const L = 10, W = 2.6, rise = EAST.has(culture) || culture === 'fairytale' ? 1.6 : 0.9;
      const at = (t: number): number => Math.sin(t * Math.PI) * rise + 0.12;
      const stone = !['japanese', 'nordic', 'rustic', 'primitive'].includes(culture);
      m.object().paint(stone ? style.base : { mat: 'plank', color: culture === 'japanese' ? '#a04030' : undefined });
      m.grid(4, 26, (u, v) => [(u - 0.5) * W, at(v), (0.5 - v) * L]);
      if (stone) {
        for (const s of [-1, 1]) {
          const pts: P2[] = [];
          for (let i = 0; i <= 20; i++) pts.push([(i / 20 - 0.5) * L, at(i / 20)]);
          pts.push([L / 2, -1.6], [L * 0.32, -1.6]);
          for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI; pts.push([Math.cos(a) * L * 0.31, -1.6 + Math.sin(a) * (rise + 1.1)]); }
          pts.push([-L / 2, -1.6]);
          m.object().paint(style.base).at((s * W) / 2, 0, 0, () => void m.slab(pts, 0.3), 90);
        }
      } else for (const s of [-1, 1]) m.object().paint(style.frame).tube(Array.from({ length: 11 }, (_, i) => [s * W * 0.42, at(i / 10) - 0.2, (0.5 - i / 10) * L] as P3), 0.14, { sides: 6 });
      const rail: Paint = culture === 'japanese' || culture === 'chinese' ? { mat: 'plain', color: '#b83c2c' } : stone ? style.base : style.frame;
      for (const s of [-1, 1]) {
        m.object().paint(rail);
        for (let i = 0; i <= 8; i++) m.at((s * W) / 2, at(i / 8), (0.5 - i / 8) * L, () => { m.box(0.16, 0.95, 0.16, { bevel: 0.02 }); m.at(0, 0.95, 0, () => void m.ball(0.1, 0.12, 0.1, { seg: 8 })); });
        for (const y of [0.78, 0.4]) m.tube(Array.from({ length: 11 }, (_, i) => [(s * W) / 2, at(i / 10) + y, (0.5 - i / 10) * L] as P3), 0.055, { sides: 5 });
      }
    },
  },
  pavilion: {
    w: 5, d: 5, h: 5,
    build(m, site) {
      const { style, culture } = site;
      if (EAST.has(culture)) {
        m.object().paint(style.base).box(5, 0.45, 5, { bevel: 0.05 });
        m.at(0, 0, 3.1, () => steps(m, style.base, 1.6, 3, 0.15, 0.22));
        m.at(0, 0.45, 0, () => {
          for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) m.at(x * 1.9, 0, z * 1.9, () => columnAt(m, style, 0.13, 2.9));
          for (const [x, z, w, d] of [[0, -1.9, 3.8, 0.1], [1.9, 0, 0.1, 3.8], [-1.9, 0, 0.1, 3.8]]) m.object().paint(style.frame).at(x, 0.62, z, () => void m.box(w, 0.1, d)).at(x, 0.3, z, () => void m.box(w, 0.05, d)).at(x, 2.5, z, () => void m.box(w, 0.28, d));
          m.object().paint(style.frame).at(0, 2.5, 1.9, () => void m.box(3.8, 0.28, 0.1));
          m.at(0, 2.9, 0, () => curvedRoof(m, 4, 4, 1.9, style, { overhang: 1, lift: 0.7 }));
          place(m, site, 'low-table', 0, 0, -0.4);
          place(m, site, 'tea-set', 0, 0.36, -0.4);
          for (const s of [-1, 1]) lantern(m, site, s * 1.9, 2.1, 2.3);
        });
        return;
      }
      m.object().paint(style.base).cyl(2.7, 2.6, 0.3, 32).at(0, 0.3, 0, () => void m.cyl(2.4, 2.3, 0.2, 32));
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.39; m.at(Math.sin(a) * 1.95, 0.5, Math.cos(a) * 1.95, () => columnAt(m, { ...style, column: style.column.mat === 'wood' ? style.column : { mat: 'marble', color: '#eee6d6' } }, 0.14, 2.8)); }
      m.object().paint(style.frame).at(0, 3.3, 0, () => void m.lathe([[2.2, 0], [2.3, 0.4], [1.7, 0.4], [1.7, 0]], 32));
      m.object().paint(style.roof).at(0, 3.7, 0, () => void m.dome(2.2, 1.5, 32));
      m.paint(style.trim).at(0, 5.1, 0, () => void m.lathe([[0.2, 0], [0.12, 0.24], [0.2, 0.36], [0.02, 0.9]], 10));
    },
  },
  tent: {
    w: 4.6, d: 4.6, h: 3.6,
    build(m, site) {
      const { culture, random, colors } = site;
      const dye = random.pick(colors.length ? colors : ['#b8382e']);
      if (culture === 'primitive' || culture === 'nordic') {
        m.object().paint({ mat: 'leather', color: '#b08a5e' }).grid(18, 6, (u, v) => { const a = 0.36 + u * (TAU - 0.72), r = 2 * (1 - v * 0.92); return [Math.sin(a) * r, v * 3.6, Math.cos(a) * r]; }, { double: true });
        m.paint('bark');
        for (let i = 0; i < 7; i++) { const a = i * 0.9; m.tube([[Math.sin(a) * 2, 0, Math.cos(a) * 2], [-Math.sin(a) * 0.36, 4.4, -Math.cos(a) * 0.36]], 0.035, { sides: 5, smooth: false }); }
        m.paint({ mat: 'cloth', color: dye }).at(0, 1.4, 0, () => void m.grid(18, 1, (u, v) => { const a = 0.4 + u * (TAU - 0.8), r = 1.29 - v * 0.17; return [Math.sin(a) * r * 1.01, v * 0.3, Math.cos(a) * r * 1.01]; }, { double: true }));
        lampAt(m, site, 0, 0.8, 0.6, '#ff9a4a', 2);
        return;
      }
      if (culture === 'modern' || culture === 'scifi') {
        m.object().paint({ mat: 'cloth', color: dye, glow: site.night * 0.45 }).dome(1.7, 1.5, 6);
        m.paint({ mat: 'plain', color: '#23262c' }).at(0, 0, 1.5, () => void m.slab([[-0.5, 0], [0.5, 0], [0.3, 0.9], [0, 1.05], [-0.3, 0.9]], 0.1), [-22, 0, 0]);
        lampAt(m, site, 0, 0.8, 0, '#ffd08a', 1.6);
        return;
      }
      if (culture === 'chinese') {
        m.object().paint({ mat: 'cloth', color: '#e8dfca' }).cyl(2.2, 2.2, 1.6, 26, false);
        m.paint({ mat: 'cloth', color: '#d8ccb0' }).at(0, 1.6, 0, () => void m.lathe([[2.4, 0], [1.3, 0.8], [0.3, 1.1], [0, 1.12]], 26));
        m.paint({ mat: 'cloth', color: dye }).at(0, 1.4, 0, () => void m.cyl(2.23, 2.23, 0.24, 26, false)).at(0, 0, 2.18, () => void m.box(1, 1.5, 0.1));
        return;
      }
      if (culture === 'arabic' || culture === 'egyptian') {
        for (const x of [-2, 0, 2]) for (const z of [-1.5, 1.5]) m.object().paint('wood').at(x, 0, z, () => void m.cyl(0.05, 0.05, x === 0 ? 2.8 : 2, 6));
        const top = (u: number, v: number): P3 => { const x = (u - 0.5) * 5.4, z = (v - 0.5) * 4.2; return [x, 1.75 + 1.05 * Math.exp(-(x * x) * 0.5) + 0.18 * Math.cos((x / 2) * Math.PI * 2) - 0.12 * Math.cos(z * 2), z]; };
        for (let i = 0; i < 8; i++) m.object().paint({ mat: 'cloth', color: i % 2 ? '#efe0be' : dye, sway: 0.06 }).grid(3, 10, (u, v) => top((i + u) / 8, 1 - v), { double: true });
        m.object().paint({ mat: 'carpet', color: dye }).at(0, 0, 0, () => void m.box(4.4, 0.04, 3.2));
        for (const s of [-1, 1]) place(m, site, 'cushion', s * 1.1, 0.04, -0.4);
        place(m, site, 'oil-lamp', 0.1, 0.04, -0.3, 0, 1.3);
        return;
      }
      // A round pavilion with stripes, as for tournaments.
      const n = 16;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU, b = ((i + 1) / n) * TAU, stripe: Paint = { mat: 'cloth', color: i % 2 ? '#efe6d0' : dye };
        const at = (t: number, r: number, y: number): P3 => { const q = mix(a, b, t); return [Math.sin(q) * r, y, Math.cos(q) * r]; };
        m.object().paint(stripe);
        if (i !== 0 && i !== n - 1) m.quad(at(0, 2, 0), at(1, 2, 0), at(1, 1.9, 2), at(0, 1.9, 2));
        m.grid(2, 5, (u, v) => at(u, 2.15 * (1 - v) ** 1.25 + 0.03, 1.95 + v * 1.9));
        m.paint(i % 2 ? { mat: 'cloth', color: dye } : { mat: 'cloth', color: '#efe6d0' }).face([at(0, 2.17, 1.96), at(0.5, 2.19, 1.6), at(1, 2.17, 1.96)]);
      }
      m.object().paint('gold').at(0, 3.8, 0, () => void m.ball(0.09)).paint({ mat: 'cloth', color: dye, sway: 1 }).at(0, 3.86, 0, () => void m.slab([[0, 0], [0.9, 0.2], [0, 0.42]], 0.012));
      lampAt(m, site, 0, 1.4, 1);
    },
  },
  hut: {
    w: 4.6, d: 4.6, h: 4.4,
    build(m, site) {
      const { style, random } = site;
      const r = random.range(1.7, 2.2), h = 1.9;
      m.object().paint(site.culture === 'primitive' ? style.wallAlt : style.wall).cyl(r, r * 0.97, h, 22, false);
      m.object().paint('bark');
      for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + 0.3; m.at(Math.sin(a) * r, 0, Math.cos(a) * r, () => void m.cyl(0.07, 0.06, h + 0.1, 6)); }
      m.at(0, 0, r * 0.97, () => doorAt(m, { ...style, window: 'arch' }, 0.9, 1.6, { step: false }));
      if (style.window !== 'none') m.at(0, 0.7, 0, () => void m.at(0, 0, r * 0.98, () => windowAt(m, { ...style, window: 'round' }, 0.6, 0.6)), 62);
      m.object().paint({ mat: 'thatch', color: style.roof.mat === 'thatch' ? style.roof.color : '#b8944f' }).at(0, h - 0.35, 0, () => void m.lathe([[r * 1.42, 0], [r * 1.4, 0.18], [r * 0.9, 1.1], [r * 0.4, 1.9], [0.1, 2.35], [0, 2.4]], 24));
      m.paint('bark').at(0, h + 1.9, 0, () => void m.cyl(0.07, 0.03, 0.5, 6));
      lampAt(m, site, 0, 1.2, r + 0.6, '#ffb45e', 1.3);
      place(m, site, random.pick(['jars', 'basket', 'log', 'cooking-pot']), r + 0.7, 0, r * 0.7, 20);
    },
  },
  stall: {
    w: 3.6, d: 2.6, h: 3,
    build(m, site) {
      const { random, colors, culture } = site;
      const dye = random.pick([...colors, '#b8382e', '#2f6a72', '#c9973a', '#4d7f4a']);
      for (const x of [-1.5, 1.5]) for (const z of [-0.9, 0.9]) m.object().paint('wood').at(x, 0, z, () => void m.box(0.1, z > 0 ? 2.2 : 2.7, 0.1));
      m.object().paint('plank').at(0, 0, 0.6, () => void m.box(3, 0.85, 0.7)).paint('darkwood').at(0, 0.85, 0.6, () => void m.box(3.2, 0.06, 0.9));
      const n = 8;
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * 3.6;
        m.object().paint({ mat: 'cloth', color: i % 2 ? '#efe6d0' : dye, sway: 0.05 }).at(x, 2.72, -1.1, () => void m.grid(1, 6, (u, v) => [(u - 0.5) * 0.45, -0.62 * v - 0.12 * Math.sin(v * 3.14), v * 2.5], { invert: true, double: true }));
        m.at(x, 2.1, 1.4, () => void m.grid(4, 1, (u, v) => [(u - 0.5) * 0.45, -v * (0.16 + 0.1 * Math.sin(u * Math.PI)), 0.0], { double: true, invert: true }));
      }
      const goods: [string, string][] = [['#c2402e', '#d8743a'], ['#d8902e', '#e8b83a'], ['#6f9a3c', '#8aac4c'], ['#7a3f6a', '#9a5a8a'], ['#e8dcc0', '#c9a86a']];
      for (let i = 0; i < 4; i++) {
        const x = -1.15 + i * 0.77, [a, b] = random.pick(goods);
        m.object().paint('wood').at(x, 0.91, 0.62, () => void m.box(0.66, 0.12, 0.6), [-10, 0, 0]);
        for (let k = 0; k < 15; k++) m.paint('plain', k % 3 ? a : b).at(x - 0.24 + (k % 5) * 0.12, 1.07 + Math.floor(k / 5) * 0.03, 0.8 - Math.floor(k / 5) * 0.17, () => void m.ball(0.075, 0.07, 0.075, { seg: 7 }));
      }
      if (EAST.has(culture)) for (const s of [-1, 1]) lantern(m, site, s * 1.5, 1.9, 1.3);
      else place(m, site, 'oil-lamp', 0, 1.9, 0.9);
      place(m, site, random.pick(['basket', 'sack', 'barrel', 'crate']), random.chance(0.5) ? 2 : -2, 0, 0.9, 15);
    },
  },
  lighthouse: {
    w: 6, d: 6, h: 17, big: true,
    build(m, site) {
      const { style } = site, h = 12;
      m.object().paint(style.base).cyl(3, 2.8, 1, 26);
      for (let i = 0; i < 6; i++) { const a = i / 6, b = (i + 1) / 6, r = (t: number): number => 2.1 - 0.85 * t; m.object().paint({ mat: 'plaster', color: i % 2 ? '#c23a2e' : '#f2ece0' }).at(0, 1 + a * h, 0, () => void m.cyl(r(a), r(b), (b - a) * h, 26, false)); }
      m.at(0, 1, 2.05, () => doorAt(m, { ...style, window: 'arch' }, 1, 2));
      for (const [y, turn] of [[4.2, 20], [7, -30], [9.6, 40]]) m.at(0, y, 0, () => void m.at(0, 0, 2.1 - (0.85 * y) / h, () => windowAt(m, { ...style, window: 'arch' }, 0.5, 0.9)), turn);
      m.at(0, h + 1, 0, () => {
        m.object().paint('iron', '#23262c').cyl(1.9, 1.9, 0.2, 26);
        for (let i = 0; i < 14; i++) m.at(0, 0.2, 0, () => void m.at(0, 0, 1.8, () => void m.box(0.05, 0.8, 0.05)), i * 25.7);
        m.at(0, 1, 0, () => void m.ring(1.8, 0.04));
        m.object().paint({ mat: 'glass', color: '#ffe6a0', glow: 0.4 + site.night * 2.4 }).at(0, 0.2, 0, () => void m.cyl(1, 1, 1.6, 16, false));
        m.object().paint({ mat: 'plain', color: '#c23a2e' }).at(0, 1.8, 0, () => void m.lathe([[1.3, 0], [0.9, 0.5], [0.12, 1.1], [0.1, 1.5], [0, 1.6]], 20));
        site.light(m.world(0, 1, 0), '#ffe6a0', 3 + site.night * 4);
      });
      m.at(3.6, 0, -1, () => { const [h2] = body(m, { ...style, wall: { mat: 'plaster', color: '#f2ece0' } }, 3.6, 3.4, site.random, { floors: 1, floorHeight: 2.4 }); m.at(0, h2, 0, () => void roofOver(m, style, 3.6, 3.4, site.random, { kind: 'gable' })); }, 14);
    },
  },
  windmill: {
    w: 6, d: 6, h: 12,
    build(m, site) {
      const { style } = site;
      m.object().paint(style.base).cyl(2.5, 2.4, 0.6, 12);
      m.object().paint({ mat: 'plaster', color: '#efe6d2' }).at(0, 0.6, 0, () => void m.cyl(2.3, 1.6, 6.4, 12));
      m.at(0, 0.6, 2.22, () => doorAt(m, style, 1, 2));
      for (const [y, turn] of [[3.2, 0], [4.6, 60], [3.6, -60]]) m.at(0, y, 0, () => void m.at(0, 0, 2.2 - y * 0.11, () => windowAt(m, { ...style, window: 'square' }, 0.6, 0.8)), turn);
      m.object().paint({ mat: 'shingle', color: style.roof.mat === 'grass' ? '#5a4a3a' : style.roof.color }).at(0, 7, 0, () => void m.lathe([[1.85, 0], [1.7, 0.5], [1, 1.5], [0, 2.1]], 12));
      m.object().paint('darkwood').at(0, 7.4, 1.2, () => void m.cyl(0.16, 0.12, 1.3, 9), [90, 0, 0]);
      for (let i = 0; i < 4; i++) m.at(0, 7.4, 2.4, () => {
        m.object().paint('wood').at(0, 0, 0, () => void m.box(0.14, 5, 0.1));
        for (let k = 0; k < 9; k++) m.at(0.42, 0.9 + k * 0.48, 0.02, () => void m.box(0.86, 0.04, 0.04));
        m.at(0.86, 0.9, 0.02, () => void m.box(0.05, 3.9, 0.04));
        m.object().paint({ mat: 'cloth', color: '#efe6d0' }).at(0.45, 0.94, -0.01, () => void m.box(0.78, 3.7, 0.02));
      }, [0, 0, i * 90 + 24]);
      place(m, site, 'sack', 2.9, 0, 1.6);
      place(m, site, 'cart', -3.6, 0, 1.4, 60);
    },
  },
  well: { w: 2, d: 2, h: 2.8, build: (m, site) => place(m, site, 'well-bucket', 0, 0, 0, 0, 1.25) },
  statue: { w: 4, d: 4, h: 7, build: (m, site) => colossus(m, site, 6.4) },
  monolith: {
    w: 8, d: 8, h: 8,
    build(m, site) {
      const { random, culture } = site;
      if (culture === 'primitive' || culture === 'nordic' || culture === 'rustic' || culture === 'medieval') {
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU, h = random.range(2.8, 3.8), next = ((i + 1) / 9) * TAU;
          m.object().paint('rock').at(Math.sin(a) * 3.8, -0.2, Math.cos(a) * 3.8, () => void m.box(1.1, h, 0.7, { bevel: 0.16, taper: 0.88 }), (a * 180) / Math.PI + random.range(-6, 6));
          if (i % 2 === 0 && i < 8) m.object().paint('rock').at((Math.sin(a) + Math.sin(next)) * 1.9, 3.1, (Math.cos(a) + Math.cos(next)) * 1.9, () => void m.box(3.4, 0.6, 0.9, { bevel: 0.14 }), (((a + next) / 2) * 180) / Math.PI);
        }
        m.object().paint('rock').box(1.8, 0.7, 1, { bevel: 0.16 }).paint({ mat: 'runes', glow: 0.4 + site.night }).at(0, 0.7, 0, () => void m.box(1.3, 0.02, 0.7));
        lampAt(m, site, 0, 1.4, 0, '#7fd6e6', 2.4);
        return;
      }
      m.object().paint({ mat: 'glass', color: '#14151c', gloss: 0.9 }).box(2.4, 7.4, 0.9, { bevel: 0.03 });
      m.paint({ mat: 'runes', color: site.colors[0] ?? '#7fd6e6', glow: 0.8 }).at(0, 0.6, 0.46, () => void m.box(1.5, 6, 0.02));
      m.object().paint('stone').box(4.6, 0.3, 3, { bevel: 0.05 });
      lampAt(m, site, 0, 2.4, 1.8, '#7fd6e6', 3);
    },
  },
  tomb: {
    w: 7, d: 7, h: 6,
    build(m, site) {
      const { style, culture, random } = site;
      if (culture === 'egyptian') return pyramid(m, site, 16, false);
      if (EAST.has(culture)) {
        m.object().paint('grass').ball(3, 2, 3, { lump: 0.1 });
        m.object().paint(style.base).cyl(3.1, 3.1, 0.6, 30).at(0, 0, 3.4, () => void m.box(1.3, 0.4, 0.9, { bevel: 0.04 })).at(0, 0.4, 3.4, () => void m.box(0.9, 2, 0.24, { bevel: 0.05 }));
        m.paint('plain', '#8a2f26').at(0, 0.7, 3.53, () => void m.box(0.5, 1.4, 0.02));
        for (const s of [-1, 1]) place(m, site, 'lion-statue', s * 2, 0, 4.2, 0, 0.9);
        place(m, site, 'incense-burner', 0, 0, 4.7);
        return;
      }
      m.object().paint(style.base).box(5, 0.4, 5.4, { bevel: 0.05 });
      m.at(0, 0.4, 0, () => {
        m.object().paint({ mat: 'marble', color: '#b8b4aa' }).at(0, 0, -0.4, () => void m.box(4, 3, 4));
        for (const x of [-1.6, -0.7, 0.7, 1.6]) m.at(x, 0, 2, () => columnAt(m, { ...style, column: { mat: 'marble', color: '#cfcabd' } }, 0.15, 3));
        m.at(0, 0, 1.6, () => doorAt(m, { ...style, door: { mat: 'iron' }, window: 'pointed' }, 1.1, 2.2));
        m.object().paint({ mat: 'marble', color: '#b0aca2' }).at(0, 3, 0.2, () => void m.box(4.6, 0.36, 5)).at(0, 3.36, 0.2, () => void m.roof(4.8, 1.3, 5.1));
        m.object().paint('iron').at(0, 4.6, 2.5, () => { m.box(0.09, 0.9, 0.09).at(0, 0.5, 0, () => void m.box(0.5, 0.09, 0.09)); });
      });
      for (let i = 0; i < 5; i++) place(m, site, random.pick(['gravestone', 'grave-cross']), (i - 2) * 2.4 + (i > 1 ? 1.4 : -1.4), 0, random.range(2, 4.6), random.range(-14, 14));
    },
  },
  ruin: {
    w: 10, d: 7, h: 5,
    build(m, site) {
      const { random, style, culture } = site;
      m.at(0, 0, -2, () => brokenWall(m, site, 8, 4.4, 0.6, true));
      m.at(-4.2, 0, 0.4, () => brokenWall(m, site, 5, 3.4), 82);
      m.at(4.3, 0, -0.4, () => brokenWall(m, site, 3.6, 2.8), -78);
      if (culture === 'classical' || culture === 'egyptian' || culture === 'arabic' || random.chance(0.5)) {
        for (let i = 0; i < 4; i++) m.at(-2.6 + i * 1.75, 0, 1.6, () => columnAt(m, { ...style, column: { mat: 'marble', color: '#b5afa2' } }, 0.28, random.range(0.9, 3.8)), random.range(-6, 6));
        m.object().paint({ mat: 'marble', color: '#b5afa2' }).at(1.4, 0.3, 3, () => void m.cyl(0.28, 0.27, 2.6, 18), [90, 62, 0]);
      }
      rubble(m, site, 4.6, 16);
      m.object();
      for (let i = 0; i < 9; i++) m.paint({ mat: 'leaf', color: '#57743c', sway: 0.05 }).at(random.range(-3.8, 3.8), random.range(1, 3.6), -1.74, () => void m.ball(random.range(0.3, 0.7), random.range(0.4, 1), 0.12, { lump: 0.5, seg: 9, seed: i }));
    },
  },
  skyscraper: {
    w: 14, d: 14, h: 46, big: true,
    build(m, site) {
      const { random, style } = site;
      let w = 11, d = 11, y = 0;
      const n = random.int(2, 4);
      for (let i = 0; i < n; i++) {
        const h = random.range(11, 18) * (1 - i * 0.12);
        m.object().paint({ mat: 'panel', color: random.pick(['#5f6d7a', '#75706a', '#4d5a66', '#8a8f94']) }).pattern_('windows').at(0, y, 0, () => void m.box(w, h, d));
        m.paint(style.trim).at(0, y + h, 0, () => void m.box(w + 0.3, 0.4, d + 0.3));
        y += h + 0.4;
        w *= random.range(0.66, 0.84);
        d *= random.range(0.66, 0.84);
      }
      m.object().paint('steel').at(0, y, 0, () => void m.cyl(0.24, 0.05, 9, 8));
      m.paint({ mat: 'neon', color: '#ff3a3a' }).at(0, y + 9, 0, () => void m.ball(0.22));
      m.at(0, 0, 5.5, () => { m.object().paint(style.trim).at(0, 3.4, 0.9, () => void m.box(6, 0.3, 2)); m.paint({ mat: 'glass', color: '#cfe8f4', glow: 0.5 + site.night }).at(0, 0, 0.02, () => void m.box(5, 3.2, 0.1)); });
      lampAt(m, site, 0, 2.6, 7.4, '#dff0ff', 3);
    },
  },
  factory: {
    w: 18, d: 12, h: 15, big: true,
    build(m, site) {
      const { style, random } = site;
      const [h] = body(m, style, 14, 9, random, { floors: 1, floorHeight: 5, doorWidth: 3 });
      for (let i = 0; i < 4; i++) {
        const x = -5.25 + i * 3.5;
        m.object().paint(style.roof).at(x, h, 0, () => void m.slab([[-1.75, 0], [1.75, 0], [1.75, 1.9]], 9.2));
        m.paint(style.glass).at(x + 1.77, h + 0.2, 0, () => void m.box(0.05, 1.5, 8.4));
      }
      for (const [x, k] of [[-8.6, 1], [8.8, 0.82]]) {
        m.object().paint({ mat: 'brick', color: '#7a4538' }).at(x, 0, -2, () => void m.lathe([[1.1, 0], [0.72, 12 * k], [0.95, 12.2 * k], [0.95, 13 * k], [0.6, 13 * k]], 18));
        m.paint('plain', '#d8d2c4').at(x, 10.6 * k, -2, () => void m.cyl(0.79, 0.77, 0.7, 18, false));
      }
      m.object().paint('panel', '#6f7a70').at(8.4, 0, 3, () => void m.cyl(1.6, 1.6, 4, 22)).at(8.4, 4, 3, () => void m.dome(1.6, 0.7, 22));
      m.object().paint('rust').tube([[8.4, 3, 1.4], [8.4, 5.4, 0.6], [7, 5.6, 0], [6.6, 5.4, 0]], 0.22).tube([[-8.4, 2, -1], [-8.2, 2.4, 1.4], [-7, 2.4, 1.6]], 0.26);
      place(m, site, 'toxic-barrels', -4.6, 0, 6, 20);
      place(m, site, 'crates', 4.4, 0, 6, -12);
      lampAt(m, site, 0, 4, 6, '#ffb45e', 2);
    },
  },
  ship: {
    w: 18, d: 6, h: 13, big: true,
    build(m, site) {
      if (site.culture !== 'modern' && site.culture !== 'industrial' && site.culture !== 'scifi') return sailingShip(m, site);
      const L = 20;
      m.at(0, -1, 0, () => {
        for (const s of [-1, 1]) m.object().paint({ mat: 'panel', color: '#8a2f2a' }).grid(22, 5, (u, v) => { const w = 2.8 * Math.max(0.02, 1 - Math.max(0, (0.2 - u) / 0.2) ** 2) * (0.7 + 0.3 * v); return [(u - 0.5) * L * (0.93 + 0.07 * v), v * (3.4 + (u < 0.2 ? (0.2 - u) * 6 : 0)), s * w]; }, { invert: s < 0, double: true });
        m.paint('concrete', '#6a7a70').grid(12, 1, (u, v) => [(u - 0.5) * L * 0.98, 3.3, (v - 0.5) * 5.4 * Math.max(0.05, 1 - Math.max(0, (0.2 - u) / 0.2) ** 2)], { invert: true, double: true });
        m.at(6.6, 3.3, 0, () => { m.object().paint({ mat: 'plain', color: '#efece2' }).box(4, 2.6, 4.4, { bevel: 0.06 }).at(0, 2.6, 0, () => void m.box(3, 2.2, 4.8, { bevel: 0.06 })); m.paint(site.style.glass).at(-1.52, 3.3, 0, () => void m.box(0.06, 0.8, 4)); m.object().paint({ mat: 'plain', color: '#c23a2e' }).at(1, 4.8, 0, () => void m.cyl(0.7, 0.66, 2.4, 18)); m.paint('plain', '#15131a').at(1, 6.7, 0, () => void m.cyl(0.68, 0.67, 0.5, 18)); });
        for (let i = 0; i < 9; i++) m.object().paint({ mat: 'rust', color: site.random.pick(['#a5432e', '#2f6a72', '#c9973a', '#4d5a66', '#7a8a5a']) }).at(-6 + (i % 4) * 2.7, 3.3 + Math.floor(i / 4) * 1.5, (i % 2 ? 1 : -1) * 1.2, () => void m.box(2.6, 1.45, 2.2));
      });
    },
  },
  dock: {
    w: 5, d: 14, h: 2,
    build(m, site) {
      const L = 14;
      m.object().paint('plank', '#8d7357').at(0, 0.24, 0, () => void m.box(2.6, 0.12, L));
      for (let i = 0; i < 6; i++) for (const s of [-1, 1]) m.object().paint('bark').at(s * 1.3, -2.4, (0.5 - i / 5) * (L - 0.6), () => void m.cyl(0.14, 0.12, 3.5, 8));
      m.object().paint('thatch', '#a8946a');
      for (let i = 0; i < 5; i++) m.tube([[1.3, 0.95, (0.5 - i / 5) * (L - 0.6)], [1.3, 0.72, (0.5 - (i + 0.5) / 5) * (L - 0.6)], [1.3, 0.95, (0.5 - (i + 1) / 5) * (L - 0.6)]], 0.035, { sides: 5 });
      place(m, site, 'crates', -0.7, 0.36, 3.4, 14, 0.8);
      place(m, site, 'fishing', 0.4, 0.36, -3, 90, 0.8);
      place(m, site, 'rowboat', -2.5, -0.5, -1.4, 82);
      place(m, site, 'oil-lamp', 1.3, 1.08, -L / 2 + 0.3, 0, 1.6);
      place(m, site, 'barrel', 0.8, 0.36, 5);
    },
  },
  spaceship: {
    w: 14, d: 14, h: 7, big: true,
    build(m, site) {
      const { colors } = site, hull: Paint = { mat: 'panel', color: '#cfd5d9' }, dark: Paint = { mat: 'panel', color: '#3a424c' }, mark: Paint = { mat: 'plain', color: colors[0] ?? '#d8432e' };
      m.at(0, 2.2, 0, () => {
        m.object().paint(hull).at(0, 0, -5, () => void m.lathe([[0.9, 0], [1.6, 1], [1.8, 4], [1.5, 7.5], [0.8, 10.4], [0.1, 11.8], [0, 11.9]], 24), [90, 0, 0]);
        m.object().paint({ mat: 'glass', color: '#1c2a38' }).at(0, 1, 3.1, () => void m.ball(0.9, 0.62, 1.9));
        for (const s of [-1, 1]) {
          m.object().paint(hull).at(s * 0.9, -0.2, -1.2, () => void m.slab([[0, -3], [0, 3.2], [s * 5.2, -1.6], [s * 5.2, -3.4]], 0.24), [90, 0, 0]);
          m.object().paint(mark).at(s * 4.4, -0.36, -1.2, () => void m.slab([[0, -3.3], [0, -0.9], [s * 0.9, -1.7], [s * 0.9, -3.42]], 0.3), [90, 0, 0]);
          m.object().paint(dark).at(s * 1.9, 0, -5.4, () => void m.cyl(0.72, 0.62, 3.4, 18), [90, 0, 0]).paint({ mat: 'neon', color: '#6fd8ff', glow: 2.6 }).at(s * 1.9, 0, -5.44, () => void m.cyl(0.5, 0.5, 0.1, 18), [90, 0, 0]);
          m.object().paint(hull).at(s * 0.9, 1.2, -4.4, () => void m.slab([[0, 0], [2.2, 0], [0.4, 2.4], [-0.4, 2.4]], 0.16), [0, -90, s * 14]);
          m.object().paint('steel').tube([[s * 1.4, -0.9, 1], [s * 2.2, -2, 1.2], [s * 2.3, -2.2, 1.2]], 0.12, { smooth: false }).at(s * 2.3, -2.2, 1.2, () => void m.box(0.8, 0.14, 0.9));
        }
        m.object().paint('steel').at(0, -2.2, -3.4, () => { m.cyl(0.12, 0.12, 1, 8).at(0, 0, 0, () => void m.box(0.8, 0.14, 0.9)); });
        site.light(m.world(0, 0, -6.4), '#6fd8ff', 3);
        m.object().paint(dark).at(0, -2.2, 2, () => void m.box(1.4, 0.1, 3), [26, 0, 0]);
        site.light(m.world(0, -0.6, 2.4), '#dff4ff', 2);
      });
    },
  },
  portal: {
    w: 5, d: 3, h: 6,
    build(m, site) {
      const dye = site.colors[0] ?? '#8a6bff';
      m.object().paint(site.style.base).box(5, 0.36, 3, { bevel: 0.05 }).at(0, 0.36, 0, () => void m.box(4, 0.3, 2.2, { bevel: 0.05 }));
      for (let i = 0; i < 13; i++) { const a = (i / 12) * Math.PI * 1.24 - 0.38; m.object().paint('rock').at(Math.cos(a) * 2.1, 2.9 + Math.sin(a) * 2.1, 0, () => void m.at(0, -0.4, 0, () => void m.box(0.8, 0.82, 0.9, { bevel: 0.08, taper: 0.9 })), [0, 0, (a * 180) / Math.PI - 90]); }
      m.object().paint({ mat: 'runes', color: dye, glow: 1 }).at(0, 2.9, 0.47, () => void m.ring(2.1, 0.09, { seg: 40 }), [90, 0, 0]);
      m.object().paint({ mat: 'crystal', color: dye, glow: 1.3 }).at(0, 2.9, 0, () => void m.cyl(1.72, 1.72, 0.05, 40), [90, 0, 0]);
      site.light(m.world(0, 2.6, 1.2), dye, 4);
    },
  },
  stairway: {
    w: 7, d: 16, h: 9, perch: [0, 3.06, -3.8],
    build(m, site) {
      const { style } = site;
      m.at(0, 0, 4, () => steps(m, style.base, 4.6, 40, 0.18, 0.4));
      for (const s of [-1, 1]) {
        m.object().paint(shade(style.base, 0.9)).at(s * 2.6, 0, 4, () => void m.slab([[0, 0], [16, 0], [16, 7.7], [0, 0.5]], 0.5), 90);
        for (let i = 0; i < 4; i++) place(m, site, EAST.has(site.culture) ? 'stone-lantern' : 'brazier', s * 3.4, 0.9 + i * 1.7 - 0.6, 2.4 - i * 3.8);
      }
      m.at(0, 7.2, -13, () => STRUCTURE_KINDS.gate.build(m, site), 0, 0.9);
    },
  },
  treehouse: {
    w: 7, d: 7, h: 13,
    build(m, site) {
      const { style, random } = site;
      m.object().paint('bark').grid(16, 12, (u, v) => { const a = u * TAU, r = (0.9 - 0.36 * v) * (1 + Math.exp(-v * 9) * 0.9 + 0.1 * Math.sin(a * 5 + v * 4)); return [Math.sin(a) * r + Math.sin(v * 3) * 0.3, v * 9 - 0.2, Math.cos(a) * r]; }, { closed: true });
      for (let i = 0; i < 6; i++) { const a = i * 1.05; m.tube([[Math.sin(a) * 0.4, 6 + (i % 3) * 0.8, Math.cos(a) * 0.4], [Math.sin(a) * 1.9, 7.8 + (i % 3), Math.cos(a) * 1.9], [Math.sin(a) * 3, 9.4 + (i % 2), Math.cos(a) * 3]], t => 0.26 - 0.17 * t); }
      m.object();
      for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.7 + (i % 4) * 0.85; m.paint({ mat: 'leaf', color: random.pick(['#4f7f3a', '#6c9a48', '#3f6b34']), sway: 0.12 }).at(Math.sin(a) * r, 9.6 + (i % 3) * 0.9 - r * 0.2, Math.cos(a) * r, () => void m.ball(1.5, 1.1, 1.5, { lump: 0.5, seg: 12, seed: i })); }
      m.object().paint('plank').at(0, 4, 0.4, () => void m.cyl(2.7, 2.7, 0.16, 12));
      for (let i = 0; i < 12; i++) m.at(0, 4.1, 0.4, () => void m.at(0, 0, 2.55, () => void m.box(0.08, 0.8, 0.08)), i * 30);
      m.at(0, 4.8, 0.4, () => void m.ring(2.55, 0.05, { seg: 24 }));
      m.at(0.5, 4.16, 1.2, () => { const [h] = body(m, { ...style, wall: { mat: 'plank', color: '#8a6240' }, posts: true }, 2.2, 1.9, random, { floors: 1, floorHeight: 1.9, doorWidth: 0.8 }); m.at(0, h, 0, () => void roofOver(m, { ...style, roof: { mat: 'shingle', color: '#a04e36' } }, 2.2, 1.9, random, { kind: 'gable' })); }, 18);
      m.object().paint('wood').at(-1.4, 0, 2.7, () => { for (const s of [-1, 1]) m.at(s * 0.25, 0, 0, () => void m.box(0.06, 4.6, 0.06)); for (let i = 1; i < 12; i++) m.at(0, i * 0.38, 0, () => void m.box(0.5, 0.05, 0.05)); }, [-5, -14, 0]);
      lantern(m, { ...site, culture: 'japanese' }, 1.9, 5.9, 2.2);
      place(m, site, 'swing', 3.4, 0, 1.2, 30, 0.9);
    },
  },
};
