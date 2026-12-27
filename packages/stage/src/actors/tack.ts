/** What animals and other bodies without shoulders can wear: hats, glasses, capes and saddlebags. */
import type { CharacterDesign } from '@nv/core';
import type { Mesher, P3 } from '../gfx/mesher.ts';
import { mix } from '../gfx/noise.ts';
import { shade } from './tailor.ts';

type Hat = CharacterDesign['headwear'];

const TAU = Math.PI * 2;
const { sin, cos } = Math;

/** What a hat is made of when the book does not say its colour. */
const FELT: Partial<Record<Hat, string>> = { 'top-hat': '#2b2833', bowler: '#2b2833', fedora: '#6a4e38', 'wizard-hat': '#46408c', cap: '#b5392f', beret: '#a3322c', turban: '#e6dcc4', bonnet: '#f2ece0', hood: '#a3322c', veil: '#e8e2ee', headband: '#c33a32', headphones: '#2b2833' };

/** How far each hat rises, in half widths. */
const RISE: Partial<Record<Hat, number>> = { crown: 0.9, tiara: 0.6, 'hair-crown': 0.9, helmet: 1, 'horned-helmet': 1.5, kabuto: 1.7, 'straw-hat': 1, 'wizard-hat': 2.5, 'top-hat': 1.6, fedora: 1, bowler: 1, cap: 0.9, beret: 0.6, turban: 1, bonnet: 0.9, hood: 0.8, 'flower-crown': 0.4 };

export const hatRise = (d: CharacterDesign, w: number): number => (RISE[d.headwear] ?? 0) * w;

/** Draws the hat at the origin, on a head that measures `w` from its middle to each side. */
export function hat(m: Mesher, d: CharacterDesign, w: number, bone: number): void {
  const kind = d.headwear;
  if (kind === 'none' || kind === 'mask') return;
  const dye = d.colors[2] ?? FELT[kind] ?? '#8a2f2a', trim = d.colors[1] ?? '#d9b45a';
  const round = (r: number, y: number, thick: number, tall = 1): void => void m.at(0, y * w, 0, () => void m.ring(r * w, thick * w, { seg: 28, sides: 6 }), 0, [1, tall, 1]);
  const dome = (r: number, y: number, tall: number): void => void m.at(0, y * w, 0, () => void m.ball(r * w, tall * w, r * w, { seg: 20 }));
  const cloth = (color: string): Mesher => m.object().paint('cloth', color);
  m.object().bind(bone);
  switch (kind) {
    case 'crown': case 'tiara': case 'hair-crown': {
      const n = kind === 'tiara' ? 5 : 7, tall = kind === 'tiara' ? 0.36 : 0.56;
      m.paint('gold').grid(56, 3, (u, v) => { const p = u * TAU, r = w * (0.82 + v * 0.12), q = Math.abs(((u * n) % 1) * 2 - 1); return [sin(p) * r, v * w * (0.28 + tall * q ** 1.6), cos(p) * r]; }, { closed: true, double: true });
      m.object().paint('gold'); round(0.84, 0.03, 0.07);
      for (let i = 0; i < n; i++) { const p = (i / n) * TAU; m.object().paint({ mat: 'crystal', color: i % 2 ? '#e8f2f8' : dye }).at(sin(p) * w * 0.88, w * 0.19, cos(p) * w * 0.88, () => void m.ball(w * 0.09)); }
      return;
    }
    case 'flower-crown':
      m.paint('leaf', '#5f8f4a'); round(0.92, 0.06, 0.1);
      for (let i = 0; i < 8; i++) { const p = (i / 8) * TAU, size = w * (i % 2 ? 0.26 : 0.34); m.at(sin(p) * w * 0.94, w * 0.14, cos(p) * w * 0.94, () => { cloth(['#f2a7b8', '#ffffff', '#f3d36a', '#c9a4e8'][i % 4]); for (let k = 0; k < 5; k++) m.at(sin(k * 1.2566) * size * 0.6, cos(k * 1.2566) * size * 0.6, 0, () => void m.ball(size * 0.46, size * 0.46, size * 0.2, { seg: 6 })); m.object().paint('plain', '#f0c44a').at(0, 0, size * 0.12, () => void m.ball(size * 0.26)); }, [-24, (p * 360) / TAU, 0]); }
      return;
    case 'straw-hat':
      m.paint('thatch', '#cda962').lathe([[1.75 * w, -0.04 * w], [1.0 * w, 0.1 * w], [0.86 * w, 0.62 * w], [0.6 * w, 0.92 * w], [0, 1.0 * w]], 28);
      m.object().paint('thatch', '#a88748').lathe([[0, 0.05 * w], [1.0 * w, 0.06 * w], [1.75 * w, -0.07 * w]], 28);
      cloth(dye); round(1.0, 0.2, 0.09, 1.7);
      return;
    case 'wizard-hat': {
      const tip: P3[] = [[0, 0, 0], [0, w * 0.85, -w * 0.06], [w * 0.08, w * 1.65, -w * 0.3], [w * 0.3, w * 2.3, -w * 0.85]];
      cloth(dye).lathe([[1.72 * w, -0.05 * w], [0.9 * w, 0.12 * w]], 28); cloth(shade(dye, -0.2)).lathe([[0, 0.02 * w], [0.9 * w, 0.06 * w], [1.72 * w, -0.08 * w]], 28);
      cloth(dye).tube(tip, u => w * 0.9 * (1 - u) ** 0.92 + 0.0006, { sides: 18, seg: 16 });
      cloth(trim); round(0.88, 0.2, 0.1, 1.5);
      return;
    }
    case 'top-hat': case 'fedora': case 'bowler': {
      const tall = kind === 'top-hat' ? 1.5 : 0.82;
      cloth(dye).at(0, -w * 0.02, 0, () => void m.cyl(w * 1.42, w * 1.42, w * 0.09, 28));
      cloth(dye); if (kind === 'bowler') dome(0.92, 0.08, 0.86); else m.cyl(w * 0.86, w * (kind === 'top-hat' ? 0.92 : 0.7), w * tall, 24);
      cloth(kind === 'top-hat' ? trim : shade(dye, -0.45)); round(kind === 'bowler' ? 0.9 : 0.86, 0.2, 0.08, 2);
      return;
    }
    case 'cap':
      cloth(dye); dome(1.0, 0.02, 0.8); cloth(shade(dye, -0.25)).at(0, w * 0.1, w * 0.95, () => void m.ball(w * 0.78, w * 0.07, w * 0.72, { seg: 16 }), [8, 0, 0]); cloth(trim).at(0, w * 0.82, 0, () => void m.ball(w * 0.1));
      return;
    case 'beret':
      cloth(shade(dye, -0.2)); round(0.86, 0.04, 0.1); cloth(dye).at(w * 0.14, w * 0.26, 0, () => { void m.ball(w * 1.18, w * 0.3, w * 1.12, { seg: 22 }); void m.at(0, w * 0.26, 0, () => void m.cyl(w * 0.05, w * 0.04, w * 0.18, 6)); }, [0, 0, -12]);
      return;
    case 'helmet': case 'horned-helmet': case 'kabuto':
      m.paint('steel', kind === 'kabuto' ? shade(dye, -0.3) : '#aab2bc'); dome(1.08, 0, 0.96); m.object().paint(kind === 'helmet' ? 'gold' : 'bronze'); round(1.08, 0.04, 0.1);
      if (kind === 'helmet') { cloth(dye).at(0, w * 0.9, -w * 0.1, () => void m.ball(w * 0.16, w * 0.42, w * 0.72, { seg: 12, lump: 0.12 })); return; }
      for (const s of [1, -1]) m.object().paint(kind === 'kabuto' ? 'gold' : 'bone', kind === 'kabuto' ? undefined : '#e2d6b8').tube(kind === 'kabuto' ? [[s * w * 0.12, w * 0.4, w * 1.0], [s * w * 0.72, w * 0.9, w * 1.05], [s * w * 0.86, w * 1.7, w * 0.9]] : [[s * w * 0.95, w * 0.3, 0], [s * w * 1.6, w * 0.42, w * 0.05], [s * w * 1.75, w * 1.4, w * 0.2]], u => w * (kind === 'kabuto' ? 0.1 : 0.24) * (1 - u) ** 0.8 + 0.0006, { sides: 8, seg: 12 });
      return;
    case 'turban':
      for (let i = 0; i < 4; i++) { cloth(i % 2 ? shade(dye, 0.08) : dye).at(0, w * (0.12 + i * 0.16), 0, () => void m.ring(w * (0.86 - i * 0.12), w * 0.27, { seg: 26, sides: 8 }), [(i % 2 ? 1 : -1) * 9, 0, (i % 2 ? -1 : 1) * 8]); }
      cloth(dye); dome(0.72, 0.45, 0.42); m.object().paint({ mat: 'crystal', color: trim }).at(0, w * 0.34, w * 1.08, () => void m.ball(w * 0.14, w * 0.17, w * 0.1));
      return;
    case 'bonnet': case 'hood': case 'veil':
      cloth(dye).at(0, w * 0.02, -w * 0.16, () => void m.ball(w * 1.16, w * 0.86, w * 1.12, { seg: 22 }), [-14, 0, 0]);
      if (kind !== 'hood') cloth(shade(dye, 0.05)).grid(60, 2, (u, v) => { const p = u * TAU, r = w * (1.06 + v * 0.3), wave = sin(u * TAU * 11) * 0.07 * v; return [sin(p) * r, w * (0.02 - v * 0.08 + wave), cos(p) * r - w * 0.1]; }, { closed: true, double: true });
      cloth(kind === 'bonnet' ? '#c0474a' : trim); round(1.12, 0.08, 0.07, 1.4);
      return;
    case 'headphones':
      m.paint({ mat: 'plain', color: dye, gloss: 0.4 }).tube(Array.from({ length: 11 }, (_, i): P3 => { const p = mix(-1.75, 1.75, i / 10); return [sin(p) * w * 1.32, cos(p) * w * 0.62 - w * 0.3, 0]; }), w * 0.1, { sides: 7, smooth: false });
      for (const s of [1, -1]) m.object().paint({ mat: 'plain', color: trim, gloss: 0.4 }).at(s * w * 1.22, -w * 0.42, 0, () => void m.cyl(w * 0.42, w * 0.36, w * 0.24, 16), [0, 0, -s * 90]);
      return;
    default: // headband
      cloth(dye); round(1.0, 0.02, 0.1, 1.6);
      for (const s of [1, -1]) cloth(shade(dye, s * 0.05)).at(s * w * 0.12, 0, -w * 1.04, () => void m.box(w * 0.2, w * 0.9, w * 0.05), [18, 0, s * 16]);
  }
}

/** Lenses in front of two eyes that may look aside: `eye` is the left one, `r` its radius and `aside` where it looks, in degrees. */
export function lenses(m: Mesher, d: CharacterDesign, eye: P3, r: number, aside: number, bone: number): void {
  const kind = (['goggles', 'glasses', 'monocle', 'eyepatch'] as const).find(k => d.accessories.includes(k));
  if (!kind) return;
  const a = (aside * Math.PI) / 180, out = r * (kind === 'eyepatch' ? 0.75 : 0.95), at = (s: number): P3 => [s * (eye[0] + sin(a) * out), eye[1], eye[2] + cos(a) * out];
  m.bind(bone);
  for (const s of kind === 'monocle' || kind === 'eyepatch' ? [1] : [1, -1]) m.at(...at(s), () => {
    if (kind === 'eyepatch') { m.object().paint('leather', '#221c1e'); void m.ball(r * 1.35, r * 1.3, r * 0.5, { seg: 14 }); return; }
    m.object().paint(kind === 'goggles' ? 'bronze' : 'gold'); void m.at(0, 0, 0, () => void m.ring(r * 1.5, r * (kind === 'goggles' ? 0.32 : 0.14), { seg: 22, sides: 6 }), [90, 0, 0]);
  }, [0, s * aside, 0]);
  if (kind === 'glasses' || kind === 'goggles') { const p = at(1), x = Math.max(p[0] - cos(a) * r * 1.4, 0), z = p[2] + sin(a) * r * 1.4; if (x > 0) m.object().paint(kind === 'goggles' ? 'leather' : 'gold', kind === 'goggles' ? '#4a3324' : undefined).tube([[x, p[1] + r * 0.3, z], [0, p[1] + r * 0.75, z + r * 0.35], [-x, p[1] + r * 0.3, z]], r * 0.13, { sides: 5, seg: 8 }); }
}

export interface Back {
  /** Section of the body at `v` along the cloth, 0 at the shoulders and 1 at the rump: height of its axis, half width, half height and depth. */
  at(v: number): { y: number; w: number; h: number; z: number };
  /** Bones that carry the point at this depth. */
  sew(z: number): void;
}

/** A cape laid over a back, falling on both sides. */
export function drape(m: Mesher, b: Back, color: string, trim: string, drop = 0.62): void {
  const place = (u: number, v: number, off = 0): P3 => {
    const s = u * 2 - 1, q = b.at(v), g = s * 2.25, bend = Math.min(Math.abs(g), 1.42), low = Math.max(0, Math.abs(g) - 1.42) / 0.83, side = Math.sign(s) || 1;
    const fold = (0.5 - 0.5 * cos(v * 25)) * 0.03 * low * low;
    return [side * (sin(bend) * (q.w + off) + low * 0.02 + fold), q.y + cos(bend) * (q.h + 0.022 + off) - low * q.h * drop * 2, q.z];
  };
  const before = (p: P3): void => b.sew(p[2]);
  m.object().paint('cloth', color).grid(34, 18, (u, v) => place(u, v), { double: true, before });
  for (const u of [0, 1]) m.object().paint('cloth', trim).tube(Array.from({ length: 19 }, (_, i) => place(u, i / 18)), 0.016, { sides: 6, smooth: false, before: t => b.sew(b.at(t).z) });
  for (const v of [0, 1]) m.object().paint('cloth', trim).tube(Array.from({ length: 25 }, (_, i) => place(i / 24, v)), 0.016, { sides: 6, smooth: false, before: () => b.sew(b.at(v).z) });
}

/** Two bags hanging from a strap over the back. */
export function saddlebags(m: Mesher, b: Back, v: number): void {
  const q = b.at(v); b.sew(q.z);
  m.object().paint('leather', '#4a3222').tube(Array.from({ length: 13 }, (_, i): P3 => { const g = mix(-1.75, 1.75, i / 12); return [sin(g) * (q.w + 0.012), q.y + cos(g) * (q.h + 0.022), q.z]; }), 0.022, { sides: 6, flat: 0.5, smooth: false });
  for (const s of [1, -1]) m.at(s * (q.w + 0.055), q.y - q.h * 0.95, q.z, () => { m.object().paint('leather', '#7a5534'); m.box(0.1, 0.24, 0.27, { bevel: 0.02 }); m.object().paint('leather', '#5e402a').at(s * 0.016, 0.13, 0, () => void m.box(0.1, 0.13, 0.28, { bevel: 0.018 })); m.object().paint('gold').at(s * 0.068, 0.13, 0, () => void m.ball(0.018)); }, [0, 0, s * 5]);
}
