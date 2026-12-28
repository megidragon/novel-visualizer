/** Creatures without a skeleton: a slime that squashes, a light that thinks, a window that speaks and a darkness with claws. */
import { Quaternion, Vector3, type Bone } from 'three';
import { isWindow, rng, type CharacterDesign, type PoseId, type SpeciesId } from '@nv/core';
import type { Mesher, P3 } from '../gfx/mesher.ts';
import { clamp, mix, noise2, smoothstep } from '../gfx/noise.ts';
import { coat, twist, type Anatomy, type Moment } from './creature.ts';
import { hat, hatRise } from './tack.ts';
import { Tailor, blend, lightness, shade } from './tailor.ts';

const { sin, cos, PI, max, abs, sqrt } = Math;

/** Eyes and a mouth made of a few glossy shapes, each hanging from a bone that stretches it. */
const EYE_L = 0, EYE_R = 1, LAUGH_L = 2, LAUGH_R = 3, SMILE = 4, FROWN = 5, OPEN = 6, /* then both brows */ FACE_BONES = 9;
function drawFace(m: Mesher, first: number, on: (x: number, y: number) => P3, size: number, ink: string, white: string, glow: number): P3[] {
  const at: P3[] = [on(0.34, 0.14), on(-0.34, 0.14), on(0.34, 0.14), on(-0.34, 0.14), on(0, -0.17), on(0, -0.17), on(0, -0.19), on(0.34, 0.42), on(-0.34, 0.42)];
  const id = m.ids.take(), arc = (sag: number, w: number): P3[] => Array.from({ length: 9 }, (_, i): P3 => { const q = i / 4 - 1; return [q * w, sag * (1 - q * q) - sag * 0.5, -abs(q) * w * 0.12]; }), stroke = (path: P3[], r: number): void => void m.tube(path, u => r * (0.45 + 0.55 * sin(u * PI)), { sides: 6, smooth: false });
  at.forEach((p, i) => m.at(p[0], p[1], p[2], () => {
    m.setId(id + (i === OPEN ? 1 : 0)).bind(first + i).paint({ mat: 'plain', color: ink, gloss: 0.6, glow });
    if (i === EYE_L || i === EYE_R) { m.ball(size * 0.13, size * 0.19, size * 0.06, { seg: 16 }); m.paint({ mat: 'plain', color: white, glow: 0.9 }).at(-size * 0.035, size * 0.075, size * 0.048, () => void m.ball(size * 0.042, size * 0.05, size * 0.02, { seg: 8 })); m.at(size * 0.04, -size * 0.07, size * 0.05, () => void m.ball(size * 0.02, size * 0.024, size * 0.014, { seg: 6 })); }
    else if (i === LAUGH_L || i === LAUGH_R) stroke(arc(size * 0.1, size * 0.13), size * 0.026);
    else if (i === SMILE) stroke(arc(-size * 0.09, size * 0.15), size * 0.022);
    else if (i === FROWN) stroke(arc(size * 0.08, size * 0.12), size * 0.022);
    else if (i === OPEN) { m.ball(size * 0.12, size * 0.13, size * 0.05, { seg: 14 }); m.paint({ mat: 'plain', color: '#d8606a' }).at(0, -size * 0.055, size * 0.028, () => void m.ball(size * 0.075, size * 0.05, size * 0.03, { seg: 10 })); }
    else stroke(arc(size * 0.02, size * 0.12), size * 0.024);
  }));
  return at;
}

const q0 = new Quaternion(), v0 = new Vector3();
/** Places the face over a body bone: `sx, sy` stretch it as the body does. */
function moveFace(bones: Bone[], first: number, body: number, at: P3[], S: number, sx: number, sy: number, c: Moment, extra: { jaw: number; shut: number }): void {
  const B = bones[body], H = c.humour, joy = clamp(H.ears * 1.4 - 0.15 + H.tail * 0.012, -1, 1), laugh = H.lids > 0.55 && H.ears > 0.4 && H.lids < 0.9 ? 1 : 0, open = clamp(extra.jaw + H.jaw * 0.9 + c.talk * 1.1, 0, 1.2), blink = clamp(1.1 - max(H.lids, extra.shut), 0.08, 1.25), cross = clamp(-H.ears, 0, 1) * (H.tail > 0 ? 1 : -0.7);
  q0.copy(B.quaternion);
  twist(q0, c.look[0] * 0.35, c.look[1] * 0.5);
  for (let i = 0; i < FACE_BONES; i++) {
    const b = bones[first + i], p = at[i], s = p[0] > 0 ? 1 : p[0] < 0 ? -1 : 0;
    b.position.copy(v0.set(p[0] * sx, p[1] * sy, p[2] * sx).multiplyScalar(S).applyQuaternion(q0)).add(B.position);
    b.quaternion.copy(q0); twist(b.quaternion, 0, s * 22);
    const show = (x: number, y = x): void => void b.scale.set(max(0.001, x), max(0.001, y), max(0.001, Math.min(1, max(x, y))));
    if (i <= EYE_R) laugh ? show(0) : show(1, blink * mix(1, 0.86, max(0, cross)));
    else if (i <= LAUGH_R) show(laugh);
    else if (i === SMILE) show(open < 0.12 && joy >= 0 ? 0.6 + joy * 0.5 : 0, 0.35 + joy * 0.8);
    else if (i === FROWN) show(open < 0.12 && joy < 0 ? 1 : 0, 0.4 - joy * 0.8);
    else if (i === OPEN) show(open >= 0.12 ? (0.6 + open * 0.5) * (1 + max(0, joy) * 0.7) : 0, 0.3 + open * 0.95);
    else { show(abs(cross) > 0.12 ? 1 : 0); twist(b.quaternion, 0, 0, s * cross * 24); }
  }
}

/* ---- slime ---- */

interface Jelly { x?: number; y?: number; lift?: number; lean?: number; roll?: number; jaw?: number; shut?: number }
function jelly(pose: PoseId, c: Moment): Jelly {
  const t = c.time, wob = sin(t * 2.4) * 0.025;
  const hop = (rate: number, high: number): Jelly => { const p = (t * rate) % 1, air = p > 0.35 ? sin(((p - 0.35) / 0.65) * PI) : 0, squat = p < 0.35 ? sin((p / 0.35) * PI) : 0; return { lift: air * high, y: 1 - squat * 0.3 + air * 0.16, x: 1 + squat * 0.2 - air * 0.08, lean: air * 6 }; };
  switch (pose) {
    case 'walk': return hop(1.5, 0.35);
    case 'run': return hop(2.2, 0.5);
    case 'fly': return { ...hop(1, 0.2), lift: 0.6 + sin(t * 2) * 0.08 };
    case 'cheer': case 'dance': return { ...hop(1.7, 0.55), roll: pose === 'dance' ? sin(t * 5.3) * 12 : 0, jaw: pose === 'cheer' ? 0.6 : 0.2 };
    case 'attack': { const k = c.since % 1.9, load = smoothstep(0, 0.4, k) * (1 - smoothstep(0.42, 0.55, k)), hit = smoothstep(0.42, 0.55, k) * (1 - smoothstep(0.7, 1.2, k)); return { y: 1 - load * 0.35 + hit * 0.05, x: 1 + load * 0.25 - hit * 0.05, lean: hit * 34, lift: hit * 0.35, jaw: hit * 0.8 }; }
    case 'cast': case 'raise': return { y: 1.28 + wob, x: 0.88, jaw: 0.4 };
    case 'recoil': return { y: 1.1, x: 0.92, lean: -18, jaw: 0.3 };
    case 'crouch': case 'guard': return { y: 0.78 + wob, x: 1.14 };
    case 'lie': case 'relaxed': case 'meditate': return { y: 0.62 + wob * 0.7, x: 1.24, shut: pose === 'relaxed' ? 0.4 : 1 };
    case 'sit': case 'sit-floor': case 'kneel': return { y: 0.86 + wob, x: 1.08 };
    case 'bow': case 'pray': case 'read': case 'weep': return { y: 0.88, x: 1.05, lean: 24, shut: pose === 'read' ? 0.3 : 0.6 };
    case 'wounded': return { y: 0.52 + wob * 0.5, x: 1.34, roll: 6, shut: 0.45 };
    case 'think': return { roll: 9, y: 1 + wob };
    case 'point': case 'aim': case 'reach': return { lean: 16, y: 1.04 + wob, x: 0.97 };
    case 'proud': return { y: 1.16 + wob, x: 0.95, lean: -5 };
    default: return { y: 1 + wob, x: 1 - wob * 0.6 };
  }
}

function slime(d: CharacterDesign): Anatomy {
  const S = 0.62 * clamp(d.height, 0.4, 3) * (d.age === 'child' ? 0.6 : 1), R = 0.62, [a, , c] = coat(d, ['#4fb8d8', '#bfeeff', '#2b6f9a']);
  const shape = (y: number): number => R * (y < 0.16 ? 0.9 + 0.1 * sqrt(1 - ((0.16 - y) / 0.16) ** 2) - (y < 0.03 ? 0.04 : 0) : sqrt(max(0, 1 - ((y - 0.16) / 0.86) ** 2.3)));
  const on = (x: number, y: number): P3 => { const h = 0.52 + y * 0.6, r = shape(h) * 0.985; return [x * 0.52, h, sqrt(max(0, r * r - (x * 0.52) ** 2))]; };
  let face: P3[] = [];
  const probe = [0.34, -0.34, 0.34, -0.34, 0, 0, 0, 0.34, -0.34].map((x, i) => on(x, [0.14, 0.14, 0.14, 0.14, -0.17, -0.17, -0.19, 0.42, 0.42][i]));
  return {
    bind: [[0, 0, 0], [0, 0, 0], ...probe.map((p): P3 => [p[0] * S, p[1] * S, p[2] * S])],
    height: 1.02 * S, girth: R * S, visage: 0.95 * S, pace: { walk: 0.9 * S * 1.5, run: 1.5 * S * 2.2 }, size: 7, translucent: true, body: 0.6,
    build(m, sheer) {
      // Jelly, with a darker heart and a few bubbles inside.
      sheer.at(0, 0, 0, () => { sheer.object().bind(0).paint({ mat: 'plain', color: a, gloss: 1, glow: 0.16 }); sheer.grid(34, 26, (u, v) => { const y = v < 0.12 ? 0.002 : mix(0.002, 1.02, sin(((v - 0.12) / 0.88) * PI * 0.5)), r = v < 0.12 ? (v / 0.12) * shape(0.002) : shape(y), g = u * PI * 2; return [sin(g) * r, y, cos(g) * r]; }, { closed: true }); }, 0, S);
      m.at(0, 0, 0, () => {
        m.object().bind(1).paint({ mat: 'plain', color: shade(c, -0.05), gloss: 0.4, glow: 0.3 }).at(0, 0.24, -0.16, () => void m.ball(0.17, 0.13, 0.15, { seg: 14, lump: 0.12 }));
        for (const [x, y, z, r] of [[0.3, 0.22, 0.12, 0.04], [-0.26, 0.5, -0.1, 0.05], [0.18, 0.72, -0.14, 0.034], [-0.32, 0.2, 0.16, 0.026], [0.08, 0.6, 0.12, 0.022]]) m.object().paint({ mat: 'plain', color: '#ffffff', glow: 0.5 }).at(x, y, z, () => void m.ball(r));
        m.object().bind(0).paint({ mat: 'plain', color: '#ffffff', glow: 0.8 }).at(-0.24, 0.82, 0.3, () => void m.ball(0.09, 0.045, 0.05), [0, -30, 24]);
        face = drawFace(m, 2, on, 0.86, '#1c1a24', '#ffffff', 0);
        m.at(0.05, 0.97, 0, () => hat(m, d, 0.2, 0), [0, 0, -8]);
        if (d.accessories.includes('scarf') || d.accessories.includes('cape')) m.object().bind(0).paint('cloth', c).at(0, 0.2, 0, () => void m.ring(R * 1.0, 0.05, { seg: 30, sides: 8 }), [90, 0, 0]);
      }, 0, S);
    },
    write(o, pose, m) { const j = jelly(pose, m); [j.x ?? 1, j.y ?? 1, j.lift ?? 0, j.lean ?? 0, j.roll ?? 0, j.jaw ?? 0, j.shut ?? 0].forEach((v, i) => { o[i] = v; }); },
    solve(p, bones, m) {
      const wide = p[0] * mix(1, 1.03, abs(noise2(m.time, 3))), tall = p[1] * (1 + m.talk * 0.05) - m.humour.head * 0.004;
      for (const i of [0, 1]) { const b = bones[i], late = i ? 0.6 : 1; b.position.set(0, p[2] * S, 0); twist(b.quaternion.identity(), p[3] * late, m.look[1] * 0.3, p[4] * late); b.scale.set(mix(1, wide, late), mix(1, tall, late), mix(1, wide, late)); }
      moveFace(bones, 2, 0, face, S, wide, tall, m, { jaw: p[5], shut: p[6] });
    },
    anchors: { top: [0, 0, (1.15 + hatRise(d, 0.2)) * S, 0], head: [0, 0, 0.6 * S, 0], eyes: [0, 0, 0.62 * S, R * S], nose: [0, 0, 0.62 * S, R * S], chest: [0, 0, 0.4 * S, 0], hand: [0, 0, 0.4 * S, R * S], offhand: [0, 0, 0.4 * S, R * S], feet: [0, 0, 0, 0] },
  };
}

/* ---- wisp ---- */

const FLAMES = 5, MOTES = 5;
function wisp(d: CharacterDesign): Anatomy {
  const S = 0.5 * clamp(d.height, 0.4, 3) * (d.age === 'child' ? 0.65 : 1), [a, b, c] = coat(d, ['#7fdcff', '#ffffff', '#3f7fe0']), dark = lightness(a) < 0.18;
  const R = 0.34, high = 2.1, on = (x: number, y: number): P3 => { const px = x * 0.3, py = y * 0.34; return [px, py, sqrt(max(0, R * R - px * px - py * py)) * 1.0]; };
  const CORE = 0, TAIL = 1, MOTE = TAIL + FLAMES, FACE = MOTE + MOTES, link = 0.2;
  let face: P3[] = [];
  const probe = [0.34, -0.34, 0.34, -0.34, 0, 0, 0, 0.34, -0.34].map((x, i) => on(x, [0.14, 0.14, 0.14, 0.14, -0.17, -0.17, -0.19, 0.42, 0.42][i]));
  const lift = (p: P3): P3 => [p[0] * S, (p[1] + high) * S, p[2] * S], trail = Array.from({ length: FLAMES }, () => new Vector3());
  let settled = false;
  return {
    bind: [lift([0, 0, 0]), ...Array.from({ length: FLAMES }, (_, i) => lift([0, (i + 0.7) * link, 0])), ...Array.from({ length: MOTES }, () => lift([0, 0, 0])), ...probe.map(lift)],
    height: 2.9 * S, girth: 0.4 * S, pace: { walk: 0.9, run: 2.4 }, size: 7, lamp: { color: dark ? c : a, power: 1.5 }, translucent: true,
    build(m, sheer) {
      const flame = (mm: Mesher, k: number, tall: number, color: string, glow: number): void => void mm.at(0, high, 0, () => { mm.object().paint({ mat: 'plain', color, glow }); mm.grid(20, 26, (u, v) => { const g = u * PI * 2, y = mix(-R * k, tall, v), up = smoothstep(0, tall, y), r = y < 0 ? sqrt(max(0, (R * k) ** 2 - y * y)) : R * k * (1 - up) ** 1.25 * (1 + 0.16 * sin(g * 3 + y * 7) * up); return [sin(g) * r, y, cos(g) * r]; }, { closed: true, before: p => { const q = clamp((p[1] - 0.05) / link, 0, FLAMES - 0.001), i = Math.floor(q), f = q - i; mm.bindMany([[i === 0 ? CORE : TAIL + i - 1, 1 - f], [TAIL + i, f]]); } }); });
      m.at(0, 0, 0, () => {
        flame(m, 0.86, 0.82, blend(a, b, dark ? 0 : 0.75), dark ? 0.2 : 1.1);
        for (let i = 0; i < MOTES; i++) { m.object().bind(MOTE + i).paint({ mat: 'plain', color: i % 2 ? b : blend(a, '#ffffff', 0.4), glow: 1.8 }).at(0, high, 0, () => void m.ball(0.035 + (i % 3) * 0.012)); }
        m.at(0, high, 0, () => { face = drawFace(m, FACE, on, 0.62, dark ? b : shade(c, lightness(c) > 0.3 ? -0.35 : -0.05), dark ? '#ffffff' : '#ffffff', dark ? 1.6 : 0); });
      }, 0, S);
      sheer.at(0, 0, 0, () => { flame(sheer, 1.16, 1.12, a, dark ? 0.5 : 1.0); }, 0, S);
    },
    write(o, pose, m) {
      const t = m.time, w: Record<string, number[]> = {
        run: [-0.1, 18], walk: [0, 10], fly: [0.9, 10], attack: [-0.2 + 0.2 * sin(t * 9), 30], cast: [0.5, -8], raise: [0.6, -8], cheer: [0.3 + 0.35 * abs(sin(t * 4.4)), 0], dance: [0.2 + 0.3 * sin(t * 3), 0], recoil: [0.1, -24], crouch: [-0.9, 0], sit: [-0.7, 0], 'sit-floor': [-1.1, 0], lie: [-1.5, 10], kneel: [-0.9, 14], bow: [-0.3, 34], pray: [-0.3, 24], read: [0, 22], weep: [-0.4, 26], wounded: [-1.4, 20], relaxed: [-0.5, 0], meditate: [-0.5, 0],
      }, [y, lean] = w[pose] ?? [0, 0];
      const fwd = pose === 'attack' ? 0.9 * smoothstep(0.35, 0.5, m.since % 1.8) * (1 - smoothstep(0.7, 1.3, m.since % 1.8)) : 0, spin = pose === 'dance' ? 1 : pose === 'cast' || pose === 'raise' ? 0.7 : 0.25;
      [y, lean, fwd, spin, pose === 'dance' ? sin(t * 3) * 0.5 : 0, pose === 'meditate' || pose === 'lie' ? 1 : 0, pose === 'attack' || pose === 'cast' ? 0.5 : 0].forEach((v, i) => { o[i] = v; });
    },
    solve(p, bones, m) {
      const t = m.time, core = bones[CORE];
      core.position.set((p[4] + noise2(t * 0.35, 1) * 0.16) * S, (high + p[0] + sin(t * 1.5) * 0.09) * S, p[2] * S);
      twist(core.quaternion.identity(), p[1] + m.humour.head * 0.5, m.look[1] * 0.4, sin(t * 0.9) * 5);
      core.scale.setScalar(1 + sin(t * 3.1) * 0.03 + m.talk * 0.07);
      // The tail of fire is left behind and rises.
      for (let i = 0; i < FLAMES; i++) {
        const from = i ? trail[i - 1] : core.position, k = (i + 1) / FLAMES, x = trail[i];
        v0.set(noise2(t * 1.9 - i * 0.55, 7) * 0.11 * k * S, link * S, noise2(t * 1.7 - i * 0.55, 19) * 0.09 * k * S - p[1] * 0.0035 * S).add(from);
        if (settled) x.lerp(v0, 1 - Math.exp(-(11 - i * 1.3) * m.dt)); else x.copy(v0);
        bones[TAIL + i].position.copy(x); bones[TAIL + i].quaternion.copy(core.quaternion); bones[TAIL + i].scale.setScalar(1 - 0.06 * sin(t * 5 + i));
      }
      settled = true;
      for (let i = 0; i < MOTES; i++) { const g = t * (0.6 + p[3] * 2.4) * (i % 2 ? 1 : -0.8) + (i * PI * 2) / MOTES, r = (0.62 + 0.16 * sin(t * 0.8 + i * 2)) * S; bones[MOTE + i].position.set(cos(g) * r, sin(g * 1.3 + i) * 0.3 * S, sin(g) * r).add(core.position); bones[MOTE + i].scale.setScalar(0.75 + 0.4 * sin(t * 3 + i * 1.7)); }
      moveFace(bones, FACE, CORE, face, S, 1, 1, m, { jaw: p[6], shut: p[5] });
    },
    anchors: { top: [CORE, 0, 1.1 * S, 0], head: [CORE, 0, 0, 0], eyes: [CORE, 0, 0, R * S], nose: [CORE, 0, 0, R * S], chest: [CORE, 0, 0, 0], hand: [CORE, 0, 0, R * S], offhand: [CORE, 0, 0, R * S], feet: [CORE, 0, 0, 0] },
  };
}

/* ---- window ---- */

const ROWS = 4;
/** A System: a pane of light with writing, which types while it speaks. */
function pane(d: CharacterDesign): Anatomy {
  const S = clamp(0.8 + 0.2 * d.height, 0.85, 1.3), [a, , c] = coat(d, ['#5fc8ff', '#e6fbff', '#1c5c94']), line = lightness(a) < 0.35 ? blend(a, '#7fd8ff', 0.6) : a, glass = lightness(c) < 0.45 ? c : shade(a, -0.6), ink = blend(line, '#ffffff', 0.7);
  const W = 1.5, T = 0.94, high = 1.56, CORE = 0, ROW = 1, SIGN = ROW + ROWS, BAR = SIGN + 1, left = -W / 2 + 0.13, y = (i: number): number => T / 2 - 0.29 - i * 0.115, long = [1.2, 0.98, 1.12, 0.62];
  const at: P3[] = [[0, 0, 0], ...long.map((_, i): P3 => [left, y(i), 0]), [left + 0.05, T / 2 - 0.12, 0], [left, -T / 2 + 0.13, 0]];
  let busy = 0;
  return {
    bind: at.map(([x, h, z]): P3 => [x * S, (h + high) * S, z * S]), height: 2.05 * S, girth: 0.5 * S, visage: 1.3 * S, pace: { walk: 0.9, run: 2.4 }, size: 3, lamp: { color: line, power: 1.6 }, translucent: true, body: 0.62,
    build(m, sheer) {
      sheer.at(0, (high - T / 2) * S, 0, () => { sheer.object().bind(CORE).paint({ mat: 'plain', color: glass, glow: 0.55 }); sheer.box(W, T, 0.012); }, 0, S);
      m.at(0, 0, 0, () => {
        const bar = (bone: number, x: number, h: number, w: number, tall: number, color: string, glow: number, deep = 0.03): void => { m.bind(bone).paint({ mat: 'plain', color, glow }).at(x, high + h - tall / 2, 0, () => void m.box(w, tall, deep)); };
        m.object();
        for (const s of [-1, 1]) { bar(CORE, 0, (s * T) / 2, W + 0.03, 0.022, line, 1.6); bar(CORE, (s * W) / 2, 0, 0.022, T, line, 1.6); for (const t of [-1, 1]) bar(CORE, s * (W / 2 - 0.05), (t * T) / 2, 0.17, 0.05, ink, 1.9, 0.04); }
        bar(CORE, left + 0.46, T / 2 - 0.12, 0.62, 0.055, ink, 1.7);
        bar(CORE, 0, T / 2 - 0.2, W - 0.2, 0.008, line, 1.2);
        bar(CORE, 0, -T / 2 + 0.13, W - 0.24, 0.06, shade(glass, -0.4), 0.2, 0.02);
        long.forEach((w, i) => bar(ROW + i, left + w / 2, y(i), w, 0.036, i === ROWS - 1 ? '#ffd27a' : ink, 1.5));
        bar(BAR, left + (W - 0.24) / 2, -T / 2 + 0.13, W - 0.26, 0.044, '#6fffc0', 1.5);
        m.object().bind(SIGN).paint({ mat: 'plain', color: '#ffd27a', glow: 1.9 }).at(left + 0.05, high + T / 2 - 0.12, 0, () => void m.ball(0.05, 0.05, 0.02, { seg: 4 }));
      }, 0, S);
    },
    write(o, pose, m) {
      const w: Partial<Record<PoseId, [number, number]>> = { attack: [0.05, 12], cast: [0.15, -5], raise: [0.2, -5], cheer: [0.12 + 0.1 * abs(sin(m.time * 4)), 0], recoil: [0.1, -14], bow: [-0.08, 12], crouch: [-0.3, 0], lie: [-0.5, 24], fly: [0.5, 0], wounded: [-0.2, 10] };
      const [rise, lean] = w[pose] ?? [0, 0];
      [rise, lean, pose === 'dance' ? sin(m.time * 3) * 8 : pose === 'wounded' ? noise2(m.time * 9, 3) * 5 : 0].forEach((v, i) => { o[i] = v; });
    },
    solve(p, bones, m) {
      const t = m.time, core = bones[CORE], body = (((((core.parent?.rotation.y ?? 0) * 180) / PI + 180) % 360) + 360) % 360 - 180;
      busy = max(busy * Math.exp(-m.dt * 1.6), Math.min(1, m.talk * 5));
      core.position.set(noise2(t * 0.3, 1) * 0.05 * S, (high + p[0] + sin(t * 1.3) * 0.03) * S, 0);
      // It is there to be read: it hardly turns away from the audience.
      twist(core.quaternion.identity(), p[1], clamp(body, -26, 26) - body, p[2]);
      const hang = (i: number, x: number, h: number): Bone => { bones[i].quaternion.copy(core.quaternion); bones[i].position.copy(v0.set(x, h, 0).multiplyScalar(S).applyQuaternion(core.quaternion)).add(core.position); return bones[i]; };
      for (let i = 0; i < ROWS; i++) { const typed = clamp(((t * 0.55) % 1.35) * (ROWS + 0.6) - i, 0.02, 1); hang(ROW + i, left, y(i)).scale.x = mix(1, typed, busy); }
      const sign = hang(SIGN, left + 0.05, T / 2 - 0.12);
      twist(sign.quaternion, 0, t * (40 + busy * 200));
      sign.scale.setScalar(1 + busy * 0.35 * abs(sin(t * 6)));
      hang(BAR, left, -T / 2 + 0.13).scale.x = 0.3 + 0.3 * m.luck + 0.12 * sin(t * 0.7) + 0.2 * busy;
    },
    anchors: { top: [CORE, 0, (T / 2) * S, 0], head: [CORE, 0, 0, 0], eyes: [CORE, 0, 0, 0.02 * S], nose: [CORE, 0, 0, 0.02 * S], chest: [CORE, 0, 0, 0], hand: [CORE, (W / 2) * S, 0, 0], offhand: [CORE, (-W / 2) * S, 0, 0], feet: [CORE, 0, 0, 0] },
  };
}

/* ---- shade ---- */

/** Bones. */
const PUDDLE = 0, HIPS = 1, CHEST = 2, HEAD = 3, MOUTH = 4, EYES = 5, ARMS = 7, HEM = 13, SCRAP = 17, SCRAPS = 9;
/** Numbers of its pose. */
const SINK = 0, RISE = 1, LEAN = 2, ROLL = 3, TURN = 4, LEFT = 5, RIGHT = 8, JAW = 11, SHAKE = 12;

const table = (rows: [number, number][], x: number): number => {
  for (let i = 1; i < rows.length; i++) if (x <= rows[i][0]) return mix(rows[i - 1][1], rows[i][1], smoothstep(0, 1, (x - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0])));
  return rows[rows.length - 1][1];
};

type Reach = [forward: number, out: number, elbow: number];
interface Loom { sink?: number; rise?: number; lean?: number; roll?: number; turn?: number; left?: Reach; right?: Reach; jaw?: number; shake?: number }

/** How the darkness looms. */
function loom(pose: PoseId, c: Moment): Loom {
  const t = c.time, both = (a: Reach): Loom => ({ left: a, right: [a[0] + 6, a[1], a[2] - 6] });
  switch (pose) {
    case 'walk': return { lean: 17, ...both([8, 16, 24]) };
    case 'run': return { lean: 36, ...both([-42, 30, 14]), jaw: 0.3 };
    case 'fly': return { rise: 0.75 + sin(t * 1.4) * 0.08, lean: 14, ...both([-20, 56, 24]) };
    case 'raise': case 'cheer': return { rise: 0.1, lean: -7, ...both([146, 36, 34]), jaw: 0.9, shake: 0.5 };
    case 'cast': return { lean: -3, ...both([98, 44, 46]), jaw: 0.5, shake: 0.6 };
    case 'attack': {
      const k = c.since % 1.9, load = smoothstep(0, 0.42, k) * (1 - smoothstep(0.46, 0.6, k)), hit = smoothstep(0.46, 0.6, k) * (1 - smoothstep(0.85, 1.6, k));
      return { lean: 10 - load * 20 + hit * 30, rise: load * 0.12, left: [24 + load * 130 + hit * 34, 24, 30], right: [20 + load * 140 + hit * 30, 20, 26 + load * 30 - hit * 20], jaw: load * 0.6 + hit, turn: load * 16 - hit * 20 };
    }
    case 'point': case 'aim': case 'reach': return { lean: pose === 'reach' ? 26 : 12, right: [84, 4, 6], left: [10, 18, 34], jaw: 0.15 };
    case 'guard': return { sink: 0.1, lean: 16, ...both([72, -8, 70]) };
    case 'recoil': return { lean: -20, ...both([74, 24, 88]), jaw: 0.5, shake: 1 };
    case 'crouch': case 'kneel': return { sink: 0.34, lean: 24, ...both([34, 34, 30]) };
    case 'sit': case 'sit-floor': case 'meditate': return { sink: 0.42, lean: 10, ...both([26, 30, 56]) };
    case 'lie': return { sink: 0.78, lean: 8, ...both([58, 62, 20]) };
    case 'wounded': return { sink: 0.6, lean: 26, roll: 8, ...both([46, 44, 26]), jaw: 0.3, shake: 0.8 };
    case 'bow': case 'pray': case 'read': case 'weep': return { sink: pose === 'weep' ? 0.24 : 0.08, lean: 38, ...both(pose === 'weep' ? [70, -14, 104] : [34, 4, 58]), shake: pose === 'weep' ? 0.6 : 0 };
    case 'think': return { lean: 14, roll: 5, right: [48, -6, 116], left: [12, 14, 30] };
    case 'proud': case 'hands-on-hips': return { rise: 0.05, lean: -5, ...both([-4, 40, 50]) };
    case 'dance': return { roll: sin(t * 2.6) * 11, turn: sin(t * 1.3) * 34, left: [90 + sin(t * 2.6) * 40, 40, 30], right: [90 - sin(t * 2.6) * 40, 40, 30] };
    case 'relaxed': case 'hands-behind': return { lean: 6, ...both([-6, 9, 10]) };
    default: return { lean: 9, left: [14, 16, 26], right: [8, 14, 20] };
  }
}

/** Living darkness: a hunched mantle with claws that never finishes taking shape. */
function shade_(d: CharacterDesign): Anatomy {
  const S = clamp(d.height, 0.4, 3) * (d.age === 'child' ? 0.55 : 1), [a, b] = coat(d, ['#15131a', '#322c40', '#6b5f8a']), glow = d.traits.includes('glowing-eyes') ? 3 : 1.7, r = rng(`shade ${d.id}`);
  const wide = (y: number): number => table([[0, 0.6], [0.06, 0.47], [0.2, 0.35], [0.5, 0.28], [0.85, 0.27], [1.15, 0.36], [1.36, 0.45], [1.47, 0.34], [1.57, 0.2], [1.7, 0.15]], y);
  const deep = (y: number): number => table([[0, 0.56], [0.06, 0.44], [0.2, 0.32], [0.5, 0.25], [0.85, 0.22], [1.15, 0.27], [1.36, 0.27], [1.47, 0.24], [1.57, 0.18], [1.7, 0.14]], y);
  const hunch = (y: number): number => table([[0, 0], [0.5, 0], [1.1, -0.05], [1.36, -0.02], [1.5, 0.06], [1.7, 0.12]], y);
  const rest: P3[] = [[0, 0, 0], [0, 0.5, 0], [0, 1.2, -0.04], [0, 1.58, 0.1], [0, 1.6, 0.27], [0.078, 1.72, 0.27], [-0.078, 1.72, 0.27]];
  for (const s of [1, -1]) rest.push([s * 0.4, 1.38, 0], [s * 0.5, 0.86, -0.02], [s * 0.53, 0.32, 0.02]);
  for (let i = 0; i < 4; i++) rest.push([sin(i * PI * 0.5) * 0.4, 0.05, cos(i * PI * 0.5) * 0.4]);
  for (let i = 0; i < SCRAPS; i++) rest.push([0, 1, 0]);
  const off = (child: number, parent: number): Vector3 => new Vector3(rest[child][0] - rest[parent][0], rest[child][1] - rest[parent][1], rest[child][2] - rest[parent][2]).multiplyScalar(S);
  const link = { chest: off(CHEST, HIPS), head: off(HEAD, CHEST), mouth: off(MOUTH, HEAD), eyes: [off(EYES, HEAD), off(EYES + 1, HEAD)], arms: [0, 1].map(s => [off(ARMS + s * 3, CHEST), off(ARMS + s * 3 + 1, ARMS + s * 3), off(ARMS + s * 3 + 2, ARMS + s * 3 + 1)]) };

  /** Mantle: hangs from the shoulders, and its hem belongs to four bones that drag along the floor. `behind` shows only its far side, as a halo. */
  const mantle = (m: Mesher, k: number, torn: number, behind = false): void => {
    m.grid(44, 26, (u, v) => {
      const y = 1.68 * v ** 1.15, g = u * PI * 2, low = smoothstep(1.25, 0, y), fold = 1 + low * (0.1 * sin(g * 7 + y * 3) + 0.06 * sin(g * 12 + 1.3)) + 0.03 * sin(g * 5 + y * 9), tooth = y < 0.05 ? 1 + torn * (0.5 * abs(sin(g * 5.5)) ** 3 + 0.3 * abs(sin(g * 3.5 + 1)) ** 4) : 1;
      return [sin(g) * wide(y) * fold * tooth * k, 0.012 + y, hunch(y) + cos(g) * deep(y) * fold * tooth * k];
    }, { closed: true, invert: behind, before: (p, u) => {
      const y = p[1], q = u * 4, i = Math.floor(q) % 4, f = q - Math.floor(q), hem = smoothstep(0.42, 0.04, y), up = smoothstep(0.55, 1.2, y), top = smoothstep(1.42, 1.62, y);
      m.bindMany([[HEM + i, hem * (1 - f)], [HEM + ((i + 1) % 4), hem * f], [HIPS, (1 - hem) * (1 - up)], [top > 0.5 ? HEAD : CHEST, (1 - hem) * up]]);
    } });
  };
  return {
    bind: rest.map((p): P3 => [p[0] * S, p[1] * S, p[2] * S]),
    height: 1.98 * S, girth: 0.5 * S, pace: { walk: 1.1 * S, run: 3 * S }, size: 13, translucent: true,
    build(m, sheer) {
      m.at(0, 0, 0, () => {
        // What it leaves on the floor.
        m.object().bind(PUDDLE).paint({ mat: 'plain', color: shade(a, -0.03), gloss: 0.12 }).grid(40, 3, (u, v) => { const g = u * PI * 2, w = v * 0.78 * (1 + 0.2 * sin(g * 3 + 1) + 0.12 * sin(g * 7) + 0.07 * sin(g * 11 + 2)); return [sin(g) * w, 0.006 + 0.012 * (1 - v), cos(g) * w]; }, { closed: true, invert: true });
        const body = m.object().id;
        m.paint({ mat: 'plain', color: a, gloss: 0.18 });
        mantle(m, 1, 1);
        // A head like a flame blown backwards.
        m.setId(body).bind(HEAD).at(0, 1.7, 0.1, () => void m.grid(24, 18, (u, v) => { const g = u * PI * 2, e = (v - 0.5) * PI, up = max(0, sin(e)); return [sin(g) * cos(e) * 0.165 * (1 - up * 0.25), sin(e) * 0.2 + up ** 3 * 0.17, cos(g) * cos(e) * 0.19 - up ** 2 * 0.2]; }, { closed: true }));
        const t = new Tailor(m, null as never);
        // Torn edges that rise from the back and the shoulders.
        for (let i = 0; i < 15; i++) {
          const x = mix(-0.4, 0.4, i / 14), y = mix(1.44, 1.3, abs(x) * 2.2) + r.range(-0.08, 0.05), long = r.range(0.2, 0.46), z = hunch(y) - deep(y) * mix(0.75, 0.3, abs(x) * 2.2), way = r.range(-0.1, 0.1);
          m.setId(body).bind(abs(x) < 0.12 ? HEAD : CHEST).paint({ mat: 'plain', color: i % 3 ? a : b });
          t.blade(Array.from({ length: 6 }, (_, k): P3 => { const u = k / 5; return [x * (1 + u * 0.5) + way * u * u, y + long * (u - u * u * 0.28), z - long * (0.2 * u + 0.6 * u * u)]; }), () => [0, 0.2, -1], u => 0.075 * (1 - u) ** 0.8 + 0.001, u => 0.02 * (1 - u) + 0.001);
        }
        // Arms too long, and rags that hang from them.
        for (const s of [1, -1]) {
          const arm = ARMS + (s > 0 ? 0 : 3), pull = (p: P3): void => { const e = smoothstep(1.02, 0.7, p[1]), w = smoothstep(0.44, 0.26, p[1]); m.bindMany([[CHEST, smoothstep(1.3, 1.44, p[1]) * 0.7], [arm, (1 - e) * (1 - smoothstep(1.3, 1.44, p[1]) * 0.7)], [arm + 1, e * (1 - w)], [arm + 2, e * w]]); };
          const bone = Tailor.even([[s * 0.3, 1.42, 0], [s * 0.42, 1.3, 0], [s * 0.5, 0.88, -0.02], [s * 0.52, 0.55, 0], [s * 0.53, 0.34, 0.02], [s * 0.53, 0.24, 0.03]], 24);
          m.setId(body).paint({ mat: 'plain', color: a, gloss: 0.18 }).tube(bone, u => mix(mix(0.12, 0.062, smoothstep(0, 0.5, u)), 0.05, u) * (u > 0.94 ? 0.7 : 1), { sides: 10, smooth: false, before: u => pull(bone[Math.round(u * 24)]) });
          for (let i = 0; i < 5; i++) { const y = mix(1.02, 0.42, i / 4), long = r.range(0.12, 0.26); m.setId(body).paint({ mat: 'plain', color: i % 2 ? b : a }); t.blade([0, 1, 2, 3, 4].map((k): P3 => [s * (0.505 + 0.01 * k), y - (long * k) / 4, -0.045 - 0.018 * k]), () => [s, 0, -0.4], u => 0.045 * (1 - u) + 0.001, () => 0.008, () => pull([0, y, 0])); }
          m.object().bind(arm + 2).paint({ mat: 'plain', color: b, gloss: 0.55 });
          for (let i = 0; i < 5; i++) { const thumb = i === 4, x = thumb ? -0.045 : 0.02 - i * 0.012, z = thumb ? 0.05 : -0.035 + i * 0.03, long = thumb ? 0.2 : 0.3 - abs(i - 1.4) * 0.035; m.tube([[s * (0.53 + x * 0.5), 0.29, 0.02 + z * 0.6], [s * (0.545 + x), 0.24 - long * 0.36, 0.03 + z * 1.5], [s * (0.53 + x), 0.22 - long * 0.74, 0.05 + z * 1.7], [s * (0.49 + x), 0.22 - long, 0.03 + z * 1.4]], u => 0.02 * (1 - u) ** 0.65 + 0.001, { sides: 6, seg: 12 }); }
        }
        // The only things in it that are not dark.
        for (const s of [1, -1]) m.object().bind(EYES + (s > 0 ? 0 : 1)).paint({ mat: 'plain', color: d.eyes, glow }).at(s * 0.078, 1.72, 0.262, () => void m.ball(0.066, 0.042, 0.024, { seg: 12 }), [0, s * 18, 0]);
        m.object().bind(MOUTH).paint({ mat: 'plain', color: blend(d.eyes, '#ff6a4a', 0.25), glow: glow * 0.7 }).grid(16, 1, (u, v) => { const x = u * 2 - 1, saw = abs(((u * 8) % 1) * 2 - 1), half = 0.036 * (1 - x * x) ** 0.6 * (0.45 + 0.55 * saw); return [x * 0.11, 1.6 + (v ? half : -half) + x * x * 0.018, 0.268 - x * x * 0.045]; }, { double: true });
        for (let i = 0; i < SCRAPS; i++) m.object().bind(SCRAP + i).paint({ mat: 'plain', color: i % 3 ? a : b }).at(0, 1, 0, () => void m.ball(0.05 + (i % 4) * 0.014, 0.028 + (i % 3) * 0.012, 0.012, { seg: 6 }));
      }, 0, S);
      sheer.at(0, 0, 0, () => { sheer.object().paint({ mat: 'plain', color: a }); mantle(sheer, 1.24, 0.4, true); }, 0, S);
    },
    write(o, pose, m) {
      const w = loom(pose, m), t = m.time, l = w.left ?? [14, 16, 26], q = w.right ?? [8, 14, 20], idle = (k: number): number => noise2(t * 0.5, k * 9.1 + m.luck * 40);
      [w.sink ?? 0, w.rise ?? 0, (w.lean ?? 0) + idle(1) * 5, (w.roll ?? 0) + idle(2) * 5, w.turn ?? 0, l[0] + idle(3) * 12, l[1] + idle(4) * 7, l[2] + idle(5) * 12, q[0] + idle(6) * 12, q[1] + idle(7) * 7, q[2] + idle(8) * 12, w.jaw ?? 0, w.shake ?? 0].forEach((v, i) => { o[i] = v; });
    },
    solve(p, bones, m) {
      const t = m.time, H = m.humour, tall = 1 - p[SINK], breath = 1 + sin(t * 1.3) * 0.02, tremble = p[SHAKE] * noise2(t * 13, 5) * 2.5;
      const hang = (i: number, parent: number, v: Vector3, sy = 1): Quaternion => { const from = bones[parent]; bones[i].position.copy(v0.copy(v).setY(v.y * sy)).applyQuaternion(from.quaternion).add(from.position); return bones[i].quaternion.copy(from.quaternion); };
      const flat = clamp(1 - p[RISE] * 1.6, 0.001, 1);
      bones[PUDDLE].position.set(0, 0, 0); bones[PUDDLE].scale.set(flat * (1 + p[SINK] * 0.5), 1, flat * (1 + p[SINK] * 0.5)); twist(bones[PUDDLE].quaternion.identity(), 0, t * 2);
      bones[HIPS].position.set(noise2(t * 0.4, 2) * 0.05 * S, (0.5 * tall + p[RISE]) * S, 0); bones[HIPS].scale.set(1 + p[SINK] * 0.45, tall, 1 + p[SINK] * 0.45);
      twist(bones[HIPS].quaternion.identity(), p[LEAN] * 0.3, p[TURN] * 0.5, p[ROLL] * 0.5);
      twist(hang(CHEST, HIPS, link.chest, tall), p[LEAN] * 0.5 + tremble, p[TURN] * 0.5, p[ROLL] * 0.6); bones[CHEST].scale.set(breath, mix(1, breath, 0.5), breath);
      twist(hang(HEAD, CHEST, link.head), clamp(m.look[0], -30, 30) * 0.6 - p[LEAN] * 0.45 + H.head * 0.6, m.look[1] * 0.6, noise2(t * 0.6, 8) * 7);
      const cross = clamp(-H.ears, 0, 1) * (H.tail > 0 ? 1 : -1), open = clamp(1.12 - H.lids, 0.06, 1.35), jaw = clamp(p[JAW] + H.jaw * 0.7 + m.talk * 1.1, 0, 1.4), joy = clamp(H.ears * 1.3 - 0.2, 0, 1);
      for (const i of [0, 1]) { const s = i ? -1 : 1; twist(hang(EYES + i, HEAD, link.eyes[i]), 0, 0, s * (12 + cross * 20 - joy * 10)); bones[EYES + i].scale.set(1, open * mix(1, 1.5, clamp(-H.lids * 4, 0, 1)), 1); }
      hang(MOUTH, HEAD, link.mouth); bones[MOUTH].scale.set(mix(0.8, 1.1, clamp(jaw, 0, 1)), 0.09 + jaw * 1.7, 1);
      for (const i of [0, 1]) {
        const s = i ? -1 : 1, k = ARMS + i * 3, o = i ? RIGHT : LEFT, [shoulder, elbow, wrist] = link.arms[i];
        twist(hang(k, CHEST, shoulder), -p[o], 0, s * p[o + 1]); twist(hang(k + 1, k, elbow), -p[o + 2]); twist(hang(k + 2, k + 1, wrist), -p[o + 2] * 0.3 - 8 + sin(t * 2 + i * 2) * 6);
      }
      // The hem arrives late to everything, and never lies still.
      for (let i = 0; i < 4; i++) { const g = i * PI * 0.5, w = 0.4 * (1 + p[SINK] * 0.5) * (1 + 0.14 * noise2(t * 0.8, i * 11)) * mix(1, 0.6, 1 - flat); bones[HEM + i].position.set(sin(g) * w * S + noise2(t * 0.7, i * 5) * 0.05 * S, (0.05 + p[RISE] * (0.72 + 0.12 * sin(t * 2 + i))) * S, (cos(g) * w - p[LEAN] * 0.0045) * S); twist(bones[HEM + i].quaternion.identity(), 0, noise2(t * 0.9, i * 3) * 16); }
      for (let i = 0; i < SCRAPS; i++) { const f = (t * (0.16 + (i % 3) * 0.05) + i / SCRAPS) % 1, g = i * 2.4 + t * 0.3, w = (0.42 - f * 0.12) * S, bone = bones[SCRAP + i]; bone.position.set(sin(g) * w, (0.25 + f * 1.9 * tall + p[RISE]) * S, cos(g) * w - f * 0.25 * S); bone.scale.setScalar(max(0.001, sin(f * PI) * (1.2 - f * 0.5))); twist(bone.quaternion.identity(), f * 200, i * 70 + t * 40); }
    },
    anchors: { top: [HEAD, 0, 0.44 * S, -0.1 * S], head: [HEAD, 0, 0.1 * S, 0], eyes: [HEAD, 0, 0.13 * S, 0.2 * S], nose: [HEAD, 0, 0.13 * S, 0.2 * S], chest: [CHEST, 0, 0, 0.1 * S], hand: [ARMS + 5, 0, -0.1 * S, 0], offhand: [ARMS + 2, 0, -0.1 * S, 0], feet: [PUDDLE, 0, 0, 0] },
  };
}

export const ODDITIES: Partial<Record<SpeciesId, (d: CharacterDesign) => Anatomy>> = { slime, wisp: d => (isWindow(d) ? pane(d) : wisp(d)), shade: shade_ };
