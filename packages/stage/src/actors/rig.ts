/**
 * The skeleton of a person.
 *
 * Poses only say where hands and feet go and how the spine bends; elbows and
 * knees are solved. Because a pose is a short list of numbers, any pose melts
 * into any other. Cloth, hair and tails hang from chains that lag behind.
 */
import { Bone, Euler, Matrix4, Quaternion, Skeleton, Vector3 } from 'three';
import { clamp, noise2 } from '../gfx/noise.ts';
import type { Body } from './body.ts';

export const B = {
  HIPS: 0, SPINE: 1, CHEST: 2, NECK: 3, HEAD: 4,
  UARM_L: 5, FARM_L: 6, HAND_L: 7, FING_L: 8, TIPS_L: 9, INDEX_L: 10,
  UARM_R: 11, FARM_R: 12, HAND_R: 13, FING_R: 14, TIPS_R: 15, INDEX_R: 16,
  THIGH_L: 17, SHIN_L: 18, FOOT_L: 19, THIGH_R: 20, SHIN_R: 21, FOOT_R: 22,
  SLEEVE_L: 23, SLEEVE_R: 24,
  CAPE1: 25, CAPE2: 26, CAPE3: 27,
  HAIR1: 28, HAIR2: 29, SIDE_L1: 30, SIDE_L2: 31, SIDE_R1: 32, SIDE_R2: 33,
  TAIL1: 34, TAIL2: 35, TAIL3: 36, WING_L: 37, WING_R: 38,
  INTIP_L: 39, INTIP_R: 40,
  /** What sticks out of a scabbard. */
  HILT: 41,
} as const;
export const BONES = 42;

/** Where things are in the list of numbers that makes a pose. */
export const P = { HIP: 0, LEAN: 3, SPINE: 6, HEAD: 9, R: 12, L: 22, FR: 32, FL: 35, TR: 38, TL: 40, KR: 42, KL: 45, FALL: 48 } as const;
export const POSE_SIZE = 49;
/** Inside each arm: position 0..2, elbow 3..5, thumb 6..8, curl 9. */
export type PoseVector = Float32Array;

const DOWN = new Vector3(0, -1, 0);
const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3();
const basisX = new Vector3(), basisY = new Vector3(), basisZ = new Vector3(), basisM = new Matrix4();
const euler = new Euler(0, 0, 0, 'YXZ');
const RAD = Math.PI / 180;

const turn = (out: Quaternion, pitch: number, yaw: number, roll: number): Quaternion => out.setFromEuler(euler.set(pitch * RAD, yaw * RAD, roll * RAD, 'YXZ'));

/** Rotation that sends the resting limb (hanging down, facing +Z) along `dir`, its front towards `front`. */
export function aim(out: Quaternion, dir: Vector3, front: Vector3): Quaternion {
  basisY.copy(dir).negate().normalize();
  basisZ.copy(front).addScaledVector(basisY, -front.dot(basisY));
  if (basisZ.lengthSq() < 1e-6) basisZ.set(basisY.y, basisY.z, basisY.x).addScaledVector(basisY, -(basisY.y * basisY.x + basisY.z * basisY.y + basisY.x * basisY.z));
  basisZ.normalize();
  basisX.crossVectors(basisY, basisZ);
  return out.setFromRotationMatrix(basisM.makeBasis(basisX, basisY, basisZ));
}

/** Same, but `front` is exact and the limb direction gives way. */
function aimFront(out: Quaternion, dir: Vector3, front: Vector3, spare: Vector3): Quaternion {
  basisZ.copy(front).normalize();
  basisY.copy(dir).addScaledVector(spare, 0.3).negate();
  basisY.addScaledVector(basisZ, -basisY.dot(basisZ));
  if (basisY.lengthSq() < 1e-4) basisY.copy(spare).negate().addScaledVector(basisZ, spare.dot(basisZ));
  basisY.normalize();
  basisX.crossVectors(basisY, basisZ);
  return out.setFromRotationMatrix(basisM.makeBasis(basisX, basisY, basisZ));
}

/** Joint between two bones of known length. Returns the middle joint; `end` is moved within reach. */
export function bend(start: Vector3, end: Vector3, pole: Vector3, a: number, b: number, middle: Vector3): Vector3 {
  const d = v1.subVectors(end, start), reach = (a + b) * 0.999;
  let l = d.length();
  if (l < 1e-5) d.set(0, -1, 0);
  else d.multiplyScalar(1 / l);
  l = clamp(l, Math.abs(a - b) + 0.01, reach);
  end.copy(start).addScaledVector(d, l);
  const along = (a * a + l * l - b * b) / (2 * l), out = Math.sqrt(Math.max(0, a * a - along * along));
  const w = v2.copy(pole).addScaledVector(d, -pole.dot(d));
  if (w.lengthSq() < 1e-6) w.set(0, 0, 1).addScaledVector(d, -d.z);
  w.normalize();
  pole.copy(w);
  return middle.copy(start).addScaledVector(d, along).addScaledVector(w, out);
}

/** A string of bones that hangs, swings and catches the wind. */
export class Chain {
  readonly nodes: Vector3[];
  private readonly speed: Vector3[];
  private readonly lengths: number[];
  private readonly stiff: number;
  private readonly loose: number;
  private ready = false;

  constructor(lengths: number[], options: { stiff?: number; loose?: number } = {}) {
    this.lengths = lengths;
    this.nodes = lengths.map(() => new Vector3());
    this.speed = lengths.map(() => new Vector3());
    this.stiff = options.stiff ?? 60;
    this.loose = options.loose ?? 9;
  }

  /** `rest(i, out)` gives the resting direction of link i. `limit` pushes nodes out of the body. */
  step(anchor: Vector3, dt: number, rest: (i: number, out: Vector3) => void, wind: Vector3, limit?: (p: Vector3, i: number) => void): void {
    const h = Math.min(dt, 0.05);
    let from = anchor;
    for (let i = 0; i < this.nodes.length; i++) {
      const p = this.nodes[i], s = this.speed[i], l = this.lengths[i];
      rest(i, v3);
      v4.copy(from).addScaledVector(v3.normalize(), l);
      if (!this.ready || p.distanceToSquared(v4) > 4) { p.copy(v4); s.set(0, 0, 0); }
      else {
        s.addScaledVector(v3.subVectors(v4, p), (this.stiff / (1 + i * 0.7)) * h).addScaledVector(wind, h * (1 + i));
        s.multiplyScalar(Math.exp(-this.loose * h));
        p.addScaledVector(s, h);
      }
      limit?.(p, i);
      v3.subVectors(p, from);
      const d = v3.length() || 1;
      p.copy(from).addScaledVector(v3, l / d);
      from = p;
    }
    this.ready = true;
  }
}

export interface RigInput {
  /** Extra turn of the head towards what is being looked at, degrees: [pitch, yaw]. */
  look: [number, number];
  breath: number;
  dt: number;
  time: number;
  wind: number;
  flap: number;
}

export class Rig {
  readonly bones: Bone[] = [];
  readonly skeleton: Skeleton;
  readonly body: Body;
  private readonly cape: Chain;
  private readonly hair: Chain;
  private readonly sideL: Chain;
  private readonly sideR: Chain;
  private readonly tail: Chain;
  private readonly wristL = new Vector3();
  private readonly wristR = new Vector3();
  private readonly swingL = new Vector3();
  private readonly swingR = new Vector3();
  /** Points of the bind pose, one per bone. */
  readonly bind: Vector3[];
  private readonly wind = new Vector3();
  /** The sword is in the hand, so its scabbard is empty. */
  drawn = false;
  private readonly belt: number;

  /** `belt` is the bone that carries the scabbard. */
  constructor(body: Body, belt: number = B.CHEST) {
    this.body = body;
    this.belt = belt;
    const b = body, bind = Array.from({ length: BONES }, () => new Vector3());
    const set = (i: number, x: number, y: number, z: number): void => void bind[i].set(x, y, z);
    set(B.HIPS, 0, b.hipY, 0);
    set(B.SPINE, 0, b.spineY, 0);
    set(B.CHEST, 0, b.chestY, 0);
    set(B.NECK, 0, b.neckY, -b.hh * 0.02);
    set(B.HEAD, 0, b.H - b.hh * 0.86, -b.hh * 0.02);
    for (const s of [1, -1]) {
      const o = s > 0 ? 0 : B.UARM_R - B.UARM_L, x = s * b.shoulderX;
      set(B.UARM_L + o, x, b.armY, 0);
      set(B.FARM_L + o, x, b.armY - b.upper, 0);
      const wrist = b.armY - b.upper - b.fore;
      set(B.HAND_L + o, x, wrist, 0);
      set(B.FING_L + o, x, wrist - b.hand * 0.46, 0);
      set(B.TIPS_L + o, x, wrist - b.hand * 0.72, 0);
      set(B.INDEX_L + o, x, wrist - b.hand * 0.46, 0);
      set(s > 0 ? B.INTIP_L : B.INTIP_R, x, wrist - b.hand * 0.72, 0);
      const k = s > 0 ? 0 : B.THIGH_R - B.THIGH_L;
      set(B.THIGH_L + k, s * b.hipX, b.hipY, 0);
      set(B.SHIN_L + k, s * b.hipX, b.kneeY, 0);
      set(B.FOOT_L + k, s * b.hipX, b.ankleY, 0);
      set(s > 0 ? B.SLEEVE_L : B.SLEEVE_R, x, wrist, 0);
      set(s > 0 ? B.SIDE_L1 : B.SIDE_R1, s * b.headW * 1.05, b.headY + b.hh * 0.12, -b.hh * 0.12);
      set(s > 0 ? B.SIDE_L2 : B.SIDE_R2, s * b.headW * 1.05, b.headY - b.hh * 0.62, -b.hh * 0.12);
      set(s > 0 ? B.WING_L : B.WING_R, s * b.hh * 0.16, b.shoulderY - b.hh * 0.18, -b.girth(b.shoulderY - b.hh * 0.2)[2]);
    }
    const back = b.girth(b.shoulderY - b.hh * 0.1)[2], long = b.shoulderY - b.hh * 0.1;
    set(B.CAPE1, 0, long, -back);
    set(B.CAPE2, 0, long * 0.68, -back);
    set(B.CAPE3, 0, long * 0.36, -back);
    set(B.HAIR1, 0, b.headY + b.hh * 0.05, -b.headB);
    set(B.HAIR2, 0, b.headY - b.hh * 0.85, -b.headB);
    set(B.TAIL1, 0, b.hipY + b.hh * 0.1, -b.girth(b.hipY)[2] * 0.9);
    set(B.TAIL2, 0, b.hipY + b.hh * 0.1, -b.girth(b.hipY)[2] * 0.9 - b.hh * 0.75);
    set(B.TAIL3, 0, b.hipY + b.hh * 0.1, -b.girth(b.hipY)[2] * 0.9 - b.hh * 1.5);
    bind[B.HILT].copy(bind[belt]);
    this.bind = bind;
    const inverse: Matrix4[] = [];
    for (let i = 0; i < BONES; i++) {
      const bone = new Bone();
      bone.position.copy(bind[i]);
      this.bones.push(bone);
      inverse.push(new Matrix4().makeTranslation(-bind[i].x, -bind[i].y, -bind[i].z));
    }
    this.skeleton = new Skeleton(this.bones, inverse);
    this.cape = new Chain([long * 0.32, long * 0.32, long * 0.36], { stiff: 46, loose: 7 });
    this.hair = new Chain([b.hh * 0.9, b.hh * 1.1], { stiff: 80, loose: 9 });
    this.sideL = new Chain([b.hh * 0.74, b.hh * 0.9], { stiff: 70, loose: 8 });
    this.sideR = new Chain([b.hh * 0.74, b.hh * 0.9], { stiff: 70, loose: 8 });
    this.tail = new Chain([b.hh * 0.75, b.hh * 0.75, b.hh * 0.75], { stiff: 50, loose: 6 });
  }

  /** Places every bone, in the space of the actor. */
  solve(p: PoseVector, input: RigInput): void {
    const { body: b, bones } = this, leg = b.hipY - b.ankleY, arm = b.upper + b.fore, dt = input.dt;
    const at = (i: number): Vector3 => bones[i].position, q = (i: number): Quaternion => bones[i].quaternion;

    at(B.HIPS).set(p[P.HIP] * leg, b.hipY + p[P.HIP + 1] * leg, p[P.HIP + 2] * leg);
    turn(q(B.HIPS), p[P.LEAN], p[P.LEAN + 1], p[P.LEAN + 2]);
    const half = turn(QA, p[P.SPINE] * 0.5 - input.breath * 0.5, p[P.SPINE + 1] * 0.5, p[P.SPINE + 2] * 0.5);
    at(B.SPINE).set(0, b.spineY - b.hipY, 0).applyQuaternion(q(B.HIPS)).add(at(B.HIPS));
    q(B.SPINE).copy(q(B.HIPS)).multiply(half);
    at(B.CHEST).set(0, b.chestY - b.spineY, 0).applyQuaternion(q(B.SPINE)).add(at(B.SPINE));
    q(B.CHEST).copy(q(B.SPINE)).multiply(half);
    const chest = q(B.CHEST);
    at(B.NECK).copy(this.bind[B.NECK]).sub(this.bind[B.CHEST]).applyQuaternion(chest).add(at(B.CHEST));
    const pitch = p[P.HEAD] + input.look[0], yaw = p[P.HEAD + 1] + input.look[1];
    q(B.NECK).copy(chest).multiply(turn(QA, pitch * 0.4, yaw * 0.4, p[P.HEAD + 2] * 0.4));
    at(B.HEAD).copy(this.bind[B.HEAD]).sub(this.bind[B.NECK]).applyQuaternion(q(B.NECK)).add(at(B.NECK));
    q(B.HEAD).copy(q(B.NECK)).multiply(turn(QA, pitch * 0.6, yaw * 0.6, p[P.HEAD + 2] * 0.6));

    const forward = FWD.set(0, 0, 1).applyQuaternion(chest);
    for (const s of [1, -1]) {
      const o = s > 0 ? P.L : P.R, k = s > 0 ? 0 : B.UARM_R - B.UARM_L;
      const shoulder = at(B.UARM_L + k).set(s * b.shoulderX, b.armY - b.chestY + input.breath * b.hh * 0.006 + Math.max(0, p[o + 1]) * b.hh * 0.14, 0).applyQuaternion(chest).add(at(B.CHEST));
      // Inwards is measured in shoulders, so that two hands meet in the middle of any chest.
      const across = p[o] < 0 ? (p[o] / 0.335) * b.shoulderX : p[o] * arm;
      const hand = at(B.HAND_L + k).set(s * across, p[o + 1] * arm, p[o + 2] * arm).applyQuaternion(chest).add(shoulder);
      const pole = POLE.set(s * p[o + 3], p[o + 4], p[o + 5]).applyQuaternion(chest).normalize();
      const elbow = bend(shoulder, hand, pole, b.upper, b.fore, at(B.FARM_L + k));
      pole.negate();
      DIR.subVectors(elbow, shoulder);
      aim(q(B.UARM_L + k), DIR, pole);
      DIR.subVectors(hand, elbow).normalize();
      aim(q(B.FARM_L + k), DIR, pole);
      const thumb = THUMB.set(s * p[o + 6], p[o + 7], p[o + 8]).applyQuaternion(chest);
      aimFront(q(B.HAND_L + k), DIR, thumb, forward);
      // Fingers close around the axis that runs through the fist.
      const curl = p[o + 9], hq = q(B.HAND_L + k);
      const finger = (bone: number, base: number, angle: number, from: number): void => {
        at(bone).copy(this.bind[bone]).sub(this.bind[from]).applyQuaternion(q(from)).add(at(from));
        q(bone).copy(base === 0 ? hq : q(base)).multiply(QA.setFromAxisAngle(AXIS_Z, -s * angle));
      };
      finger(B.FING_L + k, 0, Math.min(1, curl) * 1.5, B.HAND_L + k);
      finger(B.TIPS_L + k, B.FING_L + k, Math.min(1, curl) * 1.55, B.FING_L + k);
      const index = curl > 1 ? 0.04 : curl;
      finger(B.INDEX_L + k, 0, index * 1.5, B.HAND_L + k);
      finger(s > 0 ? B.INTIP_L : B.INTIP_R, B.INDEX_L + k, index * 1.55, B.INDEX_L + k);

      // The hanging part of a wide sleeve obeys gravity, with some delay.
      const last = s > 0 ? this.wristL : this.wristR, swing = s > 0 ? this.swingL : this.swingR, sleeve = s > 0 ? B.SLEEVE_L : B.SLEEVE_R;
      if (dt > 0) swing.lerp(v3.subVectors(last, hand).multiplyScalar(Math.min(1, 0.14 / Math.max(dt, 0.008))).clampLength(0, 0.9), 1 - Math.exp(-7 * dt));
      last.copy(hand);
      const fall = v4.copy(DOWN).add(swing).normalize();
      at(sleeve).copy(hand);
      basisZ.copy(fall).negate();
      basisY.copy(DIR).negate().addScaledVector(pole, -0.35).addScaledVector(basisZ, DIR.dot(basisZ) + pole.dot(basisZ) * 0.35);
      if (basisY.lengthSq() < 1e-5) basisY.copy(pole).negate();
      basisY.addScaledVector(basisZ, -basisY.dot(basisZ)).normalize();
      basisX.crossVectors(basisY, basisZ);
      q(sleeve).setFromRotationMatrix(basisM.makeBasis(basisX, basisY, basisZ));
    }

    for (const s of [1, -1]) {
      const k = s > 0 ? 0 : B.THIGH_R - B.THIGH_L, f = s > 0 ? P.FL : P.FR, r = s > 0 ? P.TL : P.TR, n = s > 0 ? P.KL : P.KR;
      const hip = at(B.THIGH_L + k).set(s * b.hipX, 0, 0).applyQuaternion(q(B.HIPS)).add(at(B.HIPS));
      const foot = at(B.FOOT_L + k).set(s * (p[f] * leg + b.hipX), b.ankleY + p[f + 1] * leg, p[f + 2] * leg);
      turn(QB, 0, p[P.LEAN + 1], 0);
      const pole = POLE.set(s * p[n], p[n + 1], p[n + 2]).applyQuaternion(QB).normalize();
      const knee = bend(hip, foot, pole, b.hipY - b.kneeY, b.kneeY - b.ankleY, at(B.SHIN_L + k));
      DIR.subVectors(knee, hip);
      aim(q(B.THIGH_L + k), DIR, pole);
      DIR.subVectors(foot, knee);
      aim(q(B.SHIN_L + k), DIR, pole);
      turn(q(B.FOOT_L + k), p[r], s * p[r + 1] + p[P.LEAN + 1], 0);
    }

    this.hang(input);
  }

  private hang(input: RigInput): void {
    const { bones, body: b, bind } = this, { dt, time } = input;
    const at = (i: number): Vector3 => bones[i].position, q = (i: number): Quaternion => bones[i].quaternion;
    const chest = q(B.CHEST), head = q(B.HEAD), hips = q(B.HIPS), gust = 0.5 + 0.5 * noise2(time * 0.5, 3);
    const wind = this.wind.set(0.35 * input.wind * gust, 0, 0.25 * input.wind * noise2(time * 0.7, 9));
    const back = FWD.set(0, 0, -1).applyQuaternion(chest), front = v2.copy(back).negate().clone();
    const from = (bone: number, base: number, out: Vector3): Vector3 => out.copy(bind[bone]).sub(bind[base]).applyQuaternion(q(base)).add(at(base));
    const write = (chain: Chain, bonesOf: number[], anchor: Vector3, face: Vector3): void => {
      let a = anchor;
      bonesOf.forEach((bone, i) => {
        at(bone).copy(a);
        aim(q(bone), DIR.subVectors(chain.nodes[i], a), face);
        a = chain.nodes[i];
      });
    };
    // Nothing that hangs from the neck may cross the plane of the back.
    const behind = (margin: number) => (p: Vector3): void => {
      const d = v1.subVectors(p, at(B.CHEST)).dot(back);
      if (d < margin) p.addScaledVector(back, margin - d);
    };

    const anchor = from(B.CAPE1, B.CHEST, A0), depth = -bind[B.CAPE1].z;
    this.cape.step(anchor, dt, (i, out) => out.set(0, -1, 0).addScaledVector(back, 0.12 + i * 0.05), wind, behind(depth + 0.03));
    write(this.cape, [B.CAPE1, B.CAPE2, B.CAPE3], anchor, front);

    const nape = from(B.HAIR1, B.HEAD, A0), fall = v4.set(0, -1, 0).applyQuaternion(head).clone();
    this.hair.step(nape, dt, (i, out) => out.copy(fall).multiplyScalar(i ? 0.25 : 0.7).add(DOWN), wind, behind(depth + b.hh * 0.09));
    write(this.hair, [B.HAIR1, B.HAIR2], nape, front);
    for (const s of [1, -1]) {
      const chain = s > 0 ? this.sideL : this.sideR, root = from(s > 0 ? B.SIDE_L1 : B.SIDE_R1, B.HEAD, A0);
      this.wind.z += 0.02;
      chain.step(root, dt, (i, out) => out.copy(fall).multiplyScalar(0.5).add(DOWN).addScaledVector(v1.set(s, 0, 0).applyQuaternion(head), i ? 0.06 : 0.2), wind);
      write(chain, s > 0 ? [B.SIDE_L1, B.SIDE_L2] : [B.SIDE_R1, B.SIDE_R2], root, front);
    }

    const root = from(B.TAIL1, B.HIPS, A0), sway = Math.sin(time * 1.7) * 0.45;
    this.tail.step(root, dt, (i, out) => out.set(sway * (i + 1) * 0.35, i === 0 ? -0.35 : i === 1 ? 0.1 : 0.75, -1).applyQuaternion(hips), wind);
    // In the bind pose the tail points backwards, not down.
    let a = root;
    [B.TAIL1, B.TAIL2, B.TAIL3].forEach((bone, i) => {
      at(bone).copy(a);
      DIR.subVectors(this.tail.nodes[i], a);
      aim(q(bone), DIR, v1.set(0, 1, 0)).multiply(TAIL_REST);
      a = this.tail.nodes[i];
    });

    for (const s of [1, -1]) {
      const bone = s > 0 ? B.WING_L : B.WING_R;
      from(bone, B.CHEST, at(bone));
      q(bone).copy(chest).multiply(turn(QA, 0, s * (14 + input.flap * 34), s * (input.flap * 20 - 4)));
    }
    at(B.HILT).copy(at(this.belt));
    q(B.HILT).copy(q(this.belt));
    bones[B.HILT].scale.setScalar(this.drawn ? 0.001 : 1);
  }

  dispose(): void {
    this.skeleton.dispose();
  }
}

const QA = new Quaternion(), QB = new Quaternion(), FWD = new Vector3(), POLE = new Vector3(), DIR = new Vector3(), THUMB = new Vector3(), A0 = new Vector3(), AXIS_Z = new Vector3(0, 0, 1);
/** Undoes the rest direction of the tail: from "hanging down, facing up" to "pointing back". */
const TAIL_REST = aim(new Quaternion(), new Vector3(0, 0, -1), new Vector3(0, 1, 0)).invert();
