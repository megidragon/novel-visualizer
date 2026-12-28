/** A character on stage: a puppet that knows where it stands, where it is going and who it is looking at. */
import { Color, Vector3, type Group } from 'three';
import type { CharacterDesign, EmotionId, HeldId, PoseId } from '@nv/core';
import type { Ids } from '../gfx/mesher.ts';
import { clamp, mix, smoothstep } from '../gfx/noise.ts';
import type { WorldUniforms } from '../gfx/world-material.ts';
import type { Mark, World } from '../world/world.ts';
import { OWN_LEGS, Person } from './person.ts';
import type { AnchorId, Lamp, Puppet } from './puppet.ts';
import { summon } from './summon.ts';

const DEG = 180 / Math.PI;
/** The shortest way from one angle to another. */
const around = (from: number, to: number): number => ((((to - from + 180) % 360) + 360) % 360) - 180;
/** Poses that make sense in bed without getting up. */
const IN_BED = new Set<PoseId>(['lie', 'sit', 'sit-floor', 'relaxed', 'read', 'think', 'weep', 'pray', 'wounded', 'meditate']);

interface Trip { from: Vector3; to: Vector3; done: number; span: number; run: boolean; hop: number }

export class Actor {
  readonly id: string;
  readonly design: CharacterDesign;
  readonly puppet: Puppet;
  readonly group: Group;
  /** Mouth opening, 0..1, set by whoever plays the voice. */
  voice = 0;
  speaking = false;
  /** What they look at, in world space. */
  gaze: Vector3 | null = null;
  /** Turns the whole body somewhere, against what the mark says; degrees, 180 = towards the landscape. */
  heading: number | null = null;
  /** Where the body stays turned while the eyes wander, in degrees: whoever aims at someone keeps aiming. */
  stance: number | null = null;
  /** The picture is about their face. */
  near = false;
  /** Pixels that a metre takes where they stand. */
  grain = 999;
  /** They are being drawn, not filmed. */
  still = false;

  private world: World | null = null;
  private mark: Mark | null = null;
  private wanted: PoseId = 'stand';
  private trip: Trip | null = null;
  private yaw = 0;
  private turnTo = 0;
  private cut = false;
  private fade = 0;
  private fadeTo = 1;
  private fadeRate = 0;
  private flashAmount = 0;
  private flashFall = 4;
  private readonly flashColor = new Color('#ffffff');
  private readonly eyes = new Vector3();
  private readonly spot = new Vector3();

  constructor(design: CharacterDesign, shared: WorldUniforms, ids: Ids) {
    this.id = design.id;
    this.design = design;
    this.puppet = summon(design, shared, ids);
    this.group = this.puppet.group;
    this.tint();
  }

  /** Moves them to another place; `place` must follow. */
  enter(world: World): void {
    this.world = world;
    this.mark = null;
    this.trip = null;
    this.gaze = null;
    this.heading = this.stance = null;
    this.speaking = false;
    this.voice = 0;
    if (this.puppet instanceof Person) this.puppet.stool = world.inside ? (['chinese', 'japanese', 'arabic'].includes(world.place.culture) ? 'cushion' : 'stool') : world.place.layout === 'street' || world.place.layout === 'plaza' ? 'crate' : 'stump';
  }

  /** Sends them to a mark: on foot if it is near, by magic if it is not. */
  place(mark: Mark, instant = false): void {
    const first = !this.mark;
    this.mark = mark;
    this.settle(instant || first);
  }

  pose(id: PoseId, instant = false): void {
    this.wanted = id;
    this.settle(instant);
  }

  feel(id: EmotionId, instant = false): void {
    this.puppet.feel(id, instant);
  }

  hold(id: HeldId): void {
    this.puppet.hold(id);
  }

  show(seconds = 0): void {
    this.fadeTo = 1;
    this.fadeRate = seconds > 0 ? 1 / seconds : 0;
    if (!seconds) this.fade = 1;
    this.tint();
  }

  hide(seconds = 0): void {
    this.fadeTo = 0;
    this.fadeRate = seconds > 0 ? 1 / seconds : 0;
    if (!seconds) this.fade = 0;
    this.tint();
  }

  /** A blow, a spell or a revelation: the whole figure lights up and cools down. */
  flash(color: string, amount = 1, seconds = 0.5): void {
    this.flashColor.set(color);
    this.flashAmount = amount;
    this.flashFall = amount / seconds;
  }

  get moving(): boolean {
    return this.trip !== null;
  }

  get height(): number {
    return this.puppet.height;
  }

  /** Where the body ends up when they look at something: the neck does the rest. */
  turned(target: Vector3 | null): number {
    const rest = this.mark?.yaw ?? 0, here = this.group.position;
    if (!target || !this.free) return rest;
    const off = around(rest, Math.atan2(target.x - here.x, target.z - here.z) * DEG);
    return rest + (Math.abs(off) > 38 ? off - Math.sign(off) * 38 : off * 0.25);
  }

  /** Where they will end up facing, in degrees, looking at `target`. */
  facing(target: Vector3 | null): number {
    const rest = this.free ? this.heading ?? this.stance ?? this.mark?.yaw ?? 0 : this.mark?.yaw ?? 0;
    if (!target || (this.free && this.heading !== null)) return rest;
    const here = this.group.position, off = around(rest, Math.atan2(target.x - here.x, target.z - here.z) * DEG);
    return Math.abs(off) > 130 ? rest : rest + clamp(off, -100, 100);
  }

  /** Where the face points right now, in degrees. */
  looking(): number {
    const eyes = this.puppet.anchor('eyes', this.eyes), head = this.puppet.anchor('head', new Vector3()), dx = eyes.x - head.x, dz = eyes.z - head.z;
    return Math.hypot(dx, dz) > 0.02 ? Math.atan2(dx, dz) * DEG : this.yaw;
  }

  /** On their own feet, able to turn. */
  get free(): boolean {
    return this.puppet.seat === null && !this.mark?.rest;
  }

  /** Finishes turning at once. */
  snap(): void {
    this.yaw = this.turnTo;
    this.group.rotation.y = this.yaw / DEG;
  }

  /** Where the pose and the mark together put the body. */
  private settle(instant: boolean): void {
    const { mark, puppet, world } = this;
    if (!mark || !world) return;
    const small = puppet.height < 0.75;
    let pose = this.wanted, seat: number | null = null;
    const at = this.spot.copy(mark.at), f = mark.yaw / DEG, forward = (d: number, side = 0): void => { at.x += Math.sin(f) * d + Math.cos(f) * side; at.z += Math.cos(f) * d - Math.sin(f) * side; at.y = world.ground(at.x, at.z); };
    const person = puppet instanceof Person;
    if (mark.rest === 'sit' && !small) {
      if (person && (pose === 'sit' || !OWN_LEGS.has(pose))) { at.y = world.ground(at.x, at.z); seat = mark.at.y - at.y; }
      else if (person && mark.floor) at.copy(mark.floor);
      else forward(person ? 0.5 : 0.5 + puppet.girth);
    } else if (mark.rest === 'lie') {
      if (person && IN_BED.has(pose)) { if (pose === 'sit' || pose === 'relaxed') pose = 'sit-floor'; else if (pose === 'read' || pose === 'think' || pose === 'weep' || pose === 'pray') seat = 0; }
      else if (person || !small) forward(0.3, 1.05);
    }
    if (mark.at.y - world.ground(mark.at.x, mark.at.z) > 1.2 && !mark.rest && (pose === 'stand' || pose === 'relaxed') && this.airborne(mark)) pose = 'fly';
    puppet.seat = seat;
    const here = this.group.position, far = Math.hypot(at.x - here.x, at.z - here.z), rise = Math.abs(at.y - here.y);
    if (instant || (far < 0.06 && rise < 0.06)) {
      this.trip = null;
      here.copy(at);
      this.yaw = this.turnTo = mark.yaw;
      this.group.rotation.y = this.yaw / DEG;
      puppet.pose(pose, instant);
      return;
    }
    const run = this.wanted === 'run' || far > 5.5, pace = run ? puppet.pace.run : puppet.pace.walk, slide = far < 0.7 && rise < 1.2;
    this.trip = { from: here.clone(), to: at.clone(), done: 0, span: slide ? 0.45 : clamp(far / Math.max(pace, 0.5), 0.5, 3.2), run, hop: rise > 0.6 ? 0.5 : 0 };
    if (!slide) puppet.pose(rise > 1.2 ? 'fly' : run ? 'run' : 'walk');
    else puppet.pose(pose);
  }

  private airborne(mark: Mark): boolean {
    return this.world?.marks.air === mark;
  }

  private pending(): PoseId {
    const { mark, wanted } = this;
    if (mark && this.airborne(mark) && (wanted === 'stand' || wanted === 'relaxed')) return 'fly';
    if (mark?.rest === 'lie' && this.puppet instanceof Person && (wanted === 'sit' || wanted === 'relaxed')) return 'sit-floor';
    return wanted;
  }

  /** Turns to what they look at between two shots, when nobody can see it. */
  face(time: number, wind: number): void {
    if (this.moving) return;
    this.cut = true;
    this.update(1e-4, time, wind);
    this.snap();
    this.update(1e-4, time, wind);
    this.cut = false;
  }

  update(dt: number, time: number, wind: number): void {
    const { puppet, group } = this;
    const trip = this.trip;
    let heading: number | null = null;
    if (trip) {
      trip.done = Math.min(1, trip.done + dt / trip.span);
      const k = trip.done, s = k < 0.12 ? (k * k) / 0.2112 : k > 0.88 ? 1 - ((1 - k) * (1 - k)) / 0.2112 : (k - 0.06) / 0.88;
      group.position.lerpVectors(trip.from, trip.to, s);
      if (this.world && !trip.hop) group.position.y = mix(trip.from.y, trip.to.y, s) + (this.world.ground(group.position.x, group.position.z) - mix(this.world.ground(trip.from.x, trip.from.z), this.world.ground(trip.to.x, trip.to.z), s));
      else group.position.y += Math.sin(k * Math.PI) * trip.hop;
      const dx = trip.to.x - trip.from.x, dz = trip.to.z - trip.from.z;
      if (Math.hypot(dx, dz) > 0.7 && k < 0.86) heading = Math.atan2(dx, dz) * DEG;
      if (k >= 1) { this.trip = null; puppet.pose(this.pending()); }
      else if (k > 0.9 && !trip.hop) puppet.pose(this.pending());
    }

    // The head follows the gaze; the body helps when the neck cannot.
    let pitch = 0, look = 0;
    const rest = (this.free ? this.heading ?? this.stance : null) ?? this.mark?.yaw ?? 0;
    if (this.gaze && heading === null) {
      puppet.anchor('eyes', this.eyes);
      const dx = this.gaze.x - this.eyes.x, dz = this.gaze.z - this.eyes.z, dy = this.gaze.y - this.eyes.y, towards = Math.atan2(dx, dz) * DEG;
      // Measured from the feet: a long neck swings with the body and would never stop turning.
      this.turnTo = this.heading === null && this.stance === null ? this.turned(this.gaze) : rest;
      look = around(this.yaw, towards);
      pitch = clamp(-Math.atan2(dy, Math.max(0.2, Math.hypot(dx, dz))) * DEG, -40, 40);
      if (Math.abs(look) > 115) look = pitch = 0;
    } else this.turnTo = heading ?? rest;
    const turn = around(this.yaw, this.turnTo), most = (heading === null ? 150 : 320) * dt;
    this.yaw += clamp(turn * Math.min(1, dt * 5), -most, most);
    group.rotation.y = this.yaw / DEG;

    if (this.fade !== this.fadeTo && this.fadeRate) this.fade = this.fadeTo > this.fade ? Math.min(this.fadeTo, this.fade + dt * this.fadeRate) : Math.max(this.fadeTo, this.fade - dt * this.fadeRate);
    this.flashAmount = Math.max(0, this.flashAmount - dt * this.flashFall);
    this.tint();
    if (group.visible) puppet.update({ dt, time, look: [pitch, look], talk: this.voice, speaking: this.speaking, wind, cut: this.cut, near: this.near, grain: this.grain, still: this.still });
  }

  private tint(): void {
    this.group.visible = this.fade > 0.01;
    for (const m of this.puppet.materials) {
      m.uniforms.uFade.value = smoothstep(0, 1, this.fade);
      m.uniforms.uFlashAmt.value = this.flashAmount;
      (m.uniforms.uFlashCol.value as Color).copy(this.flashColor);
    }
  }

  anchor(id: AnchorId, out: Vector3): Vector3 {
    return this.puppet.anchor(id, out);
  }

  lamp(): Lamp | null {
    return this.fade > 0.5 ? this.puppet.lamp() : null;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.puppet.dispose();
  }
}
