/** Birds: a small one that can be a sparrow, a raven or an eagle, a crane and an owl. Measured in their own standing height. */
import { Quaternion, Vector3 } from 'three';
import { hash, type CharacterDesign, type PoseId } from '@nv/core';
import type { Mesher, P2, P3 } from '../gfx/mesher.ts';
import { clamp, mix, smoothstep } from '../gfx/noise.ts';
import { coat, twist, type Anatomy, type Moment } from './creature.ts';
import { featherWing } from './gear.ts';
import { eyes, hull, openLid } from './quadruped.ts';
import { aim, bend } from './rig.ts';
import { hat, hatRise, lenses } from './tack.ts';
import { DEG, Tailor, blend, lightness, shade } from './tailor.ts';

interface Spec {
  /** Metres. */
  size: number;
  body: P3;
  hip: number;
  /** Degrees the breast rises. */
  pitch: number;
  neck: [length: number, pitch: number, base: number, top: number];
  head: P3;
  beak: [length: number, radius: number, hook: number];
  leg: [upper: number, lower: number, radius: number];
  tail: P2;
  wing: number;
  eye: [radius: number, aside: number];
  hops?: boolean;
  nature: [string, string, string];
}

const SPECS: Record<'bird' | 'crane' | 'owl', Spec> = {
  bird: { size: 0.3, body: [0.19, 0.2, 0.33], hip: 0.52, pitch: 30, neck: [0.17, 62, 0.15, 0.13], head: [0.135, 0.135, 0.16], beak: [0.17, 0.048, 0.25], leg: [0.18, 0.22, 0.018], tail: [0.42, 0.1], wing: 0.34, eye: [0.036, 66], hops: true, nature: ['#3c6ea6', '#f1d9b2', '#e2963c'] },
  crane: { size: 1.4, body: [0.085, 0.1, 0.19], hip: 0.55, pitch: 14, neck: [0.36, 72, 0.045, 0.024], head: [0.03, 0.032, 0.055], beak: [0.15, 0.013, 0], leg: [0.26, 0.31, 0.011], tail: [0.13, 0.05], wing: 0.27, eye: [0.0085, 72], nature: ['#f2f0ea', '#25252b', '#c43a34'] },
  owl: { size: 0.46, body: [0.25, 0.27, 0.33], hip: 0.42, pitch: 66, neck: [0.1, 82, 0.21, 0.2], head: [0.24, 0.2, 0.2], beak: [0.085, 0.036, 0.9], leg: [0.12, 0.14, 0.04], tail: [0.26, 0.13], wing: 0.4, eye: [0.078, 12], hops: true, nature: ['#8a6848', '#efe2cb', '#d99a3a'] },
};

const BODY = 0, NECK1 = 1, NECK2 = 2, HEAD = 3, JAW = 4, LID_L = 5, LID_R = 6, TAIL = 7, FOLD_L = 8, FOLD_R = 9, WING_L = 10, WING_R = 11, LEG_L = 12, LEG_R = 15;
const { sin, cos, PI, max } = Math;

interface Stance { y?: number; z?: number; pitch?: number; roll?: number; neck?: number; yaw?: number; nose?: number; tail?: number; open?: number; flap?: number; l?: P3; r?: P3; tuck?: number; beak?: number }

/** Birds look around in jerks. */
const glance = (t: number, seed: number): number => { const k = Math.floor(t * 0.7 + seed), f = smoothstep(0, 0.12, (t * 0.7 + seed) % 1), at = (n: number): number => ((hash(`glance ${n}`) % 100) / 50 - 1) * 28; return mix(at(k - 1), at(k), f); };

function stance(pose: PoseId, c: Moment, s: Spec): Stance {
  const t = c.time, look = glance(t, c.luck * 9), down = -(s.hip - s.body[1] * mix(1, 1.25, s.pitch / 90));
  const step = (o: number, reach: number, high: number, rate: number): P3 => { const p = (t * rate + o) % 1; return p < 0.6 ? [0, 0, reach * (1 - (2 * p) / 0.6)] : [0, sin(((p - 0.6) / 0.4) * PI) * high, reach * (-1 + (2 * (p - 0.6)) / 0.4)]; };
  switch (pose) {
    case 'walk': case 'run': {
      const f = t * (pose === 'run' ? 2.4 : 1.6), hop = max(0, sin(f * 2 * PI)), fast = pose === 'run' ? 1 : 0;
      if (s.hops) return { y: hop * 0.16, pitch: -10 - hop * 6, l: [0, hop * 0.12, 0.02], r: [0, hop * 0.12, -0.02], neck: hop * 8, open: fast * 0.4, tail: hop * 14 };
      return { l: step(0, 0.13, 0.12, 0.8 + fast * 0.8), r: step(0.5, 0.13, 0.12, 0.8 + fast * 0.8), neck: 6 + sin(t * (0.8 + fast * 0.8) * 4 * PI) * 7, open: fast * 0.5, y: sin(t * (0.8 + fast * 0.8) * 4 * PI) * 0.008 };
    }
    case 'fly': return { y: 0.75 + sin(t * 7 - 1.2) * 0.05 * (s.size > 1 ? 1.4 : 1), pitch: -(s.pitch - 8), neck: s.size > 1 ? 58 : 16, nose: s.size > 1 ? 10 : 6, open: 1, flap: 1, tuck: 1, tail: -6 };
    case 'attack': { const k = c.since % 1.9, hit = smoothstep(0.25, 0.42, k) * (1 - smoothstep(0.7, 1.3, k)); return { y: 0.1 + hit * 0.22, z: hit * 0.4, pitch: 14 - hit * 40, neck: -8 + hit * 34, open: 1, flap: 0.5, beak: hit, l: [0.02, 0.1 + hit * 0.2, 0.08 + hit * 0.22], r: [0.02, 0.1 + hit * 0.2, hit * 0.2] }; }
    case 'raise': case 'cheer': case 'cast': return { pitch: 16, neck: -14, nose: -12 + sin(t * 9) * 3, open: 1, flap: pose === 'cast' ? 0.12 : 0.35, beak: 0.6 + sin(t * 9) * 0.25, tail: -10, y: pose === 'cheer' ? max(0, sin(t * 6)) * 0.1 : 0 };
    case 'dance': { const w = sin(t * 4.4); return { y: Math.abs(w) * 0.1, roll: w * 7, pitch: 8, neck: -10 + cos(t * 8.8) * 14, open: 0.85, flap: 0.3, l: [0.01, max(0, w) * 0.2, 0.04], r: [0.01, max(0, -w) * 0.2, 0.04], beak: 0.2 }; }
    case 'recoil': return { pitch: 26, z: -0.12, y: 0.03, neck: -18, nose: 10, open: 0.8, flap: 0.12, beak: 0.5, l: [0.02, 0, 0.12], r: [0.02, 0, 0.02] };
    case 'guard': return { pitch: -10, y: -0.06, neck: -10, open: 0.45, l: [0.03, 0, 0.06], r: [0.03, 0, -0.05], beak: 0.15 };
    case 'crouch': return { y: -0.12, pitch: -14, neck: 14, l: [0.02, 0, 0.03], r: [0.02, 0, -0.03] };
    case 'sit': case 'sit-floor': case 'relaxed': case 'meditate': case 'kneel': return { y: down, neck: 8, yaw: look * 0.6, tuck: 1, pitch: -s.pitch * 0.35 };
    case 'lie': return { y: down, pitch: -s.pitch * 0.45, neck: 26, yaw: 118, nose: 24, tuck: 1 };
    case 'bow': case 'pray': return { pitch: -34, neck: 26, nose: 14, l: [0.01, 0, 0.03], r: [0.01, 0, -0.03], open: 0.22 };
    case 'read': case 'weep': return { pitch: -26, neck: 46 + max(0, sin(t * 2.6)) * 22, nose: 22, l: [0, 0, 0.05], r: [0, 0, -0.05] };
    case 'wounded': return { y: -0.14, roll: 13, pitch: -10, neck: 26, nose: 16, open: 0.35, l: [0.03, 0, 0.05], r: [0.04, 0, -0.05] };
    case 'point': case 'aim': case 'reach': return { pitch: -10, neck: 16, nose: -6, l: [0, 0, 0.05], r: [0, 0, -0.04] };
    case 'proud': return { pitch: 12, neck: -10, nose: 6, yaw: look * 0.4 };
    default: return { yaw: look, nose: sin(t * 0.8) * 2, tail: max(0, sin(t * 1.3 + c.luck * 6) - 0.93) * 160, neck: sin(t * 0.9) * 1.5 };
  }
}

const v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3();

export function fowl(d: CharacterDesign): Anatomy {
  const kind = d.species as keyof typeof SPECS, s = SPECS[kind], young = d.age === 'child' ? 1 : 0, S = s.size * clamp(d.height, 0.4, 3) * (young ? 0.62 : 1), fat = { slim: 0.9, average: 1, athletic: 1, broad: 1.12, stout: 1.3 }[d.build];
  const [bw, bh, bl] = [s.body[0] * fat, s.body[1] * mix(1, fat, 0.5), s.body[2]], [hw, hh, hl] = s.head.map(x => x * (young ? 1.25 : 1)) as P3, [beakL, beakR, hook] = s.beak, [upper, lower, legR] = s.leg, [neckL, neckP, neckA, neckB] = s.neck;
  const [a, b, c] = coat(d, s.nature), sp = sin(s.pitch * DEG), cp = cos(s.pitch * DEG), on = (x: number, y: number, z: number): P3 => [x, s.hip + y * cp + z * sp, z * cp - y * sp];
  const base = on(0, bh * 0.3, bl * 0.55), up = (k: number): P3 => [0, base[1] + sin(neckP * DEG) * neckL * k, base[2] + cos(neckP * DEG) * neckL * k], skull = up(1), [er, aside] = s.eye, eye: P3 = kind === 'owl' ? [hw * 0.42, hh * 0.08, hl * 0.72] : [hw * 0.86 - er * 0.5 * sin(aside * DEG), hh * 0.12, hl * 0.42 - er * 0.4 * cos(aside * DEG)], tail = on(0, bh * 0.2, -bl * 0.86), wing = on(bw * 0.72, bh * 0.42, bl * 0.34), hipX = bw * 0.46, hipZ = -0.02, wingN: P3 = [wing[0], wing[1], wing[2]], jaw: P3 = [0, -hh * 0.18, hl * 0.7];
  const plus = (p: P3, q: P3): P3 => [p[0] + q[0], p[1] + q[1], p[2] + q[2]], flip = (p: P3): P3 => [-p[0], p[1], p[2]], drop = s.hip - bh * 0.35;
  const rest: P3[] = [[0, s.hip, 0], base, up(0.5), skull, plus(skull, jaw), plus(skull, eye), plus(skull, flip(eye)), tail, wingN, flip(wingN), wingN, flip(wingN)];
  for (const x of [hipX, -hipX]) rest.push([x, drop, hipZ], [x, drop - upper, hipZ], [x, drop - upper - lower, hipZ]);
  const bind = rest.map((p): P3 => [p[0] * S, p[1] * S, p[2] * S]);
  const crane = kind === 'crane', owl = kind === 'owl', beakColor = lightness(c) > 0.2 ? c : '#d9a441', horn = crane ? '#8f8a76' : beakColor, skin = crane ? '#3a3a3e' : shade(horn, -0.12);

  const build = (m: Mesher): void => void m.at(0, 0, 0, () => {
    const t = new Tailor(m, null as never), body = m.ids.take();
    const plume = (k: number): void => void m.paint('fur', blend(a, b, crane ? 0 : clamp(k, 0, 1)));
    m.setId(body);
    m.at(0, s.hip, 0, () => hull(m, [[-bl * 1.05, bh * 0.16, 0, 0], [-bl * 0.86, bh * 0.12, bw * 0.4, bh * 0.36], [-bl * 0.4, 0, bw * 0.84, bh * 0.82], [bl * 0.2, 0, bw, bh], [bl * 0.72, bh * 0.1, bw * 0.78, bh * 0.76], [bl * 1.02, bh * 0.22, 0, 0]], 20, 20, (q, z) => {
      const k = smoothstep(bl * 0.45, bl * 0.95, z) * 0.5; m.bindMany([[BODY, 1 - k], [NECK1, k]]); plume(smoothstep(0.25, -0.35, sin(q)) + smoothstep(bl * 0.7, bl, z) * 0.4 * (owl ? 1 : 0));
    }), [-s.pitch, 0, 0]);
    m.tube(Array.from({ length: 9 }, (_, i) => up(mix(-0.35, 1.02, i / 8))), u => mix(neckA, neckB, smoothstep(0.05, 0.8, u)), { sides: 14, seg: 14, caps: false, before: u => { m.bindMany([[BODY, 1 - smoothstep(0, 0.3, u)], [NECK1, smoothstep(0, 0.3, u) * (1 - smoothstep(0.45, 0.8, u))], [NECK2, smoothstep(0.45, 0.8, u) * (1 - smoothstep(0.85, 1.05, u))], [HEAD, smoothstep(0.85, 1.05, u)]]); if (crane) m.paint('fur', u > 0.28 && u < 0.86 ? b : a); else plume(0); } });

    const face = crane || owl ? m.ids.take() : body;
    m.at(...skull, () => {
      m.setId(face).bind(HEAD);
      hull(m, [[-hl * 0.95, 0, 0, 0], [-hl * 0.7, 0, hw * 0.68, hh * 0.7], [0, 0, hw, hh], [hl * 0.62, -hh * 0.06, hw * 0.78, hh * 0.74], [hl * 0.94, -hh * 0.12, hw * 0.34, hh * 0.34], [hl, -hh * 0.12, 0, 0]], 18, 18, (q, z) => {
        const h = sin(q);
        if (crane) m.paint('fur', h > 0.45 ? c : a);
        else if (owl) plume(z > hl * 0.3 ? 1 : 0);
        else plume(smoothstep(0, -0.5, h) + 0.0);
      });
      if (owl) {
        for (const x of [1, -1]) { m.setId(face).paint('fur', shade(b, 0.1)).at(x * hw * 0.42, hh * 0.08, hl * 0.74, () => void m.cyl(hw * 0.52, hw * 0.4, hl * 0.2, 22), [90, 0, 0]); m.object().paint('fur', shade(a, -0.12)); t.blade([[x * hw * 0.55, hh * 0.72, hl * 0.3], [x * hw * 0.78, hh * 1.05, hl * 0.26], [x * hw * 1.0, hh * 1.5, hl * 0.1]], () => [0, 0, 1], u => hw * 0.2 * (1 - u * 0.95), () => hw * 0.06); m.object().paint('fur', shade(a, -0.2)); t.blade([[x * hw * 0.02, hh * 0.12, hl * 1.05], [x * hw * 0.4, hh * 0.52, hl * 1.02], [x * hw * 0.98, hh * 0.86, hl * 0.62]], () => [0, 0.4, 1], u => hh * 0.11 * (1 - u * 0.7), () => hh * 0.05); }
      }
      // Beak: the upper half belongs to the skull, the lower one turns.
      m.object().bind(HEAD).paint({ mat: 'plain', color: horn, gloss: 0.4 });
      const root = hl * (owl ? 0.94 : 0.8), by = -hh * 0.12;
      hull(m, [[root, by, beakR * 1.25, beakR * 1.05], [root + beakL * 0.4, by + beakR * 0.05, beakR * 0.8, beakR * 0.78], [root + beakL * 0.8, by - beakR * (0.12 + hook * 0.5), beakR * 0.36, beakR * 0.42], [root + beakL * (1 - hook * 0.12), by - beakR * (0.3 + hook * 1.5), 0.001, 0.001]], 10, 12);
      m.bind(JAW).paint({ mat: 'plain', color: shade(horn, -0.08), gloss: 0.4 });
      hull(m, [[root - beakL * 0.02, by - beakR * 0.55, beakR * 0.95, beakR * 0.5], [root + beakL * 0.4, by - beakR * 0.5, beakR * 0.6, beakR * 0.36], [root + beakL * (0.82 - hook * 0.25), by - beakR * 0.46, 0.001, 0.001]], 10, 8);
      eyes(m, eye, er * (young ? 1.2 : 1), aside, d.eyes, crane ? shade(c, -0.1) : shade(a, -0.1), { head: HEAD, lids: [LID_L, LID_R], glow: d.traits.includes('glowing-eyes') ? 2.2 : undefined });
      lenses(m, d, eye, er, aside, HEAD);
      m.at(0, hh * 0.94, -hl * 0.05, () => hat(m, d, hw * (owl ? 0.62 : 0.78), HEAD));
    });

    // Tail.
    m.object().bind(TAIL); const [tl, tw] = s.tail;
    if (crane) for (let i = 0; i < 9; i++) { const x = (i - 4) / 4; m.object().paint('fur', shade(b, i % 2 ? 0.05 : 0)); t.blade([[x * bw * 0.5, tail[1] + 0.02, tail[2] + 0.03], [x * bw * 0.9, tail[1] + 0.012, tail[2] - tl * 0.5], [x * bw * 1.1, tail[1] - 0.05, tail[2] - tl * (1.1 - Math.abs(x) * 0.25)]], () => [x * 0.5, 1, 0], u => tw * 0.36 * (1 - u * u * 0.9), () => 0.004); }
    else for (let i = 0; i < 7; i++) { const x = (i - 3) / 3, from = on(x * bw * 0.22, bh * 0.16, -bl * 0.7), dz = -tl * (1 - Math.abs(x) * 0.12), to = on(x * tw * 1.9, bh * 0.16 - 0.02, -bl * 0.7 + dz); m.object().paint('fur', shade(a, -0.1 - (i % 2) * 0.05)); t.blade([from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + 0.006, (from[2] + to[2]) / 2], to], () => [x * 0.3, cp, -sp], u => tw * 0.42 * (u > 0.8 ? 1 - (u - 0.8) * 3.2 : 0.8 + u * 0.2), () => 0.006); }

    for (const x of [1, -1]) {
      // Folded wing: a drop of feathers over the flank.
      const fold = x > 0 ? FOLD_L : FOLD_R, tone = crane ? a : shade(a, -0.1);
      m.object().bind(fold).paint('fur', tone).at(0, s.hip, 0, () => {
        m.at(x * bw * 0.86, bh * 0.18, bl * 0.04, () => void m.ball(bw * 0.24, bh * 0.66, bl * 0.6, { seg: 16 }), [4, x * 7, x * -10]);
        for (let i = 0; i < 6; i++) { m.object().paint('fur', crane ? (i > 2 ? b : a) : shade(a, -0.16 - (i % 2) * 0.06)); const y0 = bh * (0.42 - i * 0.15); t.blade([[x * bw * (1.04 - i * 0.02), y0, bl * 0.12], [x * bw * 0.98, y0 - bh * 0.04, -bl * 0.42], [x * bw * (0.5 - i * 0.02), y0 * 0.62 + bh * 0.02, -bl * (1.2 - i * 0.06)]], () => [x, 0.25, 0], u => bh * 0.15 * (1 - u ** 3 * 0.92), () => bw * 0.05); }
      }, [-s.pitch, 0, 0]);
      // Open wing: the same one that angels wear, lying flat.
      const bone = x > 0 ? WING_L : WING_R;
      m.at(x * wing[0], wing[1], wing[2], () => featherWing(t, x, [0, 0, 0], s.wing, crane ? a : a, bone), [84, 0, 0]);
      // Legs.
      const leg = x > 0 ? LEG_L : LEG_R, lx = x * hipX;
      m.setId(body).bind(leg); plume(0.6); m.at(lx, drop - upper * 0.36, hipZ, () => void m.ball(legR * (crane ? 2.6 : 2.7), upper * 0.62, legR * (crane ? 3 : 3), { seg: 10 }));
      m.object().paint({ mat: 'plain', color: skin, gloss: 0.2 }).tube([[lx, drop - upper * 0.7, hipZ], [lx, drop - upper, hipZ]], legR, { sides: 7 });
      m.bind(leg + 1).tube([[lx, drop - upper, hipZ], [lx, drop - upper - lower, hipZ]], legR * 0.94, { sides: 7 }).at(lx, drop - upper, hipZ, () => void m.ball(legR * 1.35));
      m.bind(leg + 2).at(lx, drop - upper - lower, hipZ, () => { const toe = lower * 0.36 + legR * 1.4; for (const g of [-34, 0, 34, 180]) m.at(0, legR * 0.5, 0, () => { m.tube([[0, 0, 0], [0, legR * 0.35, toe * 0.5], [0, -legR * 0.3, g === 180 ? toe * 0.7 : toe]], u => legR * mix(0.95, 0.4, u), { sides: 6 }); }, [0, g, 0]); });
    }
  }, 0, S);

  const local = (from: number, to: number): Vector3 => new Vector3(bind[to][0] - bind[from][0], bind[to][1] - bind[from][1], bind[to][2] - bind[from][2]);
  const off = [null, local(BODY, NECK1), local(NECK1, NECK2), local(NECK2, HEAD), local(HEAD, JAW), local(HEAD, LID_L), local(HEAD, LID_R), local(BODY, TAIL), local(BODY, FOLD_L), local(BODY, FOLD_R), local(BODY, WING_L), local(BODY, WING_R)] as Vector3[], hipOff = [local(BODY, LEG_L), local(BODY, LEG_R)], flat = new Quaternion();

  return {
    bind, build, height: (skull[1] + hh * 1.15 + hatRise(d, hw * 0.7)) * S, girth: max(bw * 1.4, bl * 0.8) * S, side: owl ? 0 : 50,
    pace: { walk: s.hops ? 0.5 * S * 2 : 0.35 * S, run: s.hops ? 1.6 * S * 2 : 0.7 * S },
    size: 18,
    write(o, pose, m) {
      const p = stance(pose, m, s), [l, r] = [p.l ?? [0, 0, 0.01], p.r ?? [0, 0, -0.01]];
      [p.y ?? 0, p.z ?? 0, p.pitch ?? 0, p.roll ?? 0, p.neck ?? 0, p.yaw ?? 0, p.nose ?? 0, p.tail ?? 0, p.open ?? 0, p.flap ?? 0, ...l, ...r, p.tuck ?? 0, p.beak ?? 0].forEach((v, i) => { o[i] = v; });
    },
    solve(p, bones, m) {
      const q = (i: number): Quaternion => bones[i].quaternion, at = (i: number): Vector3 => bones[i].position, H = m.humour;
      const put = (bone: number, parent: number, o: Vector3): Vector3 => at(bone).copy(o).applyQuaternion(q(parent)).add(at(parent));
      at(BODY).set(0, (s.hip + p[0] + sin(m.time * 2.1) * 0.004) * S, p[1] * S);
      twist(q(BODY).identity(), -p[2], 0, p[3]);
      const yaw = clamp(p[5] + m.look[1], -150, 150), nod = p[4] + H.head * 0.6 + p[2] * 0.7;
      put(NECK1, BODY, off[NECK1]); twist(q(NECK1).copy(q(BODY)), nod * 0.5, yaw * 0.25);
      put(NECK2, NECK1, off[NECK2]); twist(q(NECK2).copy(q(NECK1)), nod * 0.5, yaw * 0.25);
      put(HEAD, NECK2, off[HEAD]); twist(q(HEAD).copy(q(NECK2)), p[6] - nod * 0.8 + p[2] * 0.3 + p[4] * 0.45 + H.head * 0.3 + m.look[0] * 0.7, yaw * 0.5);
      put(JAW, HEAD, off[JAW]); twist(q(JAW).copy(q(HEAD)), clamp(p[17] + H.jaw * 0.6 + m.talk * 0.9, 0, 1) * 26);
      put(LID_L, HEAD, off[LID_L]); openLid(q(LID_L), q(HEAD), aside, H.lids);
      put(LID_R, HEAD, off[LID_R]); openLid(q(LID_R), q(HEAD), -aside, H.lids);
      put(TAIL, BODY, off[TAIL]); twist(q(TAIL).copy(q(BODY)), p[7] * -1 - H.tail * 0.25);
      const open = clamp(p[8], 0, 1), spread = smoothstep(0.05, 0.85, open), beat = p[9] ? sin(m.time * (s.size > 1 ? 5 : 8.5)) * p[9] : sin(m.time * 1.6) * 0.06 * open;
      for (const x of [1, -1]) {
        const fold = x > 0 ? FOLD_L : FOLD_R, wingB = x > 0 ? WING_L : WING_R, leg = x > 0 ? LEG_L : LEG_R, k = x > 0 ? 10 : 13;
        put(fold, BODY, off[fold]); q(fold).copy(q(BODY)); bones[fold].scale.setScalar(max(0.001, 1 - spread));
        put(wingB, BODY, off[wingB]); twist(q(wingB).copy(q(BODY)), p[2] * 0.2 + beat * 8, x * mix(64, 6, spread), x * (mix(-30, 14, spread) + beat * 46)); bones[wingB].scale.setScalar(max(0.001, spread));
        const hip = at(leg).copy(hipOff[x > 0 ? 0 : 1]).applyQuaternion(q(BODY)).add(at(BODY)), ankle = v0.set((x * hipX + x * p[k]) * S, p[k + 1] * S, (hipZ + 0.02 + p[k + 2]) * S), tuck = p[16];
        if (tuck > 0) { v3.set(0, -(upper + lower) * (p[0] > 0.2 ? 0.55 : 0.12) * S, (p[0] > 0.2 ? -0.3 : 0.05) * S).applyQuaternion(q(BODY)).add(hip); if (p[0] <= 0.2) v3.y = 0; ankle.lerp(v3, tuck); }
        const pole = v2.set(x * 0.1, 0, -1), knee = bend(hip, ankle, pole, upper * S, lower * S, at(leg + 1)); pole.negate();
        at(leg + 2).copy(ankle);
        aim(q(leg), v1.subVectors(knee, hip), pole); aim(q(leg + 1), v1.subVectors(ankle, knee), pole);
        q(leg + 2).copy(flat).slerp(q(leg + 1), p[0] > 0.2 ? tuck : 0);
      }
    },
    anchors: { top: [HEAD, 0, (hh * (owl ? 1.7 : 1.3) + hatRise(d, hw * 0.7)) * S, 0], head: [HEAD, 0, 0, 0], eyes: [HEAD, 0, eye[1] * S, hl * S], nose: [HEAD, 0, -hh * 0.12 * S, (hl * (owl ? 0.94 : 0.8) + beakL) * S], chest: [BODY, 0, 0, bl * 0.6 * S], hand: [LEG_R + 2, 0, 0, 0], offhand: [LEG_L + 2, 0, 0, 0], feet: [BODY, 0, 0, 0] },
  };
}
