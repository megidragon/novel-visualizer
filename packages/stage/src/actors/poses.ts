/**
 * Acting. A pose is where the hands and feet go; time makes it breathe, walk or
 * strike. Hands are given from their own shoulder as [outwards, up, forward] in
 * arm lengths; feet from under their own hip in leg lengths.
 */
import type { HeldId, PoseId } from '@nv/core';
import { mix, smoothstep } from '../gfx/noise.ts';
import type { P2, P3 } from '../gfx/mesher.ts';
import { P, POSE_SIZE, type PoseVector } from './rig.ts';

interface Arm {
  /** Hand. */
  p: P3;
  /** Where the elbow points. */
  e?: P3;
  /** Where the thumb points: also the axis of whatever the hand holds. */
  t?: P3;
  /** 0 open hand, 1 fist, over 1 = fist with the index finger stretched. */
  c?: number;
}

export interface Pose {
  /** Offset of the pelvis in leg lengths. */
  hip?: P3;
  /** Pelvis, spine and head: [pitch forward, yaw left, roll] in degrees. */
  lean?: P3;
  spine?: P3;
  head?: P3;
  R?: Arm;
  L?: Arm;
  fr?: P3;
  fl?: P3;
  tr?: P2;
  tl?: P2;
  kr?: P3;
  kl?: P3;
  /** The whole body falls backwards. */
  fall?: number;
}

export interface PoseContext {
  /** Seconds since the pose began, and an endless clock of its own. */
  since: number;
  time: number;
  held: HeldId;
  /** 0..1, how different this person is from the next. */
  luck: number;
  /** Height of the seat in leg lengths, when there is one. */
  seat: number;
}

export interface PoseKind {
  /** The right hand can carry something its own way. */
  free?: boolean;
  /** How fast the body gets there; strikes are fast. */
  speed?: number;
  /** Eyes keep following people. */
  look?: number;
  pose(c: PoseContext): Pose;
}

const HANG: Arm = { p: [0.15, -0.955, 0.07], e: [0.45, 0, -1], t: [-0.12, 0, 1], c: 0.4 };
const { sin, cos, PI, abs, max } = Math;

const TWO_HANDED = new Set<HeldId>(['katana', 'greatsword', 'spear', 'axe', 'hammer', 'staff', 'broom']);

/** One stride. `f` is the phase of the left leg. */
function stride(time: number, rate: number, length: number, lift: number): { fl: P3; fr: P3; tl: P2; tr: P2; bob: number; swing: number } {
  const f = time * rate * PI * 2;
  const foot = (a: number): { p: P3; r: P2 } => ({ p: [-0.03, max(0, cos(a)) * lift, sin(a) * length], r: [mix(-14, 0, smoothstep(0.2, 1, 1 - sin(a))) + max(0, -sin(a)) * 34 * smoothstep(-0.4, 0.9, cos(a) + 0.5), 3] });
  const l = foot(f), r = foot(f + PI);
  return { fl: l.p, fr: r.p, tl: l.r, tr: r.r, bob: abs(cos(f)) * 0.022 - 0.03, swing: sin(f) };
}

export const POSE_KINDS: Record<PoseId, PoseKind> = {
  stand: { free: true, pose: c => ({ hip: [sin(c.time * 0.31 + c.luck * 9) * 0.012, -0.012, 0], fr: [0.03, 0, 0.02], fl: [0.03, 0, -0.03], tr: [0, 9], tl: [0, 12] }) },
  proud: { pose: () => ({ hip: [0, -0.012, 0], spine: [-4, 0, 0], head: [-5, 0, 0], R: { p: [-0.6, -0.42, 0.4], e: [0.9, -0.7, 0.1], t: [0.1, 1, 0.1], c: 0.3 }, L: { p: [-0.62, -0.34, 0.5], e: [0.9, -0.7, 0.2], t: [0.1, 1, 0.1], c: 0.3 }, fr: [0.09, 0, 0.02], fl: [0.09, 0, 0], tr: [0, 14], tl: [0, 14] }) },
  'hands-on-hips': { pose: () => ({ hip: [0, -0.015, 0], spine: [-5, 0, 0], head: [-3, 0, 0], R: { p: [0.02, -0.6, 0.05], e: [1, 0.05, -0.35], t: [-0.4, -0.2, -1], c: 0.5 }, L: { p: [0.02, -0.6, 0.05], e: [1, 0.05, -0.35], t: [-0.4, -0.2, -1], c: 0.5 }, fr: [0.12, 0, 0.02], fl: [0.12, 0, 0], tr: [0, 14], tl: [0, 14] }) },
  relaxed: { free: true, pose: c => ({ hip: [0.055, -0.022, 0], lean: [0, 0, -4], spine: [2, 5, 7], head: [2, -3, 3], L: { p: [0.04, -0.62, 0.1], e: [1, 0, -0.4], t: [-0.4, -0.2, -1], c: 0.5 }, fr: [0.12, 0, 0.13], fl: [0, 0, -0.02], tr: [0, 22], tl: [0, 8], kr: [0.25, 0, 1], R: { p: [0.17, -0.93, 0.12 + sin(c.time * 0.7) * 0.02], c: 0.4 } }) },
  'hands-behind': { pose: () => ({ hip: [0, -0.012, 0], spine: [-4, 0, 0], head: [-2, 0, 0], R: { p: [-0.3, -0.76, -0.32], e: [1, 0, -0.5], t: [0, -1, 0.2], c: 0.5 }, L: { p: [-0.3, -0.72, -0.34], e: [1, 0, -0.5], t: [0, -1, 0.2], c: 0.5 }, fr: [0.05, 0, 0.02], fl: [0.05, 0, 0], tr: [0, 12], tl: [0, 12] }) },
  sit: { free: true, pose: c => ({ hip: [0, c.seat, 0], lean: [-4, 0, 0], spine: [5, 0, 0], R: { p: [0.02, -0.66, 0.5], e: [1, -0.2, -0.5], t: [-1, 0.25, 0.3], c: 0.3 }, L: { p: [0.02, -0.66, 0.5], e: [1, -0.2, -0.5], t: [-1, 0.25, 0.3], c: 0.3 }, fr: [0.05, 0, 0.52], fl: [0.05, 0, 0.47], tr: [0, 9], tl: [0, 11], kr: [0.12, 1, 0.8], kl: [0.12, 1, 0.8] }) },
  'sit-floor': { free: true, pose: () => ({ hip: [0, -0.87, 0], lean: [-6, 0, 0], spine: [10, 0, 0], R: { p: [0.22, -0.62, 0.46], e: [1, -0.1, -0.4], t: [-1, 0.2, 0.3], c: 0.3 }, L: { p: [0.22, -0.62, 0.46], e: [1, -0.1, -0.4], t: [-1, 0.2, 0.3], c: 0.3 }, fr: [-0.18, -0.01, 0.4], fl: [-0.18, 0.03, 0.29], tr: [20, 74], tl: [20, 74], kr: [1, 0.35, 0.5], kl: [1, 0.35, 0.5] }) },
  meditate: { look: 0, pose: c => ({ hip: [0, -0.87 + sin(c.time * 0.8) * 0.004, 0], lean: [-3, 0, 0], spine: [0, 0, 0], head: [6, 0, 0], R: { p: [0.24, -0.6, 0.5], e: [1, -0.2, -0.3], t: [1, 0.15, 0], c: 0.35 }, L: { p: [0.24, -0.6, 0.5], e: [1, -0.2, -0.3], t: [1, 0.15, 0], c: 0.35 }, fr: [-0.2, -0.01, 0.38], fl: [-0.2, 0.05, 0.27], tr: [20, 78], tl: [20, 78], kr: [1, 0.25, 0.45], kl: [1, 0.25, 0.45] }) },
  kneel: { free: true, pose: () => ({ hip: [0, -0.5, 0], spine: [6, 0, 0], head: [8, 0, 0], R: { p: [0.05, -0.76, 0.42], e: [1, 0, -0.5], t: [-1, 0.2, 0.3], c: 0.3 }, L: { p: [0.05, -0.76, 0.42], e: [1, 0, -0.5], t: [-1, 0.2, 0.3], c: 0.3 }, fr: [0.02, 0.0, -0.46], fl: [0.02, 0.0, -0.44], tr: [82, 0], tl: [82, 0], kr: [0.12, -1, 0.7], kl: [0.12, -1, 0.7] }) },
  crouch: { free: true, pose: () => ({ hip: [0, -0.56, -0.12], lean: [16, 0, 0], spine: [22, 0, 0], head: [-18, 0, 0], R: { p: [0, -0.6, 0.56], e: [1, 0, -0.3], t: [-1, 0.2, 0.3], c: 0.4 }, L: { p: [0.02, -0.82, 0.38], e: [1, 0, -0.3], t: [-0.4, 0.2, 1], c: 0.2 }, fr: [0.12, 0, 0.16], fl: [0.12, 0, -0.14], tr: [0, 16], tl: [26, 14], kr: [0.4, 0.4, 1], kl: [0.45, 0.2, 1] }) },
  lie: { look: 0.3, pose: () => ({ fall: 1, hip: [0, 0, 0], spine: [-2, 0, 0], head: [6, 6, 0], R: { p: [-0.12, -0.62, 0.32], e: [1, 0, -0.2], t: [-1, 0.4, 0], c: 0.3 }, L: { p: [0.26, -0.92, 0.02], e: [0.8, 0, -0.4], t: [0, 0.1, 1], c: 0.3 }, fr: [0.08, 0.02, 0.03], fl: [0.05, 0, 0], tr: [34, 16], tl: [36, 20] }) },
  walk: { free: true, look: 0.6, pose: c => { const s = stride(c.time, 0.92, 0.3, 0.085); return { hip: [0, s.bob, 0], lean: [3, -s.swing * 5, 0], spine: [3, s.swing * 9, 0], head: [0, -s.swing * 4, 0], ...s, R: { p: [0.15, -0.93, 0.07 + s.swing * 0.34], e: [0.35, 0, -1], t: [-0.1, 0, 1], c: 0.45 }, L: { p: [0.15, -0.93, 0.07 - s.swing * 0.34], e: [0.35, 0, -1], t: [-0.1, 0, 1], c: 0.45 } }; } },
  run: { look: 0.3, speed: 14, pose: c => { const s = stride(c.time, 1.45, 0.52, 0.3); return { hip: [0, s.bob * 2.2 - 0.05, 0], lean: [12, -s.swing * 8, 0], spine: [8, s.swing * 16, 0], head: [-12, -s.swing * 6, 0], ...s, R: { p: [0.12, -0.52 + s.swing * 0.12, 0.28 + s.swing * 0.42], e: [0.5, 0, -1], t: [-0.3, 1, 0.5], c: 0.95 }, L: { p: [0.12, -0.52 - s.swing * 0.12, 0.28 - s.swing * 0.42], e: [0.5, 0, -1], t: [-0.3, 1, 0.5], c: 0.95 } }; } },
  guard: {
    speed: 9,
    pose: c => {
      const b = sin(c.time * 1.9) * 0.012, base: Pose = { hip: [0, -0.1 + b, 0], lean: [4, -28, 0], spine: [6, 6, 0], head: [-2, 24, 0], fr: [0.1, 0, 0.3], fl: [0.16, 0, -0.26], tr: [0, 4], tl: [0, 34], kr: [0.15, 0, 1], kl: [0.4, 0, 1] };
      if (c.held === 'bow') return { ...base, L: { p: [0.1, -0.22, 0.78], e: [1, -0.4, -0.2], t: [0, 1, 0.1], c: 1 }, R: { p: [-0.1, -0.42, 0.42], e: [1, -0.4, -0.4], t: [-0.5, 0.4, 0.4], c: 0.8 } };
      if (c.held === 'pistol' || c.held === 'rifle') return { ...base, R: { p: [-0.12, -0.42, 0.5], e: [0.8, -1, -0.3], t: [0, 0.35, 1], c: 1 }, L: { p: [-0.34, -0.42, 0.62], e: [0.8, -1, -0.2], t: [-0.2, 0.4, 1], c: 0.9 } };
      if (TWO_HANDED.has(c.held)) return { ...base, R: { p: [-0.18, -0.36, 0.56], e: [0.9, -0.6, -0.2], t: [0, 0.8, 0.75], c: 1 }, L: { p: [-0.4, -0.52, 0.46], e: [0.9, -0.6, -0.2], t: [0, 0.8, 0.75], c: 1 } };
      if (c.held === 'none') return { ...base, R: { p: [-0.06, -0.12, 0.62], e: [0.7, -1, -0.1], t: [-0.2, 1, 0.2], c: 1 }, L: { p: [-0.2, -0.22, 0.4], e: [0.7, -1, -0.2], t: [-0.2, 1, 0.2], c: 1 } };
      return { ...base, R: { p: [0.02, -0.3, 0.62], e: [0.8, -0.8, -0.3], t: [-0.08, 0.72, 0.8], c: 1 }, L: { p: [0.34, -0.5, 0.1], e: [0.9, 0, -0.7], t: [0, 0.4, 1], c: 0.4 } };
    },
  },
  attack: {
    speed: 22, look: 0.4,
    pose: c => {
      // Wind up, strike, hold, and again.
      const t = c.since % 2.6, up = smoothstep(0, 0.32, t), hit = smoothstep(0.36, 0.5, t), rest = smoothstep(1.5, 2.3, t);
      const k = up * (1 - hit) * (1 - rest), h = hit * (1 - rest);
      const legs: Pose = { fr: [0.12, 0, 0.16 + h * 0.3], fl: [0.18, 0, -0.24 - h * 0.12], tr: [0, 6], tl: [h * 16, 34], kr: [0.15, 0, 1], kl: [0.4, 0, 1] };
      if (c.held === 'bow' || c.held === 'pistol' || c.held === 'rifle') return POSE_KINDS.aim.pose(c);
      if (c.held === 'none') return { ...legs, hip: [0, -0.1 - h * 0.05, h * 0.16], lean: [6 + h * 8, -26 + h * 34, 0], spine: [6, -10 * k + h * 26, 0], head: [-4, 20 - h * 40, 0], R: { p: [0.05 - h * 0.14, -0.24 + h * 0.16, 0.12 + h * 0.86], e: [0.7, -0.5, -0.8], t: [-0.3, 1, 0.1], c: 1 }, L: { p: [-0.16, -0.16, 0.42 - h * 0.24], e: [0.7, -1, -0.2], t: [-0.2, 1, 0.2], c: 1 } };
      const p: P3 = [mix(0.12, -0.36, h) + k * 0.12, -0.28 + k * 1.02 - h * 0.22, 0.5 - k * 0.42 + h * 0.34], axis: P3 = [-0.1 - h * 0.35, 0.8 + k * 0.1 - h * 1.05, 0.6 - k * 1.5 + h * 0.6];
      const two = TWO_HANDED.has(c.held);
      return { ...legs, hip: [0, -0.08 - h * 0.09, h * 0.12], lean: [2 + h * 12, -24 - k * 10 + h * 30, 0], spine: [-10 * k + h * 22, -14 * k + h * 24, 0], head: [-4 - h * 10, 24 + k * 14 - h * 40, 0], R: { p, e: [0.9, -0.2, -0.5], t: axis, c: 1 }, L: two ? { p: [p[0] - 0.42, p[1] - 0.16, p[2] - 0.06], e: [0.9, -0.3, -0.3], t: axis, c: 1 } : { p: [0.4, -0.4 - h * 0.2, 0.1 - h * 0.3], e: [0.9, 0, -0.7], t: [0, 0.4, 1], c: 0.4 } };
    },
  },
  cast: { speed: 9, look: 0.5, pose: c => { const s = sin(c.time * 2.1) * 0.03; return { hip: [0, -0.05, 0.02], lean: [0, -12, 0], spine: [-4, 2, 0], head: [-3, 10, 0], R: { p: [0.02, 0.06 + s, 0.94], e: [0.8, -0.6, 0], t: c.held === 'staff' || c.held === 'wand' ? [0, 0.8, 0.6] : [-0.75, 0.65, 0], c: c.held === 'none' ? 0.08 : 1 }, L: { p: [0.42, 0.24 - s, 0.34], e: [0.8, -0.8, -0.2], t: [-0.5, 0.6, 0.5], c: 0.2 }, fr: [0.1, 0, 0.22], fl: [0.14, 0, -0.18], tr: [0, 5], tl: [0, 30] }; } },
  aim: {
    speed: 10, look: 0.3,
    pose: c => {
      if (c.held === 'bow') return { hip: [0, -0.04, 0], lean: [0, -72, 0], spine: [0, -6, 0], head: [0, 70, 0], L: { p: [0.98, 0.06, 0.1], e: [0.2, -1, -0.2], t: [0.05, 1, 0], c: 1 }, R: { p: [-0.02, 0.16, 0.34], e: [1, 0.15, -0.5], t: [0, 1, 0.2], c: 0.8 }, fr: [0.18, 0, -0.03], fl: [0.18, 0, 0.03], tr: [0, 10], tl: [0, 10] };
      if (c.held === 'rifle') return { hip: [0, -0.05, 0], lean: [4, -34, 0], spine: [4, -4, 0], head: [6, 30, -8], R: { p: [-0.1, -0.06, 0.36], e: [1, -0.4, -0.4], t: [0.5, 0.1, 0.85], c: 1 }, L: { p: [-0.02, 0.0, 0.72], e: [0.5, -1, 0], t: [0.42, 0.15, 0.85], c: 0.8 }, fr: [0.12, 0, -0.16], fl: [0.1, 0, 0.18], tr: [0, 26], tl: [0, 4] };
      return { hip: [0, -0.04, 0], lean: [2, -10, 0], spine: [2, 0, 0], head: [2, 8, 0], R: { p: [-0.3, 0.02, 0.92], e: [0.9, -0.7, 0], t: [0.05, 0.1, 1], c: 1 }, L: { p: [-0.36, -0.03, 0.86], e: [0.9, -0.8, 0], t: [0.05, 0.4, 1], c: 0.9 }, fr: [0.12, 0, -0.12], fl: [0.1, 0, 0.16], tr: [0, 22], tl: [0, 4] };
    },
  },
  point: { look: 0.5, pose: () => ({ hip: [0.01, -0.02, 0.02], lean: [2, -6, 0], spine: [2, -4, 0], head: [-1, 6, 0], R: { p: [0.1, 0.02, 0.98], e: [0.8, -0.8, 0], t: [-0.8, 0.6, 0], c: 1.05 }, L: { p: [0.16, -0.9, -0.06], c: 0.5 }, fr: [0.04, 0, 0.14], fl: [0.05, 0, -0.1], tr: [0, 6], tl: [0, 20] }) },
  reach: { look: 0.8, pose: c => ({ hip: [0, -0.03, 0.04], lean: [4, -6, 0], spine: [7, -3, 0], head: [-3, 5, 0], R: { p: [0.02, -0.14 + sin(c.time * 1.1) * 0.012, 0.9], e: [0.7, -1, 0], t: [1, 0.25, 0], c: 0.18 }, L: { p: [0.17, -0.92, -0.05], c: 0.35 }, fr: [0.03, 0, 0.2], fl: [0.05, 0, -0.12], tr: [0, 5], tl: [0, 18], kr: [0.1, 0, 1] }) },
  raise: { look: 0.4, pose: c => ({ hip: [0, -0.01, 0], spine: [-7, 0, 0], head: [-13, 0, 0], R: { p: [0.2, 0.82 + sin(c.time * 1.3) * 0.015, 0.3], e: [1, -0.2, 0], t: [0.05, 1, 0.12], c: 1 }, L: { p: [0.28, -0.86, 0.04], c: 0.7 }, fr: [0.1, 0, 0.1], fl: [0.1, 0, -0.08], tr: [0, 12], tl: [0, 16] }) },
  cheer: { look: 0.3, speed: 13, pose: c => { const f = c.time * 2.3 * PI, j = max(0, sin(f)), w = sin(f * 0.5) * 0.06; return { hip: [0, -0.05 + j * 0.1, 0], spine: [-8, sin(f * 0.5) * 6, 0], head: [-12, 0, sin(f * 0.5) * 5], R: { p: [0.34, 0.78 + w, 0.14], e: [1, -0.4, 0], t: [-0.6, 0.3, -0.7], c: 1 }, L: { p: [0.34, 0.78 - w, 0.14], e: [1, -0.4, 0], t: [-0.6, 0.3, -0.7], c: 1 }, fr: [0.08, j * 0.08, 0.03], fl: [0.08, j * 0.08, 0], tr: [j * 24, 12], tl: [j * 24, 12] }; } },
  bow: { look: 0, pose: c => { const down = smoothstep(0, 0.9, c.since) * 0.9 + 0.1; return { hip: [0, -0.02, -0.07 * down], lean: [22 * down, 0, 0], spine: [34 * down, 0, 0], head: [16 * down, 0, 0], R: { p: [-0.27, -0.34, 0.6], e: [1, -0.25, 0], t: [-0.2, 1, 0], c: 0.9 }, L: { p: [-0.3, -0.33, 0.64], e: [1, -0.25, 0], t: [-0.2, 1, 0], c: 0.3 }, fr: [0, 0, 0.02], fl: [0, 0, 0], tr: [0, 9], tl: [0, 9] }; } },
  pray: { look: 0.1, pose: () => ({ hip: [0, -0.012, 0], spine: [6, 0, 0], head: [20, 0, 0], R: { p: [-0.23, -0.24, 0.4], e: [0.2, -1, -0.45], t: [-0.1, 0.35, -1], c: 0 }, L: { p: [-0.23, -0.24, 0.4], e: [0.2, -1, -0.45], t: [-0.1, 0.35, -1], c: 0 }, fr: [0.01, 0, 0.02], fl: [0.01, 0, 0], tr: [0, 8], tl: [0, 8] }) },
  think: { look: 0.4, pose: c => ({ hip: [0.03, -0.018, 0], lean: [0, 0, -2], spine: [6, 0, 3], head: [9, 5, 5 + sin(c.time * 0.5) * 2], R: { p: [-0.2, 0.18, 0.34], e: [0.3, -1, 0.1], t: [-0.5, 0.5, 0.5], c: 0.7 }, L: { p: [-0.5, -0.46, 0.4], e: [0.9, -0.6, 0], t: [0.1, 1, 0.1], c: 0.5 }, fr: [0.09, 0, 0.1], fl: [0.03, 0, -0.02], tr: [0, 20], tl: [0, 9] }) },
  read: { look: 0, pose: c => ({ hip: [0, -0.012, 0], spine: [6, 0, 0], head: [22, sin(c.time * 0.9) * 5, 0], R: { p: [-0.18, -0.34, 0.52], e: [0.8, -0.8, -0.2], t: [0.45, 0.6, 0.5], c: 0.55 }, L: { p: [-0.18, -0.34, 0.52], e: [0.8, -0.8, -0.2], t: [0.45, 0.6, 0.5], c: 0.55 }, fr: [0.03, 0, 0.05], fl: [0.03, 0, -0.02], tr: [0, 10], tl: [0, 12] }) },
  weep: { look: 0, pose: c => { const s = max(0, sin(c.time * 5.2)) * smoothstep(-0.2, 0.7, sin(c.time * 0.9)); return { hip: [0, -0.03, 0], lean: [5, 0, 0], spine: [20 + s * 4, 0, 0], head: [26 + s * 4, 0, 0], R: { p: [-0.2, 0.2 + s * 0.012, 0.33], e: [0.7, -1, 0.2], t: [0.6, 0.6, -0.2], c: 0.2 }, L: { p: [-0.2, 0.2 + s * 0.012, 0.33], e: [0.7, -1, 0.2], t: [0.6, 0.6, -0.2], c: 0.2 }, fr: [0, 0, 0.04], fl: [0, 0, -0.02], tr: [0, 2], tl: [0, 6], kr: [-0.05, 0, 1], kl: [-0.05, 0, 1] }; } },
  recoil: { speed: 13, look: 0.7, pose: c => ({ hip: [0, -0.07, -0.13], lean: [-9, 8, 0], spine: [-11, 6, 0], head: [6, -10, 0], R: { p: [0.04, -0.02 + sin(c.time * 7) * 0.006, 0.52], e: [0.9, -0.8, 0], t: [-0.6, 0.8, 0], c: 0.12 }, L: { p: [0.12, -0.16, 0.46], e: [0.9, -0.8, 0], t: [-0.6, 0.8, 0], c: 0.12 }, fr: [0.09, 0, 0.12], fl: [0.12, 0, -0.4], tr: [-8, 8], tl: [16, 26], kr: [0.1, 0, 1] }) },
  wounded: { look: 0.5, pose: c => ({ hip: [0.02, -0.11 + sin(c.time * 1.5) * 0.008, 0], lean: [8, 0, 3], spine: [24 + sin(c.time * 1.5) * 2, -6, 6], head: [2, 0, 6], R: { p: [-0.36, -0.58, 0.32], e: [0.9, -0.5, -0.1], t: [0, 1, 0.1], c: 0.4 }, L: { p: [0.16, -0.94, 0.16], c: 0.5 }, fr: [0.08, 0, 0.16], fl: [0.12, 0, -0.16], tr: [0, 10], tl: [0, 26], kr: [0.2, 0, 1], kl: [0.3, 0, 1] }) },
  fly: { look: 0.6, pose: c => { const b = sin(c.time * 1.3); return { hip: [0, 0.03 + b * 0.05, 0], lean: [7, 0, b * 1.5], spine: [-3, 0, 0], head: [-6, 0, 0], R: { p: [0.42, -0.74, 0.16 - b * 0.05], e: [0.8, 0, -0.7], t: [-0.3, 0.2, 1], c: 0.3 }, L: { p: [0.42, -0.74, 0.02 + b * 0.05], e: [0.8, 0, -0.7], t: [-0.3, 0.2, 1], c: 0.3 }, fr: [0, 0.18 + b * 0.05, -0.22], fl: [0, 0.03 + b * 0.05, -0.08], tr: [52, 2], tl: [44, 2], kr: [0.05, 0.2, 1] }; } },
  dance: { look: 0.3, speed: 9, pose: c => { const f = c.time * 1.05 * PI, a = sin(f), b = cos(f); return { hip: [a * 0.07, -0.05 - abs(b) * 0.05, 0], lean: [0, a * 24, a * 4], spine: [-3, a * 18, -a * 10], head: [-3, -a * 20, a * 8], R: { p: [0.5 + a * 0.2, 0.32 + a * 0.5, 0.3], e: [0.8, -0.8, 0], t: [-0.4, 0.8, 0.4], c: 0.15 }, L: { p: [0.5 - a * 0.2, 0.32 - a * 0.5, 0.3], e: [0.8, -0.8, 0], t: [-0.4, 0.8, 0.4], c: 0.15 }, fr: [0.06, max(0, a) * 0.16, 0.06 + a * 0.1], fl: [0.06, max(0, -a) * 0.16, -0.04 - a * 0.1], tr: [max(0, a) * 24, 16], tl: [max(0, -a) * 24, 16] }; } },
};

/** How each object is carried when the hand has nothing better to do. */
export const CARRY: Partial<Record<HeldId, { R?: Arm; L?: Arm }>> = {
  sword: { R: { p: [0.2, -0.92, 0.12], e: [0.4, 0, -1], t: [0.05, -0.42, 1], c: 1 } },
  jian: { R: { p: [0.2, -0.92, 0.12], e: [0.4, 0, -1], t: [0.05, -0.42, 1], c: 1 } },
  katana: { R: { p: [0.2, -0.92, 0.12], e: [0.4, 0, -1], t: [0.05, -0.42, 1], c: 1 } },
  greatsword: { R: { p: [0.12, -0.34, 0.26], e: [0.8, -0.6, -0.4], t: [0.1, 0.7, -0.75], c: 1 } },
  dagger: { R: { p: [0.18, -0.9, 0.16], e: [0.4, 0, -1], t: [0, 0.1, 1], c: 1 } },
  spear: { R: { p: [0.34, -0.42, 0.42], e: [0.7, -0.7, -0.6], t: [0, 1, 0], c: 1 } },
  staff: { R: { p: [0.34, -0.42, 0.42], e: [0.7, -0.7, -0.6], t: [0, 1, 0], c: 1 } },
  broom: { R: { p: [0.3, -0.42, 0.42], e: [0.7, -0.7, -0.6], t: [0.1, 1, 0], c: 1 } },
  axe: { R: { p: [0.2, -0.9, 0.16], e: [0.4, 0, -1], t: [0, -0.2, 1], c: 1 } },
  hammer: { R: { p: [0.12, -0.36, 0.26], e: [0.8, -0.6, -0.4], t: [0.1, 0.8, -0.65], c: 1 } },
  bow: { L: { p: [0.2, -0.9, 0.16], e: [0.4, 0, -1], t: [0, 0.35, 1], c: 1 } },
  shield: { L: { p: [-0.06, -0.52, 0.42], e: [1, -0.3, -0.5], t: [0.1, 1, 0], c: 1 } },
  pistol: { R: { p: [0.16, -0.94, 0.1], e: [0.4, 0, -1], t: [0, 0, 1], c: 1 } },
  rifle: { R: { p: [-0.1, -0.52, 0.34], e: [0.9, -0.3, -0.6], t: [0.75, 0.6, 0.3], c: 1 }, L: { p: [-0.46, -0.34, 0.42], e: [0.9, -0.6, 0], t: [0.6, 0.7, 0.2], c: 0.9 } },
  wand: { R: { p: [0.12, -0.62, 0.42], e: [0.7, -0.5, -0.7], t: [0, 0.5, 1], c: 1 } },
  cane: { R: { p: [0.22, -0.72, 0.36], e: [0.6, -0.2, -1], t: [0, 0.05, 1], c: 0.9 } },
  orb: { R: { p: [0.06, -0.4, 0.52], e: [0.6, -1, -0.4], t: [1, 0.1, 0.2], c: 0.35 } },
  book: { R: { p: [-0.14, -0.52, 0.34], e: [0.9, -0.4, -0.5], t: [0, 1, 0.2], c: 0.6 } },
  scroll: { R: { p: [0.12, -0.6, 0.4], e: [0.7, -0.5, -0.7], t: [-0.4, 0.8, 0.4], c: 0.9 } },
  letter: { R: { p: [0, -0.36, 0.52], e: [0.7, -0.8, -0.5], t: [-0.4, 0.9, 0.2], c: 0.7 } },
  lantern: { R: { p: [0.2, -0.42, 0.62], e: [0.7, -0.8, -0.4], t: [-1, 0.1, 0.15], c: 1 } },
  torch: { R: { p: [0.26, -0.2, 0.56], e: [0.7, -0.9, -0.3], t: [0.1, 1, 0.3], c: 1 } },
  candle: { R: { p: [0.1, -0.34, 0.56], e: [0.7, -0.9, -0.4], t: [0, 1, 0.05], c: 0.9 } },
  cup: { R: { p: [0, -0.3, 0.54], e: [0.7, -0.9, -0.4], t: [0, 1, 0], c: 0.8 } },
  bowl: { R: { p: [-0.04, -0.34, 0.52], e: [0.7, -0.9, -0.4], t: [0, 1, 0], c: 0.7 } },
  bottle: { R: { p: [0.12, -0.56, 0.44], e: [0.7, -0.6, -0.7], t: [0, 1, 0.1], c: 0.9 } },
  brush: { R: { p: [-0.06, -0.42, 0.5], e: [0.8, -0.7, -0.5], t: [0.1, 1, -0.25], c: 0.9 } },
  fan: { R: { p: [-0.16, -0.22, 0.48], e: [0.8, -0.9, -0.2], t: [-0.1, 1, 0.1], c: 0.95 } },
  umbrella: { R: { p: [-0.06, -0.28, 0.42], e: [0.8, -0.9, -0.3], t: [0, 1, 0.05], c: 1 } },
  flower: { R: { p: [-0.12, -0.28, 0.5], e: [0.8, -0.9, -0.3], t: [-0.1, 1, 0.2], c: 0.9 } },
  flute: { R: { p: [0.04, -0.72, 0.34], e: [0.6, -0.4, -0.9], t: [0, 0.3, 1], c: 0.95 } },
  phone: { R: { p: [-0.12, -0.3, 0.46], e: [0.7, -0.9, -0.3], t: [0.1, 1, 0], c: 0.7 } },
  bag: { R: { p: [0.18, -0.96, 0.03], e: [0.4, 0, -1], t: [0, 0, 1], c: 1 } },
};

/** Left-handed objects: everything else goes in the right hand. */
export const LEFT = new Set<HeldId>(['bow', 'shield']);

/** Too long to be waved about by a hand on the hip or behind the back: there it is carried as when standing. */
const BULKY = new Set<HeldId>(['spear', 'staff', 'broom', 'greatsword', 'hammer', 'axe', 'rifle', 'umbrella', 'sword', 'jian', 'katana', 'bow', 'torch']);
const IDLE = new Set<PoseId>(['hands-on-hips', 'hands-behind', 'proud', 'bow', 'think', 'weep', 'pray', 'recoil', 'wounded', 'fly']);

const write = (out: PoseVector, at: number, arm: Arm): void => {
  const e = arm.e ?? HANG.e!, t = arm.t ?? HANG.t!;
  out.set(arm.p, at);
  out.set(e, at + 3);
  out.set(t, at + 6);
  out[at + 9] = arm.c ?? 0.35;
};

/** Fills the numbers of a pose. */
export function writePose(out: PoseVector, id: PoseId, c: PoseContext): void {
  const kind = POSE_KINDS[id], pose = kind.pose(c), carry = kind.free || (IDLE.has(id) && BULKY.has(c.held)) ? CARRY[c.held] : undefined;
  out.fill(0);
  out.set(pose.hip ?? [0, -0.012, 0], P.HIP);
  out.set(pose.lean ?? [0, 0, 0], P.LEAN);
  out.set(pose.spine ?? [0, 0, 0], P.SPINE);
  out.set(pose.head ?? [0, 0, 0], P.HEAD);
  write(out, P.R, carry?.R ?? pose.R ?? HANG);
  write(out, P.L, carry?.L ?? pose.L ?? HANG);
  out.set(pose.fr ?? [0.02, 0, 0], P.FR);
  out.set(pose.fl ?? [0.02, 0, 0], P.FL);
  out.set(pose.tr ?? [0, 8], P.TR);
  out.set(pose.tl ?? [0, 8], P.TL);
  out.set(pose.kr ?? [0.08, 0, 1], P.KR);
  out.set(pose.kl ?? [0.08, 0, 1], P.KL);
  out[P.FALL] = pose.fall ?? 0;
}

export const emptyPose = (): PoseVector => new Float32Array(POSE_SIZE);
