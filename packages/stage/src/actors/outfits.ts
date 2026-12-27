/** Twenty-eight wardrobes, each one cut from the same few garments. */
import type { CharacterDesign, OutfitId } from '@nv/core';
import { rng, type Rng } from '@nv/core';
import { clamp, mix, noise2, smoothstep } from '../gfx/noise.ts';
import type { P3 } from '../gfx/mesher.ts';
import { B } from './rig.ts';
import { DEG, Tailor, blend, lightness, shade, type Surface } from './tailor.ts';

/** What the clothes leave in sight. Lengths along the arm in metres, heights in metres. */
export interface Bare {
  /** Skin of the arm starts here; undefined = nothing to show. */
  arm?: number;
  /** Skin of the leg, from here down. */
  leg?: number;
  feet?: boolean;
  chest?: boolean;
  /** Colour of the glove, when the outfit has gloves. */
  glove?: string;
  /** The neck is covered. */
  neck?: boolean;
}

interface Kit {
  t: Tailor;
  d: CharacterDesign;
  r: Rng;
  /** Main, secondary, accent. */
  a: string;
  b: string;
  c: string;
  fem: boolean;
  hh: number;
}

const SIDES = [1, -1];
const WHITE = '#efe9dc', LEATHER = '#5a3a26', DARK = '#26242a';

/* ---- pieces ---- */

const piece = (k: Kit, color: string, mat: 'cloth' | 'leather' | 'plain' | 'fur' | 'steel' | 'gold' | 'scales' | 'silver' | 'iron' = 'cloth'): Tailor => {
  k.t.m.object().paint(mat, color);
  return k.t;
};

/** Neck opening: round, or a V down to `deep` heads below the shoulders. */
const neckline = (k: Kit, deep = 0.1, wide = 60) => (a: number): number => {
  const { b } = k.t, x = Math.abs(((a / DEG + 540) % 360) - 180);
  return b.shoulderY + b.hh * (0.205 - (deep + 0.055) * smoothstep(wide, 0, x));
};

/** Two bands that cross over the chest, left over right. */
function crossCollar(k: Kit, color: string, o: { width?: number; low?: number; off?: number; over?: Surface; inner?: string } = {}): void {
  const { t, hh } = k, { b } = t, { width = 0.17, low = b.waistY + hh * 0.08, off = 0.02 } = o, y = b.shoulderY;
  const band = (s: number, o1: number, up: number, tint: string, w: number): void => {
    piece(k, tint).ribbon([[180, y + hh * (0.24 + up)], [s * 125, y + hh * (0.235 + up)], [s * 84, y + hh * (0.2 + up)], [s * 46, y + hh * (0.05 + up)], [s * 22, y - hh * (0.24 - up)], [s * 2, mix(y, low, 0.55) + hh * up], [-s * 34, mix(y, low, 0.92)], [-s * 46, low - hh * 0.05]], hh * w, { off: o1, seg: 26 });
  };
  if (o.inner) { band(-1, off * 0.55, 0.05, o.inner, width * 0.8); band(1, off * 0.75, 0.05, o.inner, width * 0.8); }
  band(-1, off * 0.8, 0, color, width);
  band(1, off * 1.25, 0, color, width);
}

function belt(k: Kit, color: string, o: { y?: number; high?: number; off?: number; mat?: 'cloth' | 'leather'; buckle?: string; bulge?: number } = {}): void {
  const { t, hh } = k, { y = t.b.waistY, high = 0.13, off = 0.026, mat = 'leather', bulge = 0.005 } = o;
  piece(k, color, mat).shell({ from: y - (high * hh) / 2, to: y + (high * hh) / 2, off, nv: 4, bulge, double: true });
  if (o.buckle) {
    t.m.object().paint('gold', o.buckle);
    t.pin(0, y, off + 0.008, () => void t.m.at(0, -high * hh * 0.52, 0, () => void t.m.box(hh * 0.15, high * hh * 1.04, 0.014, { bevel: 0.004 })));
  }
}

/** Ends of a sash hanging in front. */
function tails(k: Kit, color: string, over: Surface, o: { at?: number; length?: number; width?: number; n?: number; y?: number } = {}): void {
  const { t, hh } = k, { at = 12, length = 1.7, width = 0.13, n = 2, y = t.b.waistY } = o;
  piece(k, color);
  t.pin(at * 0.6, y, 0.034, () => void t.m.ball(hh * 0.075, hh * 0.065, hh * 0.04, { seg: 10 }), over);
  for (let i = 0; i < n; i++) piece(k, i % 2 ? shade(color, -0.12) : color).ribbon([[at * 0.6, y - hh * 0.03], [at * (0.7 + i * 0.5) - i * 14, y - hh * length * 0.5], [at * (0.8 + i * 0.6) - i * 20, y - hh * length * (1 - i * 0.14)]], u => hh * width * (0.6 + 0.5 * u), { over, off: 0.032 + i * 0.006 });
}

function buttons(k: Kit, color: string, a: number, from: number, to: number, n: number, off: number, size = 0.024, over?: Surface): void {
  const { t, hh } = k;
  t.m.object().paint({ mat: 'gold', color });
  for (let i = 0; i < n; i++) t.pin(a, mix(from, to, n === 1 ? 0 : i / (n - 1)), off, () => void t.m.ball(hh * size, hh * size, hh * size * 0.6, { seg: 7 }), over);
}

/** A leg as a surface, for stripes. */
const legSurface = (t: Tailor, s: number): Surface => ({
  on: (a, y, off = 0) => { const w = t.legR(y) + off; return [s * t.b.hipX + Math.sin(a) * w, y, Math.cos(a) * w]; },
  weights: (_a, y) => t.legWeights(s, y),
});

function trousers(k: Kit, color: string, o: { wide?: number; to?: number; mat?: 'cloth' | 'leather' | 'plain'; wrinkle?: number; stripe?: string } = {}): void {
  const { t, hh } = k, { b } = t, { wide = 0.018, to = b.ankleY * 0.95, mat = 'cloth', wrinkle = 0.003 } = o;
  piece(k, color, mat).shell({ from: b.hipY - b.H * 0.055, to: b.waistY + hh * 0.04, off: 0.012, nv: 6 });
  for (const s of SIDES) {
    piece(k, color, mat).leg(s, { to, r: y => t.legR(y) + wide * smoothstep(b.hipY, b.kneeY, y) + 0.008 + (y < b.kneeY ? wide * 0.7 * smoothstep(b.kneeY, b.ankleY, y) : 0), wrinkle, double: true });
    if (o.stripe) piece(k, o.stripe).ribbon([[s * 90, b.hipY - hh * 0.1], [s * 90, b.kneeY], [s * 90, to + 0.01]], hh * 0.07, { over: legSurface(t, s), off: wide + 0.02, seg: 14 });
  }
}

/** Boots to a height, or shoes when `high` is 0. */
function boots(k: Kit, color: string, o: { high?: number; sole?: string; cuff?: string; heel?: number; toe?: number; wide?: number; mat?: 'leather' | 'cloth' | 'plain' | 'steel'; straps?: string } = {}): void {
  const { t, hh } = k, { b } = t, { high = 0, sole = DARK, heel = 0, toe = 0, wide = 0.016, mat = 'leather' } = o, top = mix(b.ankleY * 1.5, b.kneeY, high);
  for (const s of SIDES) {
    piece(k, color, mat).foot(s, { off: 0.01, lift: 0.014, toe });
    piece(k, sole, 'plain').sole(s, 0.016, 0.014, heel);
    if (high > 0) {
      piece(k, color, mat).leg(s, { from: top, to: b.ankleY * 0.55, r: y => t.legR(y) + wide + 0.004 + (y < b.ankleY * 1.5 ? 0.006 : 0), nv: 9, double: true, wrinkle: 0.0025 });
      if (o.cuff) piece(k, o.cuff, mat).leg(s, { from: top + hh * 0.03, to: top - hh * 0.17, r: y => t.legR(y) + wide + 0.016 + 0.05 * hh * smoothstep(top - hh * 0.17, top, y), nv: 4, double: true });
      if (o.straps) for (const y of [0.35, 0.62, 0.85]) piece(k, o.straps, mat).leg(s, { from: mix(b.ankleY * 1.4, top, y) + hh * 0.035, to: mix(b.ankleY * 1.4, top, y) - hh * 0.035, r: q => t.legR(q) + wide + 0.012, nv: 2, double: true });
    }
  }
}

function sandals(k: Kit, color: string, o: { sock?: string; high?: number } = {}): void {
  const { t } = k, { b } = t;
  for (const s of SIDES) {
    if (o.sock) { piece(k, o.sock).foot(s, { off: 0.004, lift: 0.02 }); piece(k, o.sock).leg(s, { from: b.ankleY * 3, to: b.ankleY * 0.6, off: 0.006, nv: 6 }); }
    piece(k, color, 'plain').sole(s, 0.02 + (o.high ?? 0), 0.008);
    t.m.object().paint('leather', shade(color, -0.25)).bind(s > 0 ? B.FOOT_L : B.FOOT_R);
    for (const e of [-1, 1]) t.m.tube([[s * b.hipX, 0.02 + b.ankleY * 0.55, b.foot * 0.52], [s * b.hipX + e * b.foot * 0.12, 0.02 + b.ankleY * 0.62, b.foot * 0.34], [s * b.hipX + e * b.foot * 0.19, 0.022, b.foot * 0.12]], 0.009, { sides: 5, seg: 6 });
  }
}

/** Sleeve down to `to` (1 = wrist, 0.5 = elbow). */
function sleeves(k: Kit, color: string, o: { to?: number; top?: number; end?: number; puff?: number; cuff?: string; cuffHigh?: number; mat?: 'cloth' | 'leather' | 'plain'; wrinkle?: number; torn?: number } = {}): void {
  const { t, hh } = k, { b } = t, total = b.upper + b.fore, { to = 0.99, top = 0.016, end = 0.018, puff = 0, mat = 'cloth', wrinkle = 0.0025 } = o, l = total * to;
  for (const s of SIDES) {
    piece(k, color, mat).arm(s, { to: l, r: d => t.armR(d) + mix(top, end, clamp(d / l, 0, 1)) + puff * hh * Math.sin(clamp((d / l) * 1.15 + 0.05, 0, 1) * Math.PI), wrinkle, torn: o.torn, double: true });
    if (o.cuff) piece(k, o.cuff, mat).cuff(s, l - hh * (o.cuffHigh ?? 0.16), l + 0.006, t.armR(l) + end + 0.012, t.armR(l) + end + 0.014);
  }
}

/** Sleeve of a robe: a wide mouth that hangs. */
function wideSleeves(k: Kit, color: string, o: { drop?: number; mouth?: number; band?: string; to?: number; lining?: string } = {}): void {
  const { t, hh } = k, { b } = t, l = (b.upper + b.fore) * (o.to ?? 1.02), { drop = 1.05, mouth = 0.2 } = o;
  const r = (d: number): number => t.armR(d) + 0.018 + mouth * hh * smoothstep(b.upper * 0.5, l, d);
  for (const s of SIDES) {
    piece(k, color).arm(s, { to: l, r, drop: drop * hh, nu: 20 });
    if (o.band) piece(k, o.band).arm(s, { from: l - hh * 0.17, to: l + 0.008, r: d => r(d) + 0.007, drop: drop * hh, dropFrom: b.upper * 0.75, nu: 20 });
    piece(k, o.lining ?? WHITE).arm(s, { from: b.upper * 1.05, to: l * 0.985, r: d => Math.min(t.armR(d) + 0.03 + hh * 0.03 * smoothstep(b.upper, l, d), r(d) - 0.007) });
  }
}

/** Collar pieces. */
function shirtCollar(k: Kit, color: string, o: { size?: number; open?: number; off?: number } = {}): void {
  const { t, hh } = k, { b } = t, { size = 0.12, open = 9, off = 0.012 } = o, y = b.shoulderY + hh * 0.19;
  for (const s of SIDES) piece(k, color).ribbon([[180, y + hh * 0.03], [s * 120, y + hh * 0.02], [s * 62, y - hh * 0.01], [s * open, y - hh * 0.1]], u => hh * size * (0.8 + 0.7 * u ** 3), { off, seg: 12 });
}
function highCollar(k: Kit, color: string, o: { high?: number; gap?: number; off?: number; flare?: number } = {}): void {
  const { t, hh } = k, { b } = t, { high = 0.26, gap = 0, off = 0.016, flare = 0.02 } = o, y0 = b.shoulderY + hh * 0.14;
  piece(k, color);
  t.m.grid(24, 4, (u, v) => {
    const a = gap ? (gap + u * (360 - gap * 2)) * DEG : (u * 2 - 1) * Math.PI, w = b.neckR * 1.16 + off + (1 - v) ** 2 * hh * 0.13 + v * v * flare;
    return [Math.sin(a) * w, y0 + v * high * hh * (1 - (gap ? 0 : 0.18 * Math.max(0, Math.cos(a)))), Math.cos(a) * w * 1.04];
  }, { closed: !gap, double: true, before: (_p, _u, v) => void t.m.bind(B.CHEST, B.NECK, v * 0.6) });
}
function lapels(k: Kit, color: string, o: { low?: number; wide?: number; off?: number; over?: Surface; notch?: boolean } = {}): void {
  const { t, hh } = k, { b } = t, { low = b.waistY + hh * 0.05, wide = 0.2, off = 0.03 } = o, y = b.shoulderY;
  for (const s of SIDES) piece(k, color).ribbon([[180, y + hh * 0.2], [s * 118, y + hh * 0.17], [s * 58, y + hh * 0.06], [s * 34, mix(y, low, 0.35)], [s * 15, mix(y, low, 0.75)], [s * 5, low]], u => hh * wide * (u < 0.42 ? 0.62 : u < 0.5 ? (o.notch === false ? 0.8 : 0.62) : mix(1.1, 0.12, ((u - 0.5) / 0.5) ** 1.3)), { off, over: o.over, seg: 20 });
}
function tie(k: Kit, color: string, off = 0.02): void {
  const { t, hh } = k, { b } = t, y = b.shoulderY + hh * 0.05;
  piece(k, color).ribbon([[0, y], [0, y - hh * 0.35], [0, b.waistY + hh * 0.12]], u => hh * (u < 0.06 ? 0.1 : mix(0.075, 0.15, u) * (u > 0.9 ? mix(1, 0.1, (u - 0.9) / 0.1) : 1)), { off, seg: 14 });
}
function bow(k: Kit, color: string, a: number, y: number, size: number, off = 0.03, over?: Surface): void {
  const { t, hh } = k, m = t.m;
  piece(k, color);
  t.pin(a, y, off, () => {
    for (const s of SIDES) { m.at(s * hh * size * 0.5, 0, 0, () => void m.ball(hh * size * 0.5, hh * size * 0.32, hh * 0.05, { seg: 10 }), [0, 0, s * 14]); m.at(s * hh * size * 0.22, -hh * size * 0.95, 0.004, () => void m.box(hh * size * 0.26, hh * size * 0.9, 0.01, { taper: 0.7 }), [0, 0, s * 15]); }
    m.ball(hh * size * 0.17, hh * size * 0.19, hh * 0.06, { seg: 8 });
  }, over);
}
/** Short cape over the shoulders. */
function mantle(k: Kit, color: string, o: { low?: number; flare?: number; mat?: 'cloth' | 'leather' | 'fur'; gap?: number; trim?: string; torn?: number } = {}): void {
  const { t, hh } = k, { b } = t, { low = 0.75, flare = 0.16, mat = 'cloth', gap = 0, torn = 0 } = o, X = b.shoulderX, y = b.shoulderY;
  const deep = [b.girth(y - hh * 0.3)[1], b.girth(y - hh * 0.3)[2]];
  // Neck, slope, top of the shoulder, side of the arm, hem: [share of the way, half width, height, depth].
  const rows = [[0, b.neckR * 1.22, 0.215, b.neckR * 1.3], [0.22, X * 0.62, 0.225, 0.7], [0.42, X * 1.03, 0.2, 1.02], [0.6, X + b.armR * 1.48, -0.06, 1.12], [1, X + b.armR * 1.5 + flare * hh * 0.9, -low, 1.14]];
  const at = (u: number, v: number, off = 0): P3 => {
    const a = gap ? (gap + u * (360 - gap * 2)) * DEG : (u * 2 - 1) * Math.PI, w = 1 - v, s = Math.sin(a), c = Math.cos(a), i = w >= 0.6 ? 3 : w >= 0.42 ? 2 : w >= 0.22 ? 1 : 0, p = rows[i], q = rows[i + 1], f = (w - p[0]) / (q[0] - p[0]), d = deep[c > 0 ? 0 : 1];
    const z = (r: number[]): number => (r === rows[0] ? r[3] : d * r[3] + 0.02), e = smoothstep(0, 1, f) * 0.4 + f * 0.6;
    return [s * (mix(p[1], q[1], e) + off), y + hh * mix(p[2], q[2], e) + off * 0.6 + (torn && v < 0.3 ? torn * Math.abs(noise2(a * 5, 3)) * (1 - v / 0.3) : 0), c * (mix(z(p), z(q), e) + flare * hh * w * w * 0.7 + off)];
  };
  piece(k, color, mat);
  const sew = (p: P3): void => { const side = smoothstep(b.shoulderX * 0.7, b.shoulderX * 1.25, Math.abs(p[0])) * 0.55; t.m.bindMany([[B.CHEST, 1 - side], [p[0] > 0 ? B.UARM_L : B.UARM_R, side]]); };
  t.m.grid(36, 13, (u, v) => at(u, v), { closed: !gap, double: true, before: sew });
  if (o.trim) { piece(k, o.trim, mat); t.m.grid(36, 2, (u, v) => at(u, v * 0.13, 0.007), { closed: !gap, double: true, before: sew }); }
}
/** Rounded plates on the shoulders. */
export function pauldrons(k: Pick<Kit, 't' | 'hh'>, color: string, o: { mat?: 'steel' | 'leather' | 'gold' | 'iron' | 'plain'; size?: number; layers?: number; trim?: string; spike?: boolean; square?: boolean } = {}): void {
  const { t, hh } = k, { b } = t, { mat = 'steel', size = 1, layers = 3, trim } = o, m = t.m, w = (b.armR + hh * 0.07) * size;
  for (const s of SIDES) for (let i = 0; i < layers; i++) {
    m.object().paint(mat, i % 2 ? shade(color, -0.08) : color).bind(B.CHEST, s > 0 ? B.UARM_L : B.UARM_R, 0.72);
    const y = b.shoulderY + hh * 0.05 - i * hh * 0.13 * size, x = s * (b.shoulderX + hh * 0.012 * i);
    if (o.square) {
      m.at(x + s * w * 0.72, y - hh * 0.06, 0, () => { void m.box(hh * 0.035, hh * 0.15, w * 2.1, { bevel: 0.006 }); if (trim) { m.object().paint('cloth', trim); m.at(s * hh * 0.02, hh * 0.015, 0, () => void m.box(hh * 0.012, hh * 0.022, w * 1.96)); } }, [0, 0, s * (14 + i * 3)]);
      if (i === 0) m.object().paint(mat, color).at(x, y + hh * 0.02, 0, () => void m.ball(w * 0.95, hh * 0.13, w, { seg: 14, from: 0.5 }));
      continue;
    }
    m.at(x, y - hh * 0.03, 0, () => void m.ball(w * (1 - i * 0.05), hh * (0.17 - i * 0.02) * size, w * (1.02 - i * 0.04), { seg: 16, from: 0.46 }), [0, 0, -s * (16 + i * 9)]);
    if (trim && i === 0) { m.object().paint('gold', trim); m.at(x, y - hh * 0.03, 0, () => void m.ring(w * 1.0, hh * 0.018, { seg: 20, sides: 6 }), [0, 0, -s * 16]); }
    if (o.spike && i === 0) m.object().paint(mat, shade(color, 0.2)).at(x + s * w * 0.5, y + hh * 0.08, 0, () => void m.cyl(hh * 0.05, 0.001, hh * 0.24, 8), [0, 0, -s * 34]);
  }
}
/** Lines along the hem of a skirt or coat. */
const hemBand = (k: Kit, over: Surface, color: string, y0: number, y1: number, o: { gap?: number; off?: number } = {}): void => {
  const { t } = k, gap = o.gap ?? 0;
  piece(k, color);
  t.m.grid(40, 2, (u, v) => over.on(gap ? (gap + u * (360 - gap * 2)) * DEG : (u * 2 - 1) * Math.PI, mix(y0, y1, v), o.off ?? 0.008), { closed: !gap, double: true, before: (_p, u, v) => void t.m.bindMany(over.weights(gap ? (gap + u * (360 - gap * 2)) * DEG : (u * 2 - 1) * Math.PI, mix(y0, y1, v))) });
};
const frontEdge = (k: Kit, over: Surface, color: string, gap: number, top: number, hem: number, width = 0.11, off = 0.01): void => {
  for (const s of SIDES) piece(k, color).ribbon([[s * gap, top], [s * gap, (top + hem) / 2], [s * gap, hem + 0.005]], k.hh * width, { over, off, seg: 12 });
};

/* ---- outfits ---- */

type Cut = (k: Kit) => Bare;

const CUTS: Record<OutfitId, Cut> = {
  robe(k) {
    const { t, a, b, c, hh, r } = k, y = t.b, inner = lightness(b) > 0.7 ? shade(b, -0.1) : WHITE, open = r.chance(0.55);
    boots(k, shade(c, -0.55), { toe: 0.012 });
    const under = piece(k, open ? b : shade(a, -0.06)).skirt({ hem: 0.03, flare: hh * 0.62, folds: 11, depth: 0.012 });
    piece(k, open ? b : a).shell({ from: y.waistY - hh * 0.1, to: neckline(k, 0.55, 48), off: 0.012 });
    crossCollar(k, open ? shade(b, -0.28) : b, { inner, off: 0.022 });
    if (open) {
      const gap = (q: number): number => mix(26, 17, smoothstep(y.shoulderY, y.waistY, q));
      piece(k, a).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.1), off: 0.03, gap });
      const coat = piece(k, a).skirt({ top: y.waistY, hem: 0.045, flare: hh * 0.78, off: 0.03, folds: 9, depth: 0.014, gap: q => mix(17, 30, smoothstep(y.waistY, 0, q)), back: 1.25 });
      frontEdge(k, { on: (p, q, o) => (q > y.waistY ? t.on(p, q, 0.03 + (o ?? 0)) : coat.on(p, q, o)), weights: coat.weights }, c, 20, y.shoulderY - hh * 0.05, 0.05, 0.1);
      hemBand(k, coat, c, 0.045, 0.045 + hh * 0.2, { gap: 30 });
    } else hemBand(k, under, b, 0.03, 0.03 + hh * 0.22);
    wideSleeves(k, a, { drop: mix(1, 1.35, r()), band: open ? c : b, lining: inner });
    belt(k, c, { high: 0.3, off: 0.034, mat: 'cloth', bulge: 0.012 });
    belt(k, shade(c, 0.3), { high: 0.07, off: 0.044, mat: 'cloth' });
    tails(k, c, under, { at: 8, length: 2.2, width: 0.12 });
    k.t.m.object().paint({ mat: 'plain', color: '#7fc4a4', gloss: 0.7 });
    t.pin(-24, y.waistY - hh * 0.5, 0.05, () => { t.m.ring(hh * 0.055, hh * 0.02, { seg: 14, sides: 6 }); }, under);
    piece(k, c).ribbon([[-24, y.waistY - hh * 0.1], [-24, y.waistY - hh * 0.45]], hh * 0.025, { over: under, off: 0.045, seg: 4 }).ribbon([[-24, y.waistY - hh * 0.55], [-24, y.waistY - hh * 0.95]], hh * 0.06, { over: under, off: 0.045, seg: 4 });
    return {};
  },
  'battle-robe'(k) {
    const { t, a, b, c, hh } = k, y = t.b;
    trousers(k, shade(b, -0.3), { wide: 0.022, to: y.kneeY * 0.7 });
    boots(k, shade(c, -0.62, -0.3), { high: 0.86, straps: shade(b, -0.1), toe: 0.01 });
    piece(k, a).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.5, 46), off: 0.014 });
    crossCollar(k, b, { inner: WHITE });
    const skirt = t.skirt({ hem: y.kneeY * 0.82, flare: hh * 0.42, draw: false, off: 0.016 });
    for (const [f, e] of [[-62, 62], [72, 288]]) piece(k, a).skirt({ hem: y.kneeY * 0.82, flare: hh * 0.42, from: f, to: e, folds: 6, depth: 0.008, off: 0.016 });
    for (const [f, e] of [[-62, 62], [72, 288]]) { piece(k, b); t.m.grid(20, 2, (u, v) => skirt.on(mix(f, e, u) * DEG, mix(y.kneeY * 0.82, y.kneeY * 0.82 + hh * 0.13, v), 0.009), { double: true, before: (_p, u, v) => void t.m.bindMany(skirt.weights(mix(f, e, u) * DEG, mix(y.kneeY * 0.82, y.kneeY, v))) }); }
    sleeves(k, a, { end: 0.02, top: 0.02 });
    for (const s of SIDES) { piece(k, shade(LEATHER, -0.2), 'leather').cuff(s, y.upper + y.fore * 0.32, y.upper + y.fore * 1.0, t.armR(y.upper * 1.1) + 0.014, y.wristR + 0.016); for (const d of [0.42, 0.66, 0.9]) piece(k, c).cuff(s, y.upper + y.fore * d - 0.007, y.upper + y.fore * d + 0.007, t.armR(y.upper + y.fore * d) + 0.024); }
    belt(k, shade(LEATHER, -0.25), { high: 0.26, off: 0.026, buckle: '#c99a3c' });
    belt(k, c, { high: 0.1, off: 0.036, mat: 'cloth', y: y.waistY - hh * 0.05 });
    tails(k, c, skirt, { at: -24, length: 1.5, width: 0.12, y: y.waistY - hh * 0.05 });
    return {};
  },
  kimono(k) {
    const { t, a, b, c, hh } = k, y = t.b;
    sandals(k, '#8a6a45', { sock: WHITE, high: 0.02 });
    const skirt = piece(k, a).skirt({ hem: 0.05, flare: hh * 0.1, curve: 0.8, off: 0.016, back: 1.1 });
    piece(k, a).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.5, 50), off: 0.016 });
    crossCollar(k, shade(b, 0.2), { inner: WHITE, width: 0.16 });
    piece(k, shade(a, -0.16)).ribbon([[-14, y.waistY], [-8, y.kneeY], [10, 0.055]], hh * 0.035, { over: skirt, off: 0.006 });
    hemBand(k, skirt, shade(a, -0.22), 0.05, 0.05 + hh * 0.1);
    for (const [p, q, s] of [[-40, 0.14, 0.17], [28, 0.24, 0.13], [-12, 0.36, 0.11], [70, 0.2, 0.15], [-88, 0.3, 0.14], [150, 0.18, 0.17], [-150, 0.3, 0.14], [105, 0.42, 0.1]]) { k.t.m.object().paint('cloth', p % 3 ? c : shade(b, 0.35)); for (let i = 0; i < 5; i++) t.pin(p + Math.sin(i * 1.2566) * 9, y.H * q + Math.cos(i * 1.2566) * hh * s * 0.62, 0.007, () => void t.m.ball(hh * s * 0.42, hh * s * 0.42, 0.005, { seg: 8 }), skirt); }
    wideSleeves(k, a, { drop: 0.85, mouth: 0.1, to: 0.94, lining: shade(b, 0.2) });
    belt(k, b, { high: 0.62, off: 0.036, mat: 'cloth', y: y.waistY + hh * 0.1, bulge: 0.006 });
    belt(k, c, { high: 0.07, off: 0.05, mat: 'cloth', y: y.waistY + hh * 0.1 });
    if (k.fem) { bow(k, b, 180, y.waistY + hh * 0.18, 0.62, 0.06); } else tails(k, c, skirt, { at: 30, length: 0.5, y: y.waistY + hh * 0.1 });
    return {};
  },
  hakama(k) {
    const { t, a, b, c, hh } = k, y = t.b, top = lightness(a) < 0.25 ? shade(a, 0.16) : a;
    sandals(k, '#8f7048', { sock: WHITE });
    piece(k, top).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.5, 48), off: 0.014 });
    crossCollar(k, shade(top, -0.2), { inner: WHITE, width: 0.14 });
    for (const s of SIDES) piece(k, b).leg(s, { to: y.ankleY * 0.8, from: y.hipY + hh * 0.04, nu: 34, double: true, r: q => t.legR(y.hipY) * 0.98 + hh * 0.42 * smoothstep(y.hipY, 0, q) });
    const sk = piece(k, b).skirt({ top: y.waistY + hh * 0.12, hem: y.kneeY * 1.15, flare: hh * 0.34, off: 0.024, folds: 12, depth: 0.011 });
    for (const p of [-34, -17, 0, 17, 34]) piece(k, shade(b, -0.24)).ribbon([[p * 0.7, y.waistY], [p, y.kneeY * 1.16]], hh * 0.018, { over: sk, off: 0.012, seg: 8 });
    wideSleeves(k, top, { drop: 0.62, mouth: 0.14, to: 0.86, lining: WHITE });
    belt(k, shade(b, -0.12), { high: 0.17, off: 0.036, mat: 'cloth', y: y.waistY + hh * 0.06 });
    bow(k, shade(b, -0.12), 0, y.waistY + hh * 0.05, 0.3, 0.05);
    piece(k, c).ribbon([[120, y.shoulderY + hh * 0.13], [60, y.shoulderY + hh * 0.05], [35, y.chestY + hh * 0.3]], hh * 0.05, { off: 0.026 });
    return { arm: (y.upper + y.fore) * 0.8 };
  },
  tunic(k) {
    const { t, a, b, c, hh } = k, y = t.b;
    trousers(k, shade(b, -0.35), { wide: 0.012 });
    boots(k, LEATHER, { high: 0.55, cuff: shade(LEATHER, 0.14) });
    sleeves(k, b, { puff: 0.03, end: 0.022, cuff: shade(b, -0.2) });
    piece(k, a).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.3, 26), off: 0.02 });
    const sk = piece(k, a).skirt({ hem: y.kneeY * 1.14, flare: hh * 0.38, folds: 9, depth: 0.012, off: 0.02 });
    hemBand(k, sk, c, y.kneeY * 1.14, y.kneeY * 1.14 + hh * 0.12);
    sleeves(k, a, { to: 0.36, top: 0.026, end: 0.045, cuff: c, cuffHigh: 0.09 });
    shirtCollar(k, c, { size: 0.09, open: 14, off: 0.028 });
    belt(k, shade(LEATHER, -0.2), { buckle: '#b98a3a', off: 0.036 });
    piece(k, shade(LEATHER, -0.2), 'leather').ribbon([[20, y.waistY - hh * 0.04], [24, y.waistY - hh * 0.75]], hh * 0.07, { over: sk, off: 0.018 });
    return {};
  },
  peasant(k) {
    const { t, a, b, c, hh, fem } = k, y = t.b, shirt = lightness(b) > 0.5 ? b : '#d8ccb0';
    piece(k, shirt).shell({ from: y.waistY - hh * 0.2, to: neckline(k, 0.42, 34), off: 0.012 });
    sleeves(k, shirt, { to: 0.62, puff: 0.07, end: 0.03, cuff: shade(shirt, -0.14), cuffHigh: 0.13 });
    piece(k, a).shell({ from: y.waistY - hh * 0.12, to: q => neckline(k, 0.62, 52)(q), off: 0.026, gap: q => mix(20, 5, smoothstep(y.shoulderY, y.waistY, q)) });
    piece(k, shade(c, -0.2));
    for (let i = 0; i < 4; i++) piece(k, '#c8b48a').ribbon([[-7, mix(y.waistY, y.chestY, 0.15 + i * 0.26)], [7, mix(y.waistY, y.chestY, 0.28 + i * 0.26)]], hh * 0.022, { off: 0.034, seg: 3 });
    if (fem) {
      const sk = piece(k, shade(a, -0.12)).skirt({ hem: y.ankleY * 1.9, flare: hh * 0.62, folds: 11, depth: 0.014, off: 0.018 });
      piece(k, WHITE); t.m.grid(16, 10, (u, v) => sk.on(mix(-46, 46, u) * DEG, mix(y.kneeY * 0.82, y.waistY, v), 0.012), { double: true, before: (_p, u, v) => void t.m.bindMany(sk.weights(mix(-46, 46, u) * DEG, mix(y.kneeY * 0.82, y.waistY, v))) });
      belt(k, WHITE, { high: 0.09, off: 0.034, mat: 'cloth' });
      bow(k, WHITE, 180, y.waistY, 0.3, 0.045);
    } else { trousers(k, '#6b5a42', { wide: 0.026, to: y.ankleY * 2.6 }); belt(k, '#8a7448', { high: 0.07, mat: 'cloth', off: 0.034 }); piece(k, c).ribbon([[-30, y.waistY], [-34, y.waistY - hh * 0.5]], hh * 0.14, { off: 0.03 }); }
    boots(k, shade(LEATHER, 0.1), { high: 0.12 });
    return { arm: (y.upper + y.fore) * 0.58, leg: y.ankleY * 3 };
  },
  leather(k) {
    const { t, a, b, c, hh } = k, y = t.b, hide = blend(a, LEATHER, 0.45);
    trousers(k, shade(b, -0.38), { wide: 0.012 });
    boots(k, shade(LEATHER, -0.25), { high: 0.9, cuff: shade(LEATHER, -0.05), straps: shade(LEATHER, -0.45) });
    sleeves(k, b, { end: 0.016 });
    piece(k, hide, 'leather').shell({ from: y.waistY - hh * 0.16, to: neckline(k, 0.36, 30), off: 0.022 });
    const sk = t.skirt({ hem: y.kneeY * 1.42, flare: hh * 0.26, draw: false, off: 0.022 });
    for (let i = 0; i < 9; i++) { const p = 22 + i * 39.5; piece(k, i % 2 ? hide : shade(hide, -0.14), 'leather').ribbon([[p, y.waistY - hh * 0.05], [p, y.hipY], [p, y.kneeY * 1.42]], u => hh * mix(0.25, 0.32, u) * (y.girth(y.hipY)[0] / (hh * 0.5)), { over: sk, off: 0.006 }); }
    for (const s of SIDES) { piece(k, shade(LEATHER, -0.1), 'leather').cuff(s, y.upper + y.fore * 0.25, y.upper + y.fore * 0.98, t.armR(y.upper * 1.1) + 0.014, y.wristR + 0.016); for (const d of [0.38, 0.62, 0.86]) piece(k, shade(LEATHER, -0.5), 'leather').cuff(s, y.upper + y.fore * d - 0.008, y.upper + y.fore * d + 0.008, t.armR(y.upper + y.fore * d) + 0.022); }
    mantle(k, c, { low: 0.42, flare: 0.1, torn: 0.05 });
    piece(k, c); t.pin(180, y.shoulderY + hh * 0.16, 0.02, () => void t.m.ball(hh * 0.3, hh * 0.17, hh * 0.15, { seg: 12, lump: 0.2 }));
    belt(k, shade(LEATHER, -0.45), { high: 0.1, off: 0.036, buckle: '#a5adb6' });
    piece(k, shade(LEATHER, -0.42), 'leather').ribbon([[68, y.shoulderY + hh * 0.05], [20, y.chestY + hh * 0.12], [-30, y.waistY + hh * 0.22], [-75, y.waistY]], hh * 0.09, { off: 0.034 });
    for (const [p, s] of [[-52, 1], [64, 0.85]]) { piece(k, shade(LEATHER, 0.05), 'leather'); t.pin(p, y.waistY - hh * 0.2, 0.06, () => void t.m.box(hh * 0.2 * s, hh * 0.2 * s, hh * 0.1, { bevel: 0.012 })); }
    return {};
  },
  armor(k) {
    const { t, a, b, c, hh, fem } = k, y = t.b, steel = blend('#b4bcc6', a, 0.16), trim = lightness(c) > 0.3 ? c : '#c99a3c', m = t.m;
    trousers(k, shade(b, lightness(b) > 0.4 ? -0.4 : -0.1), { mat: 'cloth', wide: 0.008 });
    const sk = piece(k, a).skirt({ hem: y.kneeY * 1.25, flare: hh * 0.3, folds: 9, depth: 0.012, off: 0.012 });
    hemBand(k, sk, trim, y.kneeY * 1.25, y.kneeY * 1.25 + hh * 0.08);
    for (let i = 0; i < 3; i++) piece(k, i % 2 ? shade(steel, -0.12) : steel, 'steel').shell({ from: y.waistY - hh * (0.16 + i * 0.13), to: y.waistY - hh * (0.0 + i * 0.13), off: 0.03 + i * 0.012, nv: 3, double: true });
    for (const s of SIDES) piece(k, steel, 'steel').ribbon([[s * 32, y.waistY - hh * 0.3], [s * 36, y.hipY - hh * 0.2], [s * 38, y.hipY - hh * 0.62]], u => hh * 0.36 * (1 - 0.35 * u ** 3), { over: sk, off: 0.03 });
    const chest: Surface = { on: (p, q, off = 0) => t.on(p, q, 0.03 + off + hh * 0.05 * Math.max(0, Math.cos(p)) ** 3 * smoothstep(y.waistY, y.chestY, q) * smoothstep(y.shoulderY + hh * 0.1, y.chestY + hh * 0.2, q) * (fem ? 1.5 : 1)), weights: (p, q) => t.weights(p, q) };
    piece(k, steel, 'steel').shell({ from: y.waistY - hh * 0.04, to: neckline(k, 0.08), off: 0, over: chest });
    piece(k, trim, 'gold').ribbon([[0, y.shoulderY + hh * 0.04], [0, y.chestY], [0, y.waistY]], hh * 0.05, { over: chest, off: 0.008, seg: 14 });
    for (const s of SIDES) piece(k, trim, 'gold').ribbon([[s * 4, y.waistY + hh * 0.26], [s * 40, y.chestY + hh * 0.08], [s * 74, y.shoulderY - hh * 0.12]], hh * 0.035, { over: chest, off: 0.008, seg: 14 });
    belt(k, trim, { high: 0.09, off: 0.036 });
    highCollar(k, steel, { high: 0.2, flare: 0.012 });
    sleeves(k, shade(b, lightness(b) > 0.4 ? -0.4 : -0.1), { end: 0.01, top: 0.01 });
    pauldrons(k, steel, { trim, size: 1.18, layers: 3 });
    for (const s of SIDES) {
      const arm = s > 0 ? B.UARM_L : B.UARM_R;
      piece(k, steel, 'steel').cuff(s, y.upper * 0.5, y.upper * 0.86, y.armR + 0.022, y.armR * 0.86 + 0.022);
      m.object().paint('steel', steel).bind(arm, arm + 1, 0.5).at(s * y.shoulderX, y.armY - y.upper, -0.004, () => { void m.ball(y.armR * 1.25, y.armR * 1.2, y.armR * 1.3, { seg: 12 }); m.at(0, 0, -y.armR * 0.9, () => void m.cyl(y.armR * 0.7, 0.002, y.armR * 1.1, 8), [-90, 0, 0]); });
      piece(k, steel, 'steel').cuff(s, y.upper + y.fore * 0.26, y.upper + y.fore * 1.02, t.armR(y.upper * 1.1) + 0.024, y.wristR + hh * 0.09);
      piece(k, trim, 'gold').cuff(s, y.upper + y.fore * 0.98, y.upper + y.fore * 1.05, y.wristR + hh * 0.097, y.wristR + hh * 0.105);
      const shin = s > 0 ? B.SHIN_L : B.SHIN_R;
      piece(k, steel, 'steel').leg(s, { from: y.hipY - hh * 0.28, to: y.kneeY + hh * 0.18, r: q => t.legR(q) + 0.031, nv: 14, double: true });
      piece(k, steel, 'steel').leg(s, { from: y.kneeY - hh * 0.12, to: y.ankleY * 0.95, r: q => t.legR(q) + 0.033 + 0.012 * smoothstep(y.ankleY * 2, y.ankleY, q), nv: 8, double: true });
      m.object().paint('steel', shade(steel, 0.1)).bind(shin - 1, shin, 0.5).at(s * y.hipX, y.kneeY, 0.012, () => { void m.ball(y.calfR * 1.12, y.calfR * 1.15, y.calfR * 1.2, { seg: 12 }); });
      piece(k, trim, 'gold').leg(s, { from: y.kneeY - hh * 0.1, to: y.kneeY - hh * 0.16, r: q => t.legR(q) + 0.04, nv: 2, double: true });
    }
    boots(k, steel, { mat: 'steel', toe: 0.006 });
    return { glove: shade(steel, -0.1) };
  },
  lamellar(k) {
    const { t, a, b, c, hh } = k, y = t.b, plate = lightness(a) > 0.6 ? shade(a, -0.3) : a, m = t.m, trim = lightness(c) > 0.28 ? c : '#b98a3a';
    trousers(k, shade(b, -0.2), { wide: 0.032, to: y.kneeY * 0.75 });
    boots(k, '#2b2622', { high: 0.84, cuff: trim, toe: 0.012 });
    sleeves(k, b, { end: 0.02, top: 0.02 });
    piece(k, b).skirt({ hem: y.kneeY * 0.95, flare: hh * 0.34, folds: 8, depth: 0.012 });
    const under = t.skirt({ hem: y.kneeY * 1.1, flare: hh * 0.42, draw: false, off: 0.02 });
    for (const p of [-32, 32, 88, -88, 150, 210]) for (let i = 0; i < 4; i++) { const y0 = mix(y.waistY - hh * 0.12, y.kneeY * 1.08, i / 4), y1 = mix(y.waistY - hh * 0.12, y.kneeY * 1.08, (i + 1.12) / 4); m.object().paint('scales', i % 2 ? shade(plate, -0.12) : plate); t.ribbon([[p, y0], [p, y1]], hh * 0.44 * (y.girth(y.hipY)[0] / (hh * 0.5)), { over: under, off: 0.014 + i * 0.003, seg: 3 }); piece(k, trim).ribbon([[p - 17, y1 + hh * 0.02], [p + 17, y1 + hh * 0.02]], hh * 0.03, { over: under, off: 0.026 + i * 0.003, seg: 5 }); }
    m.object().paint('scales', plate); t.shell({ from: y.waistY - hh * 0.1, to: neckline(k, 0.18, 40), off: 0.034, nv: 14 });
    for (const q of [0.12, 0.42, 0.72]) belt(k, trim, { y: mix(y.waistY, y.shoulderY, q), high: 0.035, off: 0.042, mat: 'cloth' });
    m.object().paint('gold', trim); t.pin(0, y.chestY + hh * 0.12, 0.045, () => void m.at(0, 0, 0, () => void m.cyl(hh * 0.13, hh * 0.1, 0.02, 18), [90, 0, 0]));
    pauldrons(k, plate, { mat: 'plain', square: true, layers: 4, trim, size: 1.12 });
    for (const s of SIDES) { m.object().paint('scales', plate).at(0, 0, 0, () => void t.cuff(s, y.upper + y.fore * 0.2, y.upper + y.fore * 0.98, t.armR(y.upper * 1.1) + 0.016, y.wristR + 0.02)); piece(k, trim).cuff(s, y.upper + y.fore * 0.9, y.upper + y.fore * 1.0, y.wristR + 0.024); }
    belt(k, c, { high: 0.2, off: 0.046, mat: 'cloth', bulge: 0.01 });
    tails(k, c, under, { at: 10, length: 1.3, width: 0.13 });
    highCollar(k, b, { high: 0.2 });
    return {};
  },
  tabard(k) {
    const { t, a, b, c, hh, r } = k, y = t.b, mail = '#7d838c', halves = r.chance(0.5);
    trousers(k, '#565b63', { wide: 0.006 });
    boots(k, shade(LEATHER, -0.3), { high: 0.75, cuff: shade(LEATHER, -0.1) });
    t.m.object().paint('scales', mail); for (const s of SIDES) t.arm(s, { to: (y.upper + y.fore) * 0.98, off: 0.016, double: true });
    t.m.object().paint('scales', mail).setId(t.m.ids.take()); t.skirt({ hem: y.kneeY * 1.2, flare: hh * 0.24, off: 0.01 });
    t.m.object().paint('scales', mail); mantle({ ...k, a: mail }, mail, { low: 0.24, flare: 0.05 });
    const left = a, right = halves ? b : a;
    for (const [s, color] of [[1, left], [-1, right]] as [number, string][]) {
      piece(k, color); t.m.grid(16, 12, (u, v) => t.on((s > 0 ? mix(0, 180, u) : mix(180, 360, u)) * DEG, mix(y.waistY - hh * 0.05, y.shoulderY + hh * 0.06, v), 0.03), { double: true, before: (_p, _u, v) => void t.m.bindMany(t.weights(0, mix(y.waistY - hh * 0.05, y.shoulderY, v))) });
      for (const [f, e] of s > 0 ? [[2, 66], [116, 178]] : [[-66, -2], [182, 244]]) piece(k, color).skirt({ hem: y.kneeY * 0.92, flare: hh * 0.36, from: f, to: e, folds: 5, depth: 0.006, off: 0.024 });
    }
    const sk = t.skirt({ hem: y.kneeY * 0.92, flare: hh * 0.36, draw: false, off: 0.024 });
    for (const [f, e] of [[-66, 66], [116, 244]]) { piece(k, c); t.m.grid(16, 2, (u, v) => sk.on(mix(f, e, u) * DEG, mix(y.kneeY * 0.92, y.kneeY * 0.92 + hh * 0.09, v), 0.009), { double: true, before: (_p, u) => void t.m.bindMany(sk.weights(mix(f, e, u) * DEG, y.kneeY)) }); }
    // Emblem.
    const e = y.chestY + hh * 0.16, kind = r.int(0, 3), p = (x: number, q: number, w: number, h: number, rot = 0): void => t.pin(x, e + q * hh, 0.036, () => void t.m.at(0, 0, 0, () => void t.m.at(0, -h * hh * 0.5, 0, () => void t.m.box(w * hh, h * hh, 0.012)), [0, 0, rot])) as never;
    t.m.object().paint('cloth', c);
    if (kind === 0) { p(0, 0, 0.1, 0.52); p(0, 0.06, 0.38, 0.1); }
    else if (kind === 1) t.pin(0, e, 0.036, () => void t.m.at(0, 0, 0, () => void t.m.slab([[0, 0.24 * hh], [0.17 * hh, 0], [0, -0.24 * hh], [-0.17 * hh, 0]], 0.012)));
    else if (kind === 2) { t.pin(0, e, 0.036, () => void t.m.at(0, 0, 0, () => void t.m.cyl(0.15 * hh, 0.15 * hh, 0.012, 20), [90, 0, 0])); for (let i = 0; i < 8; i++) t.pin(0, e, 0.036, () => void t.m.at(0, 0, 0, () => void t.m.at(0, 0.18 * hh, 0, () => void t.m.box(0.04 * hh, 0.1 * hh, 0.01, { taper: 0.1 })), [0, 0, i * 45])); }
    else for (const s of SIDES) p(0, 0.02, 0.085, 0.5, s * 40);
    belt(k, shade(LEATHER, -0.35), { high: 0.11, off: 0.04, buckle: '#b98a3a' });
    return { glove: shade(LEATHER, -0.2) };
  },
  wizard(k) {
    const { t, a, b, c, hh, r } = k, y = t.b;
    boots(k, shade(a, -0.6), { toe: 0.03 });
    const sk = piece(k, a).skirt({ hem: 0.025, flare: hh * 0.72, folds: 9, depth: 0.02 });
    piece(k, a).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.1), off: 0.014 });
    hemBand(k, sk, c, 0.03, 0.03 + hh * 0.17);
    piece(k, b); t.m.grid(8, 14, (u, v) => { const q = mix(0.03, y.shoulderY, v); return (q > y.waistY ? t.on(mix(-15, 15, u) * DEG, q, 0.022) : sk.on(mix(-16, 16, u) * DEG, q, 0.012)); }, { double: true, before: (_p, u, v) => { const q = mix(0.03, y.shoulderY, v); t.m.bindMany(q > y.waistY ? t.weights(0, q) : sk.weights(mix(-16, 16, u) * DEG, q)); } });
    wideSleeves(k, a, { drop: 0.8, mouth: 0.34, band: c, lining: b });
    mantle(k, b, { low: 0.72, flare: 0.22, trim: c });
    highCollar(k, b, { high: 0.32, gap: 26, flare: 0.05 });
    belt(k, c, { high: 0.08, off: 0.03, mat: 'cloth' });
    tails(k, c, sk, { at: 16, length: 1.6, width: 0.05 });
    t.m.object().paint({ mat: 'gold', color: shade(c, 0.3) });
    for (let i = 0; i < 16; i++) t.pin(r.range(30, 330), r.range(0.14, 0.5) * y.H, 0.014, () => void t.m.at(0, 0, 0, () => void t.m.slab(Array.from({ length: 8 }, (_, j): [number, number] => { const q = (j / 8) * Math.PI * 2, w = hh * (j % 2 ? 0.022 : 0.062); return [Math.sin(q) * w, Math.cos(q) * w]; }), 0.006)), sk);
    return {};
  },
  priest(k) {
    const { t, a, b, c, hh } = k, y = t.b;
    boots(k, DARK, {});
    const sk = piece(k, a).skirt({ hem: 0.03, flare: hh * 0.46, folds: 7, depth: 0.012 });
    piece(k, a).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.05), off: 0.014 });
    sleeves(k, a, { end: 0.045, puff: 0.02, cuff: b, cuffHigh: 0.2 });
    const line: Surface = { on: (p, q, o) => (q > y.waistY ? t.on(p, q, 0.014 + (o ?? 0)) : sk.on(p, q, o)), weights: (p, q) => (q > y.waistY ? t.weights(p, q) : sk.weights(p, q)) };
    for (const s of SIDES) {
      piece(k, b).ribbon([[180, y.shoulderY + hh * 0.17], [s * 100, y.shoulderY + hh * 0.13], [s * 40, y.shoulderY - hh * 0.08], [s * 22, y.chestY], [s * 19, y.waistY], [s * 16, y.hipY], [s * 15, y.kneeY], [s * 15, y.kneeY * 0.5]], hh * 0.21, { over: line, off: 0.016, seg: 34 });
      for (const q of [y.kneeY * 0.62, y.chestY]) { t.m.object().paint({ mat: 'gold', color: c }); t.pin(s * 17, q, 0.028, () => { void t.m.at(0, -hh * 0.08, 0, () => void t.m.box(hh * 0.028, hh * 0.16, 0.008)); void t.m.at(0, 0, 0, () => void t.m.box(hh * 0.1, hh * 0.028, 0.008)); }, line); }
    }
    mantle(k, shade(a, 0.08), { low: 0.4, flare: 0.07 });
    highCollar(k, WHITE, { high: 0.16, off: 0.01, flare: 0 });
    belt(k, c, { high: 0.2, off: 0.028, mat: 'cloth' });
    tails(k, c, sk, { at: -40, length: 1.3 });
    t.m.object().paint({ mat: 'gold', color: '#d0a040' }); t.pin(0, y.chestY + hh * 0.05, 0.045, () => { void t.m.at(0, -hh * 0.12, 0, () => void t.m.box(hh * 0.035, hh * 0.2, 0.014)); void t.m.at(0, 0, 0, () => void t.m.box(hh * 0.12, hh * 0.035, 0.014)); });
    for (const s of SIDES) piece(k, '#b98a3a', 'gold').ribbon([[s * 60, y.shoulderY + hh * 0.08], [s * 26, y.shoulderY - hh * 0.2], [s * 3, y.chestY + hh * 0.14]], hh * 0.018, { off: 0.042 });
    return {};
  },
  gown(k) {
    const { t, a, b, c, hh } = k, y = t.b;
    boots(k, c, { toe: 0.004 });
    const bell = { hem: 0.02, flare: hh * 1.35, curve: 0.62, back: 1.2, off: 0.012 };
    const under = piece(k, b).skirt({ ...bell, folds: 14, depth: 0.022 });
    const over = piece(k, a).skirt({ ...bell, hem: 0.02, off: 0.026, folds: 10, depth: 0.026, gap: q => mix(3, 34, smoothstep(y.waistY, 0, q)) });
    frontEdge(k, { on: (p, q, o) => over.on(Math.sign(p) * mix(3, 34, smoothstep(y.waistY, 0, q)) * DEG, q, o), weights: over.weights }, c, 20, y.waistY - hh * 0.02, 0.03, 0.09, 0.006);
    for (const q of [0.1, 0.22, 0.35]) { piece(k, shade(b, q > 0.2 ? 0.14 : -0.06)); t.m.grid(18, 2, (u, v) => under.on(mix(-40, 40, u) * DEG, mix(q * y.hipY, (q + 0.07) * y.hipY, v), 0.008 + 0.012 * Math.sin(v * Math.PI)), { double: true, before: (_p, u) => void t.m.bindMany(under.weights(mix(-40, 40, u) * DEG, q * y.hipY)) }); }
    piece(k, a).shell({ from: y.waistY - hh * 0.08, to: p => y.shoulderY - hh * (0.05 + 0.13 * Math.max(0, Math.cos(p))), off: 0.014 });
    piece(k, b); t.m.grid(10, 8, (u, v) => t.on(mix(-1, 1, u) * mix(4, 26, v) * DEG, mix(y.waistY - hh * 0.04, y.shoulderY - hh * 0.2, v), 0.02), { double: true, before: (_p, _u, v) => void t.m.bindMany(t.weights(0, mix(y.waistY, y.shoulderY, v))) });
    for (let i = 0; i < 4; i++) bow(k, c, 0, mix(y.waistY + hh * 0.1, y.shoulderY - hh * 0.36, i / 3), 0.09 + i * 0.022, 0.026);
    for (const s of SIDES) { piece(k, a).arm(s, { to: y.upper * 0.62, r: d => t.armR(d) + 0.016 + hh * 0.15 * Math.sin(clamp(d / (y.upper * 0.62), 0, 1) * Math.PI * 0.92 + 0.12), double: true }); piece(k, b).arm(s, { from: y.upper * 0.6, to: (y.upper + y.fore) * 0.9, r: d => t.armR(d) + 0.01 + hh * 0.17 * smoothstep(y.upper * 1.1, (y.upper + y.fore) * 0.9, d), drop: hh * 0.3, dropFrom: y.upper }); piece(k, c).cuff(s, y.upper * 0.58, y.upper * 0.68, t.armR(y.upper * 0.6) + 0.02); }
    piece(k, shade(b, 0.2)); t.m.grid(36, 3, (u, v) => { const p = (u * 2 - 1) * Math.PI; return t.on(p, y.shoulderY - hh * (0.07 + 0.13 * Math.max(0, Math.cos(p))) + (v - 0.5) * hh * 0.13, 0.022 + 0.012 * Math.sin(u * 90)); }, { closed: true, double: true, before: () => void t.m.bind(B.CHEST) });
    bow(k, c, 180, y.waistY - hh * 0.05, 0.42, 0.05);
    return { chest: true, arm: (y.upper + y.fore) * 0.8 };
  },
  dress(k) {
    const { t, a, b, c, hh } = k, y = t.b, long = k.r.chance(0.5) ? 0.72 : 1.0;
    boots(k, shade(c, -0.45), { high: 0.3 });
    for (const s of SIDES) piece(k, lightness(b) > 0.5 ? b : WHITE).leg(s, { off: 0.004, from: y.kneeY * 1.2 });
    const sk = piece(k, a).skirt({ hem: y.kneeY * long, flare: hh * 0.72, folds: 13, depth: 0.018, off: 0.018, curve: 0.9 });
    hemBand(k, sk, b, y.kneeY * long, y.kneeY * long + hh * 0.11);
    piece(k, a).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.16), off: 0.016 });
    for (const s of SIDES) { piece(k, a).arm(s, { to: y.upper * 0.7, r: d => t.armR(d) + 0.014 + hh * 0.1 * Math.sin(clamp(d / (y.upper * 0.7), 0, 1) * Math.PI), double: true }); piece(k, b).cuff(s, y.upper * 0.64, y.upper * 0.76, t.armR(y.upper * 0.7) + 0.018); }
    shirtCollar(k, b, { size: 0.2, open: 7, off: 0.022 });
    belt(k, c, { high: 0.13, off: 0.028, mat: 'cloth' });
    bow(k, c, 0, y.shoulderY - hh * 0.02, 0.17, 0.035);
    bow(k, c, 180, y.waistY, 0.4, 0.045);
    return { arm: y.upper * 0.6 };
  },
  noble(k) {
    const { t, a, b, c, hh } = k, y = t.b, gold = lightness(c) > 0.35 ? c : '#cfa347';
    trousers(k, shade(a, -0.3), { to: y.kneeY * 0.92, wide: 0.012 });
    for (const s of SIDES) { piece(k, WHITE).leg(s, { from: y.kneeY, off: 0.007 }); piece(k, gold).leg(s, { from: y.kneeY * 0.97, to: y.kneeY * 0.91, off: 0.02, nv: 2, double: true }); }
    boots(k, DARK, { heel: 0.03 });
    for (const s of SIDES) { t.m.object().paint('gold', gold).bind(s > 0 ? B.FOOT_L : B.FOOT_R).at(s * y.hipX, y.ankleY * 0.95, y.foot * 0.36, () => void t.m.box(hh * 0.13, hh * 0.09, 0.02), [-52, 0, 0]); }
    piece(k, b).shell({ from: y.waistY - hh * 0.3, to: neckline(k, 0.1), off: 0.016 });
    buttons(k, gold, 0, y.waistY - hh * 0.2, y.chestY + hh * 0.3, 7, 0.022);
    const gap = (q: number): number => mix(34, 13, smoothstep(y.shoulderY, y.chestY, q)) + 16 * smoothstep(y.waistY, y.hipY, q);
    piece(k, a).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.06), off: 0.03, gap });
    const coat = piece(k, a).skirt({ hem: y.kneeY * 1.04, flare: hh * 0.62, off: 0.03, folds: 7, depth: 0.018, gap, back: 1.3 });
    const line: Surface = { on: (p, q, o) => { const g = Math.sign(p) * (gap(q) + 5) * DEG; return q > y.waistY ? t.on(g, q, 0.03 + (o ?? 0)) : coat.on(g, q, o); }, weights: (p, q) => coat.weights(p, q) };
    frontEdge(k, line, gold, 20, y.shoulderY + hh * 0.02, y.kneeY * 1.05, 0.085, 0.008);
    hemBand(k, coat, gold, y.kneeY * 1.04, y.kneeY * 1.04 + hh * 0.07, { gap: 30 });
    sleeves(k, a, { end: 0.03, top: 0.02, cuff: b, cuffHigh: 0.34 });
    for (const s of SIDES) { const l = y.upper + y.fore; piece(k, gold).cuff(s, l - hh * 0.36, l - hh * 0.32, y.wristR + 0.05); t.m.object().paint('cloth', WHITE); t.m.bind(s > 0 ? B.FARM_L : B.FARM_R).grid(24, 2, (u, v) => { const p = (u * 2 - 1) * Math.PI, w = y.wristR + mix(0.055, 0.03, v) + 0.012 * Math.sin(u * 60); return [s * y.shoulderX + Math.sin(p) * w, y.armY - l - 0.05 + v * 0.06, Math.cos(p) * w]; }, { closed: true, double: true }); buttons(k, gold, s * 38, y.hipY - hh * 0.08, y.hipY - hh * 0.4, 3, 0.02, 0.026, coat); }
    piece(k, WHITE); for (const [i, w] of [0.2, 0.26, 0.24].entries()) t.pin(0, y.shoulderY + hh * (0.03 - i * 0.13), 0.036 + i * 0.004, () => void t.m.ball(w * hh * 0.62, hh * 0.09, hh * 0.055, { seg: 12, lump: 0.3, frequency: 3 }));
    highCollar(k, WHITE, { high: 0.2, off: 0.008, flare: 0 });
    highCollar(k, a, { high: 0.24, gap: 34, off: 0.03, flare: 0.03 });
    return {};
  },
  coat(k) {
    const { t, a, b, c, hh } = k, y = t.b;
    trousers(k, shade(b, -0.45), { wide: 0.02 });
    boots(k, '#2f2621', { high: 0.4, heel: 0.012 });
    piece(k, b).shell({ from: y.waistY - hh * 0.35, to: neckline(k, 0.1), off: 0.014 });
    shirtCollar(k, shade(b, 0.25), { off: 0.018 });
    const gap = (q: number): number => mix(20, 9, smoothstep(y.shoulderY, y.waistY, q)) + 13 * smoothstep(y.waistY, y.ankleY, q);
    piece(k, a).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.08), off: 0.034, gap });
    const sk = piece(k, a).skirt({ hem: y.kneeY * 0.52, flare: hh * 0.6, off: 0.034, folds: 6, depth: 0.016, gap, back: 1.2 });
    lapels(k, shade(a, -0.14), { wide: 0.27, off: 0.044 });
    highCollar(k, shade(a, -0.1), { high: 0.36, gap: 42, off: 0.03, flare: 0.05 });
    sleeves(k, a, { end: 0.036, top: 0.03, cuff: shade(a, -0.14), cuffHigh: 0.22 });
    belt(k, shade(a, -0.24), { high: 0.12, off: 0.048, mat: 'cloth', buckle: '#9a8a5a' });
    piece(k, shade(a, -0.24)).ribbon([[22, y.waistY - hh * 0.03], [28, y.waistY - hh * 0.62]], hh * 0.11, { over: sk, off: 0.02 });
    for (const s of SIDES) { piece(k, shade(a, -0.16)).ribbon([[s * 46, y.hipY - hh * 0.05], [s * 70, y.hipY - hh * 0.09]], hh * 0.12, { over: sk, off: 0.01, seg: 5 }); buttons(k, shade(c, -0.1), s * 16, y.waistY + hh * 0.2, y.chestY + hh * 0.05, 2, 0.045, 0.03); piece(k, shade(a, -0.14)).ribbon([[s * 84, y.shoulderY + hh * 0.13], [s * 88, y.shoulderY - hh * 0.0]], hh * 0.11, { off: 0.05, seg: 4 }); }
    return {};
  },
  suit(k) {
    const { t, a, b, c, hh } = k, y = t.b, shirt = lightness(b) > 0.55 ? b : WHITE;
    trousers(k, a, { wide: 0.02 });
    boots(k, '#1c1a1c', { heel: 0.012, toe: 0.002 });
    piece(k, shirt).shell({ from: y.waistY - hh * 0.2, to: neckline(k, 0.05), off: 0.01 });
    shirtCollar(k, shirt, { off: 0.016, open: 11 });
    tie(k, c, 0.018);
    const gap = (q: number): number => (q > y.waistY + hh * 0.1 ? mix(4, 27, smoothstep(y.waistY + hh * 0.1, y.shoulderY + hh * 0.05, q)) : 3 + 13 * smoothstep(y.waistY + hh * 0.05, y.hipY - hh * 0.3, q));
    piece(k, a).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.04), off: 0.026, gap });
    const sk = piece(k, a).skirt({ hem: y.hipY - hh * 0.36, flare: hh * 0.12, off: 0.026, gap, nv: 8 });
    lapels(k, shade(a, 0.09), { wide: 0.2, off: 0.032, low: y.waistY + hh * 0.12 });
    sleeves(k, a, { end: 0.024, top: 0.022 });
    for (const s of SIDES) { const l = y.upper + y.fore; piece(k, shirt).cuff(s, l - 0.01, l + hh * 0.055, y.wristR + 0.018); piece(k, shade(a, -0.2)).ribbon([[s * 40, y.hipY + hh * 0.02], [s * 66, y.hipY]], hh * 0.07, { over: sk, off: 0.008, seg: 5 }); }
    buttons(k, shade(a, -0.4), 4, y.waistY + hh * 0.05, y.waistY - hh * 0.14, 2, 0.034, 0.024);
    piece(k, c).ribbon([[30, y.chestY + hh * 0.2], [42, y.chestY + hh * 0.22]], hh * 0.09, { off: 0.032, seg: 4 });
    return {};
  },
  uniform(k) {
    const { t, a, b, c, hh } = k, y = t.b, gold = lightness(c) > 0.35 ? c : '#cfa347';
    trousers(k, b, { wide: 0.024, to: y.kneeY * 0.8, stripe: gold });
    boots(k, '#1d1b1e', { high: 0.92, heel: 0.014 });
    piece(k, a).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.02), off: 0.024 });
    const sk = piece(k, a).skirt({ hem: y.hipY - hh * 0.3, flare: hh * 0.16, off: 0.024, nv: 8 });
    hemBand(k, sk, gold, y.hipY - hh * 0.3, y.hipY - hh * 0.26);
    highCollar(k, a, { high: 0.24, off: 0.018 });
    highCollar(k, gold, { high: 0.045, off: 0.024, flare: 0 });
    for (const s of SIDES) buttons(k, gold, s * 15, y.waistY + hh * 0.18, y.shoulderY - hh * 0.12, 4, 0.032, 0.03);
    for (const q of [0.25, 0.5, 0.75]) piece(k, gold).ribbon([[-15, mix(y.waistY, y.shoulderY, q)], [0, mix(y.waistY, y.shoulderY, q) - hh * 0.03], [15, mix(y.waistY, y.shoulderY, q)]], hh * 0.026, { off: 0.03, seg: 8 });
    sleeves(k, a, { end: 0.024, top: 0.022, cuff: b, cuffHigh: 0.2 });
    for (const s of SIDES) {
      piece(k, gold).cuff(s, y.upper + y.fore - hh * 0.23, y.upper + y.fore - hh * 0.2, y.wristR + 0.038);
      t.m.object().paint('gold', gold).bind(B.CHEST, s > 0 ? B.UARM_L : B.UARM_R, 0.5).at(s * (y.shoulderX - hh * 0.02), y.shoulderY + hh * 0.17, 0, () => { void t.m.box(hh * 0.36, hh * 0.04, hh * 0.22, { bevel: 0.006 }); for (let i = 0; i < 7; i++) t.m.at(s * hh * 0.18, -hh * 0.1, (i - 3) * hh * 0.034, () => void t.m.cyl(0.005, 0.006, hh * 0.12, 5)); }, [0, 0, -s * 12]);
    }
    piece(k, shade(c, -0.1)).ribbon([[74, y.shoulderY + hh * 0.08], [30, y.chestY + hh * 0.2], [-20, y.waistY + hh * 0.32], [-70, y.waistY + hh * 0.02]], hh * 0.13, { off: 0.034 });
    belt(k, '#2a2422', { high: 0.13, off: 0.04, buckle: gold });
    for (const [i, q] of [28, 36, 44].entries()) { t.m.object().paint({ mat: 'gold', color: i % 2 ? '#c9ced6' : gold }); t.pin(q, y.chestY + hh * 0.26, 0.038, () => void t.m.at(0, 0, 0, () => void t.m.cyl(hh * 0.034, hh * 0.034, 0.008, 10), [90, 0, 0])); piece(k, i % 2 ? b : c).ribbon([[q, y.chestY + hh * 0.38], [q, y.chestY + hh * 0.29]], hh * 0.05, { off: 0.032, seg: 3 }); }
    return { glove: WHITE };
  },
  school(k) {
    const { t, a, b, c, hh, fem } = k, y = t.b;
    boots(k, '#3a2620', { heel: 0.008 });
    piece(k, WHITE).shell({ from: y.waistY - hh * 0.2, to: neckline(k, 0.06), off: 0.01 });
    if (fem) {
      for (const s of SIDES) piece(k, k.r.chance(0.5) ? WHITE : '#23242e').leg(s, { from: y.kneeY * 0.86, off: 0.007 });
      const sk = piece(k, b).skirt({ top: y.waistY - hh * 0.02, hem: y.kneeY * 1.16, flare: hh * 0.5, folds: 18, depth: 0.014, off: 0.012 });
      hemBand(k, sk, shade(b, 0.3), y.kneeY * 1.16 + hh * 0.09, y.kneeY * 1.16 + hh * 0.13, { off: 0.004 });
    } else { trousers(k, b, { wide: 0.02 }); }
    const sailor = fem && k.r.chance(0.5);
    if (sailor) {
      piece(k, WHITE).shell({ from: y.waistY - hh * 0.16, to: neckline(k, 0.3, 40), off: 0.02 });
      sleeves(k, WHITE, { end: 0.022, top: 0.022, cuff: a, cuffHigh: 0.16 });
      for (const s of SIDES) { piece(k, a).ribbon([[180 - s * 8, y.shoulderY + hh * 0.02], [s * 118, y.shoulderY + hh * 0.08], [s * 62, y.shoulderY + hh * 0.05], [s * 25, y.shoulderY - hh * 0.22], [s * 3, y.chestY + hh * 0.28]], u => hh * mix(0.42, 0.16, u ** 0.8), { off: 0.03, seg: 18 }); }
      bow(k, c, 0, y.chestY + hh * 0.24, 0.24, 0.044);
    } else {
      shirtCollar(k, WHITE, { off: 0.018, open: 10 });
      if (fem) bow(k, c, 0, y.shoulderY + hh * 0.0, 0.17, 0.03); else tie(k, c, 0.02);
      const gap = (q: number): number => (q > y.waistY ? mix(3, 26, smoothstep(y.waistY, y.shoulderY + hh * 0.05, q)) : 3 + 8 * smoothstep(y.waistY, y.hipY - hh * 0.3, q));
      piece(k, a).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.04), off: 0.026, gap });
      piece(k, a).skirt({ hem: y.hipY - hh * 0.22, flare: hh * 0.12, off: 0.026, gap, nv: 7 });
      lapels(k, shade(a, 0.12), { wide: 0.17, off: 0.032 });
      sleeves(k, a, { end: 0.022, top: 0.022 });
      buttons(k, '#c9a347', 4, y.waistY + hh * 0.1, y.waistY - hh * 0.12, 2, 0.034, 0.026);
      t.m.object().paint('cloth', c); t.pin(34, y.chestY + hh * 0.24, 0.034, () => void t.m.at(0, -hh * 0.06, 0, () => void t.m.box(hh * 0.1, hh * 0.12, 0.008, { bevel: 0.002 })));
    }
    return fem ? { leg: y.hipY * 0.8 } : {};
  },
  casual(k) {
    const { t, a, b, c, hh, r } = k, y = t.b;
    trousers(k, lightness(b) > 0.75 ? '#3c4f6e' : b, { wide: 0.02, wrinkle: 0.004 });
    boots(k, c, { sole: WHITE, high: 0.14 });
    const open = r.chance(0.45), shirt = open ? WHITE : a;
    piece(k, shirt).shell({ from: y.hipY - hh * 0.12, to: neckline(k, 0.1), off: 0.018 });
    if (open) {
      const gap = (q: number): number => mix(24, 17, smoothstep(y.shoulderY, y.waistY, q));
      piece(k, a).shell({ from: y.hipY - hh * 0.2, to: neckline(k, 0.05), off: 0.034, gap });
      sleeves(k, a, { to: 0.66, end: 0.04, top: 0.03, cuff: shade(a, 0.14), cuffHigh: 0.12 });
      shirtCollar(k, shade(a, 0.08), { size: 0.15, open: 26, off: 0.04 });
    } else {
      sleeves(k, a, { to: 0.4, end: 0.032, top: 0.024 });
      const stripes = r.int(0, 2);
      if (stripes === 0) for (const q of [0.35, 0.5, 0.65]) belt(k, c, { y: mix(y.waistY, y.shoulderY, q), high: 0.07, off: 0.021, mat: 'cloth', bulge: 0 });
      else if (stripes === 1) { t.m.object().paint('cloth', c); t.pin(0, y.chestY + hh * 0.12, 0.022, () => void t.m.at(0, 0, 0, () => void t.m.cyl(hh * 0.17, hh * 0.17, 0.006, 22), [90, 0, 0])); }
      else belt(k, shade(a, 0.45), { y: y.chestY + hh * 0.06, high: 0.3, off: 0.021, mat: 'cloth', bulge: 0 });
    }
    belt(k, shade(LEATHER, -0.2), { y: y.hipY + hh * 0.12, high: 0.08, off: 0.016 });
    return { arm: (y.upper + y.fore) * (open ? 0.6 : 0.34) };
  },
  hoodie(k) {
    const { t, a, b, c, hh } = k, y = t.b;
    trousers(k, b, { wide: 0.034, wrinkle: 0.005 });
    boots(k, WHITE, { sole: c, high: 0.2 });
    piece(k, a).shell({ from: y.hipY - hh * 0.08, to: neckline(k, 0.16), off: 0.044, bulge: 0.016 });
    belt(k, shade(a, -0.14), { y: y.hipY - hh * 0.08, high: 0.14, off: 0.04, mat: 'cloth' });
    sleeves(k, a, { end: 0.03, top: 0.036, puff: 0.03, cuff: shade(a, -0.14), cuffHigh: 0.13, wrinkle: 0.005 });
    piece(k, shade(a, 0.05)); t.m.grid(10, 5, (u, v) => t.on(mix(-1, 1, u) * mix(34, 22, v) * DEG, mix(y.hipY + hh * 0.06, y.waistY + hh * 0.06, v), 0.068), { double: true, before: (_p, _u, v) => void t.m.bindMany(t.weights(0, mix(y.hipY, y.waistY, v))) });
    piece(k, shade(a, -0.08)); t.m.bind(B.CHEST).grid(26, 8, (u, v) => { const p = (u * 2 - 1) * Math.PI, back = Math.max(0, -Math.cos(p)), w = y.neckR + hh * 0.08 + Math.sin(v * Math.PI) * hh * (0.1 + back * 0.17); return [Math.sin(p) * w * 1.1, y.shoulderY + hh * (0.14 + 0.13 * v) + back * hh * 0.1 * Math.sin(v * 2.4), Math.cos(p) * w - back * hh * 0.1]; }, { closed: true, double: true });
    for (const s of SIDES) piece(k, WHITE).ribbon([[s * 12, y.shoulderY + hh * 0.04], [s * 13, y.shoulderY - hh * 0.3]], hh * 0.024, { off: 0.066, seg: 4 });
    t.m.object().paint('cloth', c); t.pin(0, y.chestY + hh * 0.14, 0.064, () => void t.m.at(0, -hh * 0.06, 0, () => void t.m.box(hh * 0.36, hh * 0.12, 0.006)));
    return {};
  },
  labcoat(k) {
    const { t, a, b, c, hh } = k, y = t.b, white = '#eceef0';
    trousers(k, shade(b, -0.25), { wide: 0.02 });
    boots(k, '#2c2523', {});
    piece(k, a).shell({ from: y.waistY - hh * 0.35, to: neckline(k, 0.08), off: 0.014 });
    shirtCollar(k, shade(a, 0.2), { off: 0.02 });
    tie(k, c, 0.022);
    const gap = (q: number): number => mix(26, 15, smoothstep(y.shoulderY, y.waistY, q)) + 9 * smoothstep(y.waistY, y.kneeY, q);
    piece(k, white).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.05), off: 0.032, gap });
    const sk = piece(k, white).skirt({ hem: y.kneeY * 0.98, flare: hh * 0.4, off: 0.032, gap, folds: 5, depth: 0.012 });
    lapels(k, shade(white, -0.08), { wide: 0.2, off: 0.04, low: y.waistY + hh * 0.2 });
    sleeves(k, white, { end: 0.034, top: 0.026 });
    for (const s of SIDES) { piece(k, shade(white, -0.08)); t.m.grid(5, 5, (u, v) => sk.on(s * mix(34, 62, u) * DEG, mix(y.hipY - hh * 0.52, y.hipY - hh * 0.12, v), 0.01), { double: true, before: (_p, u, v) => void t.m.bindMany(sk.weights(s * mix(34, 62, u) * DEG, mix(y.hipY - hh * 0.5, y.hipY - hh * 0.12, v))) }); }
    piece(k, shade(white, -0.1)); t.pin(36, y.chestY + hh * 0.16, 0.038, () => void t.m.at(0, -hh * 0.1, 0, () => void t.m.box(hh * 0.19, hh * 0.2, 0.008)));
    for (const [i, q] of [33, 37, 41].entries()) { t.m.object().paint('plain', [c, '#2a4d8a', '#c0392b'][i]); t.pin(q, y.chestY + hh * 0.24, 0.046, () => void t.m.at(0, -hh * 0.05, 0, () => void t.m.cyl(0.005, 0.005, hh * 0.14, 6))); }
    return {};
  },
  cyber(k) {
    const { t, a, b, c, hh } = k, y = t.b, suit = '#1d1f27', glow = lightness(c) < 0.35 ? shade(c, 0.4, 0.4) : c, m = t.m;
    const light = (): Tailor => { m.object().paint({ mat: 'neon', color: glow, glow: 2.2 }); return t; };
    piece(k, suit, 'plain').shell({ from: y.hipY - y.H * 0.05, to: neckline(k, 0.0), off: 0.01 });
    for (const s of SIDES) { piece(k, suit, 'plain').leg(s, { off: 0.012 }); light().ribbon([[s * 90, y.hipY - hh * 0.36], [s * 84, y.kneeY + hh * 0.2]], hh * 0.035, { over: legSurface(t, s), off: 0.02, seg: 10 }); }
    piece(k, b, 'plain').skirt({ top: y.hipY + hh * 0.14, hem: y.hipY - hh * 0.36, flare: hh * 0.05, off: 0.026, from: 40, to: 320, nv: 5 });
    boots(k, shade(suit, 0.08), { high: 0.8, mat: 'plain', sole: '#3a3d46', wide: 0.03, straps: b, heel: 0.03 });
    piece(k, a, 'leather').shell({ from: y.waistY + hh * 0.02, to: neckline(k, 0.05), off: 0.05, gap: q => mix(20, 11, smoothstep(y.shoulderY, y.waistY, q)), bulge: 0.01 });
    sleeves(k, a, { mat: 'leather', end: 0.03, top: 0.04, puff: 0.03, wrinkle: 0.004 });
    highCollar(k, a, { high: 0.42, gap: 24, off: 0.036, flare: 0.05 });
    highCollar(k, b, { high: 0.12, gap: 24, off: 0.052, flare: 0.05 });
    light().ribbon([[14, y.waistY + hh * 0.06], [15, y.chestY], [22, y.shoulderY]], hh * 0.026, { off: 0.066 }).ribbon([[-14, y.waistY + hh * 0.06], [-15, y.chestY], [-22, y.shoulderY]], hh * 0.026, { off: 0.066 });
    light().ribbon([[135, y.chestY], [180, y.chestY + hh * 0.3], [225, y.chestY]], hh * 0.045, { off: 0.066 });
    for (const s of SIDES) {
      const arm = s > 0 ? B.UARM_L : B.UARM_R;
      m.object().paint('panel', b).bind(arm).at(s * (y.shoulderX + y.armR * 0.9), y.shoulderY - hh * 0.2, 0, () => void m.box(hh * 0.09, hh * 0.32, hh * 0.3, { bevel: 0.012 }));
      light().cuff(s, y.upper * 0.8, y.upper * 0.84, t.armR(y.upper * 0.8) + 0.05).cuff(s, y.upper + y.fore * 0.84, y.upper + y.fore * 0.88, y.wristR + 0.042);
      m.object().paint('panel', b).bind(s > 0 ? B.SHIN_L : B.SHIN_R).at(s * y.hipX, y.kneeY - hh * 0.08, y.calfR * 1.1, () => void m.box(hh * 0.24, hh * 0.24, hh * 0.09, { bevel: 0.012 }));
      light().leg(s, { from: y.kneeY * 0.55, to: y.kneeY * 0.51, r: q => t.legR(q) + 0.037, nv: 2, double: true });
    }
    belt(k, '#34363f', { y: y.hipY + hh * 0.12, high: 0.13, off: 0.03 });
    light(); t.pin(0, y.hipY + hh * 0.12, 0.044, () => void m.at(0, -hh * 0.03, 0, () => void m.box(hh * 0.11, hh * 0.06, 0.012)));
    return { glove: suit };
  },
  spacesuit(k) {
    const { t, a, b, c, hh } = k, y = t.b, suit = lightness(a) < 0.55 ? shade(a, 0.62, -0.4) : a, m = t.m;
    piece(k, suit).shell({ from: y.hipY - y.H * 0.06, to: neckline(k, 0.0), off: 0.05, bulge: 0.02 });
    for (const s of SIDES) {
      piece(k, suit).leg(s, { r: q => t.legR(q) + 0.036 + 0.008 * Math.sin(q * 52), nv: 20 });
      piece(k, suit).arm(s, { to: (y.upper + y.fore) * 0.97, r: d => t.armR(d) + 0.034 + 0.007 * Math.sin(d * 60) });
      for (const [f, g, w] of [[y.upper * 0.22, y.upper * 0.36, 0.05], [y.upper + y.fore * 0.84, y.upper + y.fore * 0.98, 0.046]]) piece(k, b, 'plain').cuff(s, f, g, t.armR(f) + w);
      for (const q of [y.hipY - hh * 0.4, y.kneeY * 0.62]) piece(k, b, 'plain').leg(s, { from: q + hh * 0.06, to: q - hh * 0.06, r: x => t.legR(x) + 0.05, nv: 2, double: true });
      m.object().paint('plain', c).bind(s > 0 ? B.UARM_L : B.UARM_R).at(s * (y.shoulderX + y.armR + 0.03), y.shoulderY - hh * 0.32, 0, () => void m.box(0.014, hh * 0.18, hh * 0.2, { bevel: 0.004 }));
    }
    boots(k, shade(suit, -0.12), { high: 0.42, wide: 0.05, sole: '#4a4d55', cuff: b, mat: 'plain' });
    m.object().paint('steel', '#c4cad2').bind(B.CHEST).at(0, y.shoulderY + hh * 0.14, 0, () => void m.ring(y.neckR + hh * 0.17, hh * 0.055, { seg: 26 }));
    m.object().paint('panel', '#c9ced4'); t.pin(0, y.chestY + hh * 0.02, 0.07, () => { void m.at(0, -hh * 0.18, 0, () => void m.box(hh * 0.46, hh * 0.36, hh * 0.12, { bevel: 0.014 })); for (const [i, q] of ['#ff5a4a', '#ffd04a', '#5affa0', '#5ac8ff'].entries()) { m.object().paint({ mat: 'neon', color: q, glow: 1.8 }); m.at((i - 1.5) * hh * 0.1, hh * 0.06, hh * 0.065, () => void m.ball(hh * 0.026, hh * 0.026, 0.008, { seg: 8 })); } m.object().paint('plain', c); m.at(0, -hh * 0.1, hh * 0.062, () => void m.box(hh * 0.3, hh * 0.05, 0.01)); });
    m.object().paint('plain', shade(suit, -0.06)).bind(B.CHEST).at(0, y.waistY - hh * 0.05, -y.girth(y.chestY)[2] - hh * 0.2, () => { void m.box(hh * 0.84, y.shoulderY - y.waistY + hh * 0.2, hh * 0.34, { bevel: 0.035 }); m.object().paint('plain', b); for (const s of SIDES) m.at(s * hh * 0.24, hh * 0.1, -hh * 0.16, () => void m.cyl(hh * 0.11, hh * 0.11, hh * 0.72, 12)); });
    for (const s of SIDES) m.object().paint('plain', '#6a6f78').bind(B.CHEST).tube([[s * hh * 0.2, y.chestY - hh * 0.06, y.girth(y.chestY)[1] + 0.09], [s * hh * 0.5, y.chestY - hh * 0.25, y.girth(y.chestY)[1] * 0.8 + 0.08], [s * hh * 0.62, y.chestY, -hh * 0.1], [s * hh * 0.4, y.chestY + hh * 0.2, -y.girth(y.chestY)[2] - hh * 0.1]], hh * 0.035, { sides: 7 });
    belt(k, b, { high: 0.14, off: 0.066, mat: 'cloth' });
    return { glove: shade(suit, -0.1), neck: true };
  },
  toga(k) {
    const { t, a, b, c, hh } = k, y = t.b, cloth = lightness(a) < 0.45 ? shade(a, 0.1) : a;
    sandals(k, LEATHER);
    const sk = piece(k, cloth).skirt({ hem: y.ankleY * 1.6, flare: hh * 0.34, folds: 13, depth: 0.018 });
    piece(k, cloth).shell({ from: y.waistY - hh * 0.05, to: p => y.shoulderY + hh * (0.1 - 0.42 * smoothstep(-0.1, 1, -Math.sin(p)) - (k.fem ? 0 : 0.0) * Math.cos(p)), off: 0.014 });
    if (k.fem) piece(k, cloth).shell({ from: y.waistY, to: y.shoulderY - hh * 0.18, off: 0.012 });
    // The great fold over the left shoulder.
    for (let i = 0; i < 6; i++) piece(k, i % 2 ? shade(cloth, -0.07) : cloth).ribbon([[-120, y.waistY - hh * (0.05 + i * 0.1)], [-60, y.waistY - hh * (0.0 + i * 0.11)], [-10, mix(y.waistY, y.shoulderY, 0.42 - i * 0.05)], [35, y.shoulderY - hh * (0.14 + i * 0.03)], [80, y.shoulderY + hh * 0.13], [130, y.shoulderY + hh * 0.02], [165, y.chestY - hh * i * 0.05]], hh * 0.2, { off: 0.026 + i * 0.006, seg: 26 });
    piece(k, c).ribbon([[-120, y.waistY - hh * 0.66], [-60, y.waistY - hh * 0.62], [-10, mix(y.waistY, y.shoulderY, 0.1)], [40, y.shoulderY - hh * 0.4], [84, y.shoulderY + hh * 0.05], [140, y.chestY + hh * 0.2]], hh * 0.075, { off: 0.066, seg: 26 });
    piece(k, cloth).ribbon([[62, y.shoulderY - hh * 0.05], [58, y.chestY - hh * 0.2], [52, y.waistY - hh * 0.5], [48, y.kneeY * 1.1]], u => hh * mix(0.24, 0.5, u), { over: { on: (p, q, o) => (q > y.waistY ? t.on(p, q, o) : sk.on(p, q, o)), weights: sk.weights }, off: 0.06, seg: 22 });
    hemBand(k, sk, c, y.ankleY * 1.6, y.ankleY * 1.6 + hh * 0.09);
    belt(k, b, { high: 0.1, off: 0.03, mat: 'cloth' });
    t.m.object().paint('gold', '#cfa347'); t.pin(66, y.shoulderY + hh * 0.05, 0.085, () => void t.m.at(0, 0, 0, () => void t.m.cyl(hh * 0.07, hh * 0.06, 0.016, 14), [90, 0, 0]));
    for (const s of SIDES) piece(k, '#cfa347', 'gold').cuff(s, y.upper * 0.42, y.upper * 0.54, t.armR(y.upper * 0.5) + 0.008);
    return { arm: 0, leg: y.kneeY, feet: true, chest: true };
  },
  desert(k) {
    const { t, a, b, c, hh } = k, y = t.b;
    trousers(k, shade(b, 0.12), { wide: 0.07, to: y.ankleY * 2.2 });
    boots(k, shade(LEATHER, 0.06), { high: 0.32, straps: shade(b, -0.1) });
    piece(k, b).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.4, 34), off: 0.014 });
    const gap = (q: number): number => mix(28, 12, smoothstep(y.shoulderY, y.waistY, q)) + 26 * smoothstep(y.waistY, y.ankleY, q);
    piece(k, a).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.06), off: 0.032, gap });
    const sk = piece(k, a).skirt({ hem: y.kneeY * 0.42, flare: hh * 0.78, off: 0.032, folds: 8, depth: 0.024, gap, back: 1.25 });
    hemBand(k, sk, c, y.kneeY * 0.42 + hh * 0.1, y.kneeY * 0.42 + hh * 0.16, { gap: 42 });
    wideSleeves(k, a, { drop: 0.5, mouth: 0.16, to: 0.86, band: c, lining: b });
    for (const s of SIDES) for (let i = 0; i < 5; i++) piece(k, i % 2 ? shade(b, -0.06) : shade(b, 0.12)).cuff(s, y.upper + y.fore * (0.5 + i * 0.1), y.upper + y.fore * (0.62 + i * 0.1), t.armR(y.upper + y.fore * 0.7) + 0.012, t.armR(y.upper + y.fore * 0.8) + 0.009);
    for (let i = 0; i < 4; i++) belt(k, i % 2 ? c : shade(c, -0.14), { high: 0.13, off: 0.036 + (i % 2) * 0.006, mat: 'cloth', y: y.waistY + hh * (0.14 - i * 0.09), bulge: 0.012 });
    tails(k, c, sk, { at: 26, length: 1.2, width: 0.16 });
    // Scarf wound around the neck.
    for (let i = 0; i < 3; i++) { t.m.object().paint('cloth', i % 2 ? shade(b, -0.12) : shade(b, 0.06)).bind(B.CHEST).at(0, y.shoulderY + hh * (0.12 + i * 0.09), hh * 0.02, () => void t.m.ring(y.neckR + hh * (0.15 - i * 0.03), hh * 0.075, { seg: 24 }), [8 - i * 5, i * 40, i % 2 ? 5 : -5]); }
    piece(k, shade(b, 0.06)).ribbon([[150, y.shoulderY + hh * 0.1], [165, y.chestY], [170, y.waistY]], u => hh * mix(0.2, 0.34, u), { off: 0.06 });
    return {};
  },
  rags(k) {
    const { t, a, b, c, hh, r } = k, y = t.b, dull = (x: string): string => blend(x, '#7a6a52', 0.45);
    piece(k, dull(b)).shell({ from: y.hipY - y.H * 0.05, to: y.waistY + hh * 0.05, off: 0.01, nv: 5 });
    for (const s of SIDES) piece(k, dull(b)).leg(s, { to: s > 0 ? y.kneeY * 0.62 : y.kneeY * 0.86, r: q => t.legR(q) + 0.018, torn: 0.1 * y.H * 0.6, double: true });
    piece(k, dull(a)).shell({ from: y.waistY - hh * 0.05, to: neckline(k, 0.34, 40), off: 0.022 });
    const sk = piece(k, dull(a)).skirt({ hem: y.kneeY * 1.2, flare: hh * 0.24, folds: 7, depth: 0.016, off: 0.022, torn: 0.13 * y.H * 0.6, seed: r.int(0, 99) });
    sleeves(k, dull(a), { to: 0.62, end: 0.04, top: 0.024, torn: 0.09 });
    for (let i = 0; i < 6; i++) { const p = r.range(-80, 80), q = r.range(y.hipY - hh * 0.3, y.shoulderY - hh * 0.4), over = q > y.waistY ? undefined : sk; t.m.object().paint('cloth', dull(i % 2 ? c : shade(b, 0.2))); t.pin(p, q, q > y.waistY ? 0.03 : 0.008, () => void t.m.at(0, -hh * 0.08, 0, () => void t.m.box(hh * r.range(0.12, 0.2), hh * r.range(0.12, 0.18), 0.006), [0, 0, r.range(-20, 20)]), over); }
    piece(k, '#8a7448').shell({ from: y.waistY - hh * 0.03, to: y.waistY + hh * 0.03, off: 0.036, nv: 2, double: true });
    piece(k, '#8a7448').ribbon([[14, y.waistY], [18, y.waistY - hh * 0.5]], hh * 0.03, { over: sk, off: 0.02 });
    mantle(k, dull(c), { low: 0.5, flare: 0.1, torn: 0.16 });
    return { arm: (y.upper + y.fore) * 0.5, leg: y.kneeY * 1.1, feet: true };
  },
  tribal(k) {
    const { t, a, b, c, hh, fem } = k, y = t.b, m = t.m, bone = '#e4dcc4';
    m.object().paint('fur', blend(b, '#7a5a3c', 0.4)); const sk = t.skirt({ top: y.waistY - hh * 0.05, hem: y.kneeY * 1.2, flare: hh * 0.24, folds: 7, depth: 0.012, torn: 0.05, off: 0.016 });
    for (const p of [0, 180]) piece(k, a, 'leather').ribbon([[p, y.waistY - hh * 0.05], [p, y.hipY - hh * 0.3], [p, y.kneeY * 0.9]], u => hh * mix(0.34, 0.42, u), { over: sk, off: 0.022 });
    for (const [i, q] of [0.3, 0.55, 0.8].entries()) piece(k, i % 2 ? bone : c).ribbon([[-14, mix(y.waistY, y.kneeY, q)], [0, mix(y.waistY, y.kneeY, q) - hh * 0.06], [14, mix(y.waistY, y.kneeY, q)]], hh * 0.045, { over: sk, off: 0.036, seg: 6 });
    belt(k, shade(LEATHER, -0.1), { y: y.waistY - hh * 0.06, high: 0.14, off: 0.03 });
    if (fem || k.d.age === 'child') piece(k, a, 'leather').shell({ from: y.waistY - hh * 0.08, to: p => y.shoulderY - hh * (0.02 + 0.08 * Math.max(0, Math.cos(p))), off: 0.016 });
    else for (const [i, q] of [0.35, 0.6].entries()) for (const s of SIDES) piece(k, i ? c : shade(c, 0.3)).ribbon([[s * 12, mix(y.waistY, y.shoulderY, q)], [s * 40, mix(y.waistY, y.shoulderY, q + 0.1)], [s * 66, mix(y.waistY, y.shoulderY, q + 0.05)]], hh * 0.045, { off: 0.004, thick: 0.003 });
    m.object().paint('fur', blend(b, '#5e4630', 0.35)).bind(B.CHEST, B.UARM_L, 0.4).at(y.shoulderX * 0.86, y.shoulderY + hh * 0.07, -hh * 0.03, () => void m.ball(hh * 0.4, hh * 0.24, hh * 0.38, { lump: 0.35, seg: 18, frequency: 3.4 }), [0, 0, -20]);
    piece(k, shade(LEATHER, -0.1), 'leather').ribbon([[62, y.shoulderY], [10, y.chestY + hh * 0.05], [-40, y.waistY + hh * 0.15], [-80, y.waistY]], hh * 0.08, { off: 0.024 });
    for (let i = -4; i <= 4; i++) { m.object().paint('bone', i % 2 ? bone : c); t.pin(i * 9, y.shoulderY - hh * (0.2 - 0.013 * i * i), 0.03, () => void m.at(0, -hh * (i % 2 ? 0.05 : 0.1), 0, () => void m.cyl(0.002, hh * 0.024, hh * (i % 2 ? 0.07 : 0.13), 6))); }
    for (const s of SIDES) { piece(k, shade(LEATHER, 0.04), 'leather').cuff(s, y.upper + y.fore * 0.45, y.upper + y.fore * 0.96, t.armR(y.upper + y.fore * 0.4) + 0.008, y.wristR + 0.01); piece(k, c).cuff(s, y.upper * 0.5, y.upper * 0.58, t.armR(y.upper * 0.55) + 0.006); m.object().paint('fur', blend(b, '#7a5a3c', 0.4)); t.leg(s, { from: y.kneeY * 0.8, to: y.ankleY * 1.3, r: q => t.legR(q) + 0.02 + 0.006 * Math.sin(q * 90), double: true, nv: 8 }); for (const i of [0, 1]) piece(k, c).leg(s, { from: y.kneeY * (0.72 - i * 0.22), to: y.kneeY * (0.67 - i * 0.22), r: q => t.legR(q) + 0.03, nv: 2, double: true }); }
    return { arm: 0, leg: y.kneeY * 1.3, feet: true, chest: true };
  },
};

/** Dresses a body and says which skin is left to draw. */
export function buildOutfit(t: Tailor, d: CharacterDesign, outfit: OutfitId = d.outfit): Bare & { kit: Kit } {
  const a = d.colors[0] ?? '#6b5a48', b = d.colors[1] ?? shade(a, lightness(a) > 0.5 ? -0.45 : 0.4, -0.3), c = d.colors[2] ?? (lightness(a) > 0.5 ? '#8a3b34' : '#c49a4a');
  const kit: Kit = { t, d, r: rng(`outfit ${d.id}`), a: lightness(a) < 0.05 ? shade(a, 0.07) : a, b: lightness(b) < 0.05 ? shade(b, 0.07) : b, c: lightness(c) < 0.05 ? shade(c, 0.07) : c, fem: d.figure === 'feminine', hh: t.b.hh };
  t.m.roles = { primary: kit.a, secondary: kit.b, accent: kit.c };
  return { ...CUTS[outfit](kit), kit };
}
