/**
 * Anyone who stands on two legs: people, elves and demons, but also robots,
 * skeletons, golems and ghosts, which share the skeleton and the wardrobe and
 * only change what is underneath.
 */
import { Group, Quaternion, SkinnedMesh, Vector2, Vector3, type BufferGeometry, type Mesh, type Object3D, type ShaderMaterial } from 'three';
import { PROPS, hash, parseParts, rng, type CharacterDesign, type EmotionId, type HeldId, type PoseId, type Prop as PropDesign, type PropId } from '@nv/core';
import { CASTS } from '../gfx/composer.ts';
import { Mesher, type Ids, type P3 } from '../gfx/mesher.ts';
import { clamp, mix, noise2, smoothstep } from '../gfx/noise.ts';
import type { WorldUniforms } from '../gfx/world-material.ts';
import { measure, type Body } from './body.ts';
import { EXPRESSIONS, Face, blendFace, restFace, type FaceKind } from './face.ts';
import { COVERS, RISE, buildGear, buildHeld, type HeldItem, type HeldShape } from './gear.ts';
import { buildBeard, buildHair } from './hair.ts';
import { buildEars, buildFace, makeSkull, type Skull } from './head.ts';
import { buildOutfit, type Bare } from './outfits.ts';
import { LEFT, POSE_KINDS, emptyPose, writePose, type PoseContext } from './poses.ts';
import { Blink, RESTING, Wardrobe, type AnchorId, type Lamp, type Limb, type Puppet, type PuppetInput } from './puppet.ts';
import { B, Chain, P, POSE_SIZE, Rig, aim } from './rig.ts';
import { DEG, Tailor, blend, lightness, shade } from './tailor.ts';

const SIDES = [1, -1];
/** Machines that wear nothing but themselves. */
const CHASSIS = new Set<CharacterDesign['outfit']>(['armor', 'cyber', 'spacesuit', 'rags', 'tribal']);
const LONG_SKIRTS = new Set<CharacterDesign['outfit']>(['robe', 'kimono', 'wizard', 'priest', 'gown', 'dress', 'toga', 'desert']);
/** Poses that only use the upper half of the body when there is a seat. */
export const OWN_LEGS = new Set<PoseId>(['sit', 'lie', 'sit-floor', 'meditate', 'kneel', 'crouch', 'walk', 'run', 'fly', 'dance', 'attack', 'guard', 'recoil']);
const TALKING = new Set<PoseId>(['stand', 'relaxed', 'sit', 'sit-floor', 'hands-on-hips', 'proud', 'think', 'kneel', 'hands-behind']);
const FACES: Partial<Record<CharacterDesign['species'], FaceKind>> = { robot: 'robot', golem: 'golem', skeleton: 'skull', ghost: 'ghost' };

/** What they are made of when nobody says a colour. */
const SUBSTANCE: Partial<Record<CharacterDesign['species'], string>> = { robot: '#aeb7c1', golem: '#8b8578', skeleton: '#ddd3b8' };

/** Flesh tones make no sense on metal or stone: replaces them. */
function matter(skin: string, fallback: string): string {
  const n = parseInt(skin.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return r > g && g > b && r - b > 24 ? fallback : skin;
}

/* ------------------------------------------------------------------ */
/* What is under the clothes                                           */
/* ------------------------------------------------------------------ */

interface Under {
  t: Tailor;
  skull: Skull;
  d: CharacterDesign;
  bare: Bare;
  /** Undressed: the whole body shows. */
  naked: boolean;
}

function flesh({ t, skull, d, bare }: Under): void {
  const { m, b } = t, gloves = d.accessories.includes('gloves'), glove = bare.glove ?? (gloves ? shade(d.colors[1] ?? '#5a4334', -0.1) : undefined), head = m.ids.take(), reach = b.upper + b.fore;
  if (!bare.neck) { m.setId(head).paint('skin', d.skin); t.neck(); t.shell({ from: b.shoulderY - b.hh * 0.5, to: b.neckY + b.hh * 0.02, off: -0.003, nv: 9 }); }
  if (COVERS[d.headwear] !== 'helmet' && COVERS[d.headwear] !== 'hood') buildEars(t, skull, d, head);
  if (bare.chest) { m.object().paint('skin', d.skin); t.shell({ from: b.waistY - b.hh * 0.1, to: b.shoulderY + b.hh * 0.18, off: 0 }); }
  for (const s of SIDES) {
    m.object().paint('skin', d.skin);
    if (bare.arm !== undefined) t.arm(s, bare.arm <= 0.01 ? { to: reach * 1.01 } : { from: bare.arm, to: reach * 1.01 });
    if (glove) m.paint('leather', glove);
    t.hand(s, glove ? 0.004 : 0);
    if (gloves) { m.object().paint('leather', shade(glove!, -0.12)); t.cuff(s, reach * 0.86, reach * 1.02, b.wristR + 0.017, b.wristR + 0.01); }
    if (bare.leg !== undefined) { m.object().paint('skin', d.skin); t.leg(s, { from: bare.leg, to: bare.feet ? b.ankleY * 0.8 : b.ankleY }); }
    if (bare.feet) { if (bare.leg === undefined) m.object().paint('skin', d.skin); t.foot(s); }
  }
}

/** Dry bones. Clothes hang on them as if there were somebody inside. */
function bones({ t, d, bare }: Under): void {
  const { m, b } = t, hh = b.hh, bone = d.skin, X = b.shoulderX;
  const paint = (k = 0): void => void m.object().paint('bone', k ? shade(bone, k) : bone);
  const shaft = (p: P3, q: P3, r: number, knob = 1.6): void => { m.tube([p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2 + r * 0.4], q], u => r * (1 + (knob - 1) * (smoothstep(0.24, 0, u) + smoothstep(0.76, 1, u))), { sides: 7, seg: 10 }); for (const e of [p, q]) m.at(e[0], e[1], e[2], () => void m.ball(r * knob * 1.12, r * knob, r * knob, { seg: 7 })); };
  paint();
  for (let i = 0; i <= 13; i++) { const y = mix(b.hipY, b.H - hh * 0.86, i / 13); m.bindMany(t.weights(0, y)); m.at(0, y, -hh * (0.13 - 0.05 * Math.sin((i / 13) * 6)), () => { void m.ball(hh * 0.07, hh * 0.045, hh * 0.065, { seg: 7 }); m.at(0, 0, -hh * 0.07, () => void m.box(hh * 0.03, hh * 0.03, hh * 0.09)); }); }
  if (bare.chest || bare.arm !== undefined) {
    for (let i = 0; i < 7; i++) for (const s of SIDES) {
      const y = mix(b.shoulderY - hh * 0.02, b.waistY + hh * 0.24, i / 6), path: P3[] = [], end = i > 4 ? 60 : 16;
      for (let k = 0; k <= 9; k++) { const a = mix(172, end, k / 9), p = t.on(s * a * DEG, y - hh * 0.16 * (k / 9) + hh * 0.05, -hh * (i === 0 ? 0.2 : 0.045)); path.push(p); }
      m.object().paint('bone', bone).bind(B.CHEST).tube(path, hh * 0.028, { sides: 5, flat: 0.7 });
    }
    paint(0.04); const p = t.on(0, b.chestY + hh * 0.18, -hh * 0.03); m.bind(B.CHEST).at(0, b.chestY - hh * 0.05, p[2], () => void m.box(hh * 0.11, hh * 0.56, hh * 0.04, { bevel: 0.006, taper: 1.4 }));
    for (const s of SIDES) { paint(); m.bind(B.CHEST); shaft([s * hh * 0.05, b.shoulderY + hh * 0.05, hh * 0.18], [s * X * 0.94, b.shoulderY + hh * 0.04, 0], hh * 0.026); }
  }
  paint(); for (const s of SIDES) m.bind(B.HIPS).at(s * hh * 0.2, b.hipY + hh * 0.06, -hh * 0.02, () => void m.ball(hh * 0.22, hh * 0.21, hh * 0.09, { seg: 12 }), [16, s * 40, s * 20]);
  for (const s of SIDES) {
    const o = s > 0 ? 0 : B.UARM_R - B.UARM_L, k = s > 0 ? 0 : B.THIGH_R - B.THIGH_L, elbow = b.armY - b.upper, wrist = elbow - b.fore, hx = s * b.hipX;
    paint(); m.bind(B.UARM_L + o); shaft([s * X, b.armY, 0], [s * X, elbow, 0], hh * 0.042);
    paint(); m.bind(B.FARM_L + o); for (const z of [-0.045, 0.04]) shaft([s * X, elbow, z * hh * 0.7], [s * X, wrist, z * hh], hh * 0.024);
    paint(); t.hand(s, -b.hand * 0.024);
    paint(); m.bind(B.THIGH_L + k); shaft([hx, b.hipY, 0], [hx, b.kneeY, 0], hh * 0.055);
    paint(); m.bind(B.SHIN_L + k); shaft([hx, b.kneeY, 0], [hx, b.ankleY, 0], hh * 0.044); shaft([hx + s * hh * 0.09, b.kneeY - hh * 0.08, -hh * 0.03], [hx + s * hh * 0.07, b.ankleY, -hh * 0.02], hh * 0.02);
    paint(-0.05); m.bind(B.SHIN_L + k).at(hx, b.kneeY, hh * 0.08, () => void m.ball(hh * 0.06, hh * 0.075, hh * 0.04, { seg: 8 }));
    if (bare.feet) { paint(); t.foot(s, { off: -b.foot * 0.03 }); }
  }
}

/** Steel limbs, ball joints and, with nothing on top, a painted shell. */
function machine({ t, skull, d, bare, naked }: Under): void {
  const { m, b } = t, hh = b.hh, steel = d.skin, dark = '#3a3f48', a = d.colors[0] ?? '#c9ced6', trim = d.colors[1] ?? shade(a, -0.4), glow = lightness(d.eyes) < 0.35 ? '#7fe3ff' : d.eyes, X = b.shoulderX, reach = b.upper + b.fore;
  const paint = (c: string, k: 'metal' | 'panel' = 'metal'): void => { m.object().paint('plain', c); m.pattern_(k, k === 'metal' ? 0.55 : 0.4); };
  paint(dark); t.neck(-0.004); for (let i = 0; i < 4; i++) { const y = mix(b.shoulderY + hh * 0.18, b.H - hh * 0.9, i / 3); m.bindMany(t.weights(0, y)); m.at(0, y, -hh * 0.01, () => void m.ring(b.neckR * 1.02, hh * 0.028, { seg: 18, sides: 6 })); }
  // Head: a painted hood around the screen, bolts and an antenna.
  paint(a, 'panel'); m.bind(B.HEAD).grid(26, 14, (u, v) => skull.at(mix(76, 284, u), mix(0.02, 0.99, v), hh * 0.035), { double: true });
  m.grid(26, 3, (u, v) => { const p = mix(-76, 76, u), top = 0.66 + 0.05 * Math.cos(p * DEG * 1.2); return skull.at(p, mix(top, 0.99, v), hh * 0.035); }, { double: true });
  for (const s of SIDES) { paint(trim); const p = skull.high(s * 90, 0, hh * 0.03); m.bind(B.HEAD).at(p[0], p[1], p[2], () => void m.cyl(hh * 0.13, hh * 0.1, hh * 0.08, 14), [0, 0, -s * 90]); m.object().paint({ mat: 'neon', color: glow, glow: 1.1 }).at(p[0] + s * hh * 0.075, p[1], p[2], () => void m.cyl(hh * 0.05, hh * 0.045, hh * 0.02, 12), [0, 0, -s * 90]); if (s > 0) { paint(steel); m.at(p[0] + s * hh * 0.05, p[1] + hh * 0.08, p[2], () => { void m.cyl(hh * 0.018, hh * 0.01, hh * 0.52, 6); m.object().paint({ mat: 'neon', color: glow, glow: 1.4 }).at(0, hh * 0.54, 0, () => void m.ball(hh * 0.035)); }, [-8, 0, -8]); } }
  if (naked) {
    paint(dark); t.shell({ from: b.hipY - b.H * 0.02, to: b.chestY, off: -hh * 0.05, nv: 6 });
    for (let i = 0; i < 4; i++) { const y = mix(b.hipY + hh * 0.2, b.waistY + hh * 0.22, i / 3); paint(i % 2 ? steel : shade(steel, -0.25)); t.shell({ from: y - hh * 0.05, to: y + hh * 0.05, off: -hh * 0.01, nv: 3, bulge: 0.012, double: true }); }
    paint(a, 'panel'); t.shell({ from: p => b.waistY + hh * (0.34 - 0.16 * Math.max(0, Math.cos(p))), to: b.shoulderY + hh * 0.16, off: 0.022, nv: 12, shape: (p, y) => hh * 0.09 * Math.max(0, Math.cos(p)) ** 2 * smoothstep(b.waistY, b.chestY + hh * 0.3, y) });
    paint(trim); t.ribbon([[-62, b.shoulderY - hh * 0.18], [0, b.chestY - hh * 0.12], [62, b.shoulderY - hh * 0.18]], hh * 0.08, { off: 0.022 + hh * 0.07 });
    m.object().paint('plain', dark); t.pin(0, b.chestY + hh * 0.26, hh * 0.12, () => void m.ball(hh * 0.15, hh * 0.15, hh * 0.05, { seg: 18 })); m.object().paint({ mat: 'neon', color: glow, glow: 1.6 }); t.pin(0, b.chestY + hh * 0.26, hh * 0.15, () => void m.ball(hh * 0.1, hh * 0.1, hh * 0.045, { seg: 16 }));
    paint(a, 'panel'); t.shell({ from: b.hipY - b.H * 0.052, to: b.hipY + hh * 0.13, off: 0.014, nv: 5 }); paint(trim); m.bind(B.HIPS).at(0, b.hipY - hh * 0.34, 0, () => void m.box(hh * 0.3, hh * 0.38, hh * 0.52, { bevel: 0.02, taper: 1.3 }));
  }
  for (const s of SIDES) {
    const o = s > 0 ? 0 : B.UARM_R - B.UARM_L, k = s > 0 ? 0 : B.THIGH_R - B.THIGH_L, elbow = b.armY - b.upper, hx = s * b.hipX, r = b.armR;
    if (bare.arm !== undefined || naked) {
      const from = naked ? 0 : (bare.arm ?? 0);
      if (from <= 0.02) { paint(dark); m.bind(B.UARM_L + o).at(s * X, b.armY, 0, () => void m.ball(r * 1.15, undefined, undefined, { seg: 14 })); paint(a, 'panel'); m.bind(B.UARM_L + o, B.CHEST, 0.2).grid(18, 6, (u, v) => { const p = u * Math.PI * 2, q = v * 1.35, w = r * 1.65; return [s * X + s * r * 0.15 + Math.sin(p) * w * Math.sin(q + 0.02), b.armY + Math.cos(q) * w * 0.95, Math.cos(p) * w * Math.sin(q + 0.02)]; }, { closed: true, double: true, invert: true }); }
      if (from < b.upper) { paint(steel); t.arm(s, { from: Math.max(from, r * 0.6), to: b.upper * 0.9, r: () => r * 0.72 }); }
      paint(dark); m.bind(B.FARM_L + o, B.UARM_L + o, 0.4).at(s * X, elbow, 0, () => void m.at(-r * 0.9, 0, 0, () => void m.cyl(r * 0.8, r * 0.8, r * 1.8, 14), [0, 0, -90]));
      paint(a, 'panel'); t.arm(s, { from: Math.max(from, b.upper + b.fore * 0.14), to: reach * 0.95, r: q => r * mix(1.02, 0.8, (q - b.upper) / b.fore) + 0.004, double: true });
      m.object().paint({ mat: 'neon', color: glow, glow: 1 }); t.cuff(s, reach * 0.9, reach * 0.93, r * 0.87 + 0.006);
    }
    paint(shade(steel, -0.12)); t.hand(s, 0.003);
    if (bare.leg !== undefined || naked) {
      const from = naked ? b.hipY : (bare.leg ?? b.kneeY);
      if (from > b.hipY - hh * 0.2) { paint(dark); m.bind(B.THIGH_L + k).at(hx, b.hipY, 0, () => void m.ball(b.thighR * 0.92, undefined, undefined, { seg: 14 })); paint(a, 'panel'); t.leg(s, { from: b.hipY - hh * 0.1, to: b.kneeY + hh * 0.24, r: y => t.legR(y) * 0.92 + 0.006, double: true }); }
      paint(dark); m.bind(B.SHIN_L + k, B.THIGH_L + k, 0.4).at(hx - b.calfR * 0.8, b.kneeY, 0, () => void m.cyl(b.calfR * 0.78, b.calfR * 0.78, b.calfR * 1.6, 14), [0, 0, -90]);
      paint(steel); t.leg(s, { from: Math.min(from, b.kneeY + hh * 0.26), to: b.ankleY, r: () => b.ankleR * 0.8 });
      paint(a, 'panel'); t.leg(s, { from: b.kneeY - hh * 0.16, to: b.ankleY + hh * 0.08, r: y => mix(b.ankleR * 1.5, b.calfR * 1.12, smoothstep(b.ankleY, b.kneeY * 0.7, y)), double: true });
      m.object().paint('plain', trim).pattern_('panel', 0.4); m.bind(B.SHIN_L + k).at(hx, b.kneeY - hh * 0.05, b.calfR * 0.9, () => void m.ball(b.calfR * 0.75, b.calfR * 0.85, b.calfR * 0.4, { seg: 12 }));
    }
    if (bare.feet || naked) { paint(trim, 'panel'); t.foot(s, { off: 0.012, high: 1.25 }); }
  }
}

/** Boulders held together by magic, with moss where the rain falls. */
function rock({ t, skull, d }: Under): void {
  const { m, b } = t, hh = b.hh, r = rng(`golem ${d.id}`), stone = d.skin, moss = '#66793f', glow = lightness(d.eyes) < 0.3 ? '#8ff0c8' : d.eyes, X = b.shoulderX;
  const lump = (bone: number, p: P3, size: P3, tone = 0): void => { m.object().paint('rock', shade(stone, tone + r.range(-0.12, 0.08))).bind(bone).at(p[0], p[1], p[2], () => void m.ball(size[0], size[1], size[2], { lump: 0.3, seg: 14, frequency: 2.4, seed: r.int(0, 999) }), [r.range(-9, 9), r.range(-20, 20), r.range(-9, 9)]); };
  const green = (bone: number, p: P3, size: P3): void => void m.object().paint('grass', shade(moss, r.range(-0.15, 0.15))).bind(bone).at(p[0], p[1], p[2], () => void m.ball(size[0], size[1], size[2], { lump: 0.45, seg: 12, seed: r.int(0, 999) }));
  lump(B.HIPS, [0, b.hipY + hh * 0.02, 0], [hh * 0.56, hh * 0.38, hh * 0.44], -0.1);
  lump(B.SPINE, [0, b.waistY + hh * 0.08, hh * 0.02], [hh * 0.5, hh * 0.36, hh * 0.42], -0.05);
  lump(B.CHEST, [0, b.chestY + hh * 0.42, -hh * 0.02], [X * 1.02, hh * 0.72, hh * 0.6]);
  for (const s of SIDES) lump(B.CHEST, [s * hh * 0.34, b.chestY + hh * 0.42, hh * 0.36], [hh * 0.38, hh * 0.34, hh * 0.28], 0.08);
  lump(B.NECK, [0, b.neckY - hh * 0.05, 0], [hh * 0.32, hh * 0.24, hh * 0.32], -0.15);
  const k = skull; lump(B.HEAD, k.at(180, 0.6, -hh * 0.1), [hh * 0.44, hh * 0.44, hh * 0.3], -0.06); lump(B.HEAD, [0, b.headY + hh * 0.17, b.headF * 0.88], [hh * 0.4, hh * 0.1, hh * 0.14], 0.04); lump(B.HEAD, [0, b.headY - hh * 0.4, b.headF * 0.4], [hh * 0.32, hh * 0.15, hh * 0.3], -0.04);
  green(B.HEAD, [0, b.H - hh * 0.05, -hh * 0.08], [hh * 0.38, hh * 0.15, hh * 0.38]);
  // Runes burn between the plates of the chest.
  for (let i = 0; i < 3; i++) { m.object().paint({ mat: 'crystal', color: glow, glow: 1.5 }).bind(B.CHEST).at((i - 1) * hh * 0.09, b.chestY + hh * (0.42 - Math.abs(i - 1) * 0.12), hh * 0.6, () => void m.box(hh * 0.045, hh * (i === 1 ? 0.34 : 0.18), hh * 0.06, { bevel: 0.006 }), [-6, 0, (i - 1) * 16]); }
  for (const s of SIDES) {
    const o = s > 0 ? 0 : B.UARM_R - B.UARM_L, q = s > 0 ? 0 : B.THIGH_R - B.THIGH_L, elbow = b.armY - b.upper, hx = s * b.hipX * 1.1;
    lump(B.UARM_L + o, [s * X * 1.06, b.shoulderY + hh * 0.05, 0], [hh * 0.42, hh * 0.38, hh * 0.42], 0.05); green(B.UARM_L + o, [s * X * 1.08, b.shoulderY + hh * 0.33, -hh * 0.04], [hh * 0.32, hh * 0.14, hh * 0.32]);
    lump(B.UARM_L + o, [s * X, b.armY - b.upper * 0.62, 0], [hh * 0.24, b.upper * 0.4, hh * 0.25], -0.12);
    lump(B.FARM_L + o, [s * X, elbow - b.fore * 0.12, 0], [hh * 0.27, b.fore * 0.32, hh * 0.28]); lump(B.FARM_L + o, [s * X, elbow - b.fore * 0.6, 0], [hh * 0.33, b.fore * 0.46, hh * 0.33], 0.05);
    m.object().paint({ mat: 'crystal', color: glow, glow: 1.2 }).bind(B.FARM_L + o).at(s * (X + hh * 0.31), elbow - b.fore * 0.6, 0, () => void m.box(hh * 0.05, hh * 0.24, hh * 0.05, { bevel: 0.005 }), [0, 0, s * 8]);
    lump(B.HAND_L + o, [s * X, elbow - b.fore - b.hand * 0.32, 0], [hh * 0.22, hh * 0.25, hh * 0.26], -0.05); m.object().paint('rock', shade(stone, -0.08)); t.hand(s, 0.018);
    lump(B.THIGH_L + q, [hx, mix(b.hipY, b.kneeY, 0.5), 0], [hh * 0.33, (b.hipY - b.kneeY) * 0.52, hh * 0.34], -0.05); lump(B.SHIN_L + q, [hx, b.kneeY, hh * 0.05], [hh * 0.24, hh * 0.22, hh * 0.25], 0.08);
    lump(B.SHIN_L + q, [hx, mix(b.kneeY, b.ankleY, 0.55), 0], [hh * 0.31, (b.kneeY - b.ankleY) * 0.5, hh * 0.32]); lump(B.FOOT_L + q, [hx, b.ankleY * 0.95, b.foot * 0.2], [hh * 0.32, b.ankleY * 1.15, b.foot * 0.62], -0.1);
  }
}

/* ------------------------------------------------------------------ */

const HALF = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
const DOWN = new Vector3(0, -1, 0), FRONT = new Vector3(0, 0, 1), STILL = new Vector3();
const a0 = new Vector3(), a1 = new Vector3(), a2 = new Vector3(), a3 = new Vector3();
const ease = (t: number): number => t * t * (3 - 2 * t);

interface Prop {
  id: HeldShape;
  item: HeldItem;
  mesh: Mesh;
  left: boolean;
}

export class Person implements Puppet {
  readonly group = new Group();
  readonly height: number;
  readonly girth: number;
  readonly reach = 0;
  readonly side = 0;
  readonly visage = 0;
  readonly pace: { walk: number; run: number };
  readonly body: Body;
  readonly design: CharacterDesign;
  seat: number | null = null;
  /** What this person sits on when the place has no seat for them. */
  stool: PropId = 'stool';

  private readonly inner = new Group();
  private readonly rig: Rig;
  private readonly face: Face;
  private readonly wardrobe: Wardrobe;
  private readonly ids: Ids;
  private readonly solid: ShaderMaterial;
  private readonly luck: number;
  private readonly blink: Blink;
  private readonly tones: { a: string; c: string };
  private readonly ghost: boolean;

  private poseId: PoseId = 'stand';
  private held: HeldId;
  private thing: Prop | null = null;
  private bench: Mesh | null = null;
  private benchHeight = 0.46;
  private since = 0;
  private mixed = 1;
  private span = 0.5;
  private readonly from = emptyPose();
  private readonly goal = emptyPose();
  private readonly now = emptyPose();
  private readonly legs = emptyPose();
  private readonly mood = restFace();
  private feeling: EmotionId = 'neutral';
  private feelingSpeed = 7;
  private readonly look: [number, number] = [0, 0];
  private gestures = 0;
  private readonly pendulum: Chain;

  constructor(design: CharacterDesign, shared: WorldUniforms, ids: Ids) {
    const ghost = design.species === 'ghost', golem = design.species === 'golem';
    const stuff = SUBSTANCE[design.species];
    const d: CharacterDesign = stuff ? { ...design, skin: matter(design.skin, stuff), ...(golem ? { build: 'broad' as const } : {}) } : ghost ? { ...design, skin: blend(design.skin, '#c3dfee', 0.72), hairColor: blend(design.hairColor, '#a7cfe4', 0.6), colors: design.colors.map(c => blend(c, '#a9d0e6', 0.55)) } : design;
    this.design = design;
    this.ghost = ghost;
    this.luck = (hash(d.id) % 1000) / 1000;
    this.blink = new Blink(this.luck);
    this.ids = ids;
    this.held = d.held;
    this.wardrobe = new Wardrobe(shared);
    const b = (this.body = measure(d));
    this.height = b.H * (d.hair === 'bald' ? 1 : 1.04);
    this.girth = b.shoulderX * 1.15;
    this.pace = { walk: (b.hipY - b.ankleY) * 1.1, run: (b.hipY - b.ankleY) * 3 };
    this.rig = new Rig(b, d.accessories.includes('sword-hip') ? B.HIPS : B.CHEST);
    this.pendulum = new Chain([b.hh * 0.6], { stiff: 70, loose: 2.4 });

    const main = new Mesher({ ids }), t = new Tailor(main, b), skull = makeSkull(b), sheer = new Tailor(new Mesher({ ids }), b), skin = new Tailor(new Mesher({ ids }), b);
    const naked = golem || (d.species === 'robot' && CHASSIS.has(d.outfit));
    main.knead = sheer.m.knead = skin.m.knead = b.hh * 0.075;
    main.bind(B.HIPS);
    sheer.m.bind(B.CHEST);
    let bare: Bare = { arm: 0, leg: b.hipY, feet: true, chest: true }, tones = { a: d.colors[0] ?? '#6b5a48', b: d.colors[1] ?? '#4a4038', c: d.colors[2] ?? '#a8473e' };
    if (!naked) { const worn = buildOutfit(t, d); bare = worn; tones = { a: worn.kit.a, b: worn.kit.b, c: worn.kit.c }; }
    this.tones = tones;
    const under: Under = { t, skull, d, bare, naked };
    if (d.species === 'skeleton') bones(under);
    else if (d.species === 'robot') machine(under);
    else if (golem) rock(under);
    else flesh(under);
    buildFace(skin, skull, d, this.luck, ids.take());
    if (d.species === 'human' || ghost) {
      const own = Array.from({ length: 7 }, () => ids.take());
      buildHair(t, skull, d, COVERS[d.headwear], own);
      buildBeard(t, skull, d, own);
    }
    buildGear(t, sheer, skull, d, tones);

    this.face = new Face(d, FACES[d.species] ?? 'person');
    this.group.add(this.inner);
    this.inner.add(...this.rig.bones);
    this.solid = this.wardrobe.material({ translucent: ghost });
    const painted = this.wardrobe.material({ face: this.face.texture, translucent: ghost });
    if (ghost) for (const m of [main, skin.m]) for (let i = 1; i < m.infos.length; i += 4) m.infos[i] = Math.max(m.infos[i], 0.5);
    for (const [m, material] of [[main, this.solid], [skin.m, painted], [sheer.m, null]] as [Mesher, ShaderMaterial | null][]) {
      if (!m.count) continue;
      const geometry = this.wardrobe.geometry(m.build());
      // What is behind a ghost shows through it, but its own insides do not.
      // A hair behind the surface, or two programs that round differently would hide it from itself.
      if (ghost && material) { const depth = this.wardrobe.material({ translucent: true }); Object.assign(depth, { colorWrite: false, depthWrite: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }); this.skinned(geometry, depth, 1, false); }
      this.skinned(geometry, material ?? this.wardrobe.material({ translucent: true, double: true }), ghost || !material ? 2 : 0, Boolean(material) && !ghost);
    }
    if (ghost) for (const m of this.wardrobe.materials) (m.uniforms.uVeil.value as Vector2).set(b.H * 0.02, b.H * 0.46);
    this.face.paint(this.mood);
    this.pose('stand', true);
  }

  get materials(): ShaderMaterial[] {
    return this.wardrobe.materials;
  }

  private skinned(geometry: BufferGeometry, material: ShaderMaterial, order: number, casts: boolean): void {
    const mesh = new SkinnedMesh(geometry, material);
    this.inner.add(mesh);
    mesh.bind(this.rig.skeleton, mesh.matrixWorld);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    if (casts) mesh.layers.enable(CASTS);
  }

  /* ---- orders ---- */

  pose(id: PoseId, instant = false): void {
    if (id === this.poseId && !instant) return;
    this.from.set(this.now);
    this.poseId = id;
    this.since = 0;
    this.span = 3.2 / (POSE_KINDS[id].speed ?? 6.5);
    this.mixed = instant ? 1 : 0;
    this.equip();
  }

  feel(id: EmotionId, instant = false): void {
    this.feeling = id;
    this.feelingSpeed = id === 'surprised' || id === 'afraid' || id === 'furious' ? 16 : 7;
    if (instant) blendFace(this.mood, EXPRESSIONS[id], 1);
  }

  get laden(): boolean { return this.thing !== null; }

  hold(id: HeldId): void {
    if (id === this.held && this.thing) return;
    this.held = id;
    this.equip();
  }

  /** Builds or swaps the object in the hands. */
  private equip(): void {
    this.rig.drawn = this.held === 'sword' || this.held === 'katana' || this.held === 'jian' || this.held === 'greatsword';
    const reading = this.poseId === 'read', id: HeldShape = reading ? (this.held === 'scroll' ? 'scroll-open' : this.held === 'letter' || this.held === 'phone' ? this.held : 'book-open') : this.held;
    if (this.thing?.id === id) return;
    if (this.thing) { this.inner.remove(this.thing.mesh); this.thing.mesh.geometry.dispose(); this.thing = null; }
    if (id === 'none') return;
    const m = new Mesher({ ids: this.ids });
    m.knead = this.body.hh * 0.075;
    const left = LEFT.has(this.held), item = buildHeld(m, id, this.body.hh, left ? 1 : -1, this.tones.a, this.tones.c);
    if (!m.count) return;
    const mesh = this.wardrobe.mesh(this.inner, m.build(), this.solid, !this.ghost);
    this.thing = { id, item, mesh, left };
  }

  private sitOn(): number {
    if (this.seat !== null) return this.seat;
    if (!this.bench) {
      const def: PropDesign = PROPS[this.stool], m = new Mesher({ ids: this.ids });
      m.object().parts(parseParts([...def.parts]));
      this.benchHeight = def.seat?.[0] ?? 0.46;
      this.bench = this.wardrobe.mesh(this.group, m.build(), this.solid, !this.ghost);
      this.bench.position.z = -(def.seat?.[1] ?? 0);
    }
    return this.benchHeight;
  }

  /* ---- life ---- */

  update(i: PuppetInput): void {
    const { body: b, rig, now, goal } = this, dt = i.dt, leg = b.hipY - b.ankleY;
    this.since += dt;
    this.mixed = Math.min(1, this.mixed + dt / this.span);
    const kind = POSE_KINDS[this.poseId], needs = this.poseId === 'sit', seated = needs || (this.seat !== null && !OWN_LEGS.has(this.poseId));
    const height = seated ? this.sitOn() : 0;
    if (this.bench) this.bench.visible = needs && this.seat === null;
    const c: PoseContext = { since: this.since, time: i.time + this.luck * 20, held: this.held, luck: this.luck, seat: (height + b.hh * 0.36 - b.hipY) / leg };
    writePose(goal, this.poseId, c);
    if (seated && !needs) {
      writePose(this.legs, 'sit', c);
      for (const [from, n] of [[P.HIP, 3], [P.LEAN, 3], [P.FR, 16]] as const) for (let k = from; k < from + n; k++) goal[k] = this.legs[k];
    }
    if ((this.poseId === 'sit-floor' || this.poseId === 'meditate') && LONG_SKIRTS.has(this.design.outfit)) {
      // Crossed legs would turn the cloth into a drum: they sit on their heels.
      writePose(this.legs, 'kneel', c);
      for (const [from, n] of [[P.HIP, 3], [P.FR, 16]] as const) for (let k = from; k < from + n; k++) goal[k] = this.legs[k];
      goal[P.HIP + 1] = -0.66;
    }
    // In a close-up they look down just enough.
    const down = goal[P.LEAN] + goal[P.SPINE] + goal[P.HEAD], most = this.poseId === 'weep' ? 34 : 24;
    if (i.near && down > most && this.poseId !== 'lie') for (const k of [P.LEAN, P.SPINE, P.HEAD]) goal[k] *= most / down;
    this.gesticulate(goal, i);
    const k = ease(this.mixed);
    for (let n = 0; n < POSE_SIZE; n++) now[n] = mix(this.from[n], goal[n], k);

    // Eyes arrive first, the head follows and does not always finish the turn.
    const limit = kind.look ?? 0.85, pitch = clamp(i.look[0], -38, 38) * limit, yaw = clamp(i.look[1], -78, 78) * limit, slow = dt > 0 && !i.cut ? 1 - Math.exp(-5.5 * dt) : 1;
    this.look[0] += (pitch * 0.75 - this.look[0]) * slow;
    this.look[1] += (yaw * 0.78 - this.look[1]) * slow;
    const beat = Math.floor(i.time * 0.7 + this.luck * 9), dart = noise2(beat * 3.7, this.luck * 50) * 0.16;
    const gazeX = clamp((yaw - this.look[1]) / 24, -1, 1) + dart, gazeY = clamp((pitch - this.look[0]) / 24, -1, 1) + dart * 0.4;
    const nod = i.speaking ? noise2(i.time * 2.1, this.luck * 30) * 5 : 0;
    blendFace(this.mood, EXPRESSIONS[this.feeling], dt > 0 ? 1 - Math.exp(-this.feelingSpeed * dt) : 1);
    this.face.paint(this.mood, clamp(gazeX, -1, 1), clamp(gazeY, -1, 1), this.feeling === 'calm' && RESTING.has(this.poseId) ? 1 : i.still ? 0 : this.blink.at(i.time + this.luck * 11), i.talk, (i.grain ?? 999) * b.hh);

    const flying = this.poseId === 'fly', busy = this.poseId === 'run' || this.poseId === 'attack' ? 3 : 1;
    rig.solve(now, { look: [this.look[0] + nod, this.look[1]], breath: Math.sin(i.time * 1.5 * busy + this.luck * 6), dt, time: i.time + this.luck * 13, wind: i.wind, flap: flying ? Math.sin(i.time * 5.2) : Math.sin(i.time * 1.1 + this.luck * 5) * 0.16 - 0.1 });
    const fall = now[P.FALL];
    this.inner.rotation.x = -fall * Math.PI * 0.5;
    this.inner.position.set(0, fall * (b.girth(b.chestY)[2] + b.hh * 0.05), fall * b.H * 0.5);
    this.carry(dt);
    this.group.updateWorldMatrix(true, true);
  }

  /** Hands that talk, when they have nothing else to do. */
  private gesticulate(p: Float32Array, i: PuppetInput): void {
    const wanted = i.speaking && TALKING.has(this.poseId) ? 1 : 0;
    this.gestures += (wanted - this.gestures) * (1 - Math.exp(-3.4 * i.dt));
    if (this.gestures < 0.01) return;
    const n = (k: number, speed = 0.9): number => noise2(i.time * speed + this.luck * 60, k * 7.3);
    for (const s of SIDES) {
      const right = s < 0, o = right ? P.R : P.L;
      if (this.held !== 'none' && right !== LEFT.has(this.held)) continue;
      const w = this.gestures * smoothstep(-0.25, 0.35, n(right ? 1 : 2, 0.45) + (right ? 0.22 : -0.02));
      const to = [0.08 + n(3 + s) * 0.16, -0.5 + n(6 + s, 1.5) * 0.14, 0.46 + n(9 + s) * 0.12, 0.7, -0.6, -0.7, 0.45, 0.7, 0.45 + n(12 + s) * 0.4, 0.2 + 0.18 * n(15 + s)];
      for (let k = 0; k < 10; k++) p[o + k] = mix(p[o + k], to[k], w);
    }
  }

  private grip(left: boolean, out: Vector3): Vector3 {
    const s = left ? 1 : -1, bone = this.rig.bones[left ? B.HAND_L : B.HAND_R], h = this.body.hand;
    return out.set(-s * 0.12 * h, -0.36 * h, 0).applyQuaternion(bone.quaternion).add(bone.position);
  }

  private carry(dt: number): void {
    const thing = this.thing;
    if (!thing) return;
    const { mesh, item, left } = thing, bones = this.rig.bones;
    if (item.attach === 'both') {
      const l = this.grip(true, a0), r = this.grip(false, a1), head = bones[B.HEAD].position;
      mesh.position.copy(l).add(r).multiplyScalar(0.5).y += this.body.hh * 0.06;
      // Pages face the eyes, their edge runs from hand to hand.
      a2.subVectors(head, mesh.position).addScaledVector(a3.subVectors(l, r).normalize(), -a2.dot(a3)).normalize();
      aim(mesh.quaternion, a2.negate(), a3.copy(FRONT).applyQuaternion(bones[B.CHEST].quaternion));
      return;
    }
    this.grip(left, mesh.position);
    if (item.attach === 'hand') { mesh.quaternion.copy(bones[left ? B.HAND_L : B.HAND_R].quaternion).multiply(HALF); return; }
    if (thing.id === 'cane') { mesh.quaternion.identity(); mesh.scale.y = Math.max(0.3, mesh.position.y / (this.body.hh * 3.4)); return; }
    this.pendulum.step(mesh.position, dt, (_i, out) => out.copy(DOWN), STILL);
    aim(mesh.quaternion, a0.subVectors(this.pendulum.nodes[0], mesh.position), FRONT);
  }

  anchor(id: AnchorId, out: Vector3): Vector3 {
    const bones = this.rig.bones, b = this.body, head = bones[B.HEAD], centre = b.headY - this.rig.bind[B.HEAD].y;
    if (id === 'head') out.set(0, centre, 0).applyQuaternion(head.quaternion).add(head.position);
    else if (id === 'top') out.set(0, centre + b.hh * (0.62 + (RISE[this.design.headwear] ?? 0)), 0).applyQuaternion(head.quaternion).add(head.position);
    else if (id === 'eyes' || id === 'nose') out.set(0, centre - b.hh * 0.05, b.headF).applyQuaternion(head.quaternion).add(head.position);
    else if (id === 'chest') out.set(0, b.hh * 0.4, 0).applyQuaternion(bones[B.CHEST].quaternion).add(bones[B.CHEST].position);
    else if (id === 'feet') out.copy(bones[B.FOOT_L].position).add(bones[B.FOOT_R].position).multiplyScalar(0.5).setY(0);
    else if (id === 'held' && this.thing) out.copy(this.thing.mesh.position);
    else this.grip(id === 'offhand', out);
    return (this.inner as Object3D).localToWorld(out);
  }

  limbs(): Limb[] {
    const chest = this.anchor('chest', new Vector3()), out: Limb[] = (['hand', 'offhand'] as const).map(id => ({ from: chest, to: this.anchor(id, new Vector3()), held: false }));
    const mesh = this.thing?.mesh;
    if (mesh) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const { min, max } = mesh.geometry.boundingBox!;
      if (max.y - min.y > 0.5) out.push({ from: mesh.localToWorld(new Vector3(0, min.y, 0)), to: mesh.localToWorld(new Vector3(0, max.y, 0)), held: true });
    }
    return out;
  }

  lamp(): Lamp | null {
    const light = this.thing?.item.light;
    if (!light || !this.thing) return null;
    return { at: this.thing.mesh.localToWorld(new Vector3(...light.at)), color: light.color, power: light.power };
  }

  dispose(): void {
    this.thing?.mesh.geometry.dispose();
    this.wardrobe.dispose();
    this.face.dispose();
    this.rig.dispose();
  }
}
