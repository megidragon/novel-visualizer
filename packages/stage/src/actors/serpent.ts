/**
 * Long bodies: the snake and the eastern dragon. The body is a string of bones
 * laid along a curve, and a pose is nothing but another curve.
 */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { rng, type CharacterDesign, type PoseId } from '@nv/core';
import type { Mesher, P2, P3 } from '../gfx/mesher.ts';
import { clamp, mix, noise2, smoothstep } from '../gfx/noise.ts';
import { coat, twist, type Anatomy, type Moment } from './creature.ts';
import { eyes, hull, openLid } from './quadruped.ts';
import { hat, hatRise } from './tack.ts';
import { DEG, Tailor, blend, shade } from './tailor.ts';

const N = 26, SEG = 1 / (N - 1);
const HEAD = N, JAW = N + 1, LID_L = N + 2, LID_R = N + 3, TONGUE = N + 4, WHISK_L = N + 5, WHISK_R = N + 8, LEGS = N + 11;
const SIZE = N * 3 + 7;
const { sin, cos, PI, max, min } = Math;

type Curve = (u: number) => P3;
/** Drops the bones along a curve at equal distances. */
function lay(curve: Curve, out: Float32Array): void {
  let last = curve(0), u = 0, need = SEG, i = 1;
  [out[0], out[1], out[2]] = last;
  const du = 1 / 180;
  while (i < N) {
    u += du;
    const next = curve(u), d = Math.hypot(next[0] - last[0], next[1] - last[1], next[2] - last[2]);
    if (d >= need && d > 0) {
      const f = need / d;
      last = [mix(last[0], next[0], f), mix(last[1], next[1], f), mix(last[2], next[2], f)];
      u -= du * (1 - f);
      out[i * 3] = last[0]; out[i * 3 + 1] = last[1]; out[i * 3 + 2] = last[2];
      need = SEG;
      i++;
    } else { need -= d; last = next; }
    if (u > 6) { while (i < N) { out[i * 3] = last[0]; out[i * 3 + 1] = last[1]; out[i * 3 + 2] = last[2] - 0.001 * i; i++; } }
  }
}

interface Way { path: Curve; nose?: number; yaw?: number; tilt?: number; jaw?: number; paws?: number; tongue?: number }

/** A neck that comes down from the head and then coils on the ground. */
const coil = (high: number, from: number, to: number, turn: number, r: number, sway = 0, forward = 0.05): Curve => {
  const neck = high * 1.25 + 0.05;
  return u => {
    if (u < neck) { const k = u / neck, s = smoothstep(0, 1, k); return [sway * (1 - s) + sin(k * PI) * 0.012, mix(high, r, s), mix(forward, from * 0.2, k) - sin(k * PI) * high * 0.22 * (1 - k * 0.4)]; }
    const g = (u - neck) * 9 * turn, R = mix(from, to, min(1, (u - neck) * 1.4)), a = g + 0.4;
    return [sin(a) * R, r * (1 + 0.15 * sin(g * 2)), -cos(a) * R + from * 0.9];
  };
};

function snake(pose: PoseId, c: Moment): Way {
  const t = c.time, r = 0.021, breathe = sin(t * 1.1) * 0.006, look = sin(t * 0.5) * 0.02;
  switch (pose) {
    case 'walk': case 'run': case 'fly': { const w = pose === 'walk' ? 3.2 : 6.5, y = pose === 'fly' ? 0.28 : 0; return { path: u => [0.075 * sin(u * 15 + t * w) * mix(0.35, 1, min(1, u * 4)), y + r + 0.055 * (1 - smoothstep(0, 0.12, u)) + (y ? 0.03 * sin(u * 9 + t * 3) : 0), 0.32 - u * 0.95], tongue: 1 }; }
    case 'attack': { const k = c.since % 2.1, load = smoothstep(0, 0.4, k) * (1 - smoothstep(0.45, 0.56, k)), hit = smoothstep(0.45, 0.56, k) * (1 - smoothstep(0.75, 1.5, k)); return { path: coil(0.27 - hit * 0.1, 0.1, 0.17, 1, r, 0, 0.05 - load * 0.08 + hit * 0.24), jaw: 0.25 + hit * 0.8, nose: -8 * load }; }
    case 'cast': case 'raise': case 'cheer': case 'proud': case 'guard': return { path: coil(pose === 'guard' ? 0.27 : 0.36 + breathe, 0.1, 0.17, 1, r, look), jaw: pose === 'proud' ? 0 : 0.5, nose: pose === 'guard' ? 4 : -4, tongue: 1 };
    case 'dance': return { path: coil(0.31 + 0.02 * sin(t * 4.2), 0.1, 0.17, 1, r, 0.075 * sin(t * 2.1)), tilt: 14 * sin(t * 2.1), tongue: 0.6 };
    case 'lie': case 'relaxed': case 'meditate': case 'sit-floor': case 'crouch': return { path: coil(pose === 'lie' ? 0.045 : 0.1, 0.1, 0.17, 1, r, 0, pose === 'lie' ? 0.1 : 0.06), nose: 4 };
    case 'bow': case 'pray': case 'kneel': case 'read': case 'weep': return { path: coil(0.12, 0.1, 0.17, 1, r, 0, 0.13), nose: 34 };
    case 'recoil': return { path: coil(0.26, 0.1, 0.17, 1, r, 0, -0.05), nose: 8, jaw: 0.5 };
    case 'wounded': return { path: u => [0.05 * sin(u * 11 + 0.6) * min(1, u * 5), r, 0.26 - u * 0.95], nose: 8, tilt: 24 };
    case 'point': case 'aim': case 'reach': return { path: coil(0.2, 0.1, 0.17, 1, r, 0, 0.17), tongue: 1 };
    case 'think': return { path: coil(0.24 + breathe, 0.1, 0.17, 1, r, look), tilt: 18, nose: 8 };
    default: return { path: coil(0.235 + breathe, 0.1, 0.17, 1, r, look), tongue: 0.5 };
  }
}

function long(pose: PoseId, c: Moment): Way {
  const t = c.time, r = 0.026;
  /** Swims in the air behind its head. */
  const swim = (head: P3, o: { rate?: number; wide?: number; tall?: number; sink?: number; arch?: number } = {}): Curve => {
    const { rate = 0.8, wide = 0.1, tall = 0.045, sink = 0.06, arch = 0.06 } = o;
    return u => { const k = min(1, u * 5), g = min(1, u * 7); return [head[0] * (1 - k) + wide * k * sin(u * 10.5 - t * rate + 0.6), max(r * 1.2, head[1] - arch * smoothstep(0, 0.16, u) - sink * smoothstep(0.1, 0.8, u) + tall * g * sin(u * 8.2 - t * rate * 0.9 + 2.4)), head[2] - 0.02 - u * 0.5 + 0.03 * k * cos(u * 13 - t * rate)]; };
  };
  /** Climbs around an invisible pillar. */
  const pillar = (high: number, R: number): Curve => u => { const k = smoothstep(0.02, 0.2, u), a = u * 9.4 - t * 0.35 + 0.5; return [sin(a) * R * k, max(r * 1.2, high - 0.02 * k - u * high * 0.98), 0.06 * (1 - k) - cos(a) * R * k]; };
  switch (pose) {
    case 'walk': return { path: swim([0, 0.24, 0.12], { rate: 1.8 }), paws: 1 };
    case 'run': case 'fly': return { path: swim([0, pose === 'fly' ? 0.36 + 0.012 * sin(t * 1.3) : 0.26, 0.16], { rate: 2.8, wide: 0.12, tall: 0.055, sink: 0.03, arch: 0.05 }), nose: 4, paws: 1 };
    case 'attack': { const k = c.since % 2.5, load = smoothstep(0, 0.5, k) * (1 - smoothstep(0.55, 0.72, k)), hit = smoothstep(0.55, 0.72, k) * (1 - smoothstep(1.1, 2, k)); return { path: swim([0, 0.27 + load * 0.05 - hit * 0.11, 0.1 - load * 0.08 + hit * 0.17], { arch: 0.03, tall: 0.05 }), jaw: 0.2 + hit * 0.8, nose: -10 * load + 8 * hit, paws: 0.8 }; }
    case 'cast': case 'raise': case 'cheer': return { path: pillar(0.42 + 0.01 * sin(t), 0.1), jaw: 0.75, nose: pose === 'raise' ? -34 : -12, paws: 0.7 };
    case 'proud': return { path: pillar(0.36 + 0.008 * sin(t), 0.1), nose: 6, paws: 0.3 };
    case 'dance': return { path: pillar(0.36 + 0.02 * sin(t * 3), 0.12), tilt: 12 * sin(t * 3), paws: 1, jaw: 0.2 };
    case 'sit': case 'sit-floor': case 'meditate': case 'relaxed': return { path: coil(0.17 + 0.004 * sin(t), 0.12, 0.2, 0.82, r, 0, 0.08), nose: 4 };
    case 'lie': return { path: coil(0.05, 0.12, 0.2, 0.82, r, 0, 0.12), nose: 2 };
    case 'guard': return { path: swim([0, 0.19, 0.12], { arch: -0.05, tall: 0.05 }), jaw: 0.3, nose: 4, paws: 0.8 };
    case 'crouch': return { path: swim([0, 0.12, 0.12], { arch: -0.02, tall: 0.03, sink: 0.05 }), nose: 2, paws: 0.4 };
    case 'recoil': return { path: swim([0, 0.27, 0.02], { arch: 0.02 }), nose: 12, jaw: 0.4, paws: 1 };
    case 'bow': case 'pray': case 'kneel': case 'read': case 'weep': return { path: swim([0, 0.11, 0.14], { arch: -0.1, tall: 0.03, sink: 0.02 }), nose: 26 };
    case 'wounded': return { path: u => [0.11 * sin(u * 9 + 0.4) * min(1, u * 5), r * 1.3 + 0.02 * max(0, sin(u * 14)) * (1 - u), 0.2 - u * 0.6], nose: 10, tilt: 16, jaw: 0.25 };
    case 'point': case 'aim': case 'reach': return { path: swim([0, 0.21, 0.19], { arch: 0.02 }), paws: 0.9 };
    default: return { path: swim([0, 0.245 + 0.006 * sin(t * 0.9), 0.12]), paws: 0.35 };
  }
}

const v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3(), up = new Vector3(), side = new Vector3(), dir = new Vector3(), m4 = new Matrix4(), turn = new Quaternion(), Y = new Vector3(0, 1, 0);

export function serpent(d: CharacterDesign): Anatomy {
  const dragon = d.species === 'eastern-dragon', young = d.age === 'child' ? 1 : 0, S = (dragon ? 9 : 3.4) * clamp(d.height, 0.4, 3) * (young ? 0.45 : 1), fat = { slim: 0.86, average: 1, athletic: 1, broad: 1.18, stout: 1.35 }[d.build], r = rng(`serpent ${d.id}`);
  const [a, b, c] = coat(d, dragon ? ['#2c7f70', '#ecdba8', '#c4452e'] : ['#5b7a3c', '#dcd39c', '#2b3a20']), G = (dragon ? 0.026 : 0.021) * fat;
  const girth = (u: number): number => G * (dragon ? mix(0.72, 1, smoothstep(0.02, 0.22, u)) * mix(1, 0.1, smoothstep(0.42, 1.0, u) ** 1.15) : mix(0.55, 1, smoothstep(0, 0.32, u)) * mix(1, 0.05, smoothstep(0.55, 1, u)));
  const hl = (dragon ? 0.075 : 0.048) * (young ? 1.5 : 1), [hw, hh] = dragon ? [hl * 0.33, hl * 0.34] : [hl * 0.36, hl * 0.23];
  const er = hl * (dragon ? 0.085 : 0.095), aside = dragon ? 42 : 58, eye: P3 = dragon ? [hw * 0.66, hh * 0.52, hl * 0.42] : [hw * 0.72, hh * 0.42, hl * 0.5], jaw: P3 = [0, -hh * 0.3, hl * 0.12], nose: P3 = dragon ? [hw * 0.5, hh * 0.05, hl * 0.98] : [0, 0, hl];
  const rest: P3[] = Array.from({ length: N }, (_, i): P3 => [0, 0, -i * SEG]);
  rest.push([0, 0, 0], jaw, eye, [-eye[0], eye[1], eye[2]], [0, -hh * 0.2, hl * 0.7]);
  const wl = hl * 0.62;
  for (const s of [1, -1]) for (let i = 0; i < 3; i++) rest.push([s * nose[0], nose[1], nose[2] - wl * i]);
  const legs: { s: number; at: number; i: number }[] = dragon ? [[1, 0.2], [-1, 0.2], [1, 0.52], [-1, 0.52]].map(([s, at], i) => ({ s, at, i: LEGS + i * 3 })) : [], limb = 0.034;
  for (const l of legs) for (let k = 0; k < 3; k++) rest.push([l.s * girth(l.at) * 0.75, -girth(l.at) * 0.45 - k * limb, -l.at]);
  const bind = rest.map((p): P3 => [p[0] * S, p[1] * S, p[2] * S]);

  const along = (m: Mesher, s: number, head = 0): void => { const q = clamp(s / SEG, 0, N - 1), i = Math.floor(q), f = q - i; m.bindMany([[i, (1 - f) * (1 - head)], [min(N - 1, i + 1), f * (1 - head)], [HEAD, head]].filter(x => x[1] > 0) as [number, number][]); };
  const build = (m: Mesher): void => void m.at(0, 0, 0, () => {
    const t = new Tailor(m, null as never), skin = m.ids.take(), nv = dragon ? 120 : 96;
    m.setId(skin);
    const bands = dragon ? 0 : d.colors.length > 2 || r.chance(0.7) ? 1 : 0;
    m.grid(18, nv, (u, v) => { const s = (1 - v) * 1.0, g = u * PI * 2, w = girth(s); return [cos(g) * w * 1.02, sin(g) * w, -s]; }, {
      closed: true, uv: (u, v) => [u * 0.62 * (dragon ? 1.6 : 1.1), v * (dragon ? 9 : 5)],
      before: (_p, u, v) => {
        const s = 1 - v, h = sin(u * PI * 2); along(m, s, smoothstep(0.022, 0, s));
        const belly = smoothstep(-0.25, -0.62, h);
        if (belly > 0.5) m.paint({ mat: 'scales', color: blend(b, shade(b, -0.12), (Math.round(s * nv) % 4 === 0 ? 1 : 0)), gloss: 0.2 });
        else if (bands && h > -0.1 && sin(s * 78 + noise2(s * 9, 3) * 2) > 0.35 - 0.5 * h * h) m.paint({ mat: 'scales', color: c, gloss: 0.25 });
        else m.paint({ mat: 'scales', color: dragon ? shade(a, h * 0.08) : a, gloss: 0.25 });
      },
    });

    m.setId(skin).bind(HEAD);
    const tone = (q: number): void => void m.paint({ mat: 'scales', color: sin(q) < -0.3 ? b : a, gloss: 0.25 });
    if (dragon) {
      hull(m, [[-hl * 0.28, 0, 0, 0], [-hl * 0.18, 0, hw * 0.75, hh * 0.72], [hl * 0.14, hh * 0.06, hw, hh * 0.98], [hl * 0.4, hh * 0.1, hw * 0.86, hh * 0.78], [hl * 0.62, 0, hw * 0.58, hh * 0.5], [hl * 0.86, 0, hw * 0.6, hh * 0.46], [hl * 1.0, 0, hw * 0.48, hh * 0.36], [hl * 1.05, 0, 0, 0]], 18, 30, tone);
      for (const s of [1, -1]) {
        m.setId(skin).paint({ mat: 'scales', color: shade(a, 0.08) }).at(s * hw * 0.34, hh * 0.34, hl * 0.94, () => void m.ball(hw * 0.2, hh * 0.2, hl * 0.07, { seg: 9 }));
        m.object().paint('plain', '#1b1414').at(s * hw * 0.4, hh * 0.3, hl * 1.0, () => void m.ball(hw * 0.07, hh * 0.07, hl * 0.02, { seg: 6 }));
        // Brows like flames, ears, antlers.
        m.object().paint('hair', c); for (const [k, len] of [[0, 0.5], [1, 0.36]] as P2[]) t.blade([[s * hw * 0.42, hh * (0.86 - k * 0.1), hl * (0.5 - k * 0.12)], [s * hw * (0.95 + k * 0.1), hh * (1.24 + k * 0.05), hl * (0.36 - k * 0.12)], [s * hw * (1.3 + k * 0.1), hh * (1.75 - k * 0.4), hl * (0.36 - len)]], () => [0, 0.3, 1], u => hh * 0.17 * (1 - u * 0.92), () => hh * 0.06);
        m.object().paint({ mat: 'scales', color: a }); t.blade([[s * hw * 0.85, hh * 0.45, hl * 0.02], [s * hw * 1.5, hh * 0.72, -hl * 0.12], [s * hw * 2.0, hh * 0.62, -hl * 0.32]], () => [0, 0.5, 1], u => hh * 0.3 * sin((0.2 + u * 0.8) * PI) ** 0.7 + 0.0004, () => hh * 0.06);
        const q = (x: number, y: number, z: number): P3 => [s * (hw * 0.42 + x * hl), hh * 0.82 + y * hl, hl * 0.12 + z * hl];
        m.object().paint('bone', '#d9b777').tube([q(0, 0, 0), q(0.1, 0.32, -0.28), q(0.3, 0.6, -0.55), q(0.34, 1.0, -0.62)], u => hl * mix(0.05, 0.014, u), { sides: 7, seg: 14 });
        for (const [n, o] of [[q(0.08, 0.26, -0.22), q(0.3, 0.42, -0.02)], [q(0.22, 0.48, -0.44), q(0.06, 0.8, -0.72)], [q(0.31, 0.72, -0.59), q(0.52, 0.94, -0.42)]]) m.tube([n, [(n[0] + o[0]) / 2, (n[1] + o[1]) / 2 - hl * 0.02, (n[2] + o[2]) / 2], o], u => hl * mix(0.032, 0.01, u), { sides: 6 });
        for (const z of [0.9, 0.74]) m.object().paint('bone', '#f6efdc').at(s * hw * (z > 0.8 ? 0.36 : 0.46), -hh * 0.28, hl * z, () => void m.cyl(hw * 0.075, 0.0002, hh * (z > 0.8 ? 0.5 : 0.28), 6), [180, 0, 0]);
      }
      // Mane and beard.
      const mane = m.ids.take();
      for (let i = 0; i < 26; i++) {
        const g = (r.range(-18, 198)) * DEG, layer = i % 2, len = hl * r.range(0.75, 1.35), o: P3 = [cos(g) * hw * 0.82, sin(g) * hh * 0.8 + hh * 0.02, -hl * (0.02 + layer * 0.14)], k = r.range(0.5, 0.95);
        m.setId(mane + layer).paint('hair', shade(c, r.range(-0.07, 0.08)));
        t.blade([o, [o[0] * 1.7, o[1] * 1.55 + hl * 0.06, o[2] - len * 0.4], [o[0] * 1.7 * k, o[1] * 1.5 * k + hl * 0.02, o[2] - len * 0.8], [o[0] * 1.9 * k, o[1] * 1.6 * k + hl * 0.1, o[2] - len * 1.1]], () => [cos(g), sin(g), 0.2], u => hl * 0.085 * (u < 0.25 ? 0.6 + u * 1.6 : 1.33 * (1 - u) ** 0.8), () => hl * 0.02, u => m.bindMany([[HEAD, max(0, 1 - u * 1.4)], [0, min(0.6, u)], [1, max(0, u - 0.4)]]));
      }
      for (let i = 0; i < 7; i++) { const x = (i - 3) / 3; m.object().paint('hair', shade(c, i % 2 ? 0.06 : 0)).bind(JAW); t.blade([[x * hw * 0.36, -hh * 0.62, hl * 0.66], [x * hw * 0.5, -hh * 1.0, hl * 0.62], [x * hw * 0.42, -hh * (1.7 - Math.abs(x) * 0.5), hl * 0.42]], () => [0, 0, 1], u => hw * 0.12 * (1 - u * 0.95), () => hw * 0.04); }
      m.setId(skin).bind(JAW); hull(m, [[-hl * 0.02, -hh * 0.36, 0, 0], [hl * 0.12, -hh * 0.42, hw * 0.72, hh * 0.24], [hl * 0.5, -hh * 0.46, hw * 0.56, hh * 0.2], [hl * 0.84, -hh * 0.46, hw * 0.46, hh * 0.18], [hl * 0.96, -hh * 0.42, 0, 0]], 14, 16, q => void m.paint({ mat: 'scales', color: sin(q) > 0.4 ? '#8a3a3e' : b }));
      m.object().paint('plain', '#8a2f38').bind(HEAD).at(0, -hh * 0.22, hl * 0.5, () => void m.ball(hw * 0.42, hh * 0.12, hl * 0.4, { seg: 10 }));
      m.object().paint('plain', '#cf6a72').bind(JAW).at(0, -hh * 0.27, hl * 0.52, () => void m.ball(hw * 0.3, hh * 0.08, hl * 0.32, { seg: 8 }));
      for (const s of [1, -1]) m.object().paint('bone', '#f6efdc').at(s * hw * 0.38, -hh * 0.34, hl * 0.82, () => void m.cyl(hw * 0.07, 0.0002, hh * 0.36, 6));
      // Whiskers.
      for (const s of [1, -1]) { const w = s > 0 ? WHISK_L : WHISK_R; m.object().paint('hair', shade(c, 0.12)).tube(Array.from({ length: 13 }, (_, i): P3 => [s * nose[0], nose[1], nose[2] - (i / 12) * wl * 3]), u => hl * mix(0.03, 0.006, u), { sides: 5, smooth: false, before: u => { const q = clamp(u * 3, 0, 2.999), i = Math.floor(q), f = max(0, q - i - 0.5); m.bindMany([[w + i, 1 - f], [w + min(2, i + 1), f]]); } }); }
      // Crest along the back, tuft at the tail.
      const crest = m.ids.take();
      for (let i = 0; i < 74; i++) { const s = 0.03 + (i / 73) * 0.93, w = girth(s), len = mix(0.03, 0.016, s) * (i % 2 ? 0.8 : 1); m.setId(crest + (i % 2)).paint('hair', shade(c, i % 2 ? 0.07 : -0.02)); along(m, s); t.blade([[0, w * 0.86, -s], [0, w + len * 0.55, -s - len * 0.45], [0, w + len * 0.75, -s - len * 1.25]], () => [1, 0, 0], u => len * 0.36 * (1 - u * 0.92), () => len * 0.09); }
      for (let i = 0; i < 13; i++) { const g = (i / 13) * PI * 2, len = 0.07 * r.range(0.7, 1.15); m.object().paint('hair', shade(c, r.range(-0.06, 0.1))).bind(N - 1); t.blade([[0, 0, -0.985], [cos(g) * 0.012, sin(g) * 0.012, -1 - len * 0.35], [cos(g) * 0.009, sin(g) * 0.009 + 0.006, -1 - len]], () => [cos(g), sin(g), 0], u => 0.0085 * sin((0.15 + u * 0.83) * PI) ** 0.8 + 0.0003, () => 0.002); }
      for (const l of legs) {
        const x = l.s * girth(l.at) * 0.75, y = -girth(l.at) * 0.45, z = -l.at, w = limb * 0.34;
        m.setId(skin).paint({ mat: 'scales', color: a }).bind(l.i).at(x, y, z, () => void m.ball(w * 1.15, w * 1.25, w * 1.3, { seg: 10 })).tube([[x, y, z], [x, y - limb, z]], u => w * mix(1.02, 0.62, u), { sides: 9, seg: 4 });
        m.bind(l.i + 1).at(x, y - limb, z, () => void m.ball(w * 0.66)).tube([[x, y - limb, z], [x, y - limb * 2, z]], u => w * mix(0.62, 0.42, u), { sides: 9, seg: 4 });
        m.object().paint('hair', shade(c, 0.05)); for (const k of [-1, 0, 1]) t.blade([[x, y - limb * (1.02 + k * 0.1), z - w * 0.4], [x + k * w * 0.5, y - limb * 0.86, z - w * 1.6], [x + k * w * 0.7, y - limb * 0.55, z - w * 2.8]], () => [l.s, 0, 0.3], u => w * 0.36 * (1 - u * 0.94), () => w * 0.12);
        m.bind(l.i + 2).at(x, y - limb * 2, z, () => { m.setId(skin).paint({ mat: 'scales', color: a }).ball(w * 0.62, w * 0.42, w * 0.7, { seg: 9 }); for (const g of [-42, -12, 18, 180]) m.at(0, 0, 0, () => { m.setId(skin).paint({ mat: 'scales', color: a }).tube([[0, 0, w * 0.3], [0, w * 0.12, w * 1.0], [0, -w * 0.18, w * 1.55]], u => w * mix(0.26, 0.2, u), { sides: 6 }); m.object().paint('bone', '#efe4c8').tube([[0, -w * 0.14, w * 1.5], [0, -w * 0.3, w * 1.95], [0, -w * 0.72, w * 2.12]], u => w * 0.17 * (1 - u) + 0.0002, { sides: 5 }); }, [0, g, 0]); });
      }
      if (d.held === 'orb' || d.traits.includes('aura')) { const l = legs[1]; m.object().bind(l.i + 2).paint({ mat: 'plain', color: blend(d.eyes, '#ffffff', 0.4), glow: 1.6 }).at(-girth(l.at) * 0.75, -girth(l.at) * 0.45 - limb * 2.35, -l.at + 0.006, () => void m.ball(0.015, 0.015, 0.015, { seg: 14 })); }
      eyes(m, eye, er, aside, d.eyes, shade(a, -0.1), { slit: true, head: HEAD, lids: [LID_L, LID_R], glow: d.traits.includes('glowing-eyes') ? 2.4 : 0.5 });
    } else {
      hull(m, [[-hl * 0.2, 0, 0, 0], [-hl * 0.12, 0, hw * 0.62, hh * 0.86], [hl * 0.24, hh * 0.06, hw, hh], [hl * 0.62, 0, hw * 0.72, hh * 0.78], [hl * 0.92, -hh * 0.08, hw * 0.44, hh * 0.5], [hl * 1.02, -hh * 0.1, 0, 0]], 16, 22, (q, z) => void m.paint({ mat: 'scales', color: sin(q) < -0.25 ? b : bands && z < hl * 0.35 && sin(q) > 0.75 ? c : a, gloss: 0.3 }));
      m.setId(skin).bind(JAW); hull(m, [[0, -hh * 0.5, 0, 0], [hl * 0.1, -hh * 0.56, hw * 0.74, hh * 0.3], [hl * 0.6, -hh * 0.56, hw * 0.56, hh * 0.26], [hl * 0.9, -hh * 0.5, 0, 0]], 12, 12, () => void m.paint({ mat: 'scales', color: b }));
      m.object().paint('plain', '#a8434a').bind(HEAD).at(0, -hh * 0.42, hl * 0.48, () => void m.ball(hw * 0.5, hh * 0.16, hl * 0.4, { seg: 9 }));
      for (const s of [1, -1]) m.object().paint('bone', '#f6efdc').at(s * hw * 0.26, -hh * 0.38, hl * 0.84, () => void m.cyl(hw * 0.06, 0.0002, hh * 0.62, 6), [172, 0, 0]);
      m.object().paint('plain', '#c02f3a').bind(TONGUE).tube([[0, -hh * 0.36, hl * 0.7], [0, -hh * 0.36, hl * 1.35]], hw * 0.05, { sides: 4 }); for (const s of [1, -1]) m.tube([[0, -hh * 0.36, hl * 1.33], [s * hw * 0.22, -hh * 0.3, hl * 1.62]], u => hw * 0.045 * (1 - u * 0.7), { sides: 4 });
      eyes(m, eye, er, aside, d.eyes, shade(a, -0.1), { slit: true, head: HEAD, lids: [LID_L, LID_R], glow: d.traits.includes('glowing-eyes') ? 2.4 : 0.35 });
      m.at(0, hh * 0.98, hl * 0.2, () => hat(m, d, hw * 0.58, HEAD));
    }
  }, 0, S);

  const local = (from: number, to: number): Vector3 => new Vector3(bind[to][0] - bind[from][0], bind[to][1] - bind[from][1], bind[to][2] - bind[from][2]);
  const off = { jaw: local(HEAD, JAW), lidL: local(HEAD, LID_L), lidR: local(HEAD, LID_R), tongue: local(HEAD, TONGUE), whiskL: local(HEAD, WHISK_L), whiskR: local(HEAD, WHISK_R), link: local(WHISK_L, WHISK_L + 1) };
  const legOff = legs.map(l => { const o = local(Math.round(l.at / SEG), l.i); return o; }), limbDown = new Vector3(0, -limb * S, 0);
  return {
    bind, build, height: (dragon ? 0.32 : 0.29) * S, girth: (dragon ? 0.17 : 0.2) * S, side: dragon ? 36 : 44, pace: { walk: S * 0.16, run: S * 0.34 }, size: SIZE, speed: pose => (pose === 'attack' || pose === 'recoil' ? 0.35 : dragon ? 1.3 : 0.9),
    write(o, pose, m) {
      const w = dragon ? long(pose, m) : snake(pose, m);
      lay(w.path, o);
      [w.nose ?? 0, w.yaw ?? 0, w.tilt ?? 0, w.jaw ?? 0, w.paws ?? 0, w.tongue ?? 0].forEach((v, i) => { o[N * 3 + i] = v; });
    },
    solve(p, bones, m) {
      const e = N * 3, H = m.humour, yaw = clamp(m.look[1], -100, 100) + p[e + 1], nod = p[e] + H.head * 0.7 + m.look[0] * 0.8, at = (i: number): Vector3 => bones[i].position, q = (i: number): Quaternion => bones[i].quaternion;
      // The front of the body turns with the head.
      for (let i = 0; i < N; i++) { v0.set(p[i * 3] - p[0], p[i * 3 + 1] - p[1], p[i * 3 + 2] - p[2]); const k = 1 - smoothstep(0, 0.22, i * SEG); if (k > 0) v0.applyQuaternion(turn.setFromAxisAngle(Y, yaw * 0.7 * k * DEG)); at(i).set(v0.x + p[0], v0.y + p[1], v0.z + p[2]).multiplyScalar(S); }
      up.set(0, 1, 0);
      for (let i = 0; i < N; i++) {
        dir.subVectors(at(max(0, i - 1)), at(min(N - 1, i + 1))).normalize();
        v1.copy(Y).addScaledVector(dir, -dir.y);
        up.addScaledVector(dir, -up.dot(dir)).normalize().addScaledVector(v1, 0.35 * (1 - dir.y * dir.y)).normalize();
        side.crossVectors(up, dir).normalize(); v2.crossVectors(dir, side);
        q(i).setFromRotationMatrix(m4.makeBasis(side, v2, dir));
      }
      at(HEAD).copy(at(0)); twist(q(HEAD).identity(), nod, yaw, p[e + 2]); q(HEAD).slerp(q(0), 0.12);
      const put = (bone: number, parent: number, o: Vector3): Vector3 => at(bone).copy(o).applyQuaternion(q(parent)).add(at(parent));
      put(JAW, HEAD, off.jaw); twist(q(JAW).copy(q(HEAD)), clamp(p[e + 3] + H.jaw + m.talk * 0.7, 0, 1.1) * (dragon ? 27 : 34));
      put(LID_L, HEAD, off.lidL); openLid(q(LID_L), q(HEAD), aside, H.lids);
      put(LID_R, HEAD, off.lidR); openLid(q(LID_R), q(HEAD), -aside, H.lids);
      put(TONGUE, HEAD, off.tongue); q(TONGUE).copy(q(HEAD)); const flick = (m.time * 0.45 + m.luck) % 1 < 0.22 ? p[e + 5] : 0; bones[TONGUE].scale.set(1, 1, max(0.02, flick)); if (flick) twist(q(TONGUE), sin(m.time * 34) * 12);
      for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const w = (s > 0 ? WHISK_L : WHISK_R) + i; if (!i) { put(w, HEAD, s > 0 ? off.whiskL : off.whiskR); twist(q(w).copy(q(HEAD)), -16 + sin(m.time * 1.3 + s) * 9, s * -(28 + sin(m.time * 1.1) * 8)); } else { put(w, w - 1, off.link); twist(q(w).copy(q(w - 1)), sin(m.time * 1.7 - i * 0.9 + s) * 20 + (i === 1 ? 16 : -14), s * (12 + sin(m.time * 1.2 - i) * 12)); } }
      legs.forEach((l, n) => {
        const k = clamp(l.at / SEG, 0, N - 1), i = Math.round(k), paw = p[e + 4], swing = sin(m.time * mix(1.2, 3.4, paw) + n * 1.9), front = n < 2 ? 1 : 0;
        put(l.i, i, legOff[n]); twist(q(l.i).copy(q(i)), mix(38, 12, paw * front) + swing * mix(5, 20, paw), 0, l.s * mix(20, 34, paw));
        put(l.i + 1, l.i, limbDown); twist(q(l.i + 1).copy(q(l.i)), -mix(64, 78, paw) - swing * 10 * paw);
        put(l.i + 2, l.i + 1, limbDown); twist(q(l.i + 2).copy(q(l.i + 1)), mix(30, 8, paw) + swing * 8);
      });
    },
    anchors: { top: [HEAD, 0, (dragon ? hl * 1.5 : hh * 2 + hatRise(d, hw * 0.58)) * S, 0], head: [HEAD, 0, hh * 0.2 * S, hl * 0.4 * S], eyes: [HEAD, 0, eye[1] * S, hl * 0.6 * S], nose: [HEAD, 0, 0, hl * S], chest: [3, 0, 0, 0], hand: dragon ? [LEGS + 5, 0, 0, 0] : [HEAD, 0, -hh * S, hl * S], offhand: dragon ? [LEGS + 2, 0, 0, 0] : [HEAD, 0, -hh * S, hl * S], feet: [0, 0, 0, 0] },
  };
}
