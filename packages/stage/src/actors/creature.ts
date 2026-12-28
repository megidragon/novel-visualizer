/** Everything that is not a person: a body with its own bones and its own idea of what "sit" or "attack" means. */
import { Bone, Group, Matrix4, Quaternion, Skeleton, SkinnedMesh, Vector3, type ShaderMaterial } from 'three';
import { hash, type CharacterDesign, type EmotionId, type HeldId, type PoseId } from '@nv/core';
import { CASTS } from '../gfx/composer.ts';
import { Mesher, type Ids, type P3 } from '../gfx/mesher.ts';
import { clamp, mix } from '../gfx/noise.ts';
import type { WorldUniforms } from '../gfx/world-material.ts';
import { Blink, RESTING, Wardrobe, type AnchorId, type Lamp, type Limb, type Puppet, type PuppetInput } from './puppet.ts';

/** What an animal can say with its face. */
export interface Humour {
  /** 1 pricked, 0 relaxed, -1 flat against the neck. */
  ears: number;
  /** 0 open eyes, 1 closed. */
  lids: number;
  jaw: number;
  /** Degrees the head hangs. */
  head: number;
  /** Degrees the tail rises. */
  tail: number;
  wag: number;
}

const CALM: Humour = { ears: 0.55, lids: 0.12, jaw: 0, head: 0, tail: 0, wag: 0.25 };
export const HUMOURS: Record<EmotionId, Humour> = {
  neutral: CALM,
  happy: { ears: 0.8, lids: 0.05, jaw: 0.38, head: -4, tail: 26, wag: 1 },
  laughing: { ears: 0.6, lids: 0.6, jaw: 0.6, head: -8, tail: 30, wag: 1.2 },
  tender: { ears: 0.2, lids: 0.4, jaw: 0, head: 6, tail: 6, wag: 0.5 },
  sad: { ears: -0.5, lids: 0.45, jaw: 0, head: 20, tail: -28, wag: 0 },
  crying: { ears: -0.7, lids: 0.65, jaw: 0.3, head: 14, tail: -30, wag: 0 },
  angry: { ears: -0.6, lids: 0.32, jaw: 0.28, head: 8, tail: 14, wag: 0.1 },
  furious: { ears: -1, lids: 0.22, jaw: 0.75, head: 6, tail: 26, wag: 0.1 },
  afraid: { ears: -1, lids: -0.2, jaw: 0.15, head: 12, tail: -46, wag: 0.1 },
  surprised: { ears: 1, lids: -0.25, jaw: 0.25, head: -10, tail: 16, wag: 0 },
  determined: { ears: 0.9, lids: 0.28, jaw: 0, head: 0, tail: 8, wag: 0 },
  smug: { ears: 0.4, lids: 0.5, jaw: 0.1, head: -7, tail: 18, wag: 0.4 },
  suspicious: { ears: 0.1, lids: 0.45, jaw: 0, head: 9, tail: -4, wag: 0.05 },
  tired: { ears: -0.2, lids: 0.65, jaw: 0, head: 16, tail: -20, wag: 0 },
  pained: { ears: -0.8, lids: 0.7, jaw: 0.4, head: 12, tail: -24, wag: 0 },
  calm: { ears: 0.3, lids: 0.36, jaw: 0, head: 2, tail: -4, wag: 0.05 },
};

export interface Moment {
  since: number;
  time: number;
  dt: number;
  /** 0..1, how different this one is from the next. */
  luck: number;
  look: readonly [pitch: number, yaw: number];
  humour: Humour;
  /** 0..1, mouth of somebody who speaks. */
  talk: number;
  wind: number;
}

/** A species: its skeleton, its shape and its repertoire. */
export interface Anatomy {
  /** Rest position of every bone. */
  bind: P3[];
  height: number;
  girth: number;
  pace: { walk: number; run: number };
  /** Numbers in a pose. */
  size: number;
  speed?: (pose: PoseId) => number;
  build(m: Mesher, sheer: Mesher): void;
  write(out: Float32Array, pose: PoseId, c: Moment): void;
  solve(p: Float32Array, bones: Bone[], c: Moment): void;
  anchors: Record<Exclude<AnchorId, 'held'>, [bone: number, x: number, y: number, z: number]>;
  /** Where its face is best seen from, in degrees from straight ahead. */
  side?: number;
  /** Height of the face, when it is most of the body. */
  visage?: number;
  /** Light of its own. */
  lamp?: { color: string; power: number };
  translucent?: boolean;
  /** How solid the translucent part is at its thinnest, 0..1. */
  body?: number;
}

const ease = (t: number): number => t * t * (3 - 2 * t);

export class Creature implements Puppet {
  readonly group = new Group();
  readonly design: CharacterDesign;
  readonly height: number;
  readonly girth: number;
  readonly reach: number;
  readonly side: number;
  readonly visage: number;
  readonly pace: { walk: number; run: number };
  seat: number | null = null;

  private readonly anatomy: Anatomy;
  private readonly bones: Bone[] = [];
  private readonly skeleton: Skeleton;
  private readonly wardrobe: Wardrobe;
  private readonly luck: number;
  private readonly blink: Blink;
  private readonly from: Float32Array;
  private readonly goal: Float32Array;
  private readonly now: Float32Array;
  private readonly humour: Humour = { ...CALM };
  private readonly look: [number, number] = [0, 0];
  private feeling: EmotionId = 'neutral';
  private poseId: PoseId = 'stand';
  private since = 0;
  private mixed = 1;
  private span = 0.5;

  constructor(design: CharacterDesign, anatomy: Anatomy, shared: WorldUniforms, ids: Ids) {
    this.design = design;
    this.anatomy = anatomy;
    this.height = anatomy.height;
    this.girth = anatomy.girth;
    const [bone, , , ahead] = anatomy.anchors.nose;
    this.reach = anatomy.bind[bone][2] + ahead;
    this.side = anatomy.side ?? 0;
    this.visage = anatomy.visage ?? 0;
    this.pace = anatomy.pace;
    this.luck = (hash(design.id) % 1000) / 1000;
    this.blink = new Blink(this.luck);
    this.wardrobe = new Wardrobe(shared);
    this.from = new Float32Array(anatomy.size);
    this.goal = new Float32Array(anatomy.size);
    this.now = new Float32Array(anatomy.size);
    const inverse: Matrix4[] = [];
    for (const p of anatomy.bind) {
      const bone = new Bone();
      bone.position.set(...p);
      this.bones.push(bone);
      inverse.push(new Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
    }
    this.group.add(...this.bones);
    this.skeleton = new Skeleton(this.bones, inverse);
    const main = new Mesher({ ids }), sheer = new Mesher({ ids });
    main.knead = sheer.knead = Math.min(anatomy.height * 0.045, anatomy.girth * 0.12);
    main.bind(0);
    sheer.bind(0);
    anatomy.build(main, sheer);
    this.wear(main, this.wardrobe.material(), 0, true);
    const veil = this.wardrobe.material({ translucent: true });
    veil.uniforms.uBody.value = anatomy.body ?? 0.35;
    this.wear(sheer, veil, 2, false);
    this.pose('stand', true);
  }

  private wear(m: Mesher, material: ShaderMaterial, order: number, casts: boolean): void {
    if (!m.count) return;
    const mesh = new SkinnedMesh(this.wardrobe.geometry(m.build()), material);
    this.group.add(mesh);
    mesh.bind(this.skeleton, mesh.matrixWorld);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    if (casts) mesh.layers.enable(CASTS);
  }

  get materials(): ShaderMaterial[] {
    return this.wardrobe.materials;
  }

  pose(id: PoseId, instant = false): void {
    if (id === this.poseId && !instant) return;
    this.from.set(this.now);
    this.poseId = id;
    this.since = 0;
    this.span = this.anatomy.speed?.(id) ?? (id === 'attack' || id === 'recoil' ? 0.16 : id === 'run' ? 0.3 : 0.55);
    this.mixed = instant ? 1 : 0;
  }

  feel(id: EmotionId, instant = false): void {
    this.feeling = id;
    if (instant) Object.assign(this.humour, HUMOURS[id]);
  }

  hold(_id: HeldId): void {}
  readonly laden = false;

  update(i: PuppetInput): void {
    const { now, goal, from, humour } = this, dt = i.dt;
    this.since += dt;
    this.mixed = Math.min(1, this.mixed + dt / this.span);
    const to = HUMOURS[this.feeling], q = dt > 0 ? 1 - Math.exp(-6 * dt) : 1, slow = dt > 0 && !i.cut ? 1 - Math.exp(-4.5 * dt) : 1;
    for (const k of Object.keys(to) as (keyof Humour)[]) humour[k] += (to[k] - humour[k]) * q;
    this.look[0] += (clamp(i.look[0], -45, 45) - this.look[0]) * slow;
    this.look[1] += (clamp(i.look[1], -95, 95) - this.look[1]) * slow;
    const c: Moment = { since: this.since, time: i.time + this.luck * 17, dt, luck: this.luck, look: this.look, humour: { ...humour, lids: this.feeling === 'calm' && RESTING.has(this.poseId) ? 1 : Math.max(humour.lids, i.still ? 0 : this.blink.at(i.time + this.luck * 11)) }, talk: i.talk, wind: i.wind };
    this.anatomy.write(goal, this.poseId, c);
    const k = ease(this.mixed);
    for (let n = 0; n < goal.length; n++) now[n] = mix(from[n], goal[n], k);
    this.anatomy.solve(now, this.bones, c);
    this.group.updateWorldMatrix(true, true);
  }

  anchor(id: AnchorId, out: Vector3): Vector3 {
    if (id === 'feet') return this.group.localToWorld(out.set(0, 0, 0));
    const [bone, x, y, z] = this.anatomy.anchors[id === 'held' ? 'head' : id], b = this.bones[bone];
    out.set(x, y, z).applyQuaternion(b.quaternion).add(b.position);
    return this.group.localToWorld(out);
  }

  /** A dragon that lowers its head may cover whoever it talks to. */
  limbs(): Limb[] {
    const chest = this.anchor('chest', new Vector3()), head = this.anchor('head', new Vector3()), nose = this.anchor('nose', new Vector3()), thick = Math.min(0.4, head.distanceTo(nose) * 0.35);
    return thick < 0.04 ? [] : [{ from: chest, to: head, held: false, thick }, { from: head, to: nose, held: false, thick }];
  }

  lamp(): Lamp | null {
    const l = this.anatomy.lamp;
    return l ? { at: this.anchor('chest', new Vector3()), ...l } : null;
  }

  dispose(): void {
    this.skeleton.dispose();
    this.wardrobe.dispose();
  }
}

/* ---- shared tools ---- */

const RAD = Math.PI / 180;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), q0 = new Quaternion();
/** Turns a rotation further: pitch (+ nose down), yaw (+ to their left), roll. */
export function twist(q: Quaternion, pitch: number, yaw = 0, roll = 0): Quaternion {
  if (yaw) q.multiply(q0.setFromAxisAngle(Y, yaw * RAD));
  if (pitch) q.multiply(q0.setFromAxisAngle(X, pitch * RAD));
  if (roll) q.multiply(q0.setFromAxisAngle(Z, roll * RAD));
  return q;
}

/** Colours of a creature: what the book says, or what nature says. */
export function coat(d: CharacterDesign, nature: [string, string, string]): [string, string, string] {
  return [d.colors[0] ?? nature[0], d.colors[1] ?? nature[1], d.colors[2] ?? nature[2]];
}
