/**
 * The camera operator. Turns "close-up of Ana, slow push-in" into two camera
 * positions, looking for an angle where nothing stands in the way.
 *
 * Angles are in degrees around the subject: azimuth 0 is the audience's side
 * (+Z), positive towards +X; elevation 0 is eye level.
 */
import { MathUtils, Vector3, Vector4, type PerspectiveCamera } from 'three';
import { rng, type DetailId, type MoveId, type ShotId } from '@nv/core';
import type { Actor } from '../actors/actor.ts';
import type { AnchorId, Limb } from '../actors/puppet.ts';
import { clamp, mix, noise2, smoothstep } from '../gfx/noise.ts';
import type { Room } from '../world/interior.ts';
import type { World } from '../world/world.ts';

export interface ShotRequest {
  shot: ShotId;
  move: MoveId;
  /** Who it is about. */
  on: Actor | null;
  /** Where that person will be facing, in degrees. */
  facing: number;
  /** What of them a detail shows; their hands, unless told otherwise. */
  part?: DetailId;
  /** An object of the set, when it is not about a person. */
  thing: { at: Vector3; size: number } | null;
  /** Who they are talking to. */
  partner: Actor | null;
  cast: readonly Actor[];
  world: World;
  /** Focal length factor of the art style. */
  lens: number;
  aspect: number;
  /** Seconds the shot will last. */
  span: number;
  seed: string;
}

/** A request, plus the arms and swords that could cross in front of a face, and the body that the set must not hide. */
interface Job extends ShotRequest { limbs: readonly Bar[]; body: Vector3 | null; broad: boolean }
/** What a view of the whole place has to show, over the heads of the people. */
const EXPANSE = [new Vector3(-4, 2.2, -2), new Vector3(4, 2.2, -2), new Vector3(0, 2.2, -2), new Vector3(0, 4.4, -6)];
/** How thick it is and how near to the face it still bothers: one's own hand may well touch one's chin. */
interface Bar extends Limb { thick: number; until: number }
interface View { target: Vector3; az: number; el: number; dist: number; fov: number; roll: number }
export interface Take { from: View; to: View; span: number; shake: number; follow: Actor | null; /** Which part of them. */ part: AnchorId; linear: boolean }

/** Shots at about the height of the eyes. */
const LEVEL = new Set<ShotId>(['wide', 'full', 'medium', 'close', 'extreme-close', 'profile', 'two-shot', 'behind']);

/** Shots about one person. As in the theatre, in these nobody turns their back on the audience. */
export const PORTRAITS = new Set<ShotId>(['full', 'medium', 'dutch', 'close', 'extreme-close', 'low-angle', 'high-angle', 'detail']);

/** Shots in which there is more to see of someone than their face. */
const BODIES = new Set<ShotId>(['full', 'medium', 'dutch', 'low-angle', 'high-angle', 'behind']);

/** Of somebody who lies on the ground: how much of their length the picture takes, up and across, how far from the head it looks, and from how high. */
const LAID: Partial<Record<ShotId, readonly [tall: number, wide: number, along: number, el: number]>> = {
  full: [0.85, 1.35, 0.48, 32], behind: [0.85, 1.35, 0.48, 32], medium: [0.62, 0.95, 0.26, 34], dutch: [0.62, 0.95, 0.26, 30], 'low-angle': [0.6, 1, 0.24, 13], 'high-angle': [1.1, 1.6, 0.45, 56], close: [0.36, 0, 0, 38], 'extreme-close': [0.2, 0, 0, 40], profile: [0.4, 0, 0, 10],
};

const RAD = Math.PI / 180;
const around = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;
const place = (v: View, out: Vector3): Vector3 => {
  const c = Math.cos(v.el * RAD) * v.dist;
  return out.set(v.target.x + Math.sin(v.az * RAD) * c, v.target.y + Math.sin(v.el * RAD) * v.dist, v.target.z + Math.cos(v.az * RAD) * c);
};

const head = new Vector3(), crown = new Vector3(), other = new Vector3(), spot = new Vector3(), a0 = new Vector3(), b0 = new Vector3(), c0 = new Vector3(), c1 = new Vector3(), c2 = new Vector3();

export function frame(r: ShotRequest): Take {
  const { world, cast, on, aspect } = r, room = world.room, luck = rng(r.seed), sign = luck.chance(0.5) ? 1 : -1, jitter = luck.range(-1, 1);
  let shot = r.shot;
  if (!on && !r.thing && shot !== 'establishing' && shot !== 'wide' && shot !== 'top-down') shot = shot === 'detail' ? 'wide' : cast.length ? 'wide' : 'establishing';
  if ((shot === 'over-shoulder' || shot === 'two-shot') && !r.partner) shot = 'medium';
  if (shot === 'behind' && on && !on.free) shot = 'full';
  if (shot === 'detail' && !r.thing && !on) shot = 'wide';
  // Whoever is nearly all face, such as a window with writing, has no hands to look at.
  const part = r.part ?? 'held';
  if (shot === 'detail' && on && !r.thing) shot = part === 'head' || on.puppet.visage > on.height * 0.5 ? 'close' : part === 'eyes' ? 'extreme-close' : 'detail';
  if (r.thing && !on && shot !== 'establishing' && shot !== 'wide' && shot !== 'top-down' && shot !== 'low-angle' && shot !== 'high-angle') shot = 'detail';

  /** Distance at which `tall` metres (and `wide` across) fill the picture. */
  const reach = (fov: number, tall: number, wide = 0): number => Math.max(tall, wide / aspect) / (2 * Math.tan((fov * RAD) / 2));
  const H = on ? on.height : 1.7, G = on?.puppet.girth ?? 0, F = on?.puppet.visage ?? 0, facing = around(r.facing), away = Math.abs(facing) > 105;
  if (on) { on.anchor('head', head); on.anchor('top', crown); }
  /** Hats need room too. */
  const hat = on ? Math.max(0, crown.y - head.y - H * 0.085) : 0;
  const floor = on ? on.group.position.y : 0, look = on && !away ? clamp(facing, -80, 80) : 0;
  const limit = room ? 48 : 64;
  let face = away ? sign * 34 : clamp(look * 0.5 + jitter * 12 + (Math.abs(look) < 14 ? sign * 16 : 0), -limit, limit);
  if (on?.puppet.side && !away) {
    // Three quarters of a muzzle or a beak, from the side nearer to the audience.
    const s = look === 0 ? sign : -Math.sign(look);
    face = clamp(look + s * on.puppet.side + jitter * 7, -limit, limit);
  }

  // Where everybody is.
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, high = 1.2;
  for (const a of cast) {
    const p = a.group.position, g = Math.max(0.4, a.puppet.girth);
    x0 = Math.min(x0, p.x - g); x1 = Math.max(x1, p.x + g); z0 = Math.min(z0, p.z - g); z1 = Math.max(z1, p.z + g); high = Math.max(high, p.y + a.height, a.anchor('top', spot).y);
  }
  if (!cast.length) { x0 = -1.5; x1 = 1.5; z0 = -1; z1 = 1; }
  const middle = new Vector3((x0 + x1) / 2, Math.min(high * 0.5, 4), (z0 + z1) / 2), breadth = x1 - x0 + (z1 - z0) * 0.4;

  const v: View = { target: new Vector3(), az: face, el: 4, dist: 4, fov: 34, roll: 0 };
  /** Points that must be seen from the camera. */
  const see: Vector3[] = [];
  /** A face, with the tip of its muzzle or beak. */
  const show = (a: Actor): void => { see.push(a.anchor('head', new Vector3())); if (a.puppet.side || shot === 'profile') see.push(a.anchor('nose', new Vector3())); };
  /** The picture hangs a little low so that the face stays clear of the captions; `room` for the eyes to look into. */
  const aim = (at: Vector3, tall: number, lead = 0): void => { v.target.copy(at); v.target.y -= tall * 0.07; const k = (tall * Math.min(aspect, 1.6) * lead) * Math.sin(((facing - v.az) * Math.PI) / 180); v.target.x += Math.cos(v.az * RAD) * k; v.target.z -= Math.sin(v.az * RAD) * k; };

  switch (shot) {
    case 'establishing': {
      if (room) {
        // Tall pictures take in the floor and the ceiling, as photographs of rooms do.
        v.fov = mix(42, 58, clamp((1.4 - aspect) / 0.8, 0, 1));
        v.target.set(0, room.h * 0.4, -room.d * 0.12);
        v.az = jitter * 9;
        v.el = 7 + luck.range(0, 6);
        v.dist = clamp(reach(v.fov, room.h * 1.02, Math.min(room.w, 11) * 0.96), room.d * 0.5, room.d * 0.75 + 7);
        // Down to the feet of whoever stands nearest.
        for (let i = 0; i < 2; i++) {
          enter(v, room);
          const p = place(v, a0), t = Math.tan((v.el + v.fov * 0.44) * RAD);
          v.target.y -= Math.max(0, ...cast.map(a => p.y - a.group.position.y - Math.hypot(p.x - a.group.position.x, p.z - a.group.position.z) * t));
        }
        if (cast.length) see.push(on ? head.clone() : new Vector3(middle.x, 1.4, middle.z));
      } else {
        v.fov = 40;
        v.target.set(middle.x * 0.5, 2.6 + Math.max(0, high - 3) * 0.3, -2.5);
        v.az = sign * luck.range(4, 20);
        v.el = luck.range(4, 11);
        v.dist = Math.max(luck.range(15, 19), reach(v.fov, high * 1.5, breadth * 1.5));
        if (aspect < 1) v.dist *= 1.15;
        // From low down: the whole building in the picture and the people at its feet, or a horizon with sky above.
        const { sight } = world, eye = luck.range(1.7, 3), k = clamp(r.lens, 0.5, 2.4), half = Math.atan(Math.tan((v.fov * RAD) / 2) / k);
        let far = v.dist * k, tilt = half * luck.range(0.12, 0.34);
        if (sight && sight.top > 5) {
          let up = 0, down = 0;
          for (; far < 34 * k; far += 0.7) { up = Math.atan2(sight.top + 1 - eye, far - sight.z - 2.5); down = Math.atan2(eye, far - 5.5); if (up + down < half * 1.86) break; }
          tilt = clamp((up - down) / 2, -0.1, half * 0.72);
          v.target.x = mix(middle.x, sight.x, 0.4);
          v.az *= 0.6;
        }
        if (sight || luck.chance(0.75)) { v.target.y = eye + Math.tan(tilt) * far; v.el = -tilt / RAD; v.dist = far / Math.cos(tilt) / k; }
        see.push(on ? head.clone() : new Vector3(middle.x, 1.4, middle.z));
      }
      break;
    }
    case 'wide': {
      v.fov = 36;
      const tall = Math.max(3.3, high * 1.55), center = r.thing && !on ? r.thing.at : on && cast.length > 4 ? head : middle;
      v.target.set(center.x, tall * 0.36, center.z);
      v.az = jitter * (room ? 14 : 26);
      v.el = luck.range(3, 9);
      v.dist = reach(v.fov, tall, breadth * 1.3);
      if (room) enter(v, room);
      for (const a of cast) see.push(a.anchor('head', new Vector3()));
      break;
    }
    case 'full': {
      v.fov = 32;
      // Beasts that rear up are taller than they were.
      const up = Math.max(H, crown.y - hat - floor), tall = Math.max(0.9, up * 1.42 + hat);
      v.target.set(head.x, floor + up * 0.5 - tall * 0.05 + hat * 0.5, head.z);
      if (on) { v.target.x = mix(on.group.position.x, head.x, 0.4); v.target.z = mix(on.group.position.z, head.z, 0.4); }
      v.el = 3 + luck.range(0, 5);
      // Animals are longer than they are tall, which matters on a tall screen.
      const ahead = on ? Math.abs((head.x - on.group.position.x) * Math.cos(v.az * RAD) - (head.z - on.group.position.z) * Math.sin(v.az * RAD)) : 0;
      v.dist = reach(v.fov, tall, Math.max(G * 2.4, ahead * 2.3 + G * 0.9));
      if (on) show(on);
      break;
    }
    case 'medium': case 'dutch': {
      v.fov = 30;
      const tall = Math.max(0.55, H * 0.66 + hat * 0.6, F * 1.9);
      if (on) show(on);
      spot.copy(head); spot.y -= H * 0.16 - hat * 0.5;
      v.el = 2 + luck.range(0, 5);
      aim(spot, tall, 0.12);
      v.dist = reach(v.fov, tall, G * 2);
      if (shot === 'dutch') { v.roll = sign * luck.range(10, 15); v.el = -7; }
      break;
    }
    case 'close': case 'extreme-close': case 'profile': {
      const tall = Math.max(shot === 'extreme-close' ? Math.max(0.17, F * 0.95) : Math.max(0.3, F * 1.55), H * (shot === 'close' ? 0.34 : shot === 'profile' ? 0.42 : 0.19) + (shot === 'extreme-close' ? 0 : Math.min(hat, 0.16) * 0.7));
      v.fov = shot === 'extreme-close' ? 22 : 26;
      if (on && shot !== 'extreme-close') show(on); else see.push(head.clone());
      if (shot === 'profile') { const p = around(facing + 78), q = around(facing - 78); v.az = Math.abs(p) < Math.abs(q) ? p : q; v.el = 1; }
      else v.el = luck.range(-3, 5);
      if (shot === 'extreme-close' && on) on.anchor('eyes', spot); else { spot.copy(head); spot.y += Math.min(hat, 0.16) * 0.42; }
      aim(spot, tall, shot === 'extreme-close' ? 0.05 : 0.14);
      if (shot === 'extreme-close') v.target.y += tall * 0.03;
      v.dist = reach(v.fov, tall, shot === 'extreme-close' ? 0 : G * 1.1);
      break;
    }
    case 'low-angle': {
      v.fov = 44;
      const tall = on ? Math.max(0.8, H * 0.95) : clamp((r.thing?.size ?? 3) * 1.15, 1, 24);
      if (on) { spot.copy(head); spot.y = mix(floor, head.y, 0.72); show(on); } else spot.copy(r.thing?.at ?? middle);
      v.el = -20;
      aim(spot, tall, 0.08);
      v.target.y += tall * 0.1;
      v.dist = reach(v.fov, tall, G * 2);
      break;
    }
    case 'high-angle': {
      v.fov = 32;
      const tall = on ? Math.max(1.1, H * 1.5) : clamp((r.thing?.size ?? 3) * 1.5, 1.4, 24);
      if (on) { spot.lerpVectors(on.group.position, head, 0.45); spot.y = mix(floor, head.y, 0.55); show(on); } else spot.copy(r.thing?.at ?? middle);
      v.el = 40;
      aim(spot, tall, 0.05);
      v.dist = reach(v.fov, tall);
      break;
    }
    case 'top-down': {
      v.fov = 34;
      v.target.set(on ? head.x : middle.x, 0.6, on ? head.z : middle.z);
      v.az = jitter * 14;
      v.el = 80;
      v.dist = reach(v.fov, Math.max(5, z1 - z0 + 3), breadth * 1.3);
      break;
    }
    case 'over-shoulder': {
      const p = r.partner!;
      p.anchor('head', other);
      v.fov = 30;
      const dx = other.x - head.x, dz = other.z - head.z, l = Math.max(0.4, Math.hypot(dx, dz)), ux = dx / l, uz = dz / l;
      // Towards the audience's side of the listener's shoulder.
      const s = uz * 0 + ux >= 0 ? 1 : -1, nx = -uz * s, nz = ux * s, k = p.height / 1.75;
      a0.set(other.x + ux * 0.95 * k + nx * 0.42 * k, Math.max(other.y, head.y - 0.15) + 0.07 * k, other.z + uz * 0.95 * k + nz * 0.42 * k);
      v.target.set(mix(head.x, other.x, 0.1), head.y - H * 0.09, mix(head.z, other.z, 0.1));
      const ex = a0.x - v.target.x, ey = a0.y - v.target.y, ez = a0.z - v.target.z;
      v.dist = Math.hypot(ex, ey, ez);
      v.az = Math.atan2(ex, ez) / RAD;
      v.el = Math.asin(clamp(ey / v.dist, -1, 1)) / RAD;
      v.fov = clamp((2 * Math.atan((H * 0.52) / v.dist)) / RAD, 18, 36);
      see.push(head.clone());
      break;
    }
    case 'two-shot': {
      const p = r.partner!;
      p.anchor('head', other);
      v.fov = 30;
      const low = Math.min(head.y, other.y), top = Math.max(head.y, other.y), gap = Math.hypot(head.x - other.x, head.z - other.z), tall = Math.max(top - low + Math.max(H, p.height) * 0.78, 1), line = Math.atan2(other.x - head.x, other.z - head.z) / RAD;
      const n1 = around(line + 90), n2 = around(line - 90);
      v.az = clamp((Math.abs(n1) < Math.abs(n2) ? n1 : n2) * 0.75 + jitter * 12, -limit, limit);
      v.el = 3;
      v.target.set((head.x + other.x) / 2, (top + low) / 2 - Math.max(H, p.height) * 0.15, (head.z + other.z) / 2);
      v.dist = reach(v.fov, tall, gap * Math.abs(Math.cos((v.az - (Math.abs(n1) < Math.abs(n2) ? n1 : n2)) * RAD)) + 1.15);
      show(on!);
      show(p);
      break;
    }
    case 'behind': {
      v.fov = 38;
      v.az = clamp(jitter * 22 + sign * 10, -34, 34);
      v.el = 7;
      const tall = Math.max(1, H * 1.3);
      v.target.set(head.x - Math.sin(v.az * RAD) * 0.6 + sign * tall * 0.2, head.y + H * 0.02, head.z - 0.8);
      v.dist = reach(v.fov, tall) + 0.8;
      see.push(head.clone());
      break;
    }
    case 'detail': {
      v.fov = 26;
      let tall = 0.6;
      if (r.thing) {
        // Small things from above and with air around; great ones from below, and as large as they fit.
        const great = smoothstep(1.2, 4.5, r.thing.size);
        v.target.copy(r.thing.at); tall = Math.max(0.5, r.thing.size * mix(1.7, 1.22, great)); v.az = clamp(sign * luck.range(12, 32), -limit, limit) * mix(1, 0.7, great); v.el = mix(15, -2, great); v.fov = mix(26, 40, great);
      }
      else if (on) {
        const [size, el] = part === 'chest' ? [0.27, 3] : part === 'feet' ? [0.26, 9] : [0.3, 12];
        on.anchor(part, v.target); tall = Math.max(0.3, H * size); v.el = el;
        if (part === 'feet') v.target.y += tall * 0.3;
      }
      see.push(v.target.clone());
      v.dist = reach(v.fov, tall);
      break;
    }
  }

  const laid = on && !on.puppet.side && crown.y - floor < H * 0.4 ? LAID[shot] : undefined;
  if (on && laid) {
    // From above and from one side, as they are: at their height there is only floor, and the soles of their shoes.
    const [tall, wide, along, el] = laid, { x, z } = on.group.position, axis = Math.atan2(head.x - x, head.z - z) / RAD, p = around(axis + 90), q = around(axis - 90);
    v.az = clamp((Math.abs(p) < Math.abs(q) ? p : q) * 0.85 + jitter * 8, -limit, limit);
    v.el = el;
    v.target.set(mix(head.x, x, along * 2.2), floor + 0.12, mix(head.z, z, along * 2.2));
    v.dist = reach(v.fov, H * tall, H * wide);
  }

  // Longer lenses step back and flatten the picture.
  if (r.lens !== 1) {
    const k = clamp(r.lens, 0.5, 2.4), t = Math.tan((v.fov * RAD) / 2); v.fov = (2 * Math.atan(t / k)) / RAD; v.dist *= k;
    // The horizon stays where it was, instead of climbing and leaving the figures against the ground.
    if (LEVEL.has(shot) && !laid) v.el = Math.atan(Math.tan(v.el * RAD) / k) / RAD;
  }
  const edge = shot === 'extreme-close' ? 0 : Math.max(0.1, H * 0.07);
  gather(v, see, aspect, edge);
  const job: Job = { ...r, broad: !room && (shot === 'establishing' || shot === 'wide'), body: on && BODIES.has(shot) ? on.anchor('chest', new Vector3()) : null, limbs: cast.flatMap(a => a.puppet.limbs().filter(l => !l.thick || a !== on).map(l => ({ ...l, thick: l.thick ?? (l.held ? 0.05 : 0.12), until: a === on && !l.held ? 0.78 : 0.97 }))) };
  unblock(v, see, job);
  gather(v, see, aspect, edge);
  return movement(v, see, job, shot, sign);
}

/**
 * Comes down and steps forward until the front of the set, which is nothing but
 * a dark wall with a hole, is out of the picture. Never closer than `least`.
 */
function enter(v: View, room: Room, least = 0): void {
  for (let i = 0; i < 50; i++) {
    const p = place(v, a0), dz = p.z - room.d / 2, roof = room.over(clamp(p.x, -room.w / 2, room.w / 2), 0);
    if (v.el > 3 && p.y > roof - 0.35) { v.el -= 2; continue; }
    if (dz < 0.05 || v.dist <= least) return;
    const top = p.y + dz * Math.tan((v.fov / 2 - v.el) * RAD), low = p.y - dz * Math.tan((v.fov / 2 + v.el) * RAD);
    if (top < roof && low > 0) return;
    v.dist = Math.max(least, v.dist * 0.96);
  }
}

/** Slides the picture sideways, and steps back if it must, so that its edge never cuts whoever matters. It happens on tall screens. */
function gather(v: View, see: readonly Vector3[], aspect: number, margin: number): void {
  const most = 0.84, rx = Math.cos(v.az * RAD), rz = -Math.sin(v.az * RAD), t = Math.tan((v.fov * RAD) / 2) * aspect;
  for (let i = 0; i < 3 && see.length; i++) {
    const p = place(v, a0), d = b0.subVectors(v.target, p).normalize();
    let lo = Infinity, hi = -Infinity, deep = 0;
    for (const s of see) {
      const depth = Math.max(0.3, c0.subVectors(s, p).dot(d)), x = (c0.x * rx + c0.z * rz) / (depth * t), m = margin / (depth * t);
      lo = Math.min(lo, x - m);
      hi = Math.max(hi, x + m);
      deep += depth / see.length;
    }
    const over = (hi - lo) / (2 * most), slide = over > 1 ? (hi + lo) / 2 : hi > most ? hi - most : lo < -most ? lo + most : 0;
    if (over <= 1 && slide === 0) return;
    if (over > 1 && margin) v.dist *= Math.min(1.6, over);
    v.target.x += rx * slide * deep * t;
    v.target.z += rz * slide * deep * t;
  }
}

/** Whether the upper part of the picture looks past the ground, to the place and the sky. */
function horizon(v: View, p: Vector3, r: ShotRequest): boolean {
  const lift = (v.el - v.fov * 0.3) * RAD, a = v.az * RAD, dx = -Math.sin(a) * Math.cos(lift), dy = -Math.sin(lift), dz = -Math.cos(a) * Math.cos(lift);
  for (let t = v.dist; t < 70; t += 3) if (p.y + dy * t < r.world.ground(p.x + dx * t, p.z + dz * t)) return false;
  return true;
}

/** Whether an arm or a sword passes between the camera and a face. */
function crosses(eye: Vector3, face: Vector3, limb: Bar): boolean {
  const d1 = c0.subVectors(face, eye), d2 = c1.subVectors(limb.to, limb.from), d0 = c2.subVectors(eye, limb.from);
  const A = d1.lengthSq(), E = Math.max(1e-6, d2.lengthSq()), F = d2.dot(d0), C = d1.dot(d0), B = d1.dot(d2), den = A * E - B * B;
  let t = den > 1e-6 ? clamp((B * F - C * E) / den, 0, 1) : 0;
  const u = clamp((B * t + F) / E, 0, 1);
  t = clamp((B * u - C) / A, 0, 1);
  // The face takes more of the line of sight the nearer to it.
  return t < limb.until && d0.addScaledVector(d1, t).addScaledVector(d2, -u).length() < limb.thick + 0.15 * t;
}

/** From outside, a room is seen through its open front. How much of the picture is the darkness around it, from 0 to 1. */
function darkness(v: View, p: Vector3, room: Room, aspect: number): number {
  const dz = p.z - room.d / 2, az = v.az * RAD, tall = (v.fov * RAD) / 2, wide = Math.atan(Math.tan(tall) * aspect);
  if (dz <= 0 || Math.abs(az) > 1.4) return 0;
  const at = (angle: number): number => p.x - Math.tan(clamp(angle, -1.5, 1.5)) * dz, left = at(az + wide), right = at(az - wide);
  const out = Math.max(0, -room.w / 2 - left) + Math.max(0, right - room.w / 2), roof = room.over(clamp(p.x - Math.tan(az) * dz, -room.w / 2, room.w / 2), room.d / 2);
  const near = dz / Math.cos(az), top = p.y + near * Math.tan(tall - v.el * RAD), low = p.y - near * Math.tan(tall + v.el * RAD);
  return Math.min(1, out / (right - left) + (Math.max(0, top - roof) + Math.max(0, -low)) / (top - low));
}

/** How much gets in the way of a view: 0 is a clean shot. */
function mess(v: View, see: readonly Vector3[], r: Job): number {
  const p = place(v, a0), { world } = r, room = world.room;
  let bad = 0;
  if (room) {
    if (Math.abs(p.x) > room.w / 2 - 0.25 && p.z < room.d / 2) bad += 60 + (Math.abs(p.x) - room.w / 2) * 20;
    if (p.z < -room.d / 2 + 0.3) bad += 200;
    bad += darkness(v, p, room, r.aspect) * 110;
    if (v.el < 60 && p.y > room.over(clamp(p.x, -room.w / 2, room.w / 2), clamp(p.z, -room.d / 2, room.d / 2)) - 0.15 && p.z < room.d / 2) bad += 40;
  } else if (p.z < -6) bad += 60;
  if (!world.clear(p, p)) bad += 120;
  if (!room && (r.shot === 'wide' || r.shot === 'full' || r.shot === 'establishing') && !horizon(v, p, r)) bad += 26;
  if (p.y < world.ground(p.x, p.z) + 0.16) bad += 30 + (world.ground(p.x, p.z) + 0.16 - p.y) * 60;
  if (r.body && !world.clear(p, b0.copy(r.body).lerp(p, 0.12))) bad += 42;
  if (r.broad) for (const s of EXPANSE) if (!world.clear(p, b0.copy(s).lerp(p, 0.1))) bad += 30;
  // What is filmed is not in its own way.
  const skin = r.thing && !r.on ? clamp((r.thing.size * 0.6) / Math.max(0.1, v.dist), 0.1, 0.7) : 0.1;
  for (const s of see) {
    if (!world.clear(p, b0.copy(s).lerp(p, skin))) bad += 90 / see.length;
    for (const l of r.limbs) if (crosses(p, s, l)) bad += 34 / see.length;
    for (const a of r.cast) {
      if (a === r.on || (r.shot === 'over-shoulder' && a === r.partner) || a.group.position.distanceToSquared(s) < 0.09) continue;
      const q = a.group.position, dx = s.x - p.x, dz = s.z - p.z, l2 = dx * dx + dz * dz || 1, t = ((q.x - p.x) * dx + (q.z - p.z) * dz) / l2;
      if (t < 0.02 || t > 0.94) continue;
      const near = Math.hypot(p.x + dx * t - q.x, p.z + dz * t - q.z), y = mix(p.y, s.y, t);
      // Skirts and robes take more room than whoever wears them.
      if (near < Math.min(0.5, a.puppet.girth) + (y < q.y + a.height * 0.5 ? 0.34 : 0.12) && y < q.y + a.height + 0.1 && y > q.y - 0.2) bad += see.length > 1 && r.shot !== 'two-shot' ? (s === see[0] && PORTRAITS.has(r.shot) ? 40 : 14) : 55;
    }
  }
  return bad;
}

const TRY_AZ = [0, -12, 12, -25, 25, -40, 40, -58, 58, -80, 80], TRY_EL = [0, -5, 7, 16, 28, 42];
function unblock(v: View, see: readonly Vector3[], r: Job): void {
  if (r.shot === 'top-down') return;
  // The ground is the first obstacle: low cameras get as low as it lets them.
  for (let i = 0; i < 14; i++) { const p = place(v, a0); if (p.y >= r.world.ground(p.x, p.z) + 0.2) break; v.el += 3; }
  if (mess(v, see, r) < 1) return;
  const { az, el, dist } = v;
  let best = Infinity, bestAz = az, bestEl = el, bestDist = dist;
  for (const dEl of TRY_EL) for (const dAz of TRY_AZ) for (const k of r.thing && !r.on ? [1, 0.72, 0.5] : [1, 0.72]) {
    const hidden = r.on && PORTRAITS.has(r.shot) ? Math.max(0, Math.abs(around(az + dAz - r.facing)) - 62) * 0.9 : 0;
    const cost = Math.abs(dAz) * 0.5 + Math.abs(dEl) * 0.75 + (1 - k) * 32 + Math.max(0, Math.abs(az + dAz) - (r.world.room ? 55 : 85)) * 2 + hidden;
    if (cost >= best) continue;
    v.az = az + dAz; v.el = el + dEl; v.dist = dist * k;
    const total = cost + mess(v, see, r);
    if (total < best) { best = total; bestAz = v.az; bestEl = v.el; bestDist = v.dist; }
  }
  v.az = bestAz; v.el = bestEl; v.dist = bestDist;
}

function movement(v: View, see: readonly Vector3[], r: Job, shot: ShotId, sign: number): Take {
  const from: View = { ...v, target: v.target.clone() }, to: View = { ...v, target: v.target.clone() }, big = shot === 'establishing' || shot === 'wide' || shot === 'top-down', near = shot === 'close' || shot === 'extreme-close' || shot === 'profile' || shot === 'detail';
  const slip = (view: View, k: number): void => { const w = Math.tan((view.fov * RAD) / 2) * view.dist * 2 * r.aspect * k; view.target.x += Math.cos(view.az * RAD) * w; view.target.z -= Math.sin(view.az * RAD) * w; };
  let shake = 0, linear = false;
  // Short shots move less, or the eye gets seasick.
  const k = clamp(r.span / 5, 0.45, 1.25);
  switch (r.move) {
    case 'push-in': from.dist *= 1 + 0.1 * k; to.dist *= 1 - (big ? 0.2 : 0.13) * k; break;
    case 'pull-out': from.dist *= 1 - 0.09 * k; to.dist *= 1 + (big ? 0.24 : 0.2) * k; break;
    case 'pan-left': { const w = (big ? 0.17 : near ? 0.05 : 0.08) * k; slip(from, w); slip(to, -w); break; }
    case 'pan-right': { const w = (big ? 0.17 : near ? 0.05 : 0.08) * k; slip(from, -w); slip(to, w); break; }
    case 'orbit': { const w = (big ? 13 : 16) * k * sign; from.az -= w * 0.6; to.az += w; linear = true; break; }
    case 'crane-up': from.el -= (big ? 5 : 7) * k; to.el += (big ? 11 : 12) * k; if (big) to.target.y += (r.world.room ? 0.2 : 0.5) * k; break;
    case 'crane-down': from.el += (big ? 16 : 14) * k; to.el -= 2 * k; if (big) from.target.y += (r.world.room ? 0.4 : 1.2) * k; break;
    case 'handheld': shake = 1; from.dist *= 1.03; to.dist *= 0.97; linear = true; break;
    default: from.dist *= 1.012; to.dist *= 0.988; linear = true;
  }
  for (const end of [from, to]) {
    for (let i = 0; i < 10; i++) { const p = place(end, a0); if (p.y >= r.world.ground(p.x, p.z) + 0.18) break; end.el += 3; }
    if (r.world.room && (shot === 'establishing' || shot === 'wide')) enter(end, r.world.room, v.dist);
    // An end that runs into something stays where the shot was good.
    if (r.move !== 'static' && mess(end, see, r) > mess(v, see, r) + 25) { end.az = mix(end.az, v.az, 0.85); end.el = mix(end.el, v.el, 0.85); end.dist = mix(end.dist, v.dist, 0.85); end.target.lerp(v.target, 0.85); }
  }
  return { from, to, span: Math.max(1.5, r.span), shake, follow: r.on, part: shot === 'detail' ? r.part ?? 'held' : 'head', linear };
}

/** Plays takes on a real camera, follows whoever walks and lets the viewer look around. */
export class Operator {
  /** Extra tremor from effects, 0..1. */
  tremor = 0;
  focus = 8;
  /** What the grass has to leave in sight. */
  readonly sight = new Vector4();
  /** The reader has a hand on the camera right now. */
  held = false;
  /** Every new shot is the director's again. Otherwise the picture stays as the reader turned it. */
  returns = false;
  private take: Take | null = null;
  private since = 0;
  private readonly start = new Vector3();
  private readonly drift = new Vector3();
  private readonly nudge = { az: 0, el: 0, zoom: 1 };
  private readonly wish = { az: 0, el: 0, zoom: 1 };
  private readonly now: View = { target: new Vector3(), az: 0, el: 0, dist: 8, fov: 36, roll: 0 };
  /** Stays on the same picture a while longer, breathing in slowly. */
  linger(span: number): void {
    const { take, now } = this;
    if (!take) return;
    const from: View = { ...now, target: now.target.clone() }, to: View = { ...from, target: from.target.clone(), dist: from.dist * 0.965 };
    this.begin({ ...take, from, to, span: Math.max(1.5, span), linear: true });
  }

  /** Cuts to a new take. */
  roll(take: Take): void {
    if (this.returns && !this.held) this.release();
    Object.assign(this.nudge, this.wish);
    this.begin(take);
  }

  private begin(take: Take): void {
    this.take = take;
    this.since = 0;
    this.drift.set(0, 0, 0);
    if (take.follow) take.follow.anchor(take.part, this.start);
  }

  look(dx: number, dy: number): void {
    this.wish.az = clamp(this.wish.az - dx * 0.25, -150, 150);
    this.wish.el = clamp(this.wish.el + dy * 0.2, -30, 70);
  }

  zoom(k: number): void {
    this.wish.zoom = clamp(this.wish.zoom * k, 0.35, 2.6);
  }

  release(): void {
    Object.assign(this.wish, { az: 0, el: 0, zoom: 1 });
  }

  /** Jumps to the middle of the take: the picture that represents it. */
  settle(): void {
    if (this.take) this.since = this.take.span * 0.5;
  }

  get wandering(): boolean {
    return Math.abs(this.wish.az) > 0.5 || Math.abs(this.wish.el) > 0.5 || Math.abs(this.wish.zoom - 1) > 0.02;
  }

  update(camera: PerspectiveCamera, dt: number, time: number, world: World): void {
    const { take, now, nudge, wish } = this;
    if (!take) return;
    this.since += dt;
    const t = clamp(this.since / take.span, 0, 1), k = take.linear ? t : t * t * (3 - 2 * t), a = take.from, b = take.to;
    now.target.lerpVectors(a.target, b.target, k);
    now.az = mix(a.az, b.az, k); now.el = mix(a.el, b.el, k); now.dist = mix(a.dist, b.dist, k); now.fov = mix(a.fov, b.fov, k); now.roll = mix(a.roll, b.roll, k);
    if (take.follow) {
      take.follow.anchor(take.part, a0).sub(this.start);
      const far = a0.length();
      if (far < 0.12 && !take.follow.moving) a0.multiplyScalar(0);
      // The further behind, the faster: a dragon getting up would be out of the picture before the camera noticed.
      const behind = a0.distanceTo(this.drift) / (now.dist * Math.tan((now.fov * RAD) / 2));
      this.drift.lerp(a0, 1 - Math.exp(-(4.5 + 22 * behind) * dt));
      now.target.add(this.drift);
    }
    const q = 1 - Math.exp(-7 * dt);
    nudge.az += (wish.az - nudge.az) * q; nudge.el += (wish.el - nudge.el) * q; nudge.zoom += (wish.zoom - nudge.zoom) * q;

    // Whoever comes closer wants to see the face, or the thing the shot is about.
    const closer = take.follow ? clamp((1 - nudge.zoom) * 1.7, 0, 1) : 0;
    if (closer > 0) now.target.lerp(take.follow!.anchor(take.part === 'head' ? 'eyes' : take.part, b0), closer);
    const v: View = { ...now, target: now.target, az: now.az + nudge.az, el: clamp(now.el + nudge.el, -35, 86), dist: now.dist * nudge.zoom };
    const p = place(v, camera.position), low = world.ground(p.x, p.z) + 0.14;
    if (p.y < low) p.y = low;
    const s = take.shake * 0.5 + this.tremor * 2.4, m = s * 0.011 * Math.min(6, v.dist);
    if (s > 0) p.add(b0.set(noise2(time * 1.7, 3) * m, noise2(time * 1.9, 17) * m, noise2(time * 1.3, 29) * m));
    if (this.tremor > 0) p.add(b0.set(noise2(time * 23, 5) * this.tremor * 0.09, noise2(time * 27, 11) * this.tremor * 0.09, 0));
    camera.up.set(0, 1, 0);
    camera.lookAt(v.target);
    if (v.roll || s) camera.rotateZ((v.roll + noise2(time * 1.1, 41) * s * 0.7) * RAD);
    camera.fov = MathUtils.clamp(v.fov, 8, 80);
    camera.near = clamp(v.dist * 0.06, 0.03, 0.3);
    camera.updateProjectionMatrix();
    this.focus = v.dist;
    this.clear(take);
  }

  /** The grass must not hide the face, or the thing, that the shot is about. */
  private clear(take: Take): void {
    const { sight } = this;
    if (!take.follow) { sight.w = 0; return; }
    const { x, y, z } = take.follow.anchor(take.part === 'head' ? 'eyes' : take.part, b0), feet = take.follow.anchor('feet', a0).y;
    sight.set(x, y - Math.max(0.1, (y - feet) * 0.5), z, clamp(take.follow.puppet.girth * 1.3, 0.2, 1.2));
  }
}
