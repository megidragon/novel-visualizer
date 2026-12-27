/**
 * Ten animals and the western dragon from one recipe. A species is a table of proportions, measured in
 * shoulder heights; the legs find the ground by themselves, so the same poses
 * serve a rabbit and an ox.
 */
import { Color, Quaternion, Vector3 } from 'three';
import type { CharacterDesign, PoseId } from '@nv/core';
import { rng } from '@nv/core';
import type { Mesher, P2, P3 } from '../gfx/mesher.ts';
import { clamp, mix, noise2, smoothstep } from '../gfx/noise.ts';
import { coat, twist, type Anatomy, type Moment } from './creature.ts';
import { batWing, featherWing } from './gear.ts';
import { aim, bend } from './rig.ts';
import { drape, hat, hatRise, lenses, saddlebags, type Back } from './tack.ts';
import { DEG, Tailor, blend, lightness, shade } from './tailor.ts';

export type QuadrupedId = 'wolf' | 'dog' | 'cat' | 'fox' | 'tiger' | 'bear' | 'deer' | 'horse' | 'ox' | 'rabbit' | 'dragon';

interface Spec {
  /** Metres to the shoulder. */
  size: number;
  /** From shoulder to hip. */
  length: number;
  rump: number;
  /** Half width and half height. */
  chest: P2;
  belly: P2;
  hip: P2;
  neck: [length: number, pitch: number, base: number, top: number];
  /** Skull: half width, half height, length. */
  head: P3;
  muzzle: [length: number, width: number, height: number, drop: number];
  ears: ['point' | 'round' | 'long' | 'leaf' | 'flop', number];
  tail: ['brush' | 'thin' | 'tuft' | 'stub' | 'flow' | 'spade', length: number, rest: number];
  legs: [upper: number, lower: number, foot: number];
  hoof?: boolean;
  fangs?: boolean;
  ruff?: number;
  mane?: boolean;
  horns?: 'antlers' | 'ox' | 'dragon';
  /** Scales instead of fur, plates on the belly, spikes on the back. */
  scaly?: boolean;
  /** Size of the wings of those born with them. */
  wings?: number;
  marks?: 'stripes' | 'socks' | 'mask' | 'plain';
  eye?: number;
  /** Degrees the eyes look aside. */
  aside?: number;
  slit?: boolean;
  nature: [string, string, string];
  rears?: boolean;
  /** Rests on its haunches. */
  squat?: boolean;
}

const SPECS: Record<QuadrupedId, Spec> = {
  wolf: { size: 0.84, length: 0.98, rump: 0.95, chest: [0.17, 0.25], belly: [0.13, 0.18], hip: [0.145, 0.19], neck: [0.36, 38, 0.19, 0.14], head: [0.125, 0.115, 0.2], muzzle: [0.2, 0.062, 0.056, 0.035], ears: ['point', 0.15], tail: ['brush', 0.72, -48], legs: [0.115, 0.045, 0.042], fangs: true, ruff: 1, marks: 'mask', nature: ['#7b8089', '#dcd8cf', '#474a54'] },
  dog: { size: 0.6, length: 0.98, rump: 0.97, chest: [0.17, 0.23], belly: [0.13, 0.17], hip: [0.145, 0.18], neck: [0.34, 48, 0.17, 0.13], head: [0.15, 0.14, 0.23], muzzle: [0.17, 0.075, 0.07, 0.045], ears: ['flop', 0.2], tail: ['brush', 0.62, 22], legs: [0.105, 0.048, 0.05], ruff: 0.25, marks: 'socks', eye: 0.048, nature: ['#b57c45', '#efe0c6', '#5f3d24'] },
  cat: { size: 0.32, length: 1.08, rump: 1.02, chest: [0.15, 0.19], belly: [0.14, 0.17], hip: [0.145, 0.18], neck: [0.22, 44, 0.15, 0.13], head: [0.2, 0.175, 0.27], muzzle: [0.055, 0.085, 0.06, 0.06], ears: ['point', 0.2], tail: ['thin', 1.05, 34], legs: [0.1, 0.05, 0.055], marks: 'socks', eye: 0.066, aside: 26, slit: true, nature: ['#3f3d46', '#eee6da', '#c9803a'] },
  fox: { size: 0.44, length: 1.05, rump: 0.98, chest: [0.15, 0.21], belly: [0.125, 0.16], hip: [0.135, 0.17], neck: [0.3, 42, 0.17, 0.13], head: [0.155, 0.135, 0.22], muzzle: [0.2, 0.052, 0.05, 0.045], ears: ['point', 0.24], tail: ['brush', 1.12, -18], legs: [0.095, 0.042, 0.043], ruff: 0.7, marks: 'mask', eye: 0.045, slit: true, nature: ['#d06a22', '#f5ede1', '#2b1d1b'] },
  tiger: { size: 1.0, length: 1.16, rump: 0.96, chest: [0.2, 0.27], belly: [0.17, 0.22], hip: [0.175, 0.22], neck: [0.3, 26, 0.21, 0.18], head: [0.18, 0.165, 0.24], muzzle: [0.1, 0.105, 0.08, 0.055], ears: ['round', 0.068], tail: ['thin', 0.98, -22], legs: [0.13, 0.075, 0.08], fangs: true, ruff: 0.55, marks: 'stripes', eye: 0.036, aside: 24, nature: ['#dd8432', '#f7f0e3', '#231b1b'] },
  bear: { size: 1.08, length: 1.0, rump: 0.93, chest: [0.27, 0.32], belly: [0.27, 0.3], hip: [0.25, 0.27], neck: [0.26, 14, 0.26, 0.22], head: [0.2, 0.18, 0.26], muzzle: [0.15, 0.085, 0.08, 0.07], ears: ['round', 0.066], tail: ['stub', 0.06, -30], legs: [0.16, 0.105, 0.105], fangs: true, ruff: 0.4, marks: 'plain', eye: 0.027, aside: 30, nature: ['#5b3c29', '#9a7554', '#2a1c16'], rears: true },
  deer: { size: 1.06, length: 0.84, rump: 1.02, chest: [0.13, 0.19], belly: [0.13, 0.16], hip: [0.128, 0.17], neck: [0.52, 60, 0.135, 0.085], head: [0.09, 0.09, 0.165], muzzle: [0.17, 0.05, 0.048, 0.045], ears: ['leaf', 0.17], tail: ['stub', 0.07, 10], legs: [0.09, 0.028, 0.026], hoof: true, horns: 'antlers', marks: 'socks', eye: 0.032, aside: 70, nature: ['#a76f3e', '#f1e3cc', '#5a3b25'], rears: true },
  horse: { size: 1.56, length: 0.9, rump: 0.99, chest: [0.145, 0.2], belly: [0.155, 0.18], hip: [0.155, 0.19], neck: [0.6, 53, 0.17, 0.1], head: [0.082, 0.108, 0.2], muzzle: [0.25, 0.056, 0.063, 0.078], ears: ['leaf', 0.105], tail: ['flow', 0.72, -66], legs: [0.115, 0.042, 0.04], hoof: true, mane: true, marks: 'plain', eye: 0.022, aside: 72, nature: ['#7d4b2c', '#3b251b', '#241712'], rears: true },
  ox: { size: 1.42, length: 1.08, rump: 0.94, chest: [0.24, 0.31], belly: [0.26, 0.28], hip: [0.22, 0.25], neck: [0.32, 12, 0.24, 0.17], head: [0.125, 0.13, 0.2], muzzle: [0.19, 0.09, 0.082, 0.085], ears: ['leaf', 0.13], tail: ['tuft', 0.72, -78], legs: [0.13, 0.06, 0.055], hoof: true, horns: 'ox', marks: 'plain', eye: 0.022, aside: 72, nature: ['#5e4737', '#c0a688', '#2a1e18'], rears: true },
  rabbit: { size: 0.25, length: 0.62, rump: 1.16, chest: [0.22, 0.26], belly: [0.27, 0.33], hip: [0.3, 0.37], neck: [0.2, 58, 0.22, 0.18], head: [0.24, 0.23, 0.34], muzzle: [0.09, 0.12, 0.11, 0.07], ears: ['long', 0.62], tail: ['stub', 0.16, 24], legs: [0.16, 0.075, 0.08], marks: 'plain', eye: 0.07, aside: 62, nature: ['#cbbfae', '#f7f2e9', '#d99a94'], squat: true },
  dragon: { size: 1.75, length: 1.12, rump: 0.93, chest: [0.24, 0.29], belly: [0.2, 0.235], hip: [0.21, 0.25], neck: [0.86, 54, 0.2, 0.1], head: [0.112, 0.105, 0.2], muzzle: [0.23, 0.074, 0.066, 0.03], ears: ['leaf', 0.13], tail: ['spade', 1.75, -16], legs: [0.155, 0.07, 0.072], fangs: true, horns: 'dragon', marks: 'plain', eye: 0.03, aside: 48, slit: true, nature: ['#9a3227', '#e3bf86', '#2e1d20'], rears: true, scaly: true, wings: 0.78 },
};

const HIPS = 0, SPINE = 1, CHEST = 2, NECK1 = 3, NECK2 = 4, HEAD = 5, JAW = 6, EAR_L = 7, EAR_R = 8, LID_L = 9, LID_R = 10, TAIL = 11, FL = 15, FR = 18, HL = 21, HR = 24, WING_L = 27, WING_R = 28;
/** Leg: height of the joint, thigh, shin and foot. */
const FORE = [0.66, 0.27, 0.26, 0.17, 2], HIND = [0.7, 0.29, 0.3, 0.25, 20];

/* ---- poses ---- */

interface Stance {
  hy?: number; pitch?: number; z?: number; roll?: number; arch?: number; neck?: number; neckYaw?: number; nose?: number; tilt?: number; tail?: number; curl?: number; wag?: number; jaw?: number;
  /** Paws: [out, up, forward]. */
  fl?: P3; fr?: P3; hl?: P3; hr?: P3;
  flatF?: number; flatH?: number; fall?: number;
  /** The front legs hang from the chest instead of standing. */
  lift?: number;
  flap?: number;
  /** Wings spread to look big. */
  show?: number;
}
const SIZE = 31;
const { sin, cos, PI, max } = Math;

const step = (phase: number, reach: number, high: number, duty: number): P3 => {
  const p = phase - Math.floor(phase);
  if (p < duty) return [0, 0, reach * (1 - (2 * p) / duty)];
  const t = (p - duty) / (1 - duty);
  return [0, sin(t * PI) * high, reach * (-1 + 2 * t * t * (3 - 2 * t))];
};
const WALK = { rate: 1.05, reach: 0.27, duty: 0.62 }, RUN = { rate: 2.1, reach: 0.5, duty: 0.36 };

function stance(pose: PoseId, c: Moment, spec: Spec, howls: boolean): Stance {
  const t = c.time, idle = sin(t * 0.6) * 1.5;
  // Hoofed animals never sit like dogs: they lie down or stay on their feet.
  if (spec.wings && (pose === 'cast' || pose === 'raise' || pose === 'cheer')) { const w = sin(t * 2) * 0.03; return { hy: 0.97, pitch: 16, arch: -6, neck: -16, nose: 8 + sin(t * 1.7) * 2, jaw: 0.8, tail: 10, curl: 6, fl: [0.12, 0, 0.1 + w], fr: [0.12, 0, 0.02 - w], hl: [0.1, 0, 0.05], hr: [0.1, 0, -0.08], show: 1 }; }
  if (spec.hoof) { if (pose === 'sit' || pose === 'sit-floor') pose = 'meditate'; else if (pose === 'think' || pose === 'hands-behind') pose = 'stand'; else if (pose === 'proud') return { hy: 1, pitch: 3, neck: -10 + idle, nose: 16, tail: 24, fl: [0, 0, 0.05], fr: [0, 0, 0.02], hl: [0, 0, -0.1], hr: [0, 0, -0.04] }; }
  switch (pose) {
    case 'walk': { const f = t * WALK.rate, s = (o: number): P3 => step(f + o, WALK.reach, 0.13, WALK.duty); return { hl: s(0), fl: s(0.25), hr: s(0.5), fr: s(0.75), hy: 0.985 + sin(f * 4 * PI) * 0.012, roll: sin(f * 2 * PI) * 1.6, neck: 4 + sin(f * 4 * PI) * 3, wag: 0.4 }; }
    case 'run': { const f = t * RUN.rate, s = (o: number, r = RUN.reach): P3 => step(f + o, r, 0.24, RUN.duty), w = sin(f * 2 * PI); return { hl: s(0), hr: s(0.1), fl: s(0.52), fr: s(0.64), hy: 0.97 + w * 0.07, pitch: cos(f * 2 * PI) * 9, arch: -w * 12, neck: 16 - w * 8, nose: -8, tail: 26, z: 0.02 }; }
    case 'fly': { const f = t * 0.9, w = sin(f * 2 * PI); return { hy: 1.1 + w * 0.05, pitch: 10 + w * 4, arch: -4, neck: -4, tail: 20, fl: [0, 0.42 + w * 0.12, 0.45], fr: [0, 0.3 - w * 0.12, 0.3], hl: [0, 0.3 - w * 0.1, -0.42], hr: [0, 0.38 + w * 0.1, -0.3], flap: 1 }; }
    case 'dance': { const f = t * 1.5, w = max(0, sin(f * 2 * PI)), v = max(0, -sin(f * 2 * PI)); return { hy: 0.97 + (w + v) * 0.08, pitch: 6, roll: sin(f * 2 * PI) * 6, neckYaw: sin(f * PI) * 26, neck: -12, tail: 40, wag: 1, fl: [0.05, w * 0.35, 0.12], fr: [0.05, v * 0.35, 0.12], hl: [0, v * 0.12, 0], hr: [0, w * 0.12, 0] }; }
    case 'sit': case 'sit-floor': case 'proud': case 'think': case 'hands-behind': return { hy: 0.47, pitch: 34, neck: pose === 'think' ? 8 : -4 + idle, neckYaw: pose === 'think' ? 12 : 0, tilt: pose === 'think' ? 14 : 0, nose: pose === 'proud' ? 12 : 22, hl: [0.16, 0, 0.42], hr: [0.16, 0, 0.42], fl: [0, 0, -0.06], fr: [0, 0, -0.02], flatH: 1, tail: 26, curl: 8 };
    case 'lie': case 'meditate': case 'relaxed': return { hy: 0.36, pitch: 4, arch: 2, neck: pose === 'lie' ? 34 : 4 + idle, nose: pose === 'lie' ? -8 : 2, hl: [0.24, 0, 0.36], hr: [0.24, 0, 0.36], fl: [0.03, 0, 0.42], fr: [0.03, 0, 0.36], flatH: 1, flatF: 0.9, tail: 6, curl: 5, wag: 0.1 };
    case 'guard': return { hy: 0.9, pitch: -3, arch: 7, neck: 22 + sin(t * 1.4) * 2, nose: -10, tail: 18, fl: [0.1, 0, 0.14], fr: [0.1, 0, -0.02], hl: [0.1, 0, -0.06], hr: [0.1, 0, -0.16], jaw: 0.12 };
    case 'crouch': return { hy: 0.64, pitch: -4, arch: 5, neck: 22, nose: -14, fl: [0.06, 0, 0.18], fr: [0.06, 0, 0.02], hl: [0.08, 0, 0.1], hr: [0.08, 0, -0.02], tail: -6 };
    case 'attack': {
      const k = c.since % 2.4, load = smoothstep(0, 0.35, k) * (1 - smoothstep(0.4, 0.56, k)), hit = smoothstep(0.4, 0.56, k) * (1 - smoothstep(0.95, 1.7, k));
      return { hy: 0.95 - load * 0.2 + hit * 0.04, pitch: -6 * load + 16 * hit, z: -0.18 * load + 0.42 * hit, arch: 6 * load - 6 * hit, neck: 22 * load - 6 * hit, nose: -12 * load, jaw: hit, tail: 24, fl: [0.06, 0.55 * hit, 0.12 + 0.7 * hit], fr: [0.08, 0.38 * hit, 0.05 + 0.55 * hit], hl: [0.08, 0, 0.05 - 0.05 * hit], hr: [0.08, 0, -0.1] };
    }
    case 'cast': case 'raise': case 'cheer': {
      if (howls && pose !== 'cheer') return { hy: 0.98, pitch: 8, neck: -34, nose: -30 + sin(t * 1.7) * 2, jaw: 0.62, tail: -8, fl: [0.02, 0, 0.06] };
      if (spec.rears) { const w = sin(t * 3.1) * 0.1; return { hy: spec.hoof ? 0.8 : 0.92, pitch: spec.hoof ? 50 : 66, neck: 12, nose: 14, jaw: 0.4, lift: 1, z: 0.14, fl: [0.02, 0.1 + w, 0.18], fr: [0.02, 0.1 - w, 0.1], hl: [0.05, 0, 0.18], hr: [0.05, 0, 0.1], tail: -10 }; }
      const hop = max(0, sin(t * 7)) * (pose === 'cheer' ? 0.18 : 0); return { hy: 1 + hop, pitch: 12, neck: -16, nose: -10, jaw: 0.5, tail: 40, wag: 1.2, fl: [0, hop + (pose === 'cheer' ? 0.1 : 0.3), 0.18], fr: [0, hop, 0.02], hl: [0, hop, 0], hr: [0, hop, 0] };
    }
    case 'aim': case 'point': case 'reach': return { hy: 0.98, pitch: 2, neck: 6, nose: -4, fr: [-0.02, 0.36, 0.24], tail: 34, wag: 0.05, z: 0.03 };
    case 'bow': case 'kneel': case 'pray': return { hy: 0.98, pitch: -24, neck: 16, nose: -12, fl: [0.05, 0, 0.46], fr: [0.05, 0, 0.42], flatF: 1, tail: 30, wag: 1 };
    case 'read': case 'weep': return { hy: 0.97, pitch: -4, neck: spec.neck[1] + 32, nose: 2 + sin(t * 2.2) * 4, tail: -10, fl: [0.03, 0, 0.12] };
    case 'recoil': return { hy: 0.84, pitch: 7, z: -0.2, arch: 9, neck: -12, nose: 12, tail: -30, fl: [0.07, 0, 0.22], fr: [0.07, 0, 0.1], hl: [0.05, 0, 0.1], hr: [0.05, 0, 0.0] };
    case 'wounded': return { hy: 0.84 + sin(t * 1.6) * 0.012, pitch: -6, roll: 5, neck: 34, nose: 10, tail: -26, fr: [-0.03, 0.17, 0.06], fl: [0.05, 0, 0.05], hl: [0.04, 0, 0.06], hr: [0.06, 0, -0.08] };
    default: if (spec.squat) return { hy: 0.7, pitch: 12, neck: -10 + idle, hl: [0.06, 0, 0.42], hr: [0.06, 0, 0.36], fl: [0.02, 0, 0.1], fr: [0.02, 0, 0.02], flatH: 1 };
      return { neck: idle, tail: 0, fl: [0, 0, 0.03], fr: [0, 0, -0.03], hl: [0.01, 0, -0.05], hr: [0.01, 0, 0.03] };
  }
}

/* ---- body ---- */

type Station = [z: number, y: number, w: number, h: number];
/** Smooth curve through the stations of a hull. */
function through(k: Station[], v: number): Station {
  const t = v * (k.length - 1), i = Math.min(k.length - 2, Math.floor(t)), f = t - i, p = [k[max(0, i - 1)], k[i], k[i + 1], k[Math.min(k.length - 1, i + 2)]];
  const at = (n: number): number => 0.5 * (2 * p[1][n] + (p[2][n] - p[0][n]) * f + (2 * p[0][n] - 5 * p[1][n] + 4 * p[2][n] - p[3][n]) * f * f + (3 * p[1][n] - p[0][n] - 3 * p[2][n] + p[3][n]) * f * f * f);
  return [at(0), at(1), max(0, at(2)), max(0, at(3))];
}
export function hull(m: Mesher, k: Station[], nu: number, nv: number, before?: (a: number, z: number, v: number) => void): void {
  m.grid(nu, nv, (u, v) => { const [z, y, w, h] = through(k, v), a = u * PI * 2; return [cos(a) * w, y + sin(a) * h, z]; }, { closed: true, before: before ? (p, u, v) => before(u * PI * 2, p[2], v) : undefined });
}

/** Glossy eyes, each with a lid that turns on its own axis: see `openLid`. Made of `skin`, so that no style breaks them up. */
export function eyes(m: Mesher, at: P3, r: number, aside: number, color: string, lid: string, o: { slit?: boolean; glow?: number; head: number; lids: [number, number]; rim?: string }): void {
  const skin = m.id, id = m.ids.take();
  for (const s of [1, -1]) m.at(s * at[0], at[1], at[2], () => {
    m.setId(id).bind(o.head).paint({ mat: 'skin', color: o.rim ?? '#17110f', gloss: 0.3 }).at(0, 0, -r * 0.12, () => void m.ball(r * 1.16, r * 1.12, r, { seg: 12 }));
    m.paint({ mat: 'skin', color, gloss: 0.7, glow: o.glow ?? 0.12 }).ball(r, r, r, { seg: 16 });
    // Pupil and glint are caps of slightly larger spheres.
    const cap = (k: number, x: number, y: number, w: number, h: number): void => void m.grid(14, 3, (u, v) => { const g = u * PI * 2, q: P3 = [x + cos(g) * w * v, y + sin(g) * h * v, 0]; return [q[0] * r, q[1] * r, Math.sqrt(max(0, k * k - q[0] ** 2 - q[1] ** 2)) * r]; }, { closed: true, invert: true });
    m.paint({ mat: 'skin', color: '#0b0808', gloss: 0.6, glow: 0 }); cap(1.03, 0, 0, o.slit ? 0.2 : 0.56, 0.68);
    m.paint({ mat: 'skin', color: '#ffffff', glow: 0.8 }); cap(1.06, -0.3, 0.4, 0.2, 0.2);
  }, [0, s * aside, 0]);
  // Closed in the rest pose; opening them rolls them back into the head. The lashes draw the line of a closed eye.
  for (const s of [1, -1]) m.at(s * at[0], at[1], at[2], () => {
    const on = (a: number, b: number, k: number): P3 => [sin(a) * cos(b) * r * k, sin(b) * r * k, cos(a) * cos(b) * r * k];
    m.setId(skin).bind(o.lids[s > 0 ? 0 : 1]).paint({ mat: 'plain', color: lid }).at(0, 0, -r * 0.1, () => {
      m.grid(12, 6, (u, v) => on((u * 2 - 1) * 1.7, mix(-0.75, 1.5, v), 1.24), { double: true });
      m.paint({ mat: 'plain', color: o.rim ?? '#17110f' }).tube(Array.from({ length: 9 }, (_, i) => { const u = i / 4 - 1; return on(u * 1.45, -0.75 + 0.3 * u * u, 1.26); }), u => r * (0.05 + 0.1 * sin(u * PI)), { sides: 5, seg: 14 });
    });
  }, [0, s * aside, 0]);
}

/** Orientation of a lid drawn by `eyes`: `closed` from -0.3 (wide open) to 1. Half closed must still show the pupil. */
export const openLid = (q: Quaternion, head: Quaternion, aside: number, closed: number): Quaternion => twist(twist(q.copy(head), 0, aside), -(1 - (closed > 0 ? Math.min(1, closed) ** 1.7 : Math.max(-0.3, closed))) * 84).multiply(unaside.setFromAxisAngle(Yaxis, -aside * DEG));
const unaside = new Quaternion(), Yaxis = new Vector3(0, 1, 0);

const v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), q1 = new Quaternion(), side = new Quaternion(), Zaxis = new Vector3(0, 0, 1);

export function quadruped(d: CharacterDesign): Anatomy {
  const spec = SPECS[d.species as QuadrupedId], young = d.age === 'child' ? 1 : 0, S = spec.size * clamp(d.height, 0.4, 3) * (young ? 0.6 : 1), L = spec.length, r = rng(`beast ${d.id}`), heavy = { slim: 0.9, average: 1, athletic: 1.05, broad: 1.15, stout: 1.28 }[d.build];
  const wide = (p: P2): P2 => [p[0] * heavy, p[1] * mix(1, heavy, 0.4)], chest = wide(spec.chest), belly = wide(spec.belly), hip = wide(spec.hip), big = young ? 1.3 : 1;
  const [hw, hh, hl] = spec.head.map(x => x * big) as P3, [ml, mw, mh, drop] = spec.muzzle.map(x => x * (young ? 1.1 : 1)), [neckL, neckP, neckA, neckB] = spec.neck, [upper, lower, foot] = spec.legs.map(x => x * (young ? 1.15 : 1));
  let [a, b, c] = coat(d, spec.nature);
  if (spec.marks === 'stripes') {
    // Dark stripes on a pale hide and pale ones on a dark hide, whatever the order the colours came in.
    if (lightness(a) < 0.3 ? lightness(b) > lightness(c) : lightness(b) < lightness(c)) [b, c] = [c, b];
    if (Math.abs(lightness(c) - lightness(a)) < 0.18) c = shade(a, lightness(a) > 0.3 ? -0.72 : 0.6);
  }
  const jh = HIND[0] * spec.rump, js = FORE[0], xf = chest[0] * 0.6, xh = hip[0] * 0.62, top = hl * 0.95, winged = Boolean(spec.wings) || d.traits.includes('feather-wings') || d.traits.includes('bat-wings'), hideMat = spec.scaly ? 'scales' : 'fur', howls = ['wolf', 'dog', 'fox'].includes(d.species);
  const base: P3 = [0, 1 - chest[1] * 0.66, L / 2 + chest[0] * 0.3], up = (k: number): P3 => [0, base[1] + sin(neckP * DEG) * neckL * k, base[2] + cos(neckP * DEG) * neckL * k], skull = up(1), aside = spec.aside ?? 42, e = (spec.eye ?? 0.034) * (young ? 1.25 : 1), eye: P3 = [hw * 0.82 - e * 0.55 * sin(aside * DEG), hh * 0.22, hl * 0.68 - e * 0.5 * cos(aside * DEG)], pivot: P3 = [0, -hh * 0.28, hl * 0.42], root: P3 = [0, spec.rump - hip[1] * 0.42, -L / 2 - hip[0] * 0.98], ear: P3 = [hw * 0.62, hh * 0.86, hl * 0.12], wing: P3 = [chest[0] * 0.55, 0.95, L * 0.3];
  const tailL = spec.tail[1], plus = (p: P3, q: P3): P3 => [p[0] + q[0], p[1] + q[1], p[2] + q[2]];

  const rest: P3[] = [[0, jh, -L / 2], [0, mix(jh, js, 0.5), 0], [0, js, L / 2], base, up(0.5), skull, plus(skull, pivot), plus(skull, ear), plus(skull, [-ear[0], ear[1], ear[2]]), plus(skull, eye), plus(skull, [-eye[0], eye[1], eye[2]])];
  for (let i = 0; i < 4; i++) rest.push([0, root[1], root[2] - (tailL * i) / 4]);
  for (const [x, y, z, l] of [[xf, js, L / 2, FORE], [-xf, js, L / 2, FORE], [xh, jh, -L / 2, HIND], [-xh, jh, -L / 2, HIND]] as [number, number, number, number[]][]) rest.push([x, y, z], [x, y - l[1], z], [x, y - l[1] - l[2], z]);
  rest.push(wing, [-wing[0], wing[1], wing[2]]);
  const bind = rest.map((p): P3 => [p[0] * S, p[1] * S, p[2] * S]);

  const pale = Array.from({ length: 9 }, (_, i) => new Color(a).lerp(new Color(b), i / 8)), dark = new Color(c);
  const fur = (m: Mesher, k: number): void => void m.paint({ mat: hideMat, color: pale[clamp(Math.round(k * 8), 0, 8)], gloss: spec.scaly ? 0.25 : undefined });
  const under = spec.marks === 'plain' && !spec.scaly ? 0.35 : 1, striped = spec.marks === 'stripes';
  /** Colour of a point of the hide: pale below, striped if it is a tiger. */
  const hide = (m: Mesher, angle: number, z: number, freq = 7, seed = 0): void => {
    const h = sin(angle), low = smoothstep(0.05, -0.62, h) * under;
    if (striped && h > -0.62 && sin(z * freq * 6.28 + noise2(angle * 1.6 + seed, z * 3) * 2.4 + Math.abs(cos(angle)) * 1.3) > 0.5 - 0.35 * h) m.paint({ mat: hideMat, color: dark });
    else fur(m, low);
  };

  const R = spec.rump, brim = hw * (spec.ears[0] === 'long' ? 0.62 : 0.74);
  const barrel: Station[] = [[-L / 2 - hip[0] * 1.12, R - hip[1] * 0.9, 0, 0], [-L / 2 - hip[0] * 0.78, R - hip[1] * 0.93, hip[0] * 0.74, hip[1] * 0.74], [-L / 2 + 0.03, R - hip[1], hip[0], hip[1]], [-L * 0.05, mix(R, 1, 0.45) - belly[1] - 0.015, belly[0], belly[1]], [L / 2 - 0.12, 1 - chest[1], chest[0], chest[1]], [L / 2 + chest[0] * 0.5, 1 - chest[1] * 0.98, chest[0] * 0.82, chest[1] * 0.8], [L / 2 + chest[0] * 1.02, 1 - chest[1] * 0.95, 0, 0]];

  const build = (m: Mesher): void => void m.at(0, 0, 0, () => {
    const t = new Tailor(m, null as never), body = m.ids.take();
    /** The bones of the trunk that carry what is at this depth. */
    const trunk = (z: number): void => { const s = smoothstep(-L / 2, L * 0.08, z), k = smoothstep(-L * 0.08, L / 2, z); m.bindMany([[HIPS, 1 - s], [SPINE, s * (1 - k)], [CHEST, s * k]]); };
    // Barrel.
    m.setId(body);
    hull(m, barrel, striped ? 34 : 24, striped ? 74 : 26, (q, z) => {
      trunk(z);
      hide(m, q, z);
    });
    // Neck, rooted deep in the shoulders.
    const deep = 0.55, spine = Array.from({ length: 9 }, (_, i): P3 => { const k = i / 8, p = up(mix(-deep * 0.4, 1.04, k)); return [p[0], p[1] - 0.03 * sin(k * PI), p[2]]; });
    m.setId(body).tube(spine, u => mix(neckA, neckB, smoothstep(0, 0.9, u)), { sides: striped ? 26 : 18, seg: striped ? 24 : 12, caps: false, before: u => { m.bindMany([[CHEST, 1 - smoothstep(0.05, 0.4, u)], [NECK1, smoothstep(0.05, 0.4, u) * (1 - smoothstep(0.45, 0.8, u))], [NECK2, smoothstep(0.45, 0.8, u) * (1 - smoothstep(0.9, 1.1, u))], [HEAD, smoothstep(0.9, 1.1, u) * 0.6]]); if (striped) (sin(u * 26) > 0.55 ? m.paint({ mat: hideMat, color: dark }) : fur(m, 0)); else fur(m, 0); } });

    /** A skirt of pointed tufts around a neck or a jaw: rooted on an ellipse, it leans along `dir`. */
    const fringe = (o: P3, dir: P3, rx: number, ry: number, out: number, long: number, teeth: number, from: number, to: number): void => {
      const side: P3 = [1, 0, 0], above: P3 = [0, -dir[2], dir[1]], n = teeth * 4;
      m.grid(n, 5, (u, v) => {
        const g = mix(from, to, u) * DEG, saw = Math.abs(((u * teeth) % 1) * 2 - 1), l = v * long * (1 - 0.42 * saw) * mix(0.75, 1.1, max(0, -sin(g))), w = out * sin(v * PI * 0.62) - 0.012 * (1 - v) + 0.012 * v * (1 - saw), c0 = cos(g) * (rx + w), s0 = sin(g) * (ry + w);
        return [o[0] + side[0] * c0 + dir[0] * l, o[1] + above[1] * s0 + dir[1] * l, o[2] + above[2] * s0 + dir[2] * l];
      }, { double: true, invert: true, closed: to - from >= 360, before: (_p, u) => fur(m, smoothstep(0.35, -0.55, sin(mix(from, to, u) * DEG)) * (spec.marks === 'plain' ? 0.5 : 1)) });
    };

    // Head.
    const face = m.ids.take();
    m.at(...skull, () => {
      m.setId(face).bind(HEAD);
      hull(m, [[-hl * 0.36, hh * 0.1, 0, 0], [-hl * 0.22, hh * 0.1, hw * 0.72, hh * 0.76], [hl * 0.22, hh * 0.12, hw, hh], [hl * 0.62, hh * 0.02, hw * 0.86, hh * 0.82], [top, -drop * 0.55, mix(hw, mw, 0.72), mix(hh, mh, 0.68)], [top + ml * 0.55, -drop * 0.85, mw, mh], [top + ml * 0.95, -drop, mw * 0.86, mh * 0.82], [top + ml * 1.1, -drop, 0, 0]], 22, 30, (q, z) => {
        const snout = smoothstep(hl * 0.5, top + ml * 0.4, z), h = sin(q), brow = (spec.marks === 'mask' || striped) && z > hl * 0.66 && z < hl * 0.95 && h > 0.5 && h < 0.86;
        if (brow) { m.paint({ mat: hideMat, color: pale[6] }); return; }
        if (spec.marks === 'mask' || striped) { if (striped && z < hl * 0.7 && h > 0.2 && sin(z * 70 + Math.abs(cos(q)) * 5) > 0.45) m.paint({ mat: hideMat, color: dark }); else fur(m, max(smoothstep(0.25, -0.35, h) * mix(0.7, 1, snout), 0)); }
        else fur(m, spec.marks === 'plain' ? snout * 0.9 : max(snout * 0.85, smoothstep(-0.1, -0.7, h)));
      });
      const nz = top + ml * 1.02;
      if (!spec.scaly) m.object().paint({ mat: 'plain', color: d.species === 'rabbit' ? '#d98f8a' : spec.hoof ? shade(b, -0.55) : '#1f1716', gloss: 0.5 }).at(0, -drop + mh * 0.42, nz, () => void m.ball(mw * (spec.hoof ? 0.62 : 0.46), mh * 0.38, ml * 0.12 + 0.01, { seg: 10 }));
      // The mouth lives between the skull and a jaw that turns.
      m.object().paint('plain', '#7c3038').at(0, -drop - mh * 0.55, top * 0.7 + ml * 0.4, () => void m.ball(mw * 0.72, mh * 0.2, ml * 0.52 + hl * 0.12, { seg: 10 }));
      m.setId(face).bind(JAW);
      const chin = spec.squat ? 0.62 : 1;
      hull(m, [[hl * 0.3, -hh * 0.5, 0, 0], [hl * 0.42, -hh * 0.52, mw * 0.95 * chin, mh * 0.42], [top, -drop - mh * 0.82 * chin, mw * 0.92 * chin, mh * 0.4 * chin], [top + ml * 0.6 * chin, -drop - mh * 0.92 * chin, mw * 0.76 * chin, mh * 0.32 * chin], [top + ml * 0.9 * chin, -drop - mh * 0.9 * chin, mw * 0.6 * chin, mh * 0.28 * chin], [top + ml * 0.99 * chin, -drop - mh * 0.88 * chin, 0, 0]], 14, 14, () => fur(m, spec.marks === 'plain' ? 0.7 : 1));
      m.object().paint('plain', '#c9626c').at(0, -drop - mh * 0.62, top * 0.75 + ml * 0.35, () => void m.ball(mw * 0.5, mh * 0.12, ml * 0.5 + hl * 0.1, { seg: 8 }));
      if (spec.fangs) for (const s of [1, -1]) { m.object().paint('bone', '#f4eedd').bind(HEAD).at(s * mw * 0.62, -drop - mh * 0.5, top + ml * 0.72, () => void m.cyl(mw * 0.13, 0.001, mh * 0.85, 6), [180, 0, 0]); m.bind(JAW).at(s * mw * 0.46, -drop - mh * 0.75, top + ml * 0.8, () => void m.cyl(mw * 0.11, 0.001, mh * 0.6, 6)); }
      const glow = d.traits.includes('glowing-eyes');
      m.bind(HEAD);
      eyes(m, eye, e, aside, d.eyes, shade(a, -0.12), { slit: spec.slit, glow: glow ? 2.2 : undefined, head: HEAD, lids: [LID_L, LID_R] });
      if (striped || d.species === 'cat' || d.species === 'rabbit') for (const s of [1, -1]) for (const i of [-1, 0, 1]) m.object().bind(HEAD).paint('plain', '#f4efe6').tube([[s * mw * 0.7, -drop + i * mh * 0.12, top + ml * 0.6], [s * (mw + hw * 0.7), -drop + i * mh * 0.45 + 0.01, top + ml * 0.4]], hw * 0.012, { sides: 3 });
      // Ears.
      for (const s of [1, -1]) m.bind(s > 0 ? EAR_L : EAR_R).at(s * ear[0], ear[1], ear[2], () => {
        const [kind, size0] = spec.ears, z = size0 * (young ? 1.15 : 1), tone = spec.marks === 'mask' ? pale[0].clone().lerp(dark, 0.45) : pale[0], pink = blend(b, '#d88f86', 0.6);
        const leaf = (len: number, w: number, dir: P3, tilt: number): void => { for (const inner of [0, 1]) { m.object().paint({ mat: hideMat, color: inner ? pink : tone }); t.blade([0, 1, 2, 3, 4, 5, 6].map((i): P3 => { const u = (i / 6) * (1 - inner * 0.2); return [dir[0] * len * u * s, dir[1] * len * u - (tilt * u * u) * len, dir[2] * len * u + inner * w * 0.16]; }), () => [0, 0, 1], u => w * (kind === 'point' ? (1 - inner * 0.35) * (1 - u ** 1.4) : (1 - inner * 0.35) * sin((0.16 + u * 0.82) * PI) ** 0.8) + 0.001, () => w * (inner ? 0.05 : 0.22)); } };
        if (kind === 'round') { m.object().paint({ mat: hideMat, color: tone }).at(0, z * 0.45, 0, () => void m.ball(z, z, z * 0.45, { seg: 12 })); m.object().paint({ mat: hideMat, color: striped ? pale[8] : pink }).at(0, z * 0.45, z * 0.26, () => void m.ball(z * 0.62, z * 0.62, z * 0.26, { seg: 10 })); }
        else if (kind === 'point') leaf(z, z * 0.46, [0.22, 1, -0.05], 0);
        else if (kind === 'long') leaf(z, z * 0.17, [0.2, 1, -0.22], 0.05);
        else if (kind === 'leaf') leaf(z, z * 0.3, d.species === 'horse' ? [0.12, 1, 0.1] : [0.95, 0.42, -0.1], d.species === 'horse' ? 0 : 0.2);
        else leaf(z, z * 0.42, [0.55, 0.12, 0.12], 0.92);
      });
      // Horns.
      if (spec.scaly) for (const s of [1, -1]) {
        m.bind(HEAD).object().paint('bone', c).tube([[s * hw * 0.5, hh * 0.72, hl * 0.12], [s * hw * 0.95, hh * 1.35, -hl * 0.5], [s * hw * 1.15, hh * 1.5, -hl * 1.3], [s * hw * 0.95, hh * 2.0, -hl * 1.9]], u => hw * 0.3 * (1 - u) ** 0.75 + 0.002, { sides: 9, seg: 16 });
        m.object().tube([[s * hw * 0.85, hh * 0.1, hl * 0.02], [s * hw * 1.35, hh * 0.2, -hl * 0.45], [s * hw * 1.45, hh * 0.4, -hl * 0.9]], u => hw * 0.17 * (1 - u) ** 0.8 + 0.001, { sides: 7, seg: 10 });
        m.object().paint({ mat: hideMat, color: shade(a, -0.1) }); t.blade([[s * hw * 0.28, hh * 0.55, top], [s * hw * 0.74, hh * 0.86, hl * 0.66], [s * hw * 0.92, hh * 0.98, hl * 0.2]], () => [s * 0.4, 1, 0], u => hw * 0.17 * (1 - u * 0.5), () => hw * 0.08);
        m.object().paint('plain', '#1c1213').at(s * mw * 0.42, -drop + mh * 0.62, top + ml * 0.88, () => void m.ball(mw * 0.13, mh * 0.1, ml * 0.05, { seg: 7 }));
      }
      const crown = spec.horns === 'dragon' ? null : spec.horns ?? (d.traits.includes('antlers') ? 'antlers' : d.traits.includes('demon-horns') ? 'ox' : null);
      if (crown && !(d.species === 'deer' && (young || d.figure === 'feminine'))) for (const s of [1, -1]) {
        m.bind(HEAD); const k = 0.52, p: P3 = [s * hw * 0.42, hh * 0.92, hl * 0.2], q = (x: number, y: number, z: number): P3 => [p[0] + s * x * k, p[1] + y * k, p[2] + z * k];
        if (crown === 'ox') m.object().paint('bone', '#d9ccb0').tube([[s * hw * 0.6, hh * 0.72, hl * 0.12], [s * hw * 1.7, hh * 0.95, hl * 0.16], [s * hw * 2.5, hh * 1.7, hl * 0.4], [s * hw * 2.3, hh * 2.7, hl * 0.6]], u => hw * 0.3 * (1 - u) ** 0.7 + 0.002, { sides: 9, seg: 14 });
        else { m.object().paint('bone', '#8f6f4a').tube([p, q(0.14, 0.32, -0.16), q(0.46, 0.68, -0.2), q(0.5, 1.12, 0.02)], u => mix(0.022, 0.006, u), { sides: 7, seg: 14 }); for (const [n, o] of [[q(0.1, 0.22, -0.1), q(0.12, 0.4, 0.26)], [q(0.3, 0.5, -0.19), q(0.62, 0.68, 0.0)], [q(0.47, 0.78, -0.17), q(0.3, 1.1, -0.2)], [q(0.5, 0.95, -0.07), q(0.72, 1.1, 0.06)]]) m.tube([n, [(n[0] + o[0]) / 2 + s * 0.012, (n[1] + o[1]) / 2 - 0.01, (n[2] + o[2]) / 2], o], u => mix(0.015, 0.004, u), { sides: 6 }); }
      }
      if (d.species === 'horse' && d.traits.includes('forehead-mark')) m.object().bind(HEAD).paint({ mat: 'bone', color: '#f6efdc', glow: 0.4 }).at(0, hh * 0.72, hl * 0.62, () => void m.cyl(hw * 0.24, 0.001, 0.36, 9), [38, 0, 0]);
      lenses(m, d, eye, e, aside, HEAD);
      m.at(0, hh * 1.02, hl * (spec.squat ? 0.3 : 0.2), () => hat(m, d, brim, HEAD), [-7, 0, 0]);
      if (spec.ruff) { m.setId(face).bind(HEAD); fringe([0, hh * 0.06, hl * 0.2], [0, 0.12, -1], hw * 0.98, hh * 0.94, hw * 0.34 * mix(0.6, 1, spec.ruff), hl * 0.42, 9, -205, 25); }
    });

    // Chest fur, manes.
    if (spec.ruff && spec.ruff > 0.5) for (const [k, reach] of [[0.34, 1], [0.66, 0.8]] as P2[]) {
      const p = up(k), rad = mix(neckA, neckB, smoothstep(0, 0.9, k)) * 1.0;
      m.setId(body).bindMany([[CHEST, max(0, 0.7 - k)], [NECK1, 0.6], [NECK2, k]]);
      fringe([0, p[1] - 0.02, p[2]], [0, -sin((neckP + 14) * DEG), -cos((neckP + 14) * DEG)], rad, rad, 0.075 * reach * spec.ruff, 0.27 * reach, 11, -90, 270);
    }
    if (spec.mane) {
      const s = r.chance(0.5) ? 1 : -1, hair = lightness(b) < lightness(a) ? b : c;
      for (let i = 0; i < 17; i++) { const k = i / 16, p = up(mix(-0.12, 1.02, k)), n: P3 = [0, cos(neckP * DEG), -sin(neckP * DEG)], rad = mix(neckA, neckB, k) * 0.92, o: P3 = [0, p[1] + n[1] * rad, p[2] + n[2] * rad], len = mix(0.17, 0.24, sin(k * PI)); m.setId(body + 1).paint('hair', shade(hair, i % 2 ? 0.07 : 0)).bindMany([[CHEST, max(0, 1 - k * 3)], [NECK1, 1 - Math.abs(k - 0.4) * 1.6], [NECK2, k], [HEAD, max(0, k * 4 - 3)]].filter(x => x[1] > 0) as [number, number][]); t.blade([[o[0], o[1] - 0.02, o[2]], [s * rad * 0.55, o[1] + 0.03, o[2]], [s * rad * 1.05, o[1] - len * 0.5, o[2] - 0.01], [s * rad * 1.02, o[1] - len * 1.1, o[2] - 0.03]], () => [s * 0.6, 1, 0], u => 0.042 * (u < 0.5 ? 1 : 1.9 - u * 1.85), () => 0.012); }
      for (const i of [-1, 0, 1]) { m.setId(body + 1).paint('hair', shade(hair, i ? 0.06 : 0)).bind(HEAD); t.blade([[skull[0] + i * 0.012, skull[1] + hh * 0.98, skull[2] + hl * 0.02], [skull[0] + i * 0.03, skull[1] + hh * 1.12, skull[2] + hl * 0.4], [skull[0] + i * 0.045, skull[1] + hh * 0.7, skull[2] + hl * 0.86]], () => [0, 1, 0.6], u => 0.026 * (1 - u * 0.9), () => 0.01); }
    }

    if (spec.scaly) {
      const spike = (o: P3, n: P3, len: number): void => { m.setId(body + 2).paint('bone', c); t.blade([[o[0] - n[0] * 0.02, o[1] - n[1] * 0.02, o[2] - n[2] * 0.02], [o[0] + n[0] * len * 0.55, o[1] + n[1] * len * 0.55, o[2] + n[2] * len * 0.55 - len * 0.12], [o[0] + n[0] * len, o[1] + n[1] * len, o[2] + n[2] * len - len * 0.45]], () => [1, 0, 0], u => len * 0.34 * (1 - u * 0.94), () => len * 0.09); };
      for (let i = 0; i < 9; i++) { const k = mix(-0.05, 0.98, i / 8), q = up(k), rad = mix(neckA, neckB, smoothstep(0, 0.9, k)); m.bindMany([[CHEST, max(0, 1 - k * 3)], [NECK1, max(0, 1 - Math.abs(k - 0.4) * 1.7)], [NECK2, k]].filter(x => x[1] > 0) as [number, number][]); spike([0, q[1] + cos(neckP * DEG) * rad * 0.9, q[2] - sin(neckP * DEG) * rad * 0.9], [0, cos(neckP * DEG), -sin(neckP * DEG)], 0.1 + 0.05 * sin((i / 8) * PI)); }
      for (let i = 0; i < 9; i++) { const z = mix(L / 2 - 0.02, -L / 2 - hip[0] * 0.6, i / 8), k = smoothstep(-L / 2, L * 0.08, z), g = smoothstep(-L * 0.08, L / 2, z); m.bindMany([[HIPS, 1 - k], [SPINE, k * (1 - g)], [CHEST, k * g]].filter(x => x[1] > 0) as [number, number][]); spike([0, mix(spec.rump, 1, smoothstep(-L / 2, L / 2, z)) - 0.012, z], [0, 1, 0], 0.13); }
    }

    // Legs.
    for (const [bone, x, y, z, l, fore] of [[FL, xf, js, L / 2, FORE, 1], [FR, -xf, js, L / 2, FORE, 1], [HL, xh, jh, -L / 2, HIND, 0], [HR, -xh, jh, -L / 2, HIND, 0]] as [number, number, number, number, number[], number][]) {
      const s = Math.sign(x), knee = l[1], hock = l[1] + l[2], end = hock + l[3], sock = spec.marks === 'socks' || spec.marks === 'mask' ? 1 : 0, tone = spec.marks === 'mask' ? dark : pale[8];
      const thick = (q: number): number => (q < knee ? mix(upper * (fore ? 0.98 : 1.28), upper * 0.6, smoothstep(-0.02, knee, q)) : q < hock ? mix(upper * 0.6, lower, smoothstep(knee, hock - 0.05, q)) : mix(lower * 1.08, foot * 0.95, smoothstep(hock, end, q)));
      const first = fore ? -0.12 : -0.14, count = striped ? 34 : 18, stops = Array.from({ length: count }, (_, i) => mix(end * 0.985, first, i / (count - 1)));
      m.setId(body).grid(12, stops.length - 1, (u, v) => { const q = stops[Math.round(v * (stops.length - 1))], g = u * PI * 2, cap = q < 0 ? Math.sqrt(max(0, 1 - (q / (first * 1.02)) ** 2)) : 1, w = thick(max(0, q)) * cap; return [x + sin(g) * w * (q < knee ? 0.72 : 0.95) - s * (q < 0 ? 0.012 : 0), y - q, z + cos(g) * w * (q < knee ? 1.12 : 1) * (q > hock && !spec.hoof ? 1.05 : 1)]; }, {
        closed: true, before: (_p, _u, v) => { const q = stops[Math.round(v * (stops.length - 1))], k = smoothstep(knee - 0.07, knee + 0.07, q), f = smoothstep(hock - 0.035, hock + 0.035, q), h = smoothstep(0.02, -0.12, q) * 0.6; m.bindMany([[fore ? CHEST : HIPS, h], [bone, (1 - k) * (1 - h)], [bone + 1, k * (1 - f)], [bone + 2, k * f]]); if (striped && sin(q * 62) > 0.62 && q > 0.02) m.paint({ mat: hideMat, color: dark }); else if (sock && q > hock - 0.06) m.paint({ mat: hideMat, color: tone }); else fur(m, 0); },
      });
      m.bind(bone + 2).at(x, y - end, z, () => {
        if (spec.hoof) { m.object().paint({ mat: 'plain', color: '#2a211d', gloss: 0.25 }).at(0, -0.012, foot * 0.35, () => void m.cyl(foot * 1.32, foot * 1.0, foot * 1.75, 12), 0, [1, 1, 1.15]); return; }
        m.setId(body); if (sock) m.paint({ mat: hideMat, color: tone }); else fur(m, 0.2);
        m.at(0, foot * 0.62, foot * 0.75, () => void m.ball(foot * 1.18, foot * 0.72, foot * 1.75, { seg: 12 }));
        for (const i of [-1, 0, 1]) m.at(i * foot * 0.66, foot * 0.5, foot * (2.05 - Math.abs(i) * 0.3), () => void m.ball(foot * 0.42, foot * 0.5, foot * 0.62, { seg: 8 }));
        if (spec.fangs) for (const i of [-1, 0, 1]) m.object().paint('bone', '#2b2422').at(i * foot * 0.66, foot * 0.46, foot * (2.55 - Math.abs(i) * 0.3), () => void m.cyl(foot * 0.15, 0.001, foot * 0.55, 5), [105, 0, 0]);
      }, [l[4], 0, 0]);
    }

    // Tail.
    const [kind] = spec.tail, tails = d.species === 'fox' && d.traits.includes('fox-tail') ? 9 : 1;
    const swell = (u: number): number => (kind === 'spade' ? mix(hip[1] * 0.62, 0.012, u ** 0.72) : kind === 'brush' ? mix(0.035, d.species === 'fox' ? 0.135 : 0.088, smoothstep(0, 0.45, u)) * (u > 0.6 ? cos(((u - 0.6) / 0.4) * PI * 0.5) ** 0.7 : 1) + 0.003 : kind === 'flow' ? 0.02 + 0.055 * sin(u * PI * 0.86) ** 0.8 : 0.026 - 0.008 * u);
    for (let n = 0; n < tails; n++) {
      const yaw = (n - (tails - 1) / 2) * 15, lift = tails > 1 ? cos(((n / (tails - 1)) * 2 - 1) * 1.4) * 26 : 0;
      m.at(0, root[1], root[2], () => {
        if (kind === 'stub') { m.setId(body).bind(TAIL); fur(m, d.species === 'bear' ? 0 : 1); m.at(0, 0, -tailL * 0.4, () => void m.ball(tailL * 0.8, tailL * 0.85, tailL * (d.species === 'deer' ? 1.3 : 0.9), { seg: 12, lump: 0.1 })); return; }
        const path = Array.from({ length: 15 }, (_, i): P3 => [0, 0, -(i / 14) * tailL * 0.99]);
        m.object().tube(path, swell, { sides: 10, smooth: false, before: u => { const q = clamp(u * 4, 0, 3.999), i = Math.floor(q), f = max(0, q - i - 0.5); m.bindMany([[TAIL + i, 1 - f], [TAIL + Math.min(3, i + 1), f], ...(u < 0.04 ? ([[HIPS, 0.8]] as [number, number][]) : [])]); if (kind === 'flow') m.paint('hair', lightness(b) < lightness(a) ? b : c); else if (striped) (sin(u * 44) > 0.2 || u > 0.92 ? m.paint({ mat: hideMat, color: dark }) : fur(m, 0)); else if (kind === 'brush') (u > 0.76 ? m.paint({ mat: hideMat, color: spec.marks === 'mask' && d.species === 'wolf' ? dark : pale[8] }) : fur(m, 0)); else fur(m, u > 0.85 && spec.marks === 'socks' ? 1 : 0); } });
        if (kind === 'spade') {
          for (let i = 0; i < 15; i++) { const u = i / 15, q = clamp(u * 4, 0, 3.999), k = Math.floor(q), f = max(0, q - k - 0.5), len = mix(0.13, 0.05, u); m.setId(body + 2).paint('bone', c).bindMany([[TAIL + k, 1 - f], [TAIL + Math.min(3, k + 1), f]].filter(x => x[1] > 0) as [number, number][]); t.blade([[0, swell(u) * 0.85, -u * tailL], [0, swell(u) + len * 0.55, -u * tailL - len * 0.2], [0, swell(u) + len * 0.9, -u * tailL - len * 0.7]], () => [1, 0, 0], w => len * 0.34 * (1 - w * 0.94), () => len * 0.09); }
          m.object().paint('bone', c).bind(TAIL + 3); t.blade([[0, 0, -tailL * 0.96], [0, 0.004, -tailL * 1.03], [0, 0.008, -tailL * 1.1], [0, 0.012, -tailL * 1.26]], () => [0, 1, 0], w => [0.012, 0.11, 0.085, 0.002][Math.round(w * 3)], () => 0.014);
        }
        if (kind === 'tuft') { m.object().paint('hair', c).bind(TAIL + 3).at(0, 0, -tailL * 1.02, () => void m.ball(0.035, 0.035, 0.08, { lump: 0.3, seg: 8 })); }
        if (kind === 'flow') for (let i = 0; i < 9; i++) { const g = (i / 9) * PI * 2, o = 0.05; m.object().paint('hair', shade(lightness(b) < lightness(a) ? b : c, i % 2 ? 0.08 : 0)); t.blade(path.slice(2).map((p, j): P3 => [p[0] + cos(g) * o * Math.min(1, j / 4), p[1] + sin(g) * o * Math.min(1, j / 4), p[2] * 1.06]), () => [cos(g), sin(g), 0], u => 0.026 * (1 - u * u * 0.95), () => 0.01, u => { const q = clamp((0.12 + u * 0.88) * 4, 0, 3.999), k = Math.floor(q); m.bind(TAIL + k, TAIL + Math.min(3, k + 1), max(0, q - k - 0.5)); }); }
      }, [lift, yaw, 0]);
    }

    if (winged) for (const s of [1, -1]) {
      const at: P3 = [s * wing[0], wing[1], wing[2]], bone = s > 0 ? WING_L : WING_R;
      if (spec.wings) batWing(t, s, at, spec.wings, blend(blend(a, c, 0.35), b, 0.12), shade(a, -0.18), bone); else if (d.traits.includes('bat-wings')) batWing(t, s, at, 0.52, shade(c, -0.05), shade(a, -0.3), bone); else featherWing(t, s, at, 0.52, blend(b, '#ffffff', 0.55), bone);
    }
    // Capes and bags lie on the back, clear of the shoulders and the haunches.
    const back: Back = {
      at: v => { const [z, y, w, h] = through(barrel, mix(0.76, 0.3, v)), k = smoothstep(-L / 2, L / 2, z); return { z, y, h, w: max(w + 0.02, mix(xh + upper * 0.94, xf + upper * 0.72, k) + 0.015) }; },
      sew: trunk,
    };
    if (d.accessories.includes('cape') && !winged) drape(m, back, d.colors[1] && !spec.scaly ? c : '#8f2f35', '#d9b45a');
    if (d.accessories.includes('satchel') || d.accessories.includes('backpack')) saddlebags(m, back, 0.72);
    if (d.accessories.includes('necklace') || d.accessories.includes('scarf')) { const p = up(0.42); m.object().paint(d.accessories.includes('scarf') ? 'cloth' : 'leather', d.accessories.includes('scarf') ? c : '#8a2f2a').bind(NECK1).at(p[0], p[1], p[2], () => void m.ring(mix(neckA, neckB, 0.5) * 1.06, 0.024, { seg: 22, sides: 7 }), [90 - neckP, 0, 0]); if (d.accessories.includes('necklace')) m.object().paint('gold').at(0, p[1] - neckA * 0.95, p[2] + neckA * 0.6, () => void m.ball(0.032)); }
  }, 0, S);

  const local = (from: number, to: number): Vector3 => new Vector3(bind[to][0] - bind[from][0], bind[to][1] - bind[from][1], bind[to][2] - bind[from][2]);
  const off = { spine: local(HIPS, SPINE), chest: local(SPINE, CHEST), neck1: local(CHEST, NECK1), neck2: local(NECK1, NECK2), head: local(NECK2, HEAD), jaw: local(HEAD, JAW), earL: local(HEAD, EAR_L), earR: local(HEAD, EAR_R), lidL: local(HEAD, LID_L), lidR: local(HEAD, LID_R), tail: local(HIPS, TAIL), wingL: local(CHEST, WING_L), wingR: local(CHEST, WING_R) };

  return {
    bind, build,
    height: (skull[1] + hh * 1.2 + max(hatRise(d, brim), spec.ears[0] === 'long' ? spec.ears[1] * 0.8 : spec.horns === 'antlers' ? 0.4 : 0.08)) * S,
    girth: max(chest[0] * 1.6, L * 0.42) * S,
    side: aside >= 45 ? 44 : ml > 0.16 ? 22 : 0,
    pace: { walk: ((2 * WALK.reach) / WALK.duty) * WALK.rate * js * S * 1.02, run: ((2 * RUN.reach) / RUN.duty) * RUN.rate * js * S * 0.8 },
    size: SIZE,
    write(o, pose, m) {
      const p = stance(pose, m, spec, howls), paw = (i: number, v: P3 = [0, 0, 0]): void => { o[i] = v[0]; o[i + 1] = v[1]; o[i + 2] = v[2]; };
      [p.hy ?? 1, p.pitch ?? 0, p.z ?? 0, p.roll ?? 0, p.arch ?? 0, p.neck ?? 0, p.neckYaw ?? 0, p.nose ?? 0, p.tilt ?? 0, p.tail ?? 0, p.curl ?? 0, p.wag ?? 0, p.jaw ?? 0].forEach((v, i) => { o[i] = v; });
      paw(13, p.fl); paw(16, p.fr); paw(19, p.hl); paw(22, p.hr);
      o[25] = p.flatF ?? 0; o[26] = p.flatH ?? 0; o[27] = p.fall ?? 0; o[28] = p.lift ?? 0; o[29] = p.flap ?? 0; o[30] = p.show ?? 0;
    },
    solve(p, bones, m) {
      const at = (i: number): Vector3 => bones[i].position, q = (i: number): Quaternion => bones[i].quaternion, breath = sin(m.time * 1.7) * 0.006, H = m.humour;
      const put = (bone: number, parent: number, o: Vector3): Vector3 => at(bone).copy(o).applyQuaternion(q(parent)).add(at(parent));
      at(HIPS).set(0, (jh * p[0] + breath) * S, (-L / 2 + p[2]) * S);
      twist(q(HIPS).identity(), -p[1], 0, p[3]);
      put(SPINE, HIPS, off.spine); twist(q(SPINE).copy(q(HIPS)), p[4] * 0.5);
      put(CHEST, SPINE, off.chest); twist(q(CHEST).copy(q(SPINE)), p[4] * 0.5);
      const yaw = clamp(p[6] + m.look[1] * 0.8, -92, 92), nod = p[5] + H.head * 0.7 + p[1] * 0.45 + m.look[0] * 0.3;
      put(NECK1, CHEST, off.neck1); twist(q(NECK1).copy(q(CHEST)), nod * 0.6, yaw * 0.28);
      put(NECK2, NECK1, off.neck2); twist(q(NECK2).copy(q(NECK1)), nod * 0.4, yaw * 0.3);
      put(HEAD, NECK2, off.head); twist(q(HEAD).copy(q(NECK2)), p[7] - nod * 0.7 + H.head * 0.3 + m.look[0] * 0.5 + p[5] * 0.35, yaw * 0.42, p[8]);
      const open = clamp(p[12] + H.jaw + m.talk * 0.7, 0, 1.1);
      put(JAW, HEAD, off.jaw); twist(q(JAW).copy(q(HEAD)), open * 30);
      put(LID_L, HEAD, off.lidL); openLid(q(LID_L), q(HEAD), aside, H.lids);
      put(LID_R, HEAD, off.lidR); openLid(q(LID_R), q(HEAD), -aside, H.lids);
      const back = (1 - H.ears) * 0.5, twitch = max(0, noise2(m.time * 1.3, m.luck * 40) - 0.45) * 60;
      put(EAR_L, HEAD, off.earL); twist(q(EAR_L).copy(q(HEAD)), -back * 72 + 8, 0, -back * 24 - twitch);
      put(EAR_R, HEAD, off.earR); twist(q(EAR_R).copy(q(HEAD)), -back * 72 + 8, 0, back * 24);
      // Tail: rises with the mood, wags with a delay from link to link.
      let from = put(TAIL, HIPS, off.tail), parent = HIPS;
      const raise = spec.tail[2] + p[9] + H.tail, wag = (p[11] + H.wag) * 17;
      for (let i = 0; i < 4; i++) { const bone = TAIL + i; at(bone).copy(from); q(bone).copy(i ? q(parent) : q(HIPS)); if (!i) twist(q(bone), p[1] * 0.6); twist(q(bone), i ? p[10] * 1.6 + (spec.tail[0] === 'flow' ? 2 : -raise * 0.12) : raise, sin(m.time * (3 + (p[11] + H.wag) * 5) - i * 0.7) * wag * (i ? 0.6 : 1)); from = v3.set(0, 0, (-tailL / 4) * S).applyQuaternion(q(bone)).add(at(bone)).clone(); parent = bone; }
      for (const [bone, x, l, k, fore] of [[FL, xf, FORE, 13, 1], [FR, -xf, FORE, 16, 1], [HL, xh, HIND, 19, 0], [HR, -xh, HIND, 22, 0]] as [number, number, number[], number, number][]) {
        const s = Math.sign(x), top1 = fore ? CHEST : HIPS, joint = at(bone).set(x * S, 0, 0).applyQuaternion(q(top1)).add(at(top1)), rest0 = l[0] * (fore ? 1 : spec.rump);
        const ground = v0.set((x + s * p[k] * rest0) * S, p[k + 1] * rest0 * S, ((fore ? L / 2 : -L / 2) + p[k + 2] * rest0) * S);
        let theta = mix(l[4], 82, fore ? p[25] : p[26]) + clamp(p[k + 1], 0, 0.5) * (fore ? -110 : 60);
        if (fore && p[28] > 0) { v1.set(s * p[k] * S, (-0.46 + p[k + 1]) * rest0 * S, (0.4 + p[k + 2]) * rest0 * S).applyQuaternion(q(CHEST)).add(joint); ground.lerp(v1, p[28]); theta = mix(theta, -46, p[28]); }
        const ankle = at(bone + 2).set(0, cos(theta * DEG) * l[3] * S, -sin(theta * DEG) * l[3] * S).add(ground);
        const pole = v2.set(s * (fore ? 0.12 : 0.22), 0, fore ? -1 : 1), knee = bend(joint, ankle, pole, l[1] * S, l[2] * S, at(bone + 1));
        if (fore) pole.negate();
        aim(q(bone), v1.subVectors(knee, joint), pole);
        aim(q(bone + 1), v1.subVectors(ankle, knee), pole);
        twist(q(bone + 2).identity(), -theta);
      }
      for (const s of [1, -1]) { const bone = s > 0 ? WING_L : WING_R, beat = p[29] ? sin(m.time * (S > 1.2 ? 4.2 : 7)) * p[29] : sin(m.time * 0.9) * 0.08; put(bone, CHEST, s > 0 ? off.wingL : off.wingR); twist(twist(q(bone).copy(q(CHEST)), 0, 0, s * (beat * 36 + mix(spec.wings ? 20 : 12, 4, p[29]))), mix(6, 76, p[29]), s * mix(spec.wings ? 62 : 46, 4, max(p[29], p[30]))); }
      if (p[27] > 0) { side.setFromAxisAngle(Zaxis, -p[27] * 1.45); for (const bone of bones) { bone.position.applyQuaternion(side); bone.position.y += chest[0] * S * p[27]; bone.quaternion.premultiply(q1.copy(side)); } }
    },
    anchors: { top: [HEAD, 0, (hh * 1.5 + max(hatRise(d, brim) - hh * 0.3, spec.ears[0] === 'long' ? spec.ears[1] * 0.7 : spec.horns === 'antlers' ? 0.4 : 0.1)) * S, hl * 0.3 * S], head: [HEAD, 0, 0, hl * 0.5 * S], eyes: [HEAD, 0, eye[1] * S, (eye[2] + 0.04) * S], nose: [HEAD, 0, -drop * S, (top + ml) * S], chest: [CHEST, 0, 0.05 * S, 0], hand: [FR + 2, 0, -FORE[3] * S, 0], offhand: [FL + 2, 0, -FORE[3] * S, 0], feet: [HIPS, 0, 0, 0] },
  };
}
