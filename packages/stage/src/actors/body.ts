/** Proportions of a person, in metres, standing at rest with the arms hanging. */
import type { CharacterDesign } from '@nv/core';
import { clamp, mix, smoothstep } from '../gfx/noise.ts';

export interface Body {
  /** Height of the skull, without hair. */
  H: number;
  /** Chin to crown. */
  hh: number;
  headY: number;
  headW: number;
  headF: number;
  headB: number;
  jaw: number;
  neckY: number;
  neckR: number;
  shoulderY: number;
  /** The arm turns a little lower than the line of the shoulders. */
  armY: number;
  shoulderX: number;
  upper: number;
  fore: number;
  hand: number;
  armR: number;
  wristR: number;
  chestY: number;
  spineY: number;
  waistY: number;
  hipY: number;
  hipX: number;
  kneeY: number;
  ankleY: number;
  thighR: number;
  calfR: number;
  ankleR: number;
  foot: number;
  /** 0 = straight silhouette, 1 = curved. */
  soft: number;
  age: CharacterDesign['age'];
  /** Half width, front depth and back depth of the torso at a height. */
  girth(y: number): [w: number, front: number, back: number];
}

const BUILD = {
  slim: { shoulder: 0.93, chest: 0.9, waist: 0.86, limb: 0.86 },
  average: { shoulder: 1, chest: 1, waist: 1, limb: 1 },
  athletic: { shoulder: 1.11, chest: 1.1, waist: 0.98, limb: 1.14 },
  broad: { shoulder: 1.22, chest: 1.24, waist: 1.24, limb: 1.28 },
  stout: { shoulder: 1.1, chest: 1.26, waist: 1.72, limb: 1.24 },
};

const TALL = { child: [1.16, 1.14, 1.15], teen: [1.64, 1.56, 1.6], adult: [1.78, 1.66, 1.72], elder: [1.68, 1.56, 1.62] };
const HEADS = { child: 4.25, teen: 5.4, adult: 5.9, elder: 5.75 };

export function measure(design: Pick<CharacterDesign, 'figure' | 'age' | 'build' | 'height'>): Body {
  const { figure, age } = design, k = BUILD[design.build];
  const f = figure === 'masculine' ? 0 : figure === 'feminine' ? 1 : 2;
  const H = TALL[age][f] * clamp(design.height, 0.55, 2.4);
  const soft = age === 'child' ? 0 : figure === 'feminine' ? 1 : figure === 'neutral' ? 0.4 : 0;
  // Very tall people get smaller heads, very short ones bigger.
  const hh = (H / HEADS[age]) * (figure === 'feminine' ? 0.98 : 1) * (design.height > 1.15 ? 1 - Math.min(0.3, (design.height - 1.15) * 0.3) : 1);
  const young = age === 'child' ? 1 : age === 'teen' ? 0.4 : 0;
  const shoulderX = hh * mix([0.8, 0.63, 0.7][f], 0.55, young) * k.shoulder;
  const hipW = hh * mix([0.5, 0.57, 0.53][f], 0.44, young) * mix(1, k.waist, 0.45);
  const waistW = hh * mix([0.48, 0.385, 0.43][f], 0.41, young) * k.waist;
  const chestW = hh * mix([0.62, 0.5, 0.55][f], 0.45, young) * k.chest;
  const chestD = hh * mix(0.36, 0.33, young) * mix(1, k.chest, 0.8);
  const belly = hh * 0.29 * k.waist * (design.build === 'stout' ? 1.12 : 1);
  const hipY = H * (age === 'child' ? 0.47 : 0.515), shoulderY = H - hh * 1.36, neckY = H - hh * 1.12;
  const waistY = mix(hipY, shoulderY, 0.36), chestY = mix(hipY, shoulderY, 0.6);
  const neckR = hh * [0.2, 0.155, 0.17][f] * mix(1, k.limb, 0.5) * mix(1, 0.85, young);
  const arm = H * 0.325;
  // [height, half width, front, back]
  const s: [number, number, number, number][] = [
    [hipY - H * 0.05, hipW * 0.94, belly * 0.86, hh * 0.32 * k.waist ** 0.4],
    [hipY + H * 0.005, hipW, belly * 0.98, hh * (0.34 + soft * 0.04) * k.waist ** 0.4],
    [waistY, waistW, belly, hh * 0.24 * k.waist ** 0.5],
    [chestY, chestW * 0.95, chestD * (0.92 + soft * 0.24), chestD * 0.86],
    [mix(chestY, shoulderY, 0.5), chestW * 1.02, chestD * (0.98 + soft * 0.28), chestD * 0.98],
    [shoulderY - hh * 0.1, shoulderX * 0.96, chestD * 0.82, chestD * 0.9],
    [shoulderY + hh * 0.055, shoulderX * 0.88, chestD * 0.62, chestD * 0.72],
    [shoulderY + hh * 0.14, shoulderX * 0.64, chestD * 0.5, chestD * 0.6],
    [shoulderY + hh * 0.2, neckR * 1.75, neckR * 1.35, neckR * 1.55],
    [neckY + hh * 0.02, neckR * 1.08, neckR * 1.02, neckR * 1.06],
  ];
  return {
    H, hh, soft, age,
    headY: H - hh * 0.5, headW: hh * mix([0.392, 0.396, 0.394][f], 0.425, young), headF: hh * mix(0.4, 0.41, young), headB: hh * 0.45,
    jaw: mix([0.27, 0.36, 0.32][f], 0.3, young) + (design.build === 'slim' ? 0.05 : design.build === 'broad' || design.build === 'stout' ? -0.1 : 0),
    neckY, neckR, shoulderY, armY: shoulderY - hh * 0.09, shoulderX: shoulderX * 0.97, upper: arm * 0.52, fore: arm * 0.48, hand: hh * mix(0.62, 0.52, young),
    armR: hh * [0.165, 0.128, 0.145][f] * k.limb * mix(1, 0.85, young), wristR: hh * [0.105, 0.085, 0.095][f] * mix(1, k.limb, 0.6),
    chestY, spineY: mix(hipY, waistY, 0.55), waistY, hipY, hipX: hipW * 0.5, kneeY: hipY * 0.53, ankleY: H * 0.046,
    thighR: hh * [0.26, 0.255, 0.25][f] * k.limb * mix(1, 0.85, young), calfR: hh * 0.175 * k.limb, ankleR: hh * 0.12 * mix(1, k.limb, 0.6), foot: H * 0.148,
    girth(y) {
      if (y <= s[0][0]) return [s[0][1], s[0][2], s[0][3]];
      for (let i = 0; i < s.length - 1; i++) {
        if (y > s[i + 1][0]) continue;
        const t = smoothstep(0, 1, (y - s[i][0]) / (s[i + 1][0] - s[i][0])) * 0.55 + ((y - s[i][0]) / (s[i + 1][0] - s[i][0])) * 0.45;
        return [mix(s[i][1], s[i + 1][1], t), mix(s[i][2], s[i + 1][2], t), mix(s[i][3], s[i + 1][3], t)];
      }
      const last = s[s.length - 1];
      return [last[1], last[2], last[3]];
    },
  };
}
