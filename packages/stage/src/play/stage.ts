/**
 * The theatre. Give it a book's bible and a scene and it builds the place,
 * dresses the cast, lights it, points the camera and plays each beat.
 *
 * It knows nothing about audio or text on screen: whoever owns the clock calls
 * `beat(index, seconds)` when a line starts.
 */
import { Color, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Scene as Set3D, SphereGeometry, Vector3, WebGLRenderer, type ShaderMaterial, type Vector4 } from 'three';
import { CharacterDesign, detailOf, findProp, isWindow, LocationDesign, needsOf, type ArtId, type Beat, type Bible, type MarkId, type PoseId, type Scene, type ShotId, type StageMarkId } from '@nv/core';
import { Actor } from '../actors/actor.ts';
import type { Lamp, Puppet } from '../actors/puppet.ts';
import { summon } from '../actors/summon.ts';
import { Composer, onScreen, type TransitionKind } from '../gfx/composer.ts';
import { Ids, Mesher } from '../gfx/mesher.ts';
import { clamp, noise2, smoothstep } from '../gfx/noise.ts';
import { STYLES, type ArtStyle } from '../gfx/styles.ts';
import { createWorldUniforms, LAMPS, skyMaterial, type WorldUniforms } from '../gfx/world-material.ts';
import { applyLight } from '../world/light.ts';
import { buildWorld, createMaterials, PLACE_LAMPS, worldKey, type Mark, type Materials, type World, type WorldRequest } from '../world/world.ts';
import { frame, Operator, PORTRAITS } from './camera.ts';
import { auraShapes, Effects, type Spot } from './effects.ts';
import { Pace } from './pace.ts';
import { STUDIO } from './samples.ts';
import { dropMesh } from './sprites.ts';
import { Weather } from './weather.ts';

export interface StageOptions {
  /** Most pixels per CSS pixel. */
  density?: number;
  /** Lower the resolution by itself when the computer cannot keep up. */
  adapt?: boolean;
  /** Report shader errors. Asking for them makes some drivers build every program twice. */
  debug?: boolean;
}

/** Where something is on screen, in fractions of the picture from the top left. */
export interface Located { x: number; y: number; top: number; visible: boolean }
/** Someone from head to feet. */
export interface Outlined extends Located { feet: number; /** Half of what they take up from side to side. */ half: number }

const NOWHERE = LocationDesign.parse({ id: STUDIO, name: '', land: 'plain', ground: 'sand', backdrop: 'none', layout: 'none' });

const EMPTY: Bible = { logline: '', genre: '', era: '', arts: { now: 'watercolor', memory: 'pencil', dream: 'papercut', tale: 'shadow', why: '' }, characters: [], places: [], builds: [] };
const KEEP_WORLDS = 3;
const KEEP_ACTORS = 14;
/** They do not walk in: they appear. */
const APPARITIONS = new Set(['ghost', 'wisp', 'shade']);
/** Shots so near that whoever is still on the way would cross them, or leave them. */
const ARRIVED = new Set<ShotId>(['detail', 'close', 'extreme-close', 'profile']);
/** Poses with a direction: the body stays turned to whoever it was for. */
const AIMED = new Set<PoseId>(['attack', 'guard', 'cast', 'aim', 'point', 'reach', 'recoil', 'kneel', 'bow', 'pray']);
/** How far from the audience they look, in degrees, while the shot is about them. */
const CHEAT = 55;

interface Halo { move(at: Vector3, k: number): void; meshes: Mesh[] }

export class Stage {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: WebGLRenderer;
  readonly camera = new PerspectiveCamera(36, 1, 0.1, 520);
  readonly operator = new Operator();
  /** Called after every picture. */
  onFrame: ((dt: number) => void) | null = null;
  /** How open the mouth of whoever speaks is; null lets the stage improvise it. */
  voice: number | null = null;

  private readonly shared: WorldUniforms = createWorldUniforms();
  private readonly composer: Composer;
  private readonly materials: Materials;
  private readonly root = new Set3D();
  private readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly effects: Effects;
  private readonly weather: Weather;
  private readonly ids = new Ids(800, 1022);
  private readonly worlds: World[] = [];
  private readonly actors = new Map<string, Actor>();
  private readonly halos = new Map<string, Halo>();

  private bible: Bible = EMPTY;
  private override: ArtId | null = null;
  private scene: Scene | null = null;
  private world: World | null = null;
  /** Everyone in the scene, and those who are on stage at this moment. */
  private troupe: Actor[] = [];
  private cast: Actor[] = [];
  private readonly taken = new Map<Actor, StageMarkId>();
  private readonly gazes = new Map<Actor, Actor | Vector3 | null>();
  /** Who is aiming, bowing or kneeling, and where to; and who has just struck such a pose. */
  private readonly stances = new Map<Actor, number>();
  private readonly striking = new Set<Actor>();
  private at = -1;
  private speaker: Actor | null = null;
  /** Who the shot is about. */
  private star: Actor | null = null;
  private near = false;
  private style: ArtStyle = STYLES.watercolor;
  private dressed = false;
  /** Taking a picture: whatever happens has already happened. */
  private posing = false;
  private readonly there = new Vector3();

  private width = 1;
  private height = 1;
  private readonly density: number;
  private readonly adapt: boolean;
  private quality = 1;
  private readonly pace = new Pace();
  private time = 0;
  private stepTime = 0;
  private lag = 0;
  private loop = 0;
  private last = 0;
  private transition: { kind: TransitionKind; t: number; span: number; tint: Color } | null = null;
  private veil = 1;
  private veilTo = 1;
  private readonly flashColor = new Color('#ffffff');
  private dummies: { set: Set3D; puppet: Puppet } | null = null;

  constructor(canvas: HTMLCanvasElement, options: StageOptions = {}) {
    this.canvas = canvas;
    this.density = options.density ?? 1.5;
    this.adapt = options.adapt ?? true;
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.debug.checkShaderErrors = options.debug ?? false;
    this.shared.uSight.value = this.operator.sight;
    this.composer = new Composer(this.renderer, this.shared);
    this.materials = createMaterials(this.shared);
    this.sky = new Mesh(new SphereGeometry(1, 32, 24), skyMaterial(this.shared));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.effects = new Effects(this.shared, this.camera);
    this.weather = new Weather(this.shared, this.root);
    this.root.add(this.sky, this.effects.group);
  }

  /**
   * Has the graphics driver build every program of a normal scene, all at once
   * and without blocking the page. Only slow the first time: browsers keep them.
   */
  async prepare(arts: readonly ArtId[] = [this.style.id], onProgress?: (done: number, total: number) => void): Promise<void> {
    if (!this.dummies) {
      const m = new Mesher(), { solid, leafy, cover } = this.materials, set = new Set3D(), white = new Color(1, 1, 1);
      m.paint('plain').box(1, 1, 1);
      const cube = m.build();
      set.add(this.sky.clone(), new Mesh(cube, solid), new Mesh(cube, leafy));
      for (const material of [solid, leafy, cover]) {
        const many = new InstancedMesh(cube, material, 1);
        many.setMatrixAt(0, new Matrix4());
        many.setColorAt(0, white);
        set.add(many);
      }
      // Kept for as long as the stage lives, or the programs would be thrown away with them.
      this.dummies = { set, puppet: summon(CharacterDesign.parse({ id: '~', name: '~', held: 'book', accessories: ['glasses'] }), this.shared, this.ids) };
      set.add(this.dummies.puppet.group);
    }
    const { renderer, composer } = this;
    composer.compile(this.dummies.set, this.camera, arts.map(a => STYLES[a]));
    const programs = (renderer.info.programs ?? []) as unknown as { isReady(): boolean }[], total = programs.length;
    for (;;) {
      const done = programs.filter(p => p.isReady()).length;
      onProgress?.(done, total);
      if (done >= total) return;
      await new Promise(resolve => setTimeout(resolve, 40));
    }
  }

  /* ---------------------------------------------------------------- */
  /* Book and style                                                    */
  /* ---------------------------------------------------------------- */

  /** Takes in a book, or what has changed in it. The scene that is on goes on, unless the change is in it: then the stage is left empty. */
  setBook(bible: Bible): void {
    const { scene, world, bible: before } = this, looks = (b: Bible): string => JSON.stringify([scene!.art ?? b.arts[scene!.register], needsOf(scene!, b)]);
    this.bible = bible;
    if (scene && world && looks(before) === looks(bible)) {
      // Nobody is looking at the other places, and they may be different now. Characters are compared when they come in.
      for (const w of this.worlds.splice(0)) if (w === world) this.worlds.push(w); else w.dispose();
      return;
    }
    for (const id of [...this.actors.keys()]) this.dismiss(id);
    this.troupe = this.cast = [];
    for (const w of this.worlds.splice(0)) w.dispose();
    this.world = null;
    this.scene = null;
  }

  /** Draws everything in one style, whatever the direction says; null goes back to the book's own. */
  setArt(art: ArtId | null): void {
    if (art === this.override) return;
    this.override = art;
    if (this.scene) this.wear(this.artOf(this.scene), 0.9);
  }

  get art(): ArtId {
    return this.style.id;
  }

  artOf(scene: Scene): ArtId {
    return this.override ?? scene.art ?? this.bible.arts[scene.register];
  }

  private wear(id: ArtId, seconds: number): void {
    const style = STYLES[id];
    if (this.dressed && style === this.style && seconds < 1) return;
    this.dressed = true;
    if (seconds > 0 && this.veil < 0.99) this.change(style.transition, seconds, style);
    this.style = style;
    const ink = (hex: string): Color => new Color(hex).convertLinearToSRGB();
    Object.assign(this.composer.look, { paper: ink(style.paper), ink: ink(style.ink), accent: ink(style.accent ?? '#b3322c'), exposure: style.exposure ?? 1 });
    this.weather.paint(style);
    this.measure();
  }

  private change(kind: TransitionKind, span: number, style: ArtStyle): void {
    this.composer.hold();
    const tint = new Color(kind === 'page' || kind === 'dissolve' ? style.paper : kind === 'burn' ? '#ffb050' : style.ink).convertLinearToSRGB();
    this.transition = { kind, t: 0, span, tint };
  }

  /* ---------------------------------------------------------------- */
  /* Scenes                                                            */
  /* ---------------------------------------------------------------- */

  /** Opens a scene at one of its beats. `cut` skips the transition. */
  enter(scene: Scene, beat = 0, cut = false): void {
    const same = this.scene?.id === scene.id, style = STYLES[this.artOf(scene)];
    if (!cut && !same && this.world) this.change(style.transition, 1.25, style);
    else this.transition = null;
    this.wear(style.id, 0);
    this.scene = scene;
    this.effects.clear();
    this.light(scene);

    const world = this.build(scene);
    if (this.world !== world) {
      if (this.world) this.root.remove(this.world.group);
      this.world = world;
      this.root.add(world.group);
    }
    this.weather.set(scene.weather, world.inside, world.inside ? 0 : world.ground(0, 0));
    this.composer.look.palette = this.palette(world, scene);

    const present = new Set(scene.cast.map(c => c.who));
    for (const [id, actor] of this.actors) if (!present.has(id)) actor.hide();
    this.troupe = [];
    for (const entry of scene.cast) {
      const design = this.bible.characters.find(c => c.id === entry.who);
      if (design) this.troupe.push(this.summon(design));
    }
    this.retire();
    this.reset();
    this.at = -1;
    this.veilTo = 0;
    this.weather.update(0, this.camera, 0, world.inside);
    const kinds = new Set(scene.beats.flatMap(b => (b.fx ? [b.fx.kind] : [])));
    this.effects.warm(kinds, { world, on: this.spot(undefined), towards: null, color: '#7fd0ff', seed: 'warm' }, group => this.composer.request(group, this.camera, this.root));
    this.beat(beat, 6);
    if (!same || cut) this.operator.update(this.camera, 0, this.time, world);
  }

  /** The place of a scene, kept while it may be needed again. */
  private build(scene: Scene): World {
    const place = scene.place === STUDIO ? NOWHERE : this.bible.places.find(p => p.id === scene.place) ?? this.bible.places[0] ?? NOWHERE;
    const marks = new Set<MarkId>(scene.cast.map(c => c.at));
    for (const b of scene.beats) for (const a of b.acts) if (a.at) marks.add(a.at);
    // A System is its own window, and it is not always there.
    const system = scene.cast.some(c => this.bible.characters.some(p => p.id === c.who && isWindow(p))), props = system ? scene.props.filter(p => findProp(p.item) !== 'system-panel') : scene.props;
    const request: WorldRequest = { place, time: scene.time, mood: scene.mood, weather: scene.weather, props, builds: this.bible.builds, marks };
    const key = worldKey(request), i = this.worlds.findIndex(w => w.key === key);
    if (i !== -1) {
      const [found] = this.worlds.splice(i, 1);
      this.worlds.push(found);
      return found;
    }
    const world = buildWorld(request, this.shared, this.materials);
    this.worlds.push(world);
    while (this.worlds.length > KEEP_WORLDS) {
      const old = this.worlds.shift()!;
      if (old !== this.world) old.dispose();
      else { this.root.remove(old.group); this.world = null; old.dispose(); }
    }
    return world;
  }

  private palette(world: World, scene: Scene): Color[] {
    const hex = [...world.place.colors, ...scene.cast.flatMap(c => this.bible.characters.find(p => p.id === c.who)?.colors.slice(0, 1) ?? []), '#c9b48a', '#6c8d74', '#28324e', '#b98a3a', '#7b2230'];
    return hex.slice(0, 5).map(c => new Color(c));
  }

  private summon(design: CharacterDesign): Actor {
    let actor = this.actors.get(design.id);
    if (actor && actor.design !== design) { this.dismiss(design.id); actor = undefined; }
    if (!actor) {
      actor = new Actor(design, this.shared, this.ids);
      this.root.add(actor.group);
      if (design.traits.includes('aura')) {
        const meshes: Mesh[] = [], color = new Color(design.colors[2] ?? design.colors[1] ?? '#7fd0ff'), hsl = { h: 0, s: 0, l: 0 };
        color.getHSL(hsl);
        color.setHSL(hsl.h, Math.max(0.7, hsl.s), 0.6);
        const shapes = auraShapes(this.shared, mesh => { meshes.push(mesh); this.root.add(mesh); return mesh; }, actor.height, actor.puppet.girth, color);
        this.halos.set(design.id, { move: shapes.move, meshes });
      }
    } else this.actors.delete(design.id);
    this.actors.set(design.id, actor);
    return actor;
  }

  /** Lets go of characters nobody has needed for a while. */
  private retire(): void {
    for (const [id, actor] of this.actors) {
      if (this.actors.size <= KEEP_ACTORS) break;
      if (!this.troupe.includes(actor)) this.dismiss(id);
    }
  }

  private dismiss(id: string): void {
    this.actors.get(id)?.dispose();
    this.actors.delete(id);
    for (const m of this.halos.get(id)?.meshes ?? []) dropMesh(m);
    this.halos.delete(id);
  }

  /** Everybody at their first mark. */
  private reset(): void {
    const { scene, world } = this;
    if (!scene || !world) return;
    this.taken.clear();
    this.gazes.clear();
    this.stances.clear();
    this.striking.clear();
    this.speaker = this.star = null;
    this.cast = [];
    for (const actor of this.troupe) {
      const entry = scene.cast.find(c => c.who === actor.id)!;
      actor.enter(world);
      actor.pose(entry.pose, true);
      if (AIMED.has(entry.pose)) this.striking.add(actor);
      actor.feel(entry.feel, true);
      actor.hold(entry.held ?? actor.design.held);
      if (entry.at === 'offstage') { actor.hide(); continue; }
      this.cast.push(actor);
      this.stand(actor, entry.at, true);
      actor.show();
    }
    for (const actor of this.cast) actor.update(0.6, this.time, 0.3);
  }

  /**
   * The neck of a dragon is longer than a conversation: its head has to stop
   * before it reaches the others. This is where the nearest of them will be.
   */
  private before(actor: Actor, at: Vector3): number {
    const { cast, beats } = this.scene!, taken = [...cast, ...beats.flatMap(b => b.acts)];
    let z = Infinity;
    for (const { who, at: id } of taken) {
      if (!id || id === 'offstage' || who === actor.id) continue;
      const other = this.world!.marks[id].at;
      if (Math.abs(other.x - at.x) < 2.4 && other.z > at.z - 0.3) z = Math.min(z, other.z);
    }
    return z;
  }

  /** Finds room at a mark: big bodies stand farther back and nobody stands inside anybody. */
  private stand(actor: Actor, id: StageMarkId, instant: boolean): void {
    const world = this.world!, mark = world.marks[id], girth = actor.puppet.girth;
    let at = mark.at;
    this.taken.set(actor, id);
    if (!mark.rest && id !== 'air') {
      at = at.clone();
      if (girth > 0.6) at.z -= (girth - 0.5) * 0.9;
      if (actor.puppet.reach > 2.4) at.z = Math.min(at.z, Math.max(this.before(actor, at) - 0.8 - actor.puppet.reach, world.room ? 1.6 - world.room.d / 2 : -Infinity));
      const others = [...this.taken].filter(([a]) => a !== actor && this.cast.includes(a)).map(([a, m]) => ({ girth: a.puppet.girth, at: a.moving ? world.marks[m].at : a.group.position }));
      for (let i = 0; i < 6; i++) {
        const close = others.find(o => Math.hypot(o.at.x - at.x, o.at.z - at.z) < Math.min(0.5, o.girth) + Math.min(0.5, girth) - 0.02);
        if (!close) break;
        const side = at.x === close.at.x ? (at.x > 0 ? 1 : -1) : Math.sign(at.x - close.at.x);
        at.x += side * 0.62;
        at.z -= 0.18;
      }
      at.y = id === 'height' ? mark.at.y : world.ground(at.x, at.z);
    }
    actor.place(at === mark.at ? mark : { ...mark, at }, instant);
    // `airborne` compares marks, so flying keeps the original one.
  }

  /** Where someone on their way to a mark, or leaving it, goes out of sight: the door, or the nearest wing. */
  private wing(near: Vector3): Mark {
    const world = this.world!, { door } = world.marks;
    if (world.inside) return door;
    const side = near.x < -0.2 || (near.x < 0.2 && door.at.x < 0) ? -1 : 1, x = near.x + side * 3.4, z = near.z - 1.1;
    return { at: new Vector3(x, world.ground(x, z), z), yaw: -side * 70, rest: null };
  }

  private arrive(actor: Actor, id: StageMarkId, instant: boolean): void {
    this.cast.push(actor);
    if (!instant && !APPARITIONS.has(actor.design.species)) actor.place(this.wing(this.world!.marks[id].at), true);
    this.stand(actor, id, instant || APPARITIONS.has(actor.design.species));
    actor.show(instant ? 0 : 0.7);
  }

  private leave(actor: Actor, instant: boolean): void {
    this.cast = this.cast.filter(a => a !== actor);
    this.taken.delete(actor);
    if (!instant && !APPARITIONS.has(actor.design.species)) actor.place(this.wing(actor.group.position), false);
    actor.gaze = null;
    actor.hide(instant ? 0 : 1.3);
  }

  /* ---------------------------------------------------------------- */
  /* Beats                                                             */
  /* ---------------------------------------------------------------- */

  get playing(): Scene | null {
    return this.scene;
  }

  get beatIndex(): number {
    return this.at;
  }

  /** The objects and buildings of the place that a camera can be pointed at. */
  get things(): string[] {
    return this.world ? [...this.world.spots.keys()] : [];
  }

  /** Plays one line of the scene, which will last about `span` seconds. */
  beat(index: number, span: number, skipped = false): void {
    const { scene, world } = this;
    if (!scene || !world || !scene.beats.length) return;
    const i = clamp(Math.round(index), 0, scene.beats.length - 1), beat = scene.beats[i], jump = i !== this.at + 1;
    // Whoever skips a line does not want what was left of it either.
    if (jump || skipped) this.effects.clear();
    if (jump) {
      this.reset();
      for (let k = 0; k < i; k++) this.cue(k, true);
    }
    const before = jump ? undefined : scene.beats[i - 1];
    const cut = !(before && before.shot === beat.shot && before.on === beat.on && (beat.move === 'static' || beat.move === before.move));
    const done = this.posing || (jump && i > 0), last = this.star;
    // Hands are seen doing it, not on their way; and a face fills the picture only once it has got there.
    this.cue(i, done, cut && ARRIVED.has(beat.shot) ? beat.on : undefined);
    if (done) for (const actor of this.cast) { this.attend(actor); actor.update(0.6, this.time, 0.3); }
    const shot = this.framing(beat);
    // Nor does the head of a dragon sweep across the picture to look at whoever has it.
    const sweeps = (actor: Actor): boolean => PORTRAITS.has(shot) && actor.puppet.limbs().some(l => (l.thick ?? 0) > 0.1);
    if (cut) for (const actor of this.cast) if (actor === last || actor === this.star || sweeps(actor)) { this.attend(actor); actor.face(this.stepTime, this.weather.wind); }

    if (beat.fx) {
      const caster = this.find(beat.fx.on) ?? this.find(beat.on) ?? this.find(beat.who), from = this.spot(beat.fx.on ?? beat.on ?? beat.who), other = caster && this.partner(caster);
      this.effects.play(beat.fx.kind, { world, on: from, towards: other ? this.spot(other.id) : null, color: caster?.design.colors[2] ?? caster?.design.colors[0] ?? '#7fd0ff', seed: beat.take ?? `${scene.id}:${i}` });
    }

    if (!cut) this.operator.linger(span);
    else {
      this.operator.roll(this.shoot(beat, shot, span, i));
      // Whoever places words on the picture needs to know now where everyone will be.
      this.operator.update(this.camera, 0, this.time, world);
    }
  }

  /** What a line changes on stage: who does what, who looks at whom and who the picture is about. */
  private cue(k: number, instant: boolean, already?: string): void {
    const beat = this.scene!.beats[k];
    this.at = k;
    this.act(beat, instant, already);
    this.listen(beat);
    const shot = this.framing(beat);
    this.star = PORTRAITS.has(shot) ? this.find(beat.on) ?? null : null;
    this.near = shot === 'close' || shot === 'extreme-close' || shot === 'medium' || shot === 'dutch';
    for (const actor of this.striking) if (this.cast.includes(actor)) this.stances.set(actor, actor.turned(this.sight(actor)));
    this.striking.clear();
  }

  /** From over a shoulder that is upstage one would see the empty side of the set. */
  private framing(beat: Beat): ShotId {
    const on = this.find(beat.on), other = on && this.partner(on);
    if (beat.shot !== 'over-shoulder' || !on || !other) return beat.shot;
    const a = on.group.position, b = other.group.position;
    return Math.abs(Math.atan2(b.x - a.x, b.z - a.z)) * 57.3 > 100 ? 'medium' : beat.shot;
  }

  /** What an actor looks at, or seems to. */
  private sight(actor: Actor): Vector3 | null {
    const g = this.gazes.get(actor) ?? null, at = g instanceof Actor ? g.anchor('eyes', new Vector3()) : g;
    if (!at || actor !== this.star) return at;
    const here = actor.group.position, dx = at.x - here.x, dz = at.z - here.z, a = (Math.atan2(dx, dz) * 180) / Math.PI, level = actor.anchor('eyes', new Vector3()).y, slope = Math.hypot(dx, dz) * 0.2;
    // Small creatures talking to tall people would only show their chin.
    at.y = clamp(at.y, level - slope, level + slope);
    if (Math.abs(a) <= CHEAT) return at;
    // Straight upstage either side will do: the one with more stage.
    const side = Math.abs(a) > 160 ? (here.x > 0 ? -1 : 1) : Math.sign(a), far = Math.max(0.6, Math.hypot(dx, dz)), to = (side * CHEAT * Math.PI) / 180;
    return new Vector3(here.x + Math.sin(to) * far, at.y, here.z + Math.cos(to) * far);
  }

  /** The eyes follow the scene. So does the body, unless it is busy aiming; but whoever has the picture turns to the audience. */
  private attend(actor: Actor): void {
    actor.gaze = this.sight(actor);
    actor.stance = actor === this.star ? null : this.stances.get(actor) ?? null;
    actor.near = this.near && actor === this.star;
    actor.still = this.posing;
    actor.grain = this.canvas.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360) * Math.max(0.3, actor.anchor('head', this.there).distanceTo(this.camera.position)));
  }

  private shoot(beat: Beat, shot: ShotId, span: number, i: number): ReturnType<typeof frame> {
    const on = this.find(beat.on) ?? null, spot = on ? undefined : this.world!.spots.get(beat.on ?? '');
    // Whoever has the picture has already turned.
    const facing = !on ? 0 : on === this.star && !on.moving ? on.looking() : on.facing(this.sight(on));
    // A detail shows what the line speaks of: the pendant, the eyes, the hand and what it has just taken.
    const part = !on || shot !== 'detail' ? undefined : beat.acts.some(a => a.who === on.id && a.held && a.held !== 'none') ? 'held' as const : detailOf(beat.text) ?? (on.puppet.laden ? 'held' as const : 'head' as const);
    return frame({ shot, move: beat.move, on, facing, part, thing: spot ? { at: spot.at, size: spot.size } : null, partner: on ? this.partner(on) : null, cast: this.cast, world: this.world!, lens: this.style.lens ?? 1, aspect: this.camera.aspect, span, seed: beat.take ?? `${this.scene!.id}:${i}` });
  }

  private act(beat: Beat, instant: boolean, already?: string): void {
    for (const act of beat.acts) {
      const actor = this.troupe.find(a => a.id === act.who);
      if (!actor) continue;
      const here = this.cast.includes(actor);
      if (act.feel) actor.feel(act.feel, instant);
      if (act.at === 'offstage') {
        if (here) this.leave(actor, instant);
        continue;
      }
      if (act.held) actor.hold(act.held);
      if (act.pose ? AIMED.has(act.pose) : act.at && this.stances.has(actor)) this.striking.add(actor);
      if (act.pose || act.at) this.stances.delete(actor);
      if (act.pose) actor.pose(act.pose, instant || !here || act.who === already);
      if (!here) this.arrive(actor, act.at ?? 'center', instant);
      else if (act.at) this.stand(actor, act.at, instant);
      if (instant) actor.group.updateWorldMatrix(true, true);
    }
  }

  /** Who speaks and who looks at whom. */
  private listen(beat: Beat): void {
    const talker = this.find(beat.who) ?? null, previous = this.speaker;
    this.speaker = beat.kind === 'd' ? talker : null;
    const focus = this.speaker ?? this.find(beat.on) ?? null;
    for (const actor of this.cast) {
      actor.speaking = actor === this.speaker;
      // Seen from behind, they contemplate the landscape.
      actor.heading = beat.shot === 'behind' && actor.id === beat.on ? 176 : null;
      if (actor.heading !== null) this.gazes.set(actor, new Vector3(actor.group.position.x * 1.4, actor.height * 1.2, -60));
      else if (beat.kind === 't' && actor === talker) this.gazes.set(actor, null);
      else if (actor === focus) this.gazes.set(actor, this.chosen(actor) ?? (previous && previous !== actor ? previous : null) ?? this.partner(actor));
      else this.gazes.set(actor, focus ?? this.partner(actor));
    }
  }

  private find(id: string | undefined): Actor | undefined {
    return id ? this.cast.find(a => a.id === id || (id === 'system-panel' && isWindow(a.design))) : undefined;
  }

  /** Who the direction says that shares the picture with this character. */
  private chosen(actor: Actor): Actor | undefined {
    const beat = this.scene?.beats[this.at], other = beat?.on === actor.id ? this.find(beat.with) : undefined;
    return other === actor ? undefined : other;
  }

  /** Whoever this character is dealing with: the one that was chosen, the last other speaker, or the nearest person. */
  private partner(actor: Actor): Actor | null {
    const beats = this.scene?.beats ?? [], chosen = this.chosen(actor);
    if (chosen) return chosen;
    for (let i = this.at; i >= Math.max(0, this.at - 6); i--) {
      const who = beats[i]?.who, other = who && who !== actor.id ? this.find(who) : undefined;
      if (other) return other;
    }
    let best: Actor | null = null, near = Infinity;
    for (const other of this.cast) {
      if (other === actor) continue;
      const d = other.group.position.distanceTo(actor.group.position);
      if (d < near) { near = d; best = other; }
    }
    return best;
  }

  private spot(id: string | undefined): Spot {
    const world = this.world!, actor = this.find(id);
    if (actor) return { at: actor.group.position.clone(), chest: actor.anchor('chest', new Vector3()), height: actor.height, girth: actor.puppet.girth, yaw: (actor.group.rotation.y * 180) / Math.PI, actor };
    const thing = id ? world.spots.get(id) : undefined;
    // Small things are on top of something.
    if (thing) return { at: thing.at.clone().setY(thing.size < 0.6 ? thing.at.y - thing.size / 2 : world.ground(thing.at.x, thing.at.z)), chest: thing.at.clone(), height: thing.size, girth: thing.size * 0.4, yaw: 0, actor: null };
    const at = new Vector3(0, world.ground(0, -1.2), -1.2);
    return { at, chest: at.clone().setY(at.y + 1.1), height: 0, girth: 0.5, yaw: 0, actor: null };
  }

  /** Where a character's head is on screen, for bubbles. */
  locate(id: string): Located | null {
    const actor = this.find(id);
    if (!actor) return null;
    this.camera.updateMatrixWorld();
    const p = actor.anchor('head', new Vector3()), t = actor.anchor('top', new Vector3());
    p.project(this.camera);
    t.project(this.camera);
    return { x: p.x * 0.5 + 0.5, y: 0.5 - p.y * 0.5, top: 0.5 - t.y * 0.5, visible: p.z < 1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.1 };
  }

  /** The same down to their feet, for whoever wants to point at them. */
  outline(id: string): Outlined | null {
    const actor = this.find(id), head = this.locate(id);
    if (!actor || !head) return null;
    const { camera } = this, chest = actor.anchor('chest', new Vector3()), side = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(clamp(actor.puppet.girth * 0.6, 0.18, 1.2)).add(chest);
    const feet = actor.group.position.clone(), below = feet.clone().applyMatrix4(camera.matrixWorldInverse).z > -camera.near;
    return { ...head, feet: below ? 1.2 : 0.5 - feet.project(camera).y * 0.5, half: Math.abs(side.project(camera).x - chest.project(camera).x) * 0.5 };
  }

  /** The places where one can stand, as they fall on the picture. */
  marks(): { id: StageMarkId; x: number; y: number; visible: boolean }[] {
    const { world, camera } = this;
    if (!world) return [];
    camera.updateMatrixWorld();
    return (Object.keys(world.marks) as StageMarkId[]).map(id => {
      const at = world.marks[id].at.clone(), behind = at.clone().applyMatrix4(camera.matrixWorldInverse).z > -camera.near;
      at.project(camera);
      return { id, x: at.x * 0.5 + 0.5, y: 0.5 - at.y * 0.5, visible: !behind && Math.abs(at.x) < 1 && Math.abs(at.y) < 1 };
    });
  }

  /* ---------------------------------------------------------------- */
  /* Time                                                              */
  /* ---------------------------------------------------------------- */

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.measure();
  }

  private measure(): void {
    const { style, width, height } = this, density = Math.min(globalThis.devicePixelRatio || 1, this.density) * this.quality;
    const k = style.lines ? style.lines / height : density, w = Math.max(2, Math.round(width * k)), h = Math.max(2, Math.round(height * k));
    if (this.canvas.width !== w || this.canvas.height !== h) this.renderer.setSize(w, h, false);
    this.canvas.style.imageRendering = style.lines ? 'pixelated' : 'auto';
    this.composer.setSize(w, h);
    this.shared.uFine.value = 2 / h;
    this.camera.aspect = width / height;
  }

  start(): void {
    if (this.loop) return;
    this.last = performance.now();
    const tick = (now: number): void => {
      this.loop = requestAnimationFrame(tick);
      const passed = (now - this.last) / 1000, dt = Math.min(0.1, passed);
      this.last = now;
      if (this.adapt && !document.hidden && this.pace.lap(passed)) {
        this.quality = this.pace.quality;
        this.measure();
      }
      this.update(dt);
      this.draw();
      this.onFrame?.(dt);
    };
    this.loop = requestAnimationFrame(tick);
  }

  stop(): void {
    cancelAnimationFrame(this.loop);
    this.loop = 0;
  }

  /** The page is busy with something else: a late frame is no reason to give up sharpness. */
  excuse(): void {
    this.pace.excuse();
  }

  private light(scene: Scene): void {
    const inside = this.world?.inside ?? false, lit = applyLight(this.shared, this.sky.material, { time: scene.time, mood: scene.mood, weather: scene.weather, inside });
    this.world?.tune(lit);
    this.composer.look.gloom = lit.gloom;
  }

  update(dt: number): void {
    const { scene, world, shared, camera, style, effects, weather } = this;
    if (!scene || !world) return;
    this.time += dt;
    if (this.transition) { this.transition.t += dt / this.transition.span; if (this.transition.t >= 1) this.transition = null; }
    this.veil += clamp(this.veilTo - this.veil, -dt * 1.4, dt * 1.4);

    // Some arts move like stop motion.
    this.lag += dt;
    const step = style.fps ? 1 / style.fps : 0, moves = this.lag >= step - 1e-4;
    if (moves) this.stepTime = this.time;
    shared.uTime.value = this.stepTime;

    const impact = effects.update(dt);
    this.operator.tremor = impact.tremor;
    this.operator.update(camera, dt, this.time, world);
    if (moves) {
      this.mouths();
      for (const actor of this.troupe) {
        this.attend(actor);
        actor.update(this.lag, this.stepTime, weather.wind);
      }
      this.lag = 0;
    }
    for (const [id, halo] of this.halos) { const actor = this.find(id); halo.move(actor?.group.position ?? camera.position, actor ? 0.5 : 0); for (const m of halo.meshes) m.visible = Boolean(actor); }

    this.light(scene);
    // Whatever the camera looks at stays on this side of the fog.
    const haze = shared.uFogStart;
    haze.value = Math.max(haze.value, this.operator.focus * (haze.value < 10 ? 0.55 : 0.9));
    weather.update(dt, camera, world.ground(camera.position.x, camera.position.z) * (world.inside ? 0 : 1), world.inside);
    this.shine(impact.dim);
    world.update(this.stepTime, camera);
    this.lamps(impact.light);
  }

  private mouths(): void {
    const { speaker } = this;
    for (const actor of this.troupe) actor.voice = 0;
    if (!speaker) return;
    const t = this.stepTime;
    speaker.voice = this.voice ?? clamp(0.5 + 0.75 * Math.sin(t * 17) * noise2(t * 3.1, 4) + 0.35 * noise2(t * 9, 8), 0, 1) * smoothstep(-0.55, -0.2, noise2(t * 1.3, 2));
  }

  /** Lightning that fills the sky, and the opposite. */
  private shine(dim: number): void {
    const { shared, weather } = this, flash = weather.flash * (this.world?.inside ? 0.6 : 1);
    if (flash > 0) {
      (shared.uKeyCol.value as Color).lerp(this.flashColor.set('#dfe9ff').multiplyScalar(1.9), flash);
      for (const k of ['uSkyMid', 'uSkyLow', 'uSkyCol'] as const) (shared[k].value as Color).lerp(this.flashColor.set('#c4d4ee'), flash * 0.55);
    }
    if (dim > 0) for (const k of ['uKeyCol', 'uSkyCol', 'uGndCol', 'uRimCol', 'uSkyTop', 'uSkyMid', 'uSkyLow', 'uSkyGround'] as const) (shared[k].value as Color).multiplyScalar(1 - dim);
  }

  /** The last lamps belong to what moves: torches in hand and spells. */
  private lamps(effect: { at: Vector3; color: Color; power: number; radius: number }): void {
    const pos = this.shared.uLampPos.value as Vector4[], col = this.shared.uLampCol.value as Color[];
    const carried = this.cast.map(a => a.lamp()).filter((l): l is Lamp => l !== null).map(l => ({ at: l.at, color: new Color(l.color), power: l.power * (1 + 0.08 * Math.sin(this.time * 11 + l.at.x * 5)), radius: 4.5 }));
    const all = [effect, ...carried].filter(l => l.power > 0).sort((a, b) => b.power - a.power);
    for (let i = PLACE_LAMPS; i < LAMPS; i++) {
      const l = all[i - PLACE_LAMPS];
      if (l) { pos[i].set(l.at.x, l.at.y, l.at.z, l.radius); col[i].copy(l.color).multiplyScalar(l.power); } else { pos[i].set(0, -99, 0, 1); col[i].setRGB(0, 0, 0); }
    }
  }

  draw(): void {
    const { scene, world, shared, camera, composer, style, transition } = this;
    if (!scene || !world) return;
    (shared.uShade.value as Vector4).set(...style.shade);
    shared.uWrap.value = style.wrap;
    shared.uDetail.value = style.detail;
    shared.uFacet.value = style.facet ?? 0;
    shared.uBoil.value = style.boil ?? 0;

    const light = composer.lightCamera, reach = 16;
    light.position.copy(shared.uKeyDir.value as Vector3).multiplyScalar(40);
    light.lookAt(0, 0, 0);
    Object.assign(light, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 90 });
    light.updateProjectionMatrix();

    camera.updateMatrixWorld();
    const disc = (this.sky.material.uniforms.uDisc.value as Vector4).x, shows = !world.inside && disc > 0;
    onScreen(camera, shared.uSunDir.value as Vector3, shows ? 1 : 0, composer.look.sun);
    composer.setTransition(transition?.kind ?? 'dissolve', transition ? transition.t : 1, transition?.tint ?? this.flashColor);
    composer.setVeil(this.veil, this.effects.impact.flash, this.effects.impact.flashColor);
    composer.render(this.root, camera, style, { step: this.stepTime, focus: this.operator.focus });
  }

  /* ---------------------------------------------------------------- */
  /* Stills                                                            */
  /* ---------------------------------------------------------------- */

  /** A picture of one beat, for storyboards and covers. The stage must not be running. */
  still(scene: Scene, beat: number, width: number, height: number, out: HTMLCanvasElement = document.createElement('canvas')): HTMLCanvasElement {
    const { quality } = this;
    this.quality = 1;
    this.resize(width, height);
    this.transition = null;
    this.posing = true;
    this.enter(scene, beat, true);
    this.veil = this.veilTo = 0;
    this.operator.settle();
    // A moment of life so that bodies, cloth and effects reach their pose.
    const fx = scene.beats[beat]?.fx, pre = fx ? 0.55 : 0.4;
    for (let i = 0; i < 8; i++) {
      this.update(pre / 8);
      for (const actor of this.cast) actor.snap();
    }
    this.operator.settle();
    this.update(0);
    this.draw();
    out.width = Math.round(width * Math.min(globalThis.devicePixelRatio || 1, this.density));
    out.height = Math.round(height * Math.min(globalThis.devicePixelRatio || 1, this.density));
    const g = out.getContext('2d')!;
    g.imageSmoothingEnabled = !this.style.lines;
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.canvas, 0, 0, out.width, out.height);
    this.quality = quality;
    this.posing = false;
    return out;
  }

  dispose(): void {
    this.stop();
    this.scene = null;
    this.setBook(EMPTY);
    this.weather.clear();
    this.effects.clear();
    this.composer.dispose();
    this.dummies?.puppet.dispose();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    for (const m of Object.values(this.materials)) m.dispose();
    this.renderer.dispose();
  }
}

export type { Mark };
