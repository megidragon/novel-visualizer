/** Hats, bags, wings, horns and everything people carry in their hands. */
import type { CharacterDesign, HeldId } from '@nv/core';
import { rng, type Rng } from '@nv/core';
import { clamp, mix, smoothstep } from '../gfx/noise.ts';
import type { Mesher, P2, P3 } from '../gfx/mesher.ts';
import { MASQUERADE } from './face.ts';
import type { Cover } from './hair.ts';
import type { Skull } from './head.ts';
import { pauldrons } from './outfits.ts';
import { B } from './rig.ts';
import { DEG, Tailor, blend, lightness, shade } from './tailor.ts';

const SIDES = [1, -1];
const TAU = Math.PI * 2;

export const COVERS: Record<CharacterDesign['headwear'], Cover> = {
  none: 'none', hood: 'hood', crown: 'band', tiara: 'band', 'hair-crown': 'band', helmet: 'helmet', 'horned-helmet': 'helmet', kabuto: 'helmet', 'straw-hat': 'hat', 'wizard-hat': 'hat', 'top-hat': 'hat', fedora: 'hat', bowler: 'hat',
  cap: 'hat', beret: 'hat', bonnet: 'hat', turban: 'hat', headband: 'band', 'flower-crown': 'band', veil: 'hat', mask: 'band', headphones: 'band',
};

/** How far hats rise above the hair, in heads. */
export const RISE: Partial<Record<CharacterDesign['headwear'], number>> = {
  hood: 0.14, crown: 0.3, tiara: 0.1, 'hair-crown': 0.3, helmet: 0.16, 'horned-helmet': 0.4, kabuto: 0.5, 'straw-hat': 0.36, 'wizard-hat': 1.1, 'top-hat': 0.78, fedora: 0.34, bowler: 0.32, cap: 0.32, beret: 0.14, turban: 0.3,
};

/** The mask of a ball is painted with the face; the others are worn over it. */
const maskOf = (d: CharacterDesign): 'domino' | 'cloth' | 'fox' => (MASQUERADE.has(d.outfit) ? 'domino' : ['kimono', 'hakama', 'robe', 'tribal', 'priest', 'wizard'].includes(d.outfit) ? 'fox' : 'cloth');

interface Kit {
  t: Tailor;
  /** Translucent pieces go here. */
  sheer: Tailor;
  k: Skull;
  d: CharacterDesign;
  a: string;
  b: string;
  c: string;
  hh: number;
  r: Rng;
}

const profile = (m: Mesher, hh: number, points: P2[], sides = 28): void => void m.lathe(points.map(p => [p[0] * hh, p[1] * hh]), sides);

function flower(m: Mesher, size: number, color: string): void {
  m.object().paint('cloth', color);
  for (let i = 0; i < 5; i++) m.at(Math.sin(i * 1.2566) * size * 0.62, Math.cos(i * 1.2566) * size * 0.62, 0, () => void m.ball(size * 0.48, size * 0.48, size * 0.16, { seg: 7 }));
  m.paint('plain', '#f0c44a').at(0, 0, size * 0.1, () => void m.ball(size * 0.26, size * 0.26, size * 0.18, { seg: 6 }));
}

/* ------------------------------------------------------------------ */
/* Heads                                                               */
/* ------------------------------------------------------------------ */

type Draw = (k: Kit) => void;

const HATS: Record<CharacterDesign['headwear'], Draw> = {
  none() {},
  hood({ t, k, a, c, hh }) {
    const { m, b } = t, inner = shade(a, -0.35);
    const place = (u: number, v: number, off = 0): P3 => {
      const psi = mix(-142, 142, u) * DEG, beta = mix(-24, 90, v) * DEG, q = Math.cos(beta), back = smoothstep(0.35, 1, v);
      return [Math.sin(psi) * (0.5 * hh + off) * q, b.headY + hh * (0.03 - back * 0.12) + Math.cos(psi) * (0.63 * hh + off) * q, -hh * 0.03 - Math.sin(beta) * (hh * mix(0.66, 0.8, back) + off)];
    };
    const sew = (p: P3): void => { const w = smoothstep(b.headY - hh * 0.15, b.headY - hh * 0.55, p[1]) * 0.75; m.bindMany([[B.HEAD, 1 - w], [B.CHEST, w]]); };
    m.object().paint('cloth', a).grid(30, 14, (u, v) => place(u, v), { invert: true, before: sew });
    m.object().paint('cloth', inner).grid(30, 14, (u, v) => place(u, v, -0.012), { before: sew });
    const rim: P3[] = []; for (let i = 0; i <= 24; i++) rim.push(place(i / 24, 0));
    m.object().paint('cloth', c).tube(rim, hh * 0.032, { sides: 6, smooth: false, before: u => sew(rim[Math.round(u * 24)]) });
    // The cowl that joins hood and shoulders.
    m.object().paint('cloth', shade(a, -0.06)).grid(34, 7, (u, v) => {
      const p = (u * 2 - 1) * Math.PI, s = Math.sin(p), z = Math.cos(p), w = 1 - v;
      return [s * mix(b.neckR * 1.7, b.shoulderX + b.armR * 1.2, w ** 0.7), b.shoulderY + hh * (0.3 - 0.62 * w ** 1.5), z * (mix(b.neckR * 1.7, b.girth(b.shoulderY - hh * 0.2)[z > 0 ? 1 : 2] + hh * 0.13, w ** 0.6))];
    }, { closed: true, double: true, before: p => { const w = smoothstep(b.shoulderX * 0.8, b.shoulderX * 1.2, Math.abs(p[0])) * 0.5; m.bindMany([[B.CHEST, 1 - w], [p[0] > 0 ? B.UARM_L : B.UARM_R, w]]); } });
  },
  crown({ t, k, c, hh }) {
    const { m } = t, y = k.body.headY + hh * 0.31, n = 8;
    m.object().paint('gold').bind(B.HEAD).at(0, y, -hh * 0.03, () => {
      m.grid(64, 3, (u, v) => { const p = u * TAU, w = hh * (0.43 + v * 0.045), q = Math.abs(((u * n) % 1) * 2 - 1); return [Math.sin(p) * w, v * hh * (0.13 + 0.17 * q ** 1.6), Math.cos(p) * w * 1.08]; }, { closed: true, double: true });
      m.object().paint('gold').at(0, 0.012, 0, () => void m.ring(hh * 0.435, hh * 0.026, { seg: 32, sides: 6 }), 0, [1, 1, 1.08]);
      for (let i = 0; i < n; i++) { const p = (i / n) * TAU; m.object().paint({ mat: 'crystal', color: i % 2 ? c : '#e8f2f8' }).at(Math.sin(p) * hh * 0.455, hh * 0.075, Math.cos(p) * hh * 0.49, () => void m.ball(hh * 0.042, hh * 0.05, hh * 0.03, { seg: 8 }), (p / DEG)); }
    }, [-7, 0, 0]);
  },
  tiara({ t, k, c, hh }) {
    const { m } = t, points: P3[] = [];
    for (let i = 0; i <= 20; i++) { const u = i / 20; points.push(k.high(mix(-92, 92, u), 0.27 + 0.05 * Math.sin(u * Math.PI), hh * 0.075)); }
    m.object().paint('silver').bind(B.HEAD).tube(points, hh * 0.016, { sides: 6, smooth: false });
    for (let i = -3; i <= 3; i++) { const p = k.high(i * 11, 0.32 - Math.abs(i) * 0.006, hh * 0.08), h = hh * (0.17 - Math.abs(i) * 0.035); m.object().paint('silver').at(p[0], p[1], p[2], () => void m.slab([[-hh * 0.035, 0], [hh * 0.035, 0], [0, h]], hh * 0.018), [-14, i * 11, 0]); if (!(i % 2)) m.object().paint({ mat: 'crystal', color: c }).at(p[0], p[1] + h * 0.45, p[2] + hh * 0.01, () => void m.ball(hh * 0.03, hh * 0.04, hh * 0.02, { seg: 8 })); }
  },
  'hair-crown'({ t, k, d, c, hh }) {
    const { m } = t, tied = d.hair === 'topknot', y = k.body.headY + hh * (tied ? 0.58 : 0.5);
    m.object().paint('gold').bind(B.HEAD).at(0, y, -hh * 0.08, () => {
      if (!tied) { m.paint('hair', d.hairColor); m.at(0, hh * 0.1, 0, () => void m.ball(hh * 0.12, hh * 0.13, hh * 0.12, { seg: 12 })); m.object().paint('gold'); }
      m.grid(40, 4, (u, v) => { const p = u * TAU, w = hh * (0.13 + v * 0.05 + 0.01 * Math.cos(u * TAU * 5)); return [Math.sin(p) * w, v * hh * (0.12 + 0.07 * Math.max(0, Math.cos(p)) + 0.05 * Math.abs(Math.sin(u * TAU * 2.5))), Math.cos(p) * w]; }, { closed: true, double: true });
      m.object().paint('gold').at(-hh * 0.3, hh * 0.1, 0, () => void m.cyl(hh * 0.014, hh * 0.014, hh * 0.6, 6), [0, 0, -90]);
      m.object().paint({ mat: 'crystal', color: c }).at(0, hh * 0.13, hh * 0.18, () => void m.ball(hh * 0.035, hh * 0.05, hh * 0.025, { seg: 8 }));
    });
  },
  helmet({ t, sheer, k, d, b, c, hh }) {
    const { m } = t, y = k.body.headY;
    if (d.outfit === 'spacesuit' || d.outfit === 'cyber') {
      m.object().paint('plain', '#dfe3e8').bind(B.HEAD);
      m.grid(26, 12, (u, v) => k.at(mix(74, 286, u), mix(0.08, 1, v), hh * 0.15), { double: true });
      m.object().paint('plain', b).at(0, y - hh * 0.02, 0, () => { for (const s of SIDES) m.at(s * hh * 0.53, 0, -hh * 0.03, () => void m.cyl(hh * 0.13, hh * 0.11, hh * 0.07, 14), [0, 0, -s * 90]); });
      sheer.m.setId(0).paint('glass', '#9fd8ee').bind(B.HEAD).grid(24, 12, (u, v) => k.at(mix(-76, 76, u), mix(0.08, 1, v), hh * 0.145));
      return;
    }
    const steel = blend('#aab2bc', b, 0.12);
    m.object().paint('steel', steel).bind(B.HEAD).grid(40, 10, (u, v) => k.high(u * 360, mix(0.1, 0.5, Math.sin(v * Math.PI * 0.5)), hh * (0.075 + 0.02 * v)), { closed: true });
    m.object().paint('steel', shade(steel, -0.1)).grid(30, 7, (u, v) => { const p = mix(50, 310, u), q = k.high(p, mix(-0.44, 0.12, v), hh * (0.07 + 0.09 * (1 - v) ** 2 * smoothstep(90, 160, 180 - Math.abs(180 - p)))); return q; }, { double: true });
    m.object().paint('gold', lightness(c) > 0.3 ? c : '#c79a3e').grid(40, 2, (u, v) => k.high(u * 360, mix(0.085, 0.15, v), hh * 0.095), { closed: true, double: true });
    m.object().paint('steel', shade(steel, 0.12)); const n = k.high(0, 0.02, hh * 0.09); m.at(n[0], n[1] - hh * 0.16, n[2], () => void m.box(hh * 0.06, hh * 0.26, hh * 0.03, { bevel: 0.004, taper: 1.3 }));
    for (let i = 0; i < 9; i++) { const u = i / 8, p = k.at(u < 0.4 ? 0 : 180, u < 0.4 ? mix(0.82, 1, u / 0.4) : mix(1, 0.62, (u - 0.4) / 0.6), hh * 0.09); m.object().paint('fur', i % 2 ? c : shade(c, 0.12)); t.blade([0, 1, 2, 3, 4].map((j): P3 => [p[0], p[1] + hh * (0.09 * j * (1 - u * 0.75)) , p[2] - hh * (0.035 * j * j * 0.5 + u * 0.06 * j)]), () => [1, 0, 0], q => hh * 0.09 * (1 - q * 0.75), () => hh * 0.035); }
  },
  'horned-helmet'({ t, k, b, hh }) {
    const { m } = t, iron = blend('#6f747c', b, 0.1);
    m.object().paint('iron', iron).bind(B.HEAD).grid(40, 10, (u, v) => k.high(u * 360, mix(0.13, 0.5, Math.sin(v * Math.PI * 0.5)), hh * (0.075 + 0.04 * v)), { closed: true });
    m.object().paint('bronze').grid(40, 2, (u, v) => k.high(u * 360, mix(0.1, 0.2, v), hh * 0.095), { closed: true, double: true });
    for (const p of [0, 90, 180, 270]) { m.object().paint('bronze'); t.blade([0, 1, 2, 3, 4, 5].map((i): P3 => k.at(p, mix(0.72, 1, i / 5), hh * (0.085 + 0.035 * (i / 5)))), (_u, q) => k.out(q), () => hh * 0.035, () => hh * 0.018); }
    m.object().paint('fur', '#7a6248').grid(40, 3, (u, v) => k.high(u * 360, mix(0.03, 0.12, v), hh * (0.08 + 0.03 * Math.sin(v * Math.PI) + 0.01 * Math.sin(u * 150))), { closed: true, double: true });
    for (const s of SIDES) { const q = k.high(s * 88, 0.24, hh * 0.09); m.object().paint('bone', '#e2d6b8').tube([q, [q[0] + s * hh * 0.26, q[1] + hh * 0.02, q[2]], [q[0] + s * hh * 0.46, q[1] + hh * 0.22, q[2] + hh * 0.03], [q[0] + s * hh * 0.44, q[1] + hh * 0.52, q[2] + hh * 0.08]], u => hh * 0.1 * (1 - u) ** 0.8 + 0.001, { sides: 9 }); m.object().paint('bronze').at(q[0] + s * hh * 0.02, q[1], q[2], () => void m.ring(hh * 0.105, hh * 0.028, { seg: 14, sides: 6 }), [0, 0, 90]); }
  },
  kabuto({ t, k, a, c, hh }) {
    const { m } = t, plate = lightness(a) > 0.55 ? shade(a, -0.4) : a, gold = '#cfa143';
    m.object().paint('plain', plate).pattern_('metal', 0.55).bind(B.HEAD).grid(48, 10, (u, v) => k.high(u * 360, mix(0.12, 0.5, Math.sin(v * Math.PI * 0.5)), hh * (0.085 + 0.045 * v + 0.007 * Math.cos(u * TAU * 16))), { closed: true });
    for (let i = 0; i < 4; i++) { m.object().paint('scales', i % 2 ? shade(plate, 0.1) : plate).grid(30, 2, (u, v) => { const q = k.high(mix(62, 298, u), 0.12, hh * (0.09 + (i + 1 - v) * 0.085)); return [q[0], k.body.headY + hh * (0.12 - (i + 1 - v) * 0.13), q[2]]; }, { double: true }); m.object().paint('cloth', c).grid(30, 1, (u, v) => { const q = k.high(mix(62, 298, u), 0.12, hh * (0.097 + (i + 1 - v * 0.2) * 0.085)); return [q[0], k.body.headY + hh * (0.12 - (i + 1 - v * 0.2) * 0.13), q[2]]; }, { double: true }); }
    m.object().paint('plain', plate).pattern_('metal', 0.5).grid(18, 3, (u, v) => { const q = k.high(mix(-62, 62, u), 0.14, hh * (0.09 + (1 - v) * 0.17)); return [q[0], q[1] - hh * 0.05 * (1 - v), q[2]]; }, { double: true });
    for (const s of SIDES) { const q = k.high(s * 60, 0.1, hh * 0.13); m.object().paint('cloth', c).at(q[0], q[1], q[2], () => void m.box(hh * 0.16, hh * 0.2, 0.012, { bevel: 0.004 }), [0, s * 24, s * -12]); }
    const f = k.high(0, 0.2, hh * 0.14), moon: P2[] = []; for (let i = 0; i <= 14; i++) { const p = mix(-128, 128, i / 14) * DEG; moon.push([Math.sin(p) * hh * 0.4, -Math.cos(p) * hh * 0.4 + hh * 0.36]); } for (let i = 14; i >= 0; i--) { const p = mix(-128, 128, i / 14) * DEG; moon.push([Math.sin(p) * hh * 0.32, -Math.cos(p) * hh * 0.29 + hh * 0.4]); }
    m.object().paint('gold', gold).at(f[0], f[1], f[2], () => void m.slab(moon, 0.012), [-10, 0, 0]);
    m.object().paint('gold', gold).at(f[0], f[1] + hh * 0.02, f[2] + 0.01, () => void m.ball(hh * 0.06, hh * 0.06, hh * 0.03, { seg: 10 }));
  },
  'straw-hat'({ t, k, c, hh }) {
    const { m, b } = t, y = k.body.headY + hh * 0.13;
    m.object().paint('thatch', '#c9a864').bind(B.HEAD).at(0, y, -hh * 0.02, () => { profile(m, hh, [[0.99, 0], [0.5, 0.31], [0, 0.6]], 32); m.paint('thatch', '#9a7c46'); profile(m, hh, [[0, 0.55], [0.48, 0.28], [0.99, -0.012]], 32); m.object().paint('wood', '#8a6a3a'); m.at(0, -0.004, 0, () => void m.ring(hh * 0.99, hh * 0.018, { seg: 36, sides: 5 })); m.at(0, hh * 0.58, 0, () => void m.ball(hh * 0.05, hh * 0.04)); }, [-5, 0, 0]);
    for (const s of SIDES) m.object().paint('cloth', c).tube([[s * hh * 0.42, y + hh * 0.05, 0], [s * hh * 0.37, b.headY - hh * 0.25, hh * 0.08], [0, b.headY - hh * 0.54, hh * 0.13]], hh * 0.013, { sides: 5 });
  },
  'wizard-hat'({ t, k, a, c, hh, r }) {
    const { m } = t, y = k.body.headY + hh * 0.2, s = r.chance(0.5) ? 1 : -1;
    m.object().paint('cloth', a).bind(B.HEAD).at(0, y, -hh * 0.03, () => {
      m.grid(40, 3, (u, v) => { const p = u * TAU, w = hh * mix(0.92, 0.4, v); return [Math.sin(p) * w, hh * (0.05 * Math.sin(p * 2 + 1) * (1 - v) - 0.06 * (1 - v) + 0.02), Math.cos(p) * w]; }, { closed: true, double: true });
      const path: P3[] = [[0, 0, 0], [0, hh * 0.45, -hh * 0.03], [s * hh * 0.06, hh * 0.85, -hh * 0.15], [s * hh * 0.3, hh * 1.12, -hh * 0.36], [s * hh * 0.52, hh * 1.08, -hh * 0.5]];
      m.tube(path, u => hh * mix(0.45, 0.02, u ** 0.72) * (1 + 0.05 * Math.sin(u * 26)), { sides: 20, seg: 18, caps: false });
      m.object().paint('leather', c).at(0, hh * 0.02, 0, () => void m.cyl(hh * 0.462, hh * 0.425, hh * 0.12, 26));
      m.object().paint('gold').at(0, hh * 0.08, hh * 0.45, () => void m.ring(hh * 0.055, hh * 0.017, { seg: 4, sides: 5 }), [90, 45, 0]);
    }, [-9, 0, 0]);
  },
  'top-hat'({ t, k, a, c, hh }) {
    const { m } = t, felt = lightness(a) > 0.4 ? '#26222a' : shade(a, -0.2);
    m.object().paint({ mat: 'cloth', color: felt, gloss: 0.3 }).bind(B.HEAD).at(0, k.body.headY + hh * 0.22, -hh * 0.03, () => { profile(m, hh, [[0.44, 0.0], [0.64, -0.01], [0.68, 0.045], [0.65, 0.05], [0.43, 0.03], [0.41, 0.35], [0.46, 0.76], [0.45, 0.78], [0, 0.79]], 32); m.object().paint('cloth', c).at(0, hh * 0.03, 0, () => void m.cyl(hh * 0.438, hh * 0.424, hh * 0.12, 30)); }, [-6, 0, 4]);
  },
  fedora({ t, k, a, c, hh }) {
    const { m } = t, felt = shade(a, -0.15);
    m.object().paint('cloth', felt).bind(B.HEAD).at(0, k.body.headY + hh * 0.2, -hh * 0.02, () => {
      m.grid(40, 4, (u, v) => { const p = u * TAU, w = hh * mix(0.72, 0.42, v), z = Math.cos(p); return [Math.sin(p) * w * 0.94, hh * ((1 - v) * (0.1 * Math.abs(Math.sin(p)) - 0.07 * Math.max(0, z)) + 0.01), z * w * 1.08]; }, { closed: true, double: true });
      m.grid(36, 9, (u, v) => { const p = u * TAU, q = Math.sin(v * Math.PI * 0.5), w = hh * (v < 0.85 ? mix(0.43, 0.36, v) : mix(0.36, 0, (v - 0.85) / 0.15)), z = Math.cos(p), dent = hh * 0.09 * smoothstep(0.7, 1, v) * Math.exp(-((Math.sin(p) * w) ** 2) / (hh * 0.09) ** 2); return [Math.sin(p) * w * (1 - 0.16 * v * Math.max(0, z)), hh * 0.44 * q ** 0.9 - dent + hh * 0.03 * v * z, z * w * 1.1]; }, { closed: true });
      m.object().paint('cloth', c).at(0, hh * 0.015, 0, () => void m.cyl(hh * 0.44, hh * 0.425, hh * 0.11, 30), 0, [1, 1, 1.09]);
    }, [-3, 0, 5]);
  },
  bowler({ t, k, a, c, hh }) {
    const { m } = t, felt = lightness(a) > 0.45 ? '#2c2624' : shade(a, -0.15);
    m.object().paint('cloth', felt).bind(B.HEAD).at(0, k.body.headY + hh * 0.2, -hh * 0.02, () => { profile(m, hh, [[0.43, 0], [0.57, -0.02], [0.63, 0.045], [0.6, 0.06], [0.43, 0.025], [0.43, 0.2], [0.39, 0.33], [0.27, 0.42], [0, 0.45]], 32); m.object().paint('cloth', c).at(0, hh * 0.02, 0, () => void m.cyl(hh * 0.44, hh * 0.436, hh * 0.09, 30)); }, [-4, 0, 3]);
  },
  cap({ t, k, d, a, b, c, hh }) {
    const { m } = t, officer = ['uniform', 'suit', 'coat'].includes(d.outfit), y = k.body.headY + hh * 0.19;
    m.object().paint('cloth', officer ? a : c).bind(B.HEAD).at(0, y, -hh * 0.02, () => {
      if (officer) { profile(m, hh, [[0.43, 0], [0.43, 0.13], [0.61, 0.3], [0.6, 0.36], [0.34, 0.43], [0, 0.45]], 32); m.object().paint('cloth', b).at(0, 0, 0, () => void m.cyl(hh * 0.44, hh * 0.44, hh * 0.12, 30)); m.object().paint('gold').at(0, hh * 0.17, hh * 0.48, () => void m.ball(hh * 0.06, hh * 0.07, hh * 0.025, { seg: 10 }), [-30, 0, 0]); }
      else { m.grid(32, 8, (u, v) => { const p = u * TAU, w = hh * 0.455 * Math.cos(v * Math.PI * 0.5) ** 0.7; return [Math.sin(p) * w, hh * 0.42 * Math.sin(v * Math.PI * 0.5), Math.cos(p) * w * 1.05]; }, { closed: true }); m.paint('cloth', b).at(0, hh * 0.425, 0, () => void m.ball(hh * 0.035)); }
      m.object().paint(officer ? { mat: 'plain', color: '#17161a', gloss: 0.6 } : { mat: 'cloth', color: officer ? b : shade(c, -0.12) }).grid(18, 5, (u, v) => { const p = mix(-68, 68, u) * DEG, w = hh * (0.44 + v * mix(0.04, 0.36, Math.cos(p) ** 1.1)); return [Math.sin(p) * w * (1 - v * 0.08), hh * (0.03 - v * (officer ? 0.2 : 0.1) + 0.05 * (1 - Math.cos(p * 1.2)) * -1), Math.cos(p) * w * 1.03]; }, { double: true });
    }, [-5, 0, 0]);
  },
  beret({ t, k, c, hh, r }) {
    const { m } = t, s = r.chance(0.5) ? 1 : -1;
    // A soft disc gathered into a band: high over one temple, hanging over the other ear.
    m.object().paint('cloth', c).bind(B.HEAD).at(0, k.body.headY + hh * 0.27, -hh * 0.05, () => {
      m.grid(44, 14, (u, v) => {
        const p = u * TAU, sx = Math.sin(p) * s, z = Math.cos(p), hang = 0.5 + 0.5 * sx, back = 0.5 - 0.5 * z;
        const out = mix(0.54, 0.62, hang) + back * 0.05, fold = 0.012 * Math.sin(p * 9) * smoothstep(0.5, 0.1, v);
        // From the band out to the rim, and over the top to the middle.
        const w = v < 0.36 ? mix(0.46, out, Math.sin((v / 0.36) * Math.PI * 0.5)) : out * Math.cos(((v - 0.36) / 0.64) * Math.PI * 0.5) ** 0.8;
        const y = v < 0.36 ? mix(0, 0.13, v / 0.36) : mix(0.13, 0.35, Math.sin(((v - 0.36) / 0.64) * Math.PI * 0.5) ** 0.62);
        const drop = -0.2 * hang ** 2 * smoothstep(0.1, 0.36, v) * smoothstep(1, 0.42, v);
        return [sx * s * hh * (w + fold), hh * (y + drop + fold), z * hh * (w + fold) * 1.02];
      }, { closed: true, double: true });
      m.at(0, hh * 0.34, 0, () => void m.cyl(hh * 0.014, hh * 0.01, hh * 0.08, 6));
    }, [-7, 0, s * -7]);
    m.object().paint('cloth', shade(c, -0.25)).grid(36, 2, (u, v) => k.high(u * 360, mix(0.22, 0.33, v), hh * 0.085), { closed: true, double: true });
  },
  bonnet({ t, k, hh, c }) {
    const { m } = t;
    m.object().paint('cloth', '#f2ede2').bind(B.HEAD).grid(30, 10, (u, v) => k.at(mix(66, 294, u), mix(0.42, 1, v), hh * (0.08 + 0.09 * Math.sin(v * 2.6))), { double: true });
    m.grid(60, 2, (u, v) => { const p = mix(-118, 118, u) * DEG, w = hh * (0.47 + 0.13 * v), z = 0.06 + v * 0.1 + 0.022 * Math.sin(u * 95); return [Math.sin(p) * w * 0.93, k.body.headY + Math.cos(p) * w + hh * 0.03, hh * z]; }, { double: true });
    m.object().paint('cloth', c).grid(40, 1, (u, v) => { const p = mix(-116, 116, u) * DEG, w = hh * 0.485; return [Math.sin(p) * w * 0.94, k.body.headY + Math.cos(p) * w + hh * 0.03, hh * mix(-0.02, 0.055, v)]; }, { double: true });
  },
  turban({ t, k, a, b, c, hh }) {
    const { m } = t, cloth = lightness(b) > 0.35 ? b : a;
    m.bind(B.HEAD);
    for (let i = 0; i < 6; i++) { const y = 0.2 + i * 0.062, w = 0.46 - (i * i) * 0.0075; m.object().paint('cloth', i % 2 ? shade(cloth, -0.1) : cloth).at(0, k.body.headY + hh * y, -hh * 0.04, () => void m.ring(hh * w, hh * 0.085, { seg: 30, sides: 8 }), [i % 2 ? 9 : -9, i * 40, i % 2 ? 7 : -7]); }
    m.object().paint('cloth', shade(cloth, 0.08)).at(0, k.body.headY + hh * 0.48, -hh * 0.04, () => void m.ball(hh * 0.33, hh * 0.17, hh * 0.33, { seg: 18 }));
    const q = k.high(0, 0.3, hh * 0.17); m.object().paint('gold').at(q[0], q[1], q[2], () => void m.ball(hh * 0.075, hh * 0.09, hh * 0.03, { seg: 12 })); m.object().paint({ mat: 'crystal', color: c }).at(q[0], q[1], q[2] + hh * 0.025, () => void m.ball(hh * 0.045, hh * 0.055, hh * 0.025, { seg: 10 }));
    m.object().paint('fur', shade(c, 0.2)); t.blade([0, 1, 2, 3, 4, 5].map((i): P3 => [q[0], q[1] + hh * 0.075 * i, q[2] - hh * 0.012 * i * i]), () => [0, 0, 1], u => hh * 0.07 * Math.sin((u * 0.9 + 0.1) * Math.PI) + 0.001, () => hh * 0.02);
  },
  headband({ t, k, c, hh }) {
    const { m } = t;
    m.object().paint('cloth', c).bind(B.HEAD).grid(44, 2, (u, v) => k.high(u * 360, mix(0.14, 0.23, v) - 0.05 * (1 - Math.cos(u * TAU)) * 0.5, hh * 0.085), { closed: true, double: true });
    for (const s of SIDES) { m.object().paint('cloth', s > 0 ? c : shade(c, -0.12)); t.blade(Tailor.even([k.high(180, 0.1, hh * 0.09), k.high(180 + s * 8, -0.05, hh * 0.2), [s * hh * 0.16, k.body.headY - hh * 0.5, -hh * 0.72], [s * hh * 0.24, k.body.headY - hh * 1.2, -hh * 0.86]], 10), () => [0, 0, -1], () => hh * 0.055, () => hh * 0.01, (_u, p) => { const y = (p[1] - k.body.headY) / hh, a = smoothstep(0.02, -0.4, y), q = smoothstep(-0.6, -1.1, y); m.bindMany([[B.HEAD, 1 - a], [B.HAIR1, a * (1 - q)], [B.HAIR2, a * q]]); }); }
  },
  'flower-crown'({ t, k, b, c, hh, r }) {
    const { m } = t, colors = [c, '#f4efe4', blend(c, '#ffffff', 0.45), b];
    m.bind(B.HEAD).object().paint('leaf', '#5c7d44').grid(40, 5, (u, v) => { const p = k.high(u * 360, 0.27, hh * (0.095 + 0.03 * Math.cos(v * TAU))); return [p[0], p[1] + hh * 0.03 * Math.sin(v * TAU), p[2]]; }, { closed: true, invert: true });
    for (let i = 0; i < 13; i++) { const phi = i * 27.7, p = k.high(phi, 0.28 + r.range(-0.015, 0.02), hh * 0.13), size = hh * (i % 3 ? 0.07 : 0.1); m.at(p[0], p[1], p[2], () => { flower(m, size, colors[i % 4]); m.object().paint('leaf', '#6d8f4c').at(size * 0.9, -size * 0.3, -size * 0.2, () => void m.ball(size * 0.6, size * 0.24, size * 0.1, { seg: 6 }), [0, 0, 24]); }, [-16, phi, r.range(-20, 20)]); }
  },
  veil({ t, k, b, c, hh }) {
    const { m, b: body } = t, cloth = lightness(b) > 0.4 ? b : shade(b, 0.55, -0.4), end = -1.75;
    m.object().paint('cloth', cloth).grid(40, 18, (u, v) => {
      const phi = mix(58, 302, u), y = v > 0.62 ? 0 : mix(end, 0.0, v / 0.62), fold = 0.013 * Math.cos(phi * DEG * 16) * smoothstep(0.2, -0.6, y);
      if (v > 0.62) return k.at(phi, mix(0.5, 1, (v - 0.62) / 0.38), hh * 0.1);
      const p = k.at(phi, 0.5, hh * (0.1 + fold)), q = smoothstep(0, -1, y), at = body.headY + y * hh, z = -(body.girth(Math.min(at, body.shoulderY - hh * 0.05))[2] + hh * 0.29);
      return [p[0] * mix(1, 1.5, q), at, mix(p[2], Math.cos(phi * DEG) > -0.2 ? -hh * 0.12 : z, q) - fold * hh * 2];
    }, { double: true, before: p => { const y = (p[1] - body.headY) / hh, a = smoothstep(0.0, -0.6, y); m.bindMany([[B.HEAD, 1 - a], [B.CHEST, a * 0.5], [B.HAIR1, a * 0.5]]); } });
    const band: P3[] = []; for (let i = 0; i <= 18; i++) band.push(k.high(mix(-80, 80, i / 18), 0.25, hh * 0.09)); m.object().paint('gold').bind(B.HEAD).tube(band, hh * 0.018, { sides: 6, smooth: false });
    const q = k.high(0, 0.22, hh * 0.1); m.object().paint({ mat: 'crystal', color: c }).at(q[0], q[1], q[2], () => void m.ball(hh * 0.035, hh * 0.055, hh * 0.025, { seg: 8 }));
  },
  mask({ t, k, d, b, c, hh }) {
    const { m } = t, kind = maskOf(d);
    m.bind(B.HEAD);
    if (kind === 'cloth') m.object().paint('cloth', shade(b, -0.2)).grid(28, 8, (u, v) => { const phi = mix(-96, 96, u); return k.high(phi, mix(-0.49, mix(-0.12, -0.03, (Math.abs(phi) / 96) ** 1.6), v), hh * (0.022 + 0.05 * Math.exp(-((phi / 14) ** 2)) * smoothstep(0.35, 0.8, v))); }, { double: true });
    if (kind !== 'fox') return;
    const at = (phi: number, y: number, off = 0): P3 => k.high(phi, y, hh * (0.045 + off + 0.11 * Math.exp(-((phi / 13) ** 2) - ((y + 0.2) / 0.1) ** 2)));
    m.object().paint({ mat: 'plain', color: '#f3eee4', gloss: 0.35 }).grid(30, 16, (u, v) => { const y = mix(-0.47, 0.33, v); return at(mix(-1, 1, u) * mix(40, 66, smoothstep(-0.47, -0.05, y)), y); }, { double: true });
    for (const s of SIDES) {
      m.object().paint('plain', '#f3eee4'); const e = k.high(s * 34, 0.33, hh * 0.06); t.blade([0, 1, 2, 3, 4].map((i): P3 => [e[0] + s * hh * 0.025 * i, e[1] + hh * 0.075 * i, e[2] - hh * 0.01 * i]), () => [0, 0, 1], u => hh * 0.1 * (1 - u ** 1.3) + 0.001, () => hh * 0.03);
      m.object().paint('plain', '#b8322c'); t.blade([0, 1, 2, 3, 4].map((i): P3 => [e[0] + s * hh * 0.024 * i, e[1] + hh * (0.02 + 0.06 * i), e[2] + hh * 0.025 - hh * 0.008 * i]), () => [0, 0, 1], u => hh * 0.05 * (1 - u ** 1.3) + 0.001, () => hh * 0.012);
      const line = (p: [number, number][], w: number, color: string): void => { m.object().paint('plain', color); t.blade(Tailor.even(p.map(q => at(s * q[0], q[1], 0.012)), 8), (_u, q) => k.out(q), u => hh * w * Math.sin((u * 0.86 + 0.1) * Math.PI), () => hh * 0.008); };
      line([[13, -0.08], [27, -0.03], [43, 0.03]], 0.036, '#17121a'); line([[11, 0.0], [27, 0.075], [46, 0.12]], 0.026, '#b8322c'); line([[30, -0.2], [42, -0.17], [54, -0.16]], 0.013, c); line([[30, -0.25], [42, -0.24], [52, -0.24]], 0.013, c);
    }
    m.object().paint('plain', '#1c1418'); const n = at(0, -0.2, 0.015); m.at(n[0], n[1], n[2], () => void m.ball(hh * 0.028, hh * 0.022, hh * 0.02, { seg: 8 }));
  },
  headphones({ t, k, c, hh }) {
    const { m } = t, band: P3[] = []; for (let i = 0; i <= 16; i++) { const p = mix(-90, 90, i / 16) * DEG; band.push([Math.sin(p) * hh * 0.49, k.body.headY + hh * 0.02 + Math.cos(p) * hh * 0.63, -hh * 0.05]); }
    m.object().paint({ mat: 'plain', color: '#2b2c33', gloss: 0.4 }).bind(B.HEAD).tube(band, hh * 0.035, { sides: 8, smooth: false, flat: 0.6 });
    for (const s of SIDES) { m.object().paint('plain', '#2b2c33').at(s * hh * 0.42, k.body.headY + hh * 0.01, -hh * 0.04, () => { void m.cyl(hh * 0.15, hh * 0.14, hh * 0.11, 18); m.object().paint({ mat: 'neon', color: c, glow: 0.8 }).at(0, hh * 0.112, 0, () => void m.ring(hh * 0.09, hh * 0.018, { seg: 18, sides: 5 })); }, [0, 0, -s * 90]); }
  },
};

/* ------------------------------------------------------------------ */
/* Accessories and traits                                              */
/* ------------------------------------------------------------------ */

const bindTail = (m: Mesher, u: number): void => {
  const q = clamp(u * 3, 0, 2.999), i = Math.floor(q), f = q - i;
  m.bindMany([[B.TAIL1 + i, 1 - Math.max(0, f - 0.6)], [B.TAIL1 + Math.min(2, i + 1), Math.max(0, f - 0.6)], ...(u < 0.08 ? ([[B.HIPS, 1 - u / 0.08]] as [number, number][]) : [])]);
};
const capeBones = (t: Tailor, y: number): [number, number][] => {
  const { b } = t, long = b.shoulderY - b.hh * 0.1, p = clamp((long - y) / long, 0, 1), one = smoothstep(-0.02, 0.1, p), two = smoothstep(0.22, 0.42, p), three = smoothstep(0.54, 0.74, p);
  return [[B.CHEST, 1 - one], [B.CAPE1, one * (1 - two)], [B.CAPE2, two * (1 - three)], [B.CAPE3, three]];
};

const ACCESSORY: Record<CharacterDesign['accessories'][number], Draw> = {
  cape({ t, a, b, c, hh, d }) {
    const { m, b: y } = t, color = Math.abs(lightness(b) - lightness(a)) < 0.12 && d.outfit !== 'armor' ? c : b, end = y.kneeY * 0.42, back = y.girth(y.shoulderY - hh * 0.2)[2];
    const place = (u: number, v: number, off: number): P3 => {
      const x = u * 2 - 1, q = 1 - v, wide = mix(y.shoulderX + y.armR * 0.7, y.shoulderX * 1.75, q ** 0.8), at = mix(y.shoulderY + hh * 0.2, end, q ** 1.05), hug = smoothstep(0.16, 0, q);
      const fold = (Math.cos(x * 13 + 0.6) * 0.034 + Math.cos(x * 24) * 0.008) * smoothstep(0.08, 0.6, q);
      return [mix(x * wide, Math.sin(x * 1.75) * y.neckR * 1.55, hug), at, mix(-back - hh * (0.13 + q * 0.42) + Math.abs(x) ** 2.4 * hh * mix(0.4, 0.62, q) + fold, -Math.cos(x * 1.75) * y.neckR * 1.5 + (Math.abs(x) > 0.85 ? hh * 0.03 : 0), hug) - off];
    };
    m.object().paint('cloth', color).grid(34, 16, (u, v) => place(1 - u, v, 0.004), { before: p => void m.bindMany(capeBones(t, p[1])) });
    m.object().paint('cloth', shade(c, -0.15)).grid(34, 16, (u, v) => place(u, v, -0.004), { before: p => void m.bindMany(capeBones(t, p[1])) });
    m.object().paint('cloth', c).bind(B.CHEST).at(0, y.shoulderY + hh * 0.17, -hh * 0.02, () => void m.ring(y.neckR * 1.65, hh * 0.05, { seg: 22, sides: 7 }), [14, 0, 0]);
    for (const s of SIDES) { m.object().paint('gold'); t.pin(s * 34, y.shoulderY + hh * 0.05, 0.045, () => void m.ball(hh * 0.055, hh * 0.055, hh * 0.03, { seg: 10 })); }
    m.object().paint('gold'); t.ribbon([[-34, y.shoulderY + hh * 0.05], [0, y.shoulderY - hh * 0.08], [34, y.shoulderY + hh * 0.05]], hh * 0.025, { off: 0.05, seg: 10 });
  },
  scarf({ t, c, hh }) {
    const { m, b: y } = t;
    for (let i = 0; i < 2; i++) m.object().paint('cloth', i ? shade(c, 0.07) : c).bind(B.CHEST, B.NECK, 0.35 * i).at(0, y.shoulderY + hh * (0.18 + i * 0.1), hh * 0.015, () => void m.ring(y.neckR + hh * (0.12 - i * 0.02), hh * 0.075, { seg: 24 }), [10 - i * 8, 0, i ? 5 : -4]);
    for (const s of SIDES) { m.object().paint('cloth', s > 0 ? c : shade(c, -0.1)); const back = y.girth(y.shoulderY - hh * 0.2)[2]; t.blade(Tailor.even([[s * hh * 0.08, y.shoulderY + hh * 0.2, -y.neckR - hh * 0.1], [s * hh * 0.18, y.shoulderY - hh * 0.2, -back - hh * 0.12], [s * hh * 0.26, y.waistY + hh * 0.2, -back - hh * 0.2], [s * hh * 0.34, y.hipY - hh * (s > 0 ? 0.4 : 0.1), -back - hh * 0.26]], 14), () => [0, 0, -1], u => hh * mix(0.09, 0.15, u), () => hh * 0.018, (_u, p) => void m.bindMany(capeBones(t, p[1]))); }
  },
  glasses({ t, k, d, hh, r }) {
    const { m } = t, square = r.chance(0.45), wire = r.chance(0.5), eye = -0.055 - (d.age === 'child' ? 0.035 : 0);
    m.object().paint({ mat: 'plain', color: wire ? '#a78a4a' : '#231f24', gloss: 0.5 }).bind(B.HEAD);
    const z = k.high(0, eye, hh * 0.035)[2];
    for (const s of SIDES) {
      const p = k.high(s * 26, eye, 0); m.at(p[0], p[1], z - hh * 0.035, () => void m.at(0, 0, 0, () => { if (square) m.tube([[-0.13, -0.08, 0], [0.13, -0.08, 0], [0.14, 0.08, 0], [-0.14, 0.08, 0], [-0.13, -0.08, 0]].map(q => [q[0] * hh, q[1] * hh, 0] as P3), hh * 0.012, { sides: 5, smooth: false }); else m.ring(hh * 0.12, hh * (wire ? 0.009 : 0.014), { seg: 24, sides: 5 }); }, square ? 0 : [90, 0, 0]), [0, s * 14, 0]);
      const e = k.high(s * 90, -0.02, hh * 0.02); m.tube([[p[0] + s * hh * 0.12, p[1] + hh * 0.02, z - hh * 0.06], [e[0], e[1], e[2] + hh * 0.05]], hh * 0.01, { sides: 5 });
    }
    m.tube([[-hh * 0.055, k.body.headY + (eye + 0.015) * hh, z], [0, k.body.headY + (eye + 0.035) * hh, z + hh * 0.01], [hh * 0.055, k.body.headY + (eye + 0.015) * hh, z]], hh * 0.01, { sides: 5 });
  },
  monocle({ t, k, hh }) {
    const { m } = t, p = k.high(26, -0.055, hh * 0.05), y = t.b;
    m.object().paint('gold').bind(B.HEAD).at(p[0], p[1], p[2], () => void m.at(0, 0, 0, () => void m.ring(hh * 0.115, hh * 0.013, { seg: 24, sides: 6 }), [90, 0, 0]), [0, 18, 0]);
    m.object().paint('gold').tube([[p[0] + hh * 0.1, p[1] - hh * 0.05, p[2]], [p[0] + hh * 0.13, p[1] - hh * 0.5, p[2] - hh * 0.05], [hh * 0.24, y.shoulderY - hh * 0.2, y.girth(y.chestY)[1] + 0.05]], hh * 0.007, { sides: 4, before: u => void m.bind(B.HEAD, B.CHEST, u) });
  },
  eyepatch({ t, k, hh, r }) {
    const { m } = t, s = r.chance(0.5) ? 1 : -1, p = k.high(s * 26, -0.05, hh * 0.018), q = k.high(s * 26, -0.05, hh * 0.1);
    m.object().paint({ mat: 'leather', color: '#221c1e' }).bind(B.HEAD).at(p[0], p[1], p[2], () => void m.ball(hh * 0.125, hh * 0.115, hh * 0.035, { seg: 14 }), [0, Math.atan2(q[0] - p[0], q[2] - p[2]) / DEG, 0]);
    m.object().paint('leather', '#221c1e').grid(44, 1, (u, v) => { const phi = u * 360, tilt = Math.cos((phi - s * 26) * DEG); return k.high(phi, 0.1 - 0.13 * tilt + (v - 0.5) * 0.035, hh * 0.022); }, { closed: true, double: true });
  },
  goggles({ t, k, c, hh }) {
    const { m } = t; m.bind(B.HEAD);
    m.object().paint('leather', '#4a3324').grid(44, 2, (u, v) => k.high(u * 360, mix(0.2, 0.3, v), hh * 0.09), { closed: true, double: true });
    for (const s of SIDES) { const p = k.high(s * 24, 0.26, hh * 0.085), rot: P3 = [66, s * 24, 0]; m.object().paint('bronze').at(p[0], p[1], p[2], () => void m.cyl(hh * 0.13, hh * 0.115, hh * 0.09, 18), rot); m.object().paint({ mat: 'glass', color: shade(c, 0.35) }).at(p[0], p[1], p[2], () => void m.at(0, hh * 0.088, 0, () => void m.ball(hh * 0.095, hh * 0.02, hh * 0.095, { seg: 14 })), rot); }
  },
  necklace({ t, c, hh, r }) {
    const { m, b: y } = t, beads = r.chance(0.5), low = y.shoulderY - hh * r.range(0.12, 0.5);
    for (let i = 0; i <= 24; i++) { const u = i / 24, a = mix(-95, 95, u), h = mix(y.shoulderY + hh * 0.12, low, Math.sin(u * Math.PI) ** 0.8); m.setId(m.ids.take()).paint(beads ? 'wood' : 'gold', beads ? (i % 4 ? '#5a3524' : c) : undefined); t.pin(a, h, 0.05, () => void m.ball(hh * (beads ? 0.036 : 0.016), undefined, undefined, { seg: 6 })); }
    if (!beads) { m.object().paint('gold'); t.pin(0, low - hh * 0.05, 0.05, () => void m.ball(hh * 0.065, hh * 0.075, hh * 0.025, { seg: 12 })); m.object().paint({ mat: 'crystal', color: c }); t.pin(0, low - hh * 0.05, 0.056, () => void m.ball(hh * 0.04, hh * 0.05, hh * 0.025, { seg: 8 })); }
  },
  earrings({ t, k, c, hh }) {
    const { m } = t; m.bind(B.HEAD);
    for (const s of SIDES) { const p = k.high(s * 90, -0.14, hh * 0.035); m.object().paint('gold').at(p[0], p[1] - hh * 0.04, p[2], () => void m.at(0, 0, 0, () => void m.ring(hh * 0.035, hh * 0.008, { seg: 14, sides: 5 }), [90, 0, 0])); m.object().paint({ mat: 'crystal', color: c }).at(p[0], p[1] - hh * 0.14, p[2], () => void m.ball(hh * 0.025, hh * 0.055, hh * 0.025, { seg: 8 })); }
  },
  sash({ t, c, hh }) {
    const { m, b: y } = t; m.object().paint('cloth', c);
    t.ribbon([[-100, y.waistY], [-40, y.waistY + hh * 0.32], [10, y.chestY + hh * 0.22], [66, y.shoulderY + hh * 0.08], [118, y.shoulderY], [160, y.chestY]], hh * 0.2, { off: 0.05, seg: 26 });
    m.object().paint('gold'); t.pin(-52, y.waistY + hh * 0.22, 0.065, () => void m.ball(hh * 0.08, hh * 0.08, hh * 0.03, { seg: 12 }));
  },
  satchel({ t, hh }) {
    const { m, b: y } = t; m.object().paint('leather', '#5e402a');
    t.ribbon([[-150, y.chestY], [-110, y.shoulderY + hh * 0.08], [-62, y.shoulderY + hh * 0.08], [-20, y.chestY + hh * 0.1], [40, y.waistY + hh * 0.08], [82, y.hipY + hh * 0.05], [112, y.waistY + hh * 0.1], [160, y.chestY - hh * 0.2]], hh * 0.075, { off: 0.052, seg: 34 });
    const x = y.girth(y.hipY)[0] + hh * 0.15; m.object().paint('leather', '#7a5534').bind(B.HIPS).at(x, y.hipY - hh * 0.42, hh * 0.05, () => { void m.box(hh * 0.18, hh * 0.46, hh * 0.56, { bevel: 0.016 }); m.object().paint('leather', '#5e402a').at(hh * 0.095, hh * 0.18, 0, () => void m.box(hh * 0.03, hh * 0.29, hh * 0.57, { bevel: 0.008 })); m.object().paint('gold').at(hh * 0.115, hh * 0.18, 0, () => void m.box(hh * 0.02, hh * 0.07, hh * 0.07)); }, [0, 0, -5]);
  },
  backpack({ t, b, c, hh }) {
    const { m, b: y } = t, back = -y.girth(y.chestY)[2] - hh * 0.26, bag = blend(b, '#6a5038', 0.35);
    m.bind(B.CHEST).object().paint('leather', bag).at(0, y.waistY - hh * 0.12, back, () => { void m.box(hh * 0.86, hh * 1.05, hh * 0.44, { bevel: 0.035, taper: 0.9 }); m.object().paint('leather', shade(bag, -0.16)).at(0, hh * 0.72, -hh * 0.02, () => void m.box(hh * 0.86, hh * 0.38, hh * 0.5, { bevel: 0.035 })); for (const s of SIDES) m.object().paint('leather', shade(bag, 0.08)).at(s * hh * 0.45, hh * 0.05, 0, () => void m.box(hh * 0.16, hh * 0.46, hh * 0.3, { bevel: 0.018 })); m.object().paint('cloth', c).at(-hh * 0.52, hh * 1.2, 0, () => void m.cyl(hh * 0.16, hh * 0.16, hh * 1.04, 16), [0, 0, -90]); });
    for (const s of SIDES) { m.object().paint('leather', shade(bag, -0.3)); t.ribbon([[s * 148, y.chestY + hh * 0.2], [s * 118, y.shoulderY + hh * 0.13], [s * 66, y.shoulderY + hh * 0.08], [s * 46, y.chestY + hh * 0.1], [s * 72, y.waistY + hh * 0.15], [s * 120, y.waistY + hh * 0.1]], hh * 0.09, { off: 0.05, seg: 24 }); }
  },
  quiver({ t, c, hh, r }) {
    const { m, b: y } = t, back = -y.girth(y.chestY)[2] - hh * 0.16;
    m.bind(B.CHEST).object().paint('leather', '#5e402a').at(hh * 0.18, y.waistY + hh * 0.05, back, () => { void m.cyl(hh * 0.12, hh * 0.15, hh * 1.25, 14); m.object().paint('leather', c).at(0, hh * 1.1, 0, () => void m.cyl(hh * 0.158, hh * 0.16, hh * 0.13, 14)); for (let i = 0; i < 6; i++) { const x = Math.sin(i * 2.2) * hh * 0.08, z = Math.cos(i * 2.2) * hh * 0.08, h = hh * r.range(0.3, 0.42); m.object().paint('wood', '#b89a68').at(x, hh * 1.2, z, () => { void m.cyl(0.004, 0.004, h, 5); m.object().paint('cloth', i % 2 ? '#e8e0cc' : c); for (const q of [0, 90]) m.at(0, h * 0.62, 0, () => void m.box(hh * 0.055, h * 0.34, 0.003), q); }); } }, [0, 0, -24]);
    m.object().paint('leather', '#4a3222'); t.ribbon([[-130, y.waistY + hh * 0.2], [-70, y.waistY + hh * 0.2], [0, y.chestY + hh * 0.16], [62, y.shoulderY + hh * 0.08], [120, y.shoulderY]], hh * 0.07, { off: 0.05, seg: 22 });
  },
  'sword-back'({ t, d, c, hh }) {
    const { m, b: y } = t, kind = east(d) ? 'jian' : d.outfit === 'hakama' || d.outfit === 'kimono' ? 'katana' : 'sword', len = hh * 3;
    m.bind(B.CHEST).at(hh * 0.62, y.shoulderY + hh * 0.42, -y.girth(y.chestY)[2] - hh * 0.17, () => { m.object().paint('leather', shade(c, -0.55)).at(0, -len * 0.98, 0, () => void m.box(hh * 0.13, len * 0.96, hh * 0.055, { bevel: 0.008 })); m.object().paint('gold').at(0, -hh * 0.16, 0, () => void m.box(hh * 0.145, hh * 0.1, hh * 0.065)); if (!d.accessories.includes('sword-hip')) m.bind(B.HILT); hilt(m, kind, hh, c); }, [0, 0, -36]);
    m.object().paint('leather', '#3a2a20'); t.ribbon([[-140, y.waistY + hh * 0.1], [-70, y.waistY + hh * 0.2], [0, y.chestY + hh * 0.16], [62, y.shoulderY + hh * 0.08], [120, y.shoulderY]], hh * 0.06, { off: 0.05, seg: 22 });
  },
  'sword-hip'({ t, d, c, hh }) {
    const { m, b: y } = t, kind = d.outfit === 'hakama' || d.outfit === 'kimono' || d.outfit === 'lamellar' ? 'katana' : east(d) ? 'jian' : 'sword', len = hh * 2.7, x = y.girth(y.hipY)[0] + hh * 0.13;
    m.bind(B.HIPS).at(x, y.waistY - hh * 0.06, hh * 0.32, () => { m.object().paint('leather', shade(c, -0.6)); if (kind === 'katana') t.blade([0, 1, 2, 3, 4, 5, 6].map((i): P3 => [0, -hh * 0.05 - (i / 6) * len, -hh * 0.16 * Math.sin((i / 6) * Math.PI) + 0]), () => [1, 0, 0], () => hh * 0.05, () => hh * 0.03); else m.at(0, -len, 0, () => void m.box(hh * 0.055, len * 0.96, hh * 0.13, { bevel: 0.008, taperZ: 1.1, taper: 1 })); m.object().paint('gold').at(0, -hh * 0.14, 0, () => void m.box(hh * 0.066, hh * 0.09, hh * 0.14)); m.bind(B.HILT).at(0, 0, 0, () => hilt(m, kind, hh, c), 90); }, [36, 0, 0]);
  },
  pauldrons({ t, d, c, hh }) { if (d.outfit !== 'armor' && d.outfit !== 'lamellar') pauldrons({ t, hh }, ['cyber', 'spacesuit'].includes(d.outfit) ? '#4a4f5a' : '#8d939c', { trim: c, size: 1.22, layers: 3 }); },
  gloves() {},
  bandages({ t, k, hh, r }) {
    const { m, b: y } = t, cloth = '#e6dcc6';
    for (const s of SIDES) for (let i = 0; i < 6; i++) { m.object().paint('cloth', i % 2 ? shade(cloth, -0.07) : cloth); const p = y.upper + y.fore * (0.38 + i * 0.1); m.bind(s > 0 ? B.FARM_L : B.FARM_R).at(s * y.shoulderX, y.armY - p, 0, () => void m.at(0, 0, 0, () => void m.cyl(t.armR(p) + 0.02, t.armR(p) + 0.021, y.fore * 0.105, 14, false), [r.range(-9, 9), 0, r.range(-9, 9)])); }
    m.object().paint('cloth', cloth).bind(B.HEAD).grid(44, 2, (u, v) => k.high(u * 360, mix(0.15, 0.26, v) + 0.035 * Math.sin(u * TAU), hh * 0.08), { closed: true, double: true });
  },
};

const east = (d: CharacterDesign): boolean => ['robe', 'battle-robe', 'lamellar'].includes(d.outfit);

const wingRoot = (t: Tailor, s: number): P3 => [s * t.b.hh * 0.16, t.b.shoulderY - t.b.hh * 0.18, -t.b.girth(t.b.shoulderY - t.b.hh * 0.2)[2] - 0.02];

/** An open wing of feathers in three rows. `hh` sets the size: it spans about two and a half times that. */
export function featherWing(t: Pick<Tailor, 'm' | 'blade'>, s: number, root: P3, hh: number, color: string, bone: number): void {
  const { m } = t, at = (x: number, q: number, z: number): P3 => [root[0] + s * x * hh, root[1] + q * hh, root[2] - z * hh];
  m.bind(bone).object().paint('fur', shade(color, -0.04)).tube([root, at(0.35, 0.5, 0.18), at(0.85, 0.95, 0.3), at(1.5, 1.05, 0.36)], u => hh * mix(0.11, 0.07, u), { sides: 8 });
  for (const [row, n, len] of [[0, 13, 1], [1, 12, 0.6], [2, 11, 0.34]] as P3[]) for (let i = 0; i < n; i++) {
    const u = i / (n - 1), a = u < 0.45 ? at(mix(0.15, 0.7, u / 0.45), mix(0.25, 0.86, u / 0.45), mix(0.1, 0.28, u)) : at(mix(0.7, 1.55, (u - 0.45) / 0.55), mix(0.86, 1.05, (u - 0.45) / 0.55), mix(0.28, 0.38, u)), l = hh * len * mix(1.05, 2.15, smoothstep(0.1, 0.95, u)), ang = mix(4, 62, u ** 1.5) * DEG;
    m.object().paint('cloth', shade(color, (row - 1) * 0.05 - (i % 2) * 0.05));
    t.blade([0, 1, 2, 3, 4, 5].map((j): P3 => { const q = j / 5; return [a[0] + s * Math.sin(ang * (0.8 + q * 0.3)) * l * q, a[1] - Math.cos(ang * (0.8 + q * 0.3)) * l * q, a[2] + hh * 0.028 * (1 - row) - q * hh * 0.05]; }), () => [0, 0, -1], q => hh * (0.1 + 0.05 * len) * Math.sin((q * 0.82 + 0.16) * Math.PI) ** 0.7, () => hh * 0.018);
  }
}

/** An open wing of skin stretched between long fingers. */
export function batWing(t: Pick<Tailor, 'm'>, s: number, root: P3, hh: number, skin: string, bone: string, joint: number): void {
  const { m } = t, at = (x: number, q: number, z: number): P3 => [root[0] + s * x * hh, root[1] + q * hh, root[2] - z * hh];
  const wrist = at(1.0, 1.25, 0.3), tips = [at(2.35, 0.75, 0.42), at(2.0, -0.35, 0.44), at(1.35, -0.85, 0.36), at(0.62, -0.72, 0.24), at(0.02, -0.55, 0.06)];
  m.bind(joint).object().paint('leather', bone).tube([root, at(0.42, 0.62, 0.2), wrist], hh * 0.055, { sides: 7 });
  tips.slice(0, 4).forEach(p => m.object().paint('leather', bone).tube([wrist, [(wrist[0] + p[0]) / 2 + s * hh * 0.09, (wrist[1] + p[1]) / 2 + hh * 0.11, (wrist[2] + p[2]) / 2], p], u => hh * mix(0.04, 0.012, u), { sides: 6 }));
  m.object().paint('bone', '#d8ccb0').tube([wrist, [wrist[0] + s * hh * 0.03, wrist[1] + hh * 0.2, wrist[2]]], u => hh * 0.035 * (1 - u) + 0.001, { sides: 6 });
  m.object().paint('leather', skin);
  for (let i = 0; i < 4; i++) {
    const p = tips[i], q = tips[i + 1], start = i === 3 ? root : wrist, straight = (e: P3): boolean => i === 3 && e === q;
    const arc = (e: P3, v: number, o: P3): P3 => { const k = straight(e) ? 0 : Math.sin(v * Math.PI); return [mix(o[0], e[0], v) + s * hh * 0.09 * k, mix(o[1], e[1], v) + hh * 0.11 * k, mix(o[2], e[2], v)]; };
    m.grid(8, 8, (u, v) => {
      const l = arc(p, v, wrist), r = arc(q, v, start), k = 1 - 0.24 * Math.sin(u * Math.PI) * v, o: P3 = [mix(wrist[0], start[0], u), mix(wrist[1], start[1], u), mix(wrist[2], start[2], u)];
      return [mix(o[0], mix(l[0], r[0], u), k), mix(o[1], mix(l[1], r[1], u), k), mix(o[2], mix(l[2], r[2], u), k) - hh * 0.05 * Math.sin(u * Math.PI)];
    }, { double: true });
  }
}

const TRAIT: Partial<Record<CharacterDesign['traits'][number], Draw>> = {
  'cat-ears'({ t, k, d, hh }) {
    const { m } = t; m.bind(B.HEAD);
    for (const s of SIDES) for (const inner of [0, 1]) { const p = k.high(s * 48, 0.36, hh * 0.05); m.object().paint(inner ? 'skin' : 'fur', inner ? '#e8a5a0' : d.hairColor); t.blade([0, 1, 2, 3, 4, 5].map((i): P3 => [p[0] + s * hh * 0.022 * i, p[1] + hh * (inner * 0.03 + 0.066 * i * (1 - inner * 0.22)), p[2] + inner * hh * 0.03 - hh * 0.004 * i * i]), () => [s * 0.35, 0, 1], u => hh * 0.15 * (1 - inner * 0.38) * (1 - u ** 1.5) + 0.001, () => hh * (inner ? 0.012 : 0.035)); }
  },
  'fox-tail'({ t, d, hh }) {
    const { m, b: y } = t, z = -y.girth(y.hipY)[2] * 0.9, path: P3[] = []; for (let i = 0; i <= 16; i++) path.push([0, y.hipY + hh * 0.1, z - (i / 16) * hh * 2.25]);
    m.object().tube(path, u => hh * (u < 0.55 ? mix(0.08, 0.34, smoothstep(0, 0.55, u)) : 0.34 * Math.cos(((u - 0.55) / 0.45) * Math.PI * 0.5) ** 0.7) + 0.002, { sides: 12, smooth: false, before: u => { bindTail(m, u); m.paint('fur', u > 0.74 ? '#f2ece0' : d.hairColor); } });
  },
  'demon-tail'({ t, d, c, hh }) {
    const { m, b: y } = t, z = -y.girth(y.hipY)[2] * 0.9, color = blend(d.skin, shade(c, -0.4), 0.6), path: P3[] = []; for (let i = 0; i <= 16; i++) path.push([0, y.hipY + hh * 0.1, z - (i / 16) * hh * 2.1]);
    m.object().paint('leather', color).tube(path, u => hh * mix(0.075, 0.03, u), { sides: 8, smooth: false, before: u => bindTail(m, u) });
    m.object().paint('leather', shade(color, -0.2)).bind(B.TAIL3); t.blade([0, 1, 2, 3, 4, 5].map((i): P3 => [0, y.hipY + hh * 0.1, z - hh * (2.05 + i * 0.075)]), () => [0, 1, 0], u => hh * 0.17 * (u < 0.25 ? u * 4 : 1 - (u - 0.25) / 0.75) + 0.001, () => hh * 0.03);
  },
  'demon-horns'({ t, k, c, hh, r }) {
    const { m } = t, kind = r.int(0, 2), color = r.chance(0.6) ? '#2c2226' : shade(c, -0.45); m.bind(B.HEAD);
    for (const s of SIDES) { const p = k.high(s * 34, 0.33, 0), q = (x: number, y: number, z: number): P3 => [p[0] + s * x * hh, p[1] + y * hh, p[2] + z * hh]; const path = kind === 0 ? [p, q(0.1, 0.18, 0), q(0.13, 0.4, -0.08), q(0.04, 0.6, -0.12)] : kind === 1 ? [p, q(0.16, 0.12, -0.08), q(0.3, 0.02, -0.26), q(0.3, -0.2, -0.24), q(0.26, -0.24, -0.02)] : [p, q(0.06, 0.16, -0.12), q(0.1, 0.24, -0.4), q(0.1, 0.36, -0.68)]; m.object().paint('bone', color).tube(path, u => hh * 0.085 * (1 - u) ** 0.75 * (1 + 0.07 * Math.sin(u * 44)) + 0.001, { sides: 9, seg: 18 }); }
  },
  antlers({ t, k, hh }) {
    const { m } = t; m.bind(B.HEAD);
    for (const s of SIDES) { const p = k.high(s * 30, 0.36, 0), q = (x: number, y: number, z: number): P3 => [p[0] + s * x * hh, p[1] + y * hh, p[2] + z * hh]; m.object().paint('bone', '#a5855c').tube([p, q(0.12, 0.3, -0.08), q(0.36, 0.62, -0.12), q(0.4, 1.02, -0.02)], u => hh * mix(0.05, 0.012, u), { sides: 7, seg: 14 }); for (const [a, b2] of [[q(0.09, 0.22, -0.05), q(0.1, 0.42, 0.22)], [q(0.25, 0.48, -0.11), q(0.52, 0.68, 0.02)], [q(0.36, 0.7, -0.1), q(0.2, 0.98, -0.12)]]) m.tube([a, [(a[0] + b2[0]) / 2 + s * hh * 0.03, (a[1] + b2[1]) / 2 - hh * 0.02, (a[2] + b2[2]) / 2], b2], u => hh * mix(0.034, 0.008, u), { sides: 6 }); }
  },
  'feather-wings'({ t, b, hh }) { for (const s of SIDES) featherWing(t, s, wingRoot(t, s), hh, blend(b, '#ffffff', lightness(b) < 0.2 ? 0.05 : 0.6), s > 0 ? B.WING_L : B.WING_R); },
  'bat-wings'({ t, d, c, hh }) { for (const s of SIDES) batWing(t, s, wingRoot(t, s), hh, shade(blend(c, '#2a1a20', 0.6), -0.1), blend(d.skin, '#2a1a20', 0.65), s > 0 ? B.WING_L : B.WING_R); },
  'fairy-wings'({ sheer, c, hh }) {
    const { m, b: y } = sheer;
    for (const s of SIDES) for (const [x, q, w, l, ang] of [[0.05, 0.1, 0.42, 1.75, 52], [0.05, -0.15, 0.34, 1.15, 118]]) {
      m.bind(s > 0 ? B.WING_L : B.WING_R).object().at(s * hh * (0.12 + x), y.shoulderY + hh * (q - 0.2), -y.girth(y.shoulderY - hh * 0.2)[2] - 0.03, () => void m.grid(10, 14, (u, v) => { const k = Math.sin(v ** 0.8 * Math.PI) ** 0.7 * (0.35 + 0.65 * v); return [(u * 2 - 1) * w * hh * k, v * l * hh, -0.03 * Math.cos((u * 2 - 1) * 1.5)]; }, { double: true, before: (_p, u, v) => void m.paint({ mat: 'plain', color: blend(blend('#bfe8ff', c, 0.4), '#ffffff', 0.35 + 0.5 * Math.abs(Math.sin(u * 16 + v * 5))), glow: 0.45 }) }), [0, 0, -s * ang]);
    }
  },
  halo({ t, hh }) { t.m.object().paint({ mat: 'gold', color: '#ffe9a0', glow: 2.6 }).bind(B.HEAD).at(0, t.b.H + hh * 0.3, -hh * 0.1, () => void t.m.ring(hh * 0.4, hh * 0.028, { seg: 36, sides: 8 }), [-14, 0, 0]); },
};

export function buildGear(t: Tailor, sheer: Tailor, k: Skull, d: CharacterDesign, colors: { a: string; b: string; c: string }): void {
  const kit: Kit = { t, sheer, k, d, ...colors, hh: k.body.hh, r: rng(`gear ${d.id}`) };
  HATS[d.headwear](kit);
  for (const a of new Set(d.accessories)) ACCESSORY[a](kit);
  for (const a of new Set(d.traits)) TRAIT[a]?.(kit);
}

/* ------------------------------------------------------------------ */
/* Things in the hand                                                  */
/* ------------------------------------------------------------------ */

/** Books and scrolls open when read. */
export type HeldShape = HeldId | 'book-open' | 'scroll-open';

export interface HeldItem {
  /** hand: turns with the fist. hang: always upright below the fist. both: between the two hands. */
  attach: 'hand' | 'hang' | 'both';
  light?: { at: P3; color: string; power: number };
}

/** Grip and guard of a sword whose blade starts at the origin and goes down. */
function hilt(m: Mesher, kind: 'sword' | 'jian' | 'katana', hh: number, accent: string): void {
  if (kind === 'katana') { m.object().paint('gold').at(0, 0, 0, () => void m.cyl(hh * 0.12, hh * 0.12, hh * 0.03, 16)); m.object().paint('cloth', shade(accent, -0.25)).at(0, hh * 0.03, 0, () => void m.cyl(hh * 0.045, hh * 0.042, hh * 0.72, 8)); return; }
  m.object().paint('gold').at(0, 0, 0, () => void m.box(hh * (kind === 'jian' ? 0.26 : 0.46), hh * 0.06, hh * 0.08, { bevel: 0.006 }));
  m.object().paint('leather', shade(accent, -0.45)).at(0, hh * 0.06, 0, () => void m.cyl(hh * 0.036, hh * 0.04, hh * 0.46, 8));
  m.object().paint('gold').at(0, hh * 0.56, 0, () => void m.ball(hh * 0.06, hh * 0.055, hh * 0.05, { seg: 10 }));
  if (kind === 'jian') { m.object().paint('cloth', accent).at(0, hh * 0.6, 0, () => { void m.tube([[0, 0, 0], [hh * 0.08, -hh * 0.12, 0.02], [hh * 0.1, -hh * 0.42, 0.02]], hh * 0.014, { sides: 5 }); m.at(hh * 0.1, -hh * 0.72, 0.02, () => void m.cyl(hh * 0.045, hh * 0.02, hh * 0.3, 7)); }); }
}

const bladeShape = (w: number, l: number, tip: number): P2[] => [[-w, 0], [w, 0], [w * 0.86, l - tip], [0, l], [-w * 0.86, l - tip]];

/**
 * Draws a held object around its grip. +Y follows the thumb, +Z leaves the
 * knuckles, and the palm is on the `-s` side of X.
 */
export function buildHeld(m: Mesher, id: HeldShape, hh: number, s: number, a: string, c: string): HeldItem {
  const h = (n: number): number => n * hh, hand: HeldItem = { attach: 'hand' };
  const steel = (): Mesher => m.object().paint('steel', '#c3cad3');
  const rod = (r: number, from: number, to: number, mat: 'wood' | 'darkwood' | 'iron' | 'gold' = 'wood', color?: string): void => void m.object().paint(mat, color).at(0, h(from), 0, () => void m.cyl(h(r), h(r * 0.92), h(to - from), 9));
  switch (id) {
    case 'none': return hand;
    case 'sword': m.at(0, h(0.2), 0, () => hilt(m, 'sword', hh, c), [180, 0, 0]); steel().at(0, h(0.2), 0, () => { m.at(0, 0, 0, () => void m.slab(bladeShape(h(0.08), h(2.7), h(0.24)), h(0.03)), 90); m.paint('steel', '#8d97a3').at(0, 0, 0, () => void m.box(h(0.036), h(2.1), h(0.034))); }); return hand;
    case 'jian': m.at(0, h(0.2), 0, () => hilt(m, 'jian', hh, c), [180, 0, 0]); steel().at(0, h(0.2), 0, () => { m.at(0, 0, 0, () => void m.slab(bladeShape(h(0.055), h(2.95), h(0.2)), h(0.026)), 90); m.paint({ mat: 'steel', color: '#eef4fa', glow: 0.15 }).at(0, 0, 0, () => void m.box(h(0.03), h(2.7), h(0.014))); }); return hand;
    case 'katana': m.at(0, h(0.26), 0, () => hilt(m, 'katana', hh, c), [180, 0, 0]); steel(); new Tailor(m, null as never).blade(Array.from({ length: 13 }, (_, i): P3 => { const u = i / 12; return [0, h(0.27 + u * 2.7), -h(0.2) * u * u]; }), () => [1, 0, 0], u => h(0.055) * (u > 0.92 ? (1 - u) / 0.08 : 1) + 0.0008, () => h(0.016)); return hand;
    case 'greatsword': m.object().paint('gold').at(0, h(0.42), 0, () => void m.box(h(0.1), h(0.1), h(0.86), { bevel: 0.01 })); rod(0.045, -0.55, 0.42, 'darkwood', shade(c, -0.4)); m.object().paint('gold').at(0, h(-0.6), 0, () => void m.ball(h(0.09))); steel().at(0, h(0.5), 0, () => { m.at(0, 0, 0, () => void m.slab(bladeShape(h(0.17), h(4), h(0.42)), h(0.045)), 90); m.paint('steel', '#838d99').at(0, 0, 0, () => void m.box(h(0.052), h(3.1), h(0.07))); }); return hand;
    case 'dagger': m.at(0, h(0.14), 0, () => { m.object().paint('gold').at(0, 0, 0, () => void m.box(h(0.06), h(0.045), h(0.26), { bevel: 0.004 })); }); rod(0.036, -0.22, 0.14, 'darkwood', shade(c, -0.4)); steel().at(0, h(0.18), 0, () => void m.slab(bladeShape(h(0.06), h(0.85), h(0.3)), h(0.024)), 90); return hand;
    case 'spear': rod(0.034, -3.8, 3.1, 'darkwood', '#5a3424'); m.object().paint('gold').at(0, h(3.02), 0, () => void m.cyl(h(0.05), h(0.045), h(0.16), 10)); steel().at(0, h(3.16), 0, () => void m.slab([[0, 0], [h(0.11), h(0.2)], [h(0.07), h(0.42)], [0, h(0.86)], [-h(0.07), h(0.42)], [-h(0.11), h(0.2)]], h(0.035)), 90); m.object().paint('fur', c).at(0, h(2.78), 0, () => void m.cyl(h(0.12), h(0.045), h(0.28), 9)); return hand;
    case 'axe': rod(0.04, -0.7, 1.75, 'wood', '#6b4a30'); steel().at(0, h(1.45), 0, () => void m.at(0, 0, 0, () => void m.slab([[h(-0.1), h(-0.06)], [h(0.1), h(-0.1)], [h(0.5), h(-0.38)], [h(0.62), h(0)], [h(0.5), h(0.4)], [h(0.1), h(0.14)], [h(-0.1), h(0.1)]], h(0.05)), -90)); m.object().paint('iron').at(0, h(1.34), 0, () => void m.box(h(0.13), h(0.26), h(0.16), { bevel: 0.008 })); return hand;
    case 'hammer': rod(0.045, -0.9, 2.1, 'darkwood'); m.object().paint('iron', '#6a6f78').at(0, h(1.82), 0, () => { m.at(0, 0, h(-0.46), () => void m.at(0, 0, 0, () => void m.cyl(h(0.25), h(0.25), h(0.92), 8), [90, 0, 0])); m.object().paint('gold'); for (const z of [-0.4, 0.4]) m.at(0, 0, h(z), () => void m.ring(h(0.255), h(0.032), { seg: 8, sides: 5 }), [90, 0, 0]); }); return hand;
    case 'bow': m.object().paint('darkwood', '#6a3f26').tube([[0, h(-2.05), h(-0.36)], [0, h(-1.75), h(-0.12)], [0, h(-0.9), h(0.12)], [0, h(0), h(0)], [0, h(0.9), h(0.12)], [0, h(1.75), h(-0.12)], [0, h(2.05), h(-0.36)]], u => h(mix(0.022, 0.055, 1 - Math.abs(u * 2 - 1))), { sides: 7, seg: 26 }); m.object().paint('leather', c).at(0, h(-0.2), 0, () => void m.cyl(h(0.064), h(0.064), h(0.4), 9)); m.object().paint('cloth', '#efe6d0').tube([[0, h(-2.03), h(-0.36)], [0, h(0), h(-0.38)], [0, h(2.03), h(-0.36)]], 0.0028, { sides: 4, smooth: false }); return hand;
    case 'shield': m.object().paint('steel', blend('#aab2bc', a, 0.55)).at(s * h(0.14), h(0.05), h(-0.35), () => { m.at(0, 0, 0, () => { m.grid(24, 8, (u, v) => { const p = u * TAU, w = v, y = Math.cos(p), x = Math.sin(p); return [x * h(0.72) * w * (y < 0 ? 1 - 0.25 * y * y : 1), y * h(y < 0 ? 1.05 : 0.78) * w, h(0.16) * (1 - w * w)]; }, { closed: true, double: true, invert: true }); m.object().paint('gold', c); const rim: P3[] = []; for (let i = 0; i <= 28; i++) { const p = (i / 28) * TAU, y = Math.cos(p); rim.push([Math.sin(p) * h(0.72) * (y < 0 ? 1 - 0.25 * y * y : 1), y * h(y < 0 ? 1.05 : 0.78), 0]); } m.tube(rim, h(0.045), { sides: 6, smooth: false, caps: false }); m.object().paint('gold', c).at(0, h(-0.02), h(0.17), () => void m.ball(h(0.14), h(0.14), h(0.06), { seg: 12 })); m.at(0, h(-0.8), h(0.075), () => void m.box(h(0.1), h(1.45), h(0.05), { bevel: 0.005 })); m.at(0, h(0.02), h(0.1), () => void m.box(h(1.2), h(0.1), h(0.05), { bevel: 0.005 })); }, s * 90); }); return hand;
    case 'pistol': m.object().paint({ mat: 'iron', color: '#3a3c44' }).at(0, h(-0.02), h(0.02), () => { void m.box(h(0.075), h(0.3), h(0.13), { bevel: 0.006 }); m.at(0, h(0.24), h(0.16), () => void m.box(h(0.085), h(0.13), h(0.6), { bevel: 0.008 })); m.at(0, h(0.3), h(0.42), () => void m.at(0, 0, 0, () => void m.cyl(h(0.03), h(0.03), h(0.1), 8), [90, 0, 0])); }, [12, 0, 0]); m.object().paint('darkwood').at(0, h(-0.08), h(-0.03), () => void m.box(h(0.085), h(0.26), h(0.12), { bevel: 0.01 }), [12, 0, 0]); return hand;
    case 'rifle': m.object().paint({ mat: 'iron', color: '#3a3c44' }).at(0, h(0.2), 0, () => { m.at(0, 0, h(-0.2), () => void m.box(h(0.1), h(0.17), h(0.95), { bevel: 0.01 })); m.at(0, h(0.09), h(0.7), () => void m.at(0, 0, 0, () => void m.cyl(h(0.035), h(0.03), h(1.5), 9), [90, 0, 0])); m.at(0, h(0.2), h(0.1), () => void m.at(0, 0, 0, () => void m.cyl(h(0.045), h(0.045), h(0.45), 9), [90, 0, 0])); m.object().paint('darkwood', '#6a432a').at(0, h(-0.03), h(0.72), () => void m.box(h(0.1), h(0.12), h(0.75), { bevel: 0.012 })); m.at(0, h(-0.12), h(-0.78), () => void m.box(h(0.09), h(0.27), h(0.72), { bevel: 0.014 })); }); m.object().paint('darkwood').at(0, h(-0.12), h(0), () => void m.box(h(0.08), h(0.3), h(0.12), { bevel: 0.01 }), [14, 0, 0]); return hand;
    case 'staff': { rod(0.04, -3.85, 2.7, 'darkwood', '#5a3c28'); const p: P3[] = []; for (let i = 0; i <= 14; i++) { const q = mix(-150, 150, i / 14) * DEG; p.push([0, h(3.02) - Math.cos(q) * h(0.36), Math.sin(q) * h(0.28)]); } m.object().paint('darkwood', '#5a3c28').tube(p, u => h(0.045) * (1 - 0.6 * u), { sides: 7, smooth: false }); const g = lightness(c) < 0.35 ? shade(c, 0.4, 0.3) : c; m.object().paint({ mat: 'crystal', color: g, glow: 1.5 }).at(0, h(3.04), 0, () => void m.ball(h(0.17), h(0.22), h(0.17), { seg: 6 })); for (const y of [2.2, 2.45]) m.object().paint('gold').at(0, h(y), 0, () => void m.cyl(h(0.055), h(0.055), h(0.05), 10)); return { attach: 'hand', light: { at: [0, h(3.04), 0], color: g, power: 1.6 } }; }
    case 'wand': { rod(0.022, -0.2, 1.05, 'darkwood', '#4a3022'); m.object().paint('gold').at(0, h(-0.24), 0, () => void m.ball(h(0.04))); const g = lightness(c) < 0.4 ? shade(c, 0.45, 0.3) : c; m.object().paint({ mat: 'crystal', color: g, glow: 2.4 }).at(0, h(1.08), 0, () => void m.ball(h(0.045), undefined, undefined, { seg: 7 })); return { attach: 'hand', light: { at: [0, h(1.08), 0], color: g, power: 0.9 } }; }
    case 'cane': m.object().paint({ mat: 'darkwood', color: '#33221a', gloss: 0.4 }).at(0, h(-3.4), 0, () => void m.cyl(h(0.02), h(0.03), h(3.4), 9)); m.object().paint('silver').at(0, h(0.03), 0, () => void m.ball(h(0.075), h(0.065), h(0.09), { seg: 10 })); return { attach: 'hang' };
    case 'orb': { const g = lightness(c) < 0.35 ? shade(c, 0.4, 0.3) : c; m.object().paint({ mat: 'crystal', color: g, glow: 1.6 }).at(-s * h(0.42), h(0.06), h(0.06), () => void m.ball(h(0.23), undefined, undefined, { seg: 18 })); m.object().paint({ mat: 'gold', color: shade(g, 0.5), glow: 1.4 }).at(-s * h(0.42), h(0.06), h(0.06), () => { m.ring(h(0.34), h(0.012), { seg: 30, sides: 5 }); }, [24, 0, 34]); return { attach: 'hand', light: { at: [-s * h(0.42), h(0.06), h(0.06)], color: g, power: 1.6 } }; }
    case 'book': m.at(-s * h(0.05), h(0.14), h(0.16), () => { m.object().paint('leather', c).at(0, h(-0.5), 0, () => void m.box(h(0.2), h(0.82), h(0.62), { bevel: 0.008 })); m.object().paint('paper').at(0, h(-0.47), h(0.03), () => void m.box(h(0.16), h(0.76), h(0.62))); m.object().paint('gold').at(0, h(-0.32), 0, () => void m.box(h(0.206), h(0.05), h(0.625))); m.at(0, h(0.1), 0, () => void m.box(h(0.206), h(0.05), h(0.625))); }); return hand;
    case 'book-open': m.object().paint('leather', c); for (const e of SIDES) { m.object().paint('leather', c).at(e * h(0.36), h(-0.03), 0, () => void m.box(h(0.72), h(0.03), h(0.92), { bevel: 0.004 }), [0, 0, e * 14]); m.object().paint('paper').grid(8, 2, (u, v) => { const x = u; return [e * h(0.02 + x * 0.66), h(0.05 + 0.1 * Math.sin(x * 2.2) + x * 0.13), (0.5 - v) * h(0.86) * (e > 0 ? 1 : 1)]; }, { double: true }); m.object().paint('plain', '#8f8472'); for (let i = 0; i < 7; i++) m.at(e * h(0.36), h(0.2), h(-0.3 + i * 0.095), () => void m.box(h(0.44), 0.002, h(0.018)), [0, 0, e * 10]); } return { attach: 'both' };
    case 'scroll': m.object().paint('paper', '#e8d8ae').at(0, h(-0.5), 0, () => void m.cyl(h(0.075), h(0.075), h(1), 12)); m.object().paint('cloth', c).at(0, h(-0.05), 0, () => void m.cyl(h(0.083), h(0.083), h(0.1), 12)); m.object().paint('darkwood'); for (const y of [-0.58, 0.5]) m.at(0, h(y), 0, () => void m.cyl(h(0.045), h(0.045), h(0.08), 8)); return hand;
    case 'scroll-open': m.object().paint('paper', '#ecdfba').grid(12, 1, (u, v) => { const x = u * 2 - 1; return [x * h(0.66), h(0.05 + 0.06 * x * x), (0.5 - v) * h(0.7)]; }, { double: true }); for (const e of SIDES) { m.object().paint('paper', '#dccb98').at(e * h(0.68), h(0.12), h(0.42), () => void m.cyl(h(0.075), h(0.075), h(0.84), 12), [-90, 0, 0]); m.object().paint('darkwood').at(e * h(0.68), h(0.12), h(0.5), () => void m.cyl(h(0.035), h(0.035), h(1), 8), [-90, 0, 0]); } m.object().paint('plain', '#4a3a30'); for (let i = 0; i < 8; i++) m.at(h(-0.45 + i * 0.125), h(0.075), 0, () => void m.box(h(0.03), 0.002, h(0.5 - (i % 3) * 0.08))); return { attach: 'both' };
    case 'letter': m.object().paint('paper', '#f2e8d0').at(0, h(0.02), h(0.2), () => { m.at(0, h(-0.16), 0, () => void m.box(0.006, h(0.42), h(0.6))); m.object().paint('plain', '#b8322c').at(-s * 0.005, h(0.05), 0, () => void m.ball(0.004, h(0.06), h(0.06), { seg: 10 })); }); return hand;
    case 'lantern': m.object().paint('iron').tube([[h(-0.16), h(-0.34), 0], [h(-0.13), h(-0.1), 0], [0, h(0), 0], [h(0.13), h(-0.1), 0], [h(0.16), h(-0.34), 0]], h(0.014), { sides: 5 }); m.object().paint('iron').at(0, h(-0.42), 0, () => void m.cyl(h(0.24), h(0.08), h(0.12), 6)); m.at(0, h(-0.98), 0, () => void m.cyl(h(0.22), h(0.24), h(0.07), 6)); m.object().paint({ mat: 'flame', color: '#ffc061', glow: 2 }).at(0, h(-0.9), 0, () => void m.cyl(h(0.155), h(0.17), h(0.47), 6)); m.object().paint('iron'); for (let i = 0; i < 6; i++) { const q = (i / 6) * TAU; m.at(Math.sin(q) * h(0.19), h(-0.92), Math.cos(q) * h(0.19), () => void m.cyl(h(0.016), h(0.016), h(0.52), 5)); } return { attach: 'hang', light: { at: [0, h(-0.66), 0], color: '#ffb05a', power: 3 } };
    case 'torch': rod(0.04, -0.75, 0.75, 'darkwood', '#6a4630'); m.object().paint('cloth', '#3a2a22').at(0, h(0.72), 0, () => void m.cyl(h(0.06), h(0.1), h(0.28), 9)); m.object().paint('flame').at(0, h(1.16), 0, () => void m.ball(h(0.13), h(0.27), h(0.13), { lump: 0.35, seg: 10 })); m.at(h(0.05), h(1.4), 0, () => void m.ball(h(0.06), h(0.19), h(0.06), { lump: 0.3, seg: 8 })); return { attach: 'hand', light: { at: [0, h(1.25), 0], color: '#ff9a45', power: 3.4 } };
    case 'candle': m.object().paint('bronze').at(0, h(0.06), h(0.04), () => void m.lathe([[0, 0], [0.2, 0.01], [0.26, 0.09], [0.24, 0.1], [0.19, 0.045], [0, 0.04]].map((p): P2 => [h(p[0]), h(p[1])]), 18)); m.object().paint('plain', '#efe6cf').at(0, h(0.09), h(0.04), () => { void m.cyl(h(0.085), h(0.075), h(0.62), 12); m.at(h(0.06), h(0.3), h(0.04), () => void m.ball(h(0.022), h(0.1), h(0.022), { seg: 6 })); }); m.object().paint('flame').at(0, h(0.86), h(0.04), () => void m.ball(h(0.05), h(0.14), h(0.05), { seg: 9 })); return { attach: 'hand', light: { at: [0, h(0.95), h(0.04)], color: '#ffb768', power: 2.6 } };
    case 'bowl': m.object().paint({ mat: 'marble', color: '#eef0ea', gloss: 0.7 }).at(0, h(0.05), h(0.08), () => void m.lathe([[0, 0], [0.11, 0], [0.12, 0.05], [0.25, 0.16], [0.31, 0.33], [0.29, 0.33], [0.22, 0.18], [0, 0.12]].map((p): P2 => [h(p[0]), h(p[1])]), 22)); m.object().paint('plain', shade(c, -0.05)).at(0, h(0.34), h(0.08), () => void m.ring(h(0.296), h(0.012), { seg: 24, sides: 5 })); m.object().paint({ mat: 'plain', color: '#96642f', gloss: 0.8 }).at(0, h(0.3), h(0.08), () => void m.cyl(h(0.265), h(0.265), 0.002, 18)); return hand;
    case 'bottle': m.object().paint({ mat: 'marble', color: blend('#e9e4d6', c, 0.4), gloss: 0.65 }).at(0, h(-0.42), h(0.05), () => void m.lathe([[0, 0], [0.17, 0], [0.22, 0.12], [0.22, 0.32], [0.1, 0.56], [0.07, 0.8], [0.1, 0.86], [0.07, 0.87], [0, 0.87]].map((p): P2 => [h(p[0]), h(p[1])]), 18)); m.object().paint('cloth', '#a8332c').at(0, h(0.49), h(0.05), () => { void m.ball(h(0.085), h(0.075), h(0.085), { seg: 9 }); m.at(0, h(-0.1), 0, () => void m.cyl(h(0.1), h(0.075), h(0.05), 10)); }); return hand;
    case 'brush': m.object().paint('wood', '#c09a5e').at(0, h(-0.42), 0, () => void m.cyl(h(0.03), h(0.026), h(1.3), 9)); m.object().paint('gold').at(0, h(-0.46), 0, () => void m.cyl(h(0.038), h(0.034), h(0.08), 9)); m.at(0, h(0.86), 0, () => void m.ball(h(0.034))); m.object().paint('fur', '#1f1a1c').at(0, h(-0.74), 0, () => void m.cyl(h(0.006), h(0.05), h(0.3), 9)); return hand;
    case 'cup': m.object().paint('gold').at(0, h(-0.14), h(0.05), () => void m.lathe([[0.12, 0], [0.13, 0.02], [0.03, 0.05], [0.03, 0.2], [0.13, 0.3], [0.17, 0.5], [0.15, 0.5], [0.11, 0.33], [0, 0.32]].map((p): P2 => [h(p[0]), h(p[1])]), 18)); m.object().paint({ mat: 'plain', color: '#7a1f2c', gloss: 0.7 }).at(0, h(0.29), h(0.05), () => void m.cyl(h(0.145), h(0.145), 0.003, 16)); return hand;
    case 'fan': m.object().paint('cloth', c).at(0, h(0.02), h(0.03), () => { m.grid(26, 3, (u, v) => { const p = mix(-68, 68, u) * DEG, w = h(mix(0.24, 0.95, v)); return [Math.sin(p) * w, Math.cos(p) * w, (Math.round(u * 26) % 2 ? 1 : -1) * h(0.016)]; }, { double: true }); m.object().paint('gold').grid(26, 1, (u, v) => { const p = mix(-68, 68, u) * DEG, w = h(mix(0.88, 0.97, v)); return [Math.sin(p) * w, Math.cos(p) * w, (Math.round(u * 26) % 2 ? 1 : -1) * h(0.016) + 0.003]; }, { double: true }); m.object().paint('darkwood'); for (let i = 0; i <= 8; i++) m.at(0, 0, 0, () => void m.box(h(0.02), h(0.93), h(0.028)), [0, 0, mix(-68, 68, i / 8)]); }, [0, s * 14, s * -18]); return hand;
    case 'umbrella': rod(0.026, -0.4, 2.55, 'darkwood', '#4a2e20'); m.object().paint('cloth', c).at(0, h(1.95), 0, () => { m.grid(32, 6, (u, v) => { const p = u * TAU, w = h(1.75) * (1 - v), rib = Math.abs(Math.cos(p * 4)) * 0.06; return [Math.sin(p) * w, h(0.62) * Math.sin(v * Math.PI * 0.5) ** 0.85 - h(rib) * (1 - v), Math.cos(p) * w]; }, { closed: true, double: true }); m.object().paint('cloth', shade(c, 0.35)); m.grid(32, 1, (u, v) => { const p = u * TAU, w = h(1.75) * (1 - v * 0.09), rib = Math.abs(Math.cos(p * 4)) * 0.06; return [Math.sin(p) * w, h(0.045 * v) - h(rib) + 0.006, Math.cos(p) * w]; }, { closed: true, double: true }); m.object().paint('darkwood'); for (let i = 0; i < 8; i++) m.tube([[0, h(0.25), 0], [Math.sin(i * 0.7854) * h(1.1), h(0.32), Math.cos(i * 0.7854) * h(1.1)]], h(0.012), { sides: 4 }); }); return hand;
    case 'flower': m.object().paint('leaf', '#4f7a3c').tube([[0, h(-0.35), 0], [0, h(0.2), 0], [0, h(0.75), h(0.06)]], h(0.017), { sides: 5 }); m.at(0, h(0.3), 0, () => void m.ball(h(0.12), h(0.03), h(0.06), { seg: 7 }), [0, 0, 28]); for (let i = 0; i < 11; i++) { const q = i * 2.4, w = 0.02 + i * 0.0105; m.object().paint('cloth', shade(c, i * 0.025)).at(Math.sin(q) * h(w), h(0.84 - i * 0.006), h(0.07) + Math.cos(q) * h(w), () => void m.ball(h(0.075), h(0.095), h(0.03), { seg: 7 }), [-20 - i * 4, q / DEG, 0]); } return hand;
    case 'flute': m.object().paint({ mat: 'wood', color: '#7a9a5a', gloss: 0.4 }).at(0, h(-0.8), 0, () => void m.cyl(h(0.042), h(0.042), h(1.9), 10)); m.object().paint('cloth', c); for (const y of [-0.62, 0.86]) m.at(0, h(y), 0, () => void m.cyl(h(0.047), h(0.047), h(0.07), 10)); m.object().paint('plain', '#1e1a18'); for (let i = 0; i < 6; i++) m.at(-s * h(0.04), h(-0.35 + i * 0.13), 0, () => void m.ball(h(0.012), h(0.016), h(0.016), { seg: 6 })); m.object().paint('cloth', c).at(0, h(-0.8), 0, () => void m.tube([[0, 0, 0], [0, h(-0.1), h(0.1)], [0, h(-0.12), h(0.6)]], h(0.014), { sides: 5 })); return hand;
    case 'broom': rod(0.03, -2.2, 1.7, 'wood', '#9a7a4a'); m.object().paint('thatch', '#c2a05a').at(0, h(-3.15), 0, () => void m.cyl(h(0.3), h(0.06), h(1.05), 12)); m.object().paint('cloth', c).at(0, h(-2.35), 0, () => void m.cyl(h(0.105), h(0.09), h(0.1), 12)); return hand;
    case 'phone': m.object().paint({ mat: 'plain', color: '#1b1d23', gloss: 0.6 }).at(-s * h(0.07), h(0.1), h(0.08), () => { m.at(0, h(-0.24), 0, () => void m.box(h(0.035), h(0.52), h(0.26), { bevel: 0.005 })); m.object().paint({ mat: 'neon', color: '#a8d8ff', glow: 1 }).at(-s * h(0.019), h(-0.2), 0, () => void m.box(0.002, h(0.44), h(0.22))); }); return { attach: 'hand', light: { at: [-s * h(0.2), h(0.1), h(0.08)], color: '#a8d0ff', power: 0.5 } };
    case 'bag': m.object().paint('leather', '#5a3b28').tube([[0, h(-0.17), h(0.02)], [0, h(-0.15), h(-0.03)], [0, h(0.15), h(-0.03)], [0, h(0.17), h(0.02)]], h(0.028), { sides: 6 }); m.object().paint('leather', '#7a5236').at(0, h(-0.62), h(0.34), () => void m.box(h(0.26), h(1.24), h(0.66), { bevel: 0.014 })); m.object().paint('gold'); for (const y of [-0.34, 0.3]) m.at(-s * h(0.13), h(y), h(0.12), () => void m.box(h(0.03), h(0.1), h(0.12))); m.object().paint('leather', '#4a3020').at(0, h(-0.625), h(0.19), () => void m.box(h(0.27), h(1.25), h(0.03))); return hand;
  }
}
