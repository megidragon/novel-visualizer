/** The shape of the head. Hair, hats and beards are built on the same surface. */
import type { CharacterDesign } from '@nv/core';
import { clamp, mix, smoothstep } from '../gfx/noise.ts';
import { unit, type P3 } from '../gfx/mesher.ts';
import type { Body } from './body.ts';
import { B } from './rig.ts';
import { DEG, type Tailor } from './tailor.ts';

/** Half of the angle covered by the painted face. */
export const FACE_SPAN = 1.2566;

export interface Skull {
  body: Body;
  /** phi in degrees (0 front, 90 their left), v from chin (0) to crown (1), `off` metres outwards. */
  at(phi: number, v: number, off?: number): P3;
  /** Same, by height in units of the head: -0.5 chin, 0.5 crown. */
  high(phi: number, y: number, off?: number): P3;
  /** Direction away from the head at a point. */
  out(p: P3): P3;
}

export function makeSkull(b: Body): Skull {
  const at = (phi: number, v: number, off = 0): P3 => {
    const psi = clamp(v, 0, 1) * Math.PI, t = -Math.cos(psi), q = Math.sin(psi), s = Math.sin(phi * DEG), c = Math.cos(phi * DEG);
    let w = b.headW, f = b.headF, k = b.headB, cz = 0, r = q ** 0.94;
    if (t < 0) {
      const d = -t;
      r = q ** mix(0.94, 0.72, smoothstep(0, 0.4, d));
      w *= 1 - b.jaw * smoothstep(0.08, 1, d);
      f *= 1 - 0.12 * smoothstep(0.2, 1, d);
      k *= 1 - 0.42 * smoothstep(0.1, 1, d);
      cz = b.headF * 0.3 * smoothstep(0.15, 1, d);
    }
    return [s * (w * r + off), b.headY + t * b.hh * 0.5 + off * t, cz + c * ((c > 0 ? f : k) * r + off)];
  };
  return {
    body: b, at,
    high: (phi, y, off) => at(phi, Math.acos(clamp(-y * 2, -1, 1)) / Math.PI, off),
    out: p => unit([p[0] / b.headW, ((p[1] - b.headY) / b.hh) * 1.7, p[2] / b.headB]),
  };
}

/** Skull and nose, whose UVs land on the painted face. */
export function buildFace(face: Tailor, skull: Skull, design: CharacterDesign, luck: number, id: number): void {
  const { m, b } = face;
  m.setId(id).paint('skin', design.skin).bind(B.HEAD);
  const uv = (phi: number, y: number): [number, number] => [0.5 + (phi * DEG) / (2 * FACE_SPAN), (y - b.headY) / b.hh + 0.5];
  m.grid(44, 24, (u, v) => skull.at(u * 360 - 180, v), { closed: true, uv: (u, v) => uv(u * 360 - 180, skull.at(u * 360 - 180, v)[1]) });
  if (design.species !== 'human') return;
  const size = b.hh * (b.age === 'child' ? 0.036 : mix(0.072, 0.054, b.soft)) * mix(0.8, 1.3, luck), wide = mix(12, 9.5, b.soft) * mix(0.9, 1.15, (luck * 7) % 1);
  const spot = (u: number, v: number): [number, number] => [(u * 2 - 1) * wide, mix(-0.235, 0.03, v)];
  m.grid(8, 9, (u, v) => {
    const [phi, y] = spot(u, v), x = Math.abs(u * 2 - 1), tip = v < 0.2 ? smoothstep(0, 0.2, v) : mix(1, 0.14, ((v - 0.2) / 0.8) ** 0.8);
    const across = Math.max(0, 1 - (x / mix(1, 0.62, smoothstep(0.1, 0.6, v))) ** 2) ** 1.2;
    return skull.high(phi, y, size * tip * across - 0.0025);
  }, { uv: (u, v) => uv(...((): [number, number] => { const [phi, y] = spot(u, v); return [phi, b.headY + y * b.hh]; })()) });
}

/** Ears go with the rest of the body. */
export function buildEars(t: Tailor, skull: Skull, design: CharacterDesign, id: number): void {
  const { m, b } = t, elf = design.traits.includes('elf-ears');
  m.setId(id).paint('skin', design.skin).bind(B.HEAD);
  for (const s of [1, -1]) {
    const root = skull.high(s * 92, -0.04, -0.002);
    if (elf) {
      const h = b.hh, path: P3[] = [[root[0] - s * 0.01 * h, root[1] - 0.05 * h, root[2]], [root[0] + s * 0.07 * h, root[1] + 0.02 * h, root[2] - 0.05 * h], [root[0] + s * 0.17 * h, root[1] + 0.11 * h, root[2] - 0.12 * h], [root[0] + s * 0.27 * h, root[1] + 0.21 * h, root[2] - 0.18 * h]];
      t.blade(path, () => [s * 0.35, 0.1, 1], k => h * (k < 0.35 ? mix(0.06, 0.08, k / 0.35) : mix(0.08, 0.004, (k - 0.35) / 0.65)), () => h * 0.022, () => void m.bind(B.HEAD));
      continue;
    }
    m.at(root[0], root[1], root[2] - b.hh * 0.01, () => {
      m.ball(b.hh * 0.03, b.hh * 0.09, b.hh * 0.055, { seg: 10 });
      m.at(s * b.hh * 0.018, b.hh * 0.03, -b.hh * 0.01, () => void m.ball(b.hh * 0.022, b.hh * 0.06, b.hh * 0.06, { seg: 8 }));
    }, [-10, s * -22, s * -8]);
  }
}
