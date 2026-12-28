/**
 * A place, complete: land, buildings, plants, furniture, light, and what the
 * people of the story need from it: where to stand, sit and enter.
 */
import { hash, rng, type BuildDesign, type FloraId, type LocationDesign, type MarkId, type MoodId, type StageMarkId, type Rng, type SurfaceId, type TimeId, type WeatherId } from '@nv/core';
import { Color, Group, InstancedMesh, Matrix4, Mesh, Quaternion, ShaderMaterial, Vector3, Vector4, type Camera, type Object3D } from 'three';
import { CASTS } from '../gfx/composer.ts';
import { Ids, Mesher, type P2, type P3, type Roles } from '../gfx/mesher.ts';
import { clamp, mix, noise2, smoothstep } from '../gfx/noise.ts';
import { LAMPS, worldMaterial, type WorldUniforms } from '../gfx/world-material.ts';
import { architecture } from './architecture.ts';
import { gather, gathering } from './crowd.ts';
import { buildBackdrop, caveRock, caveShell, cloudSea, floatingIslets, heavens, waterfall, woodDyes, type CaveRock, type Placement, type Scenery } from './backdrop.ts';
import { fallenLeaves, farTree, FLORA_KINDS, groundTuft, type Season } from './flora.ts';
import { buildRoom, type Room } from './interior.ts';
import { erect, levelGround, planLots, type Lot, type Monument, type Paving } from './layout.ts';
import type { LitScene } from './light.ts';
import { addLamp, createSetting, findItem, fit, housed, isFree, put, type Lamp, type Setting, type Spot } from './placing.ts';
import { TASTES } from './rooms.ts';
import { STRUCTURE_KINDS, type Site } from './structures.ts';
import { buildFloor, buildPuddles, buildTerrain, buildWater, paintFloorPattern, shapeLand, SURFACE_LOOKS, type Land } from './terrain.ts';

/** Lamps the place may use; the rest belong to effects and to what people carry. */
export const PLACE_LAMPS = LAMPS - 2;

export interface WorldRequest {
  place: LocationDesign;
  time: TimeId;
  mood: MoodId;
  weather: readonly WeatherId[];
  props: readonly { item: string; at: MarkId }[];
  builds: readonly BuildDesign[];
  /** Marks used by the scene, so that there is a seat when somebody sits. */
  marks: ReadonlySet<MarkId>;
}

export interface Mark {
  at: Vector3;
  yaw: number;
  rest: 'sit' | 'lie' | null;
  /** Of a chair: where the floor is free next to it, for whoever falls from it or leaves it. */
  floor?: Vector3;
}

export interface World {
  readonly key: string;
  readonly group: Group;
  readonly place: LocationDesign;
  readonly inside: boolean;
  readonly room: Room | null;
  readonly marks: Record<StageMarkId, Mark>;
  readonly lamps: Lamp[];
  readonly spots: Map<string, Spot>;
  /** What rises highest behind the stage: a view of the whole place should not cut it. */
  readonly sight: { x: number; z: number; top: number } | null;
  /** Height of what can be walked on. */
  ground(x: number, z: number): number;
  /** Nothing solid stands between two points. */
  clear(from: Vector3, to: Vector3): boolean;
  /** Fits the light of the hour to this place. Call after `applyLight`. */
  tune(lit: LitScene): void;
  update(time: number, camera: Camera): void;
  dispose(): void;
}

export interface Materials {
  solid: ShaderMaterial;
  leafy: ShaderMaterial;
  /** Grass, flowers and petals: leaves without outline. */
  cover: ShaderMaterial;
}

export const createMaterials = (shared: WorldUniforms): Materials => ({ solid: worldMaterial(shared), leafy: worldMaterial(shared, { foliage: true }), cover: worldMaterial(shared, { foliage: true, fine: true }) });

const NIGHT = new Set<TimeId>(['night', 'moonlit', 'blood-moon', 'aurora', 'cosmos', 'eclipse']);
const DARKISH = new Set<TimeId>(['dusk', 'stormy', 'inferno', 'dream']);
const nightOf = (time: TimeId): number => (NIGHT.has(time) ? 1 : DARKISH.has(time) ? 0.55 : time === 'dawn' || time === 'sunset' ? 0.3 : 0);

const snowy = (weather: readonly WeatherId[]): boolean => weather.some(w => w === 'snow' || w === 'blizzard');
const rainy = (weather: readonly WeatherId[]): boolean => weather.some(w => w === 'rain' || w === 'storm');

/** Two requests with the same key look the same, so the place can be kept. */
export function worldKey(r: WorldRequest): string {
  const needs = [...r.marks].filter(m => m === 'seat' || m === 'height').sort().join('+');
  return [r.place.id, JSON.stringify(r.place), nightOf(r.time), snowy(r.weather) ? 'snow' : '', rainy(r.weather) ? 'rain' : '', needs, r.props.map(p => `${p.item}@${p.at}`).join(','), r.place.inside ? r.time : ''].join('|');
}

const rolesOf = (place: LocationDesign): Roles => ({ primary: place.colors[0] ?? '#8a5c36', secondary: place.colors[1] ?? '#5d6b58', accent: place.colors[2] ?? place.colors[1] ?? '#a8473e' });

/** Where people stand, before looking at what is in the way. */
const STAND: Partial<Record<StageMarkId, P2>> = {
  center: [0, 0], left: [-1.05, 0], right: [1.05, 0], 'far-left': [-2.7, -0.3], 'far-right': [2.7, -0.3], 'front-left': [-1.7, 1.5], 'front-right': [1.7, 1.5], 'back-left': [-1.35, -1.6], 'back-right': [1.35, -1.6], back: [0, -2.3],
};

interface Draft {
  request: WorldRequest;
  group: Group;
  materials: Materials;
  shared: WorldUniforms;
  ids: Ids;
  roles: Roles;
  random: Rng;
  set: Setting;
  season: Season;
  seed: number;
  night: number;
  /** Only inside a cave. */
  cave: CaveRock | null;
}

function addMesh(d: Draft, m: Mesher, options: { leafy?: boolean; casts?: boolean } = {}): Mesh | null {
  if (!m.count) return null;
  const mesh = new Mesh(m.build(), options.leafy ? d.materials.leafy : d.materials.solid);
  if (options.casts !== false) mesh.layers.enable(CASTS);
  d.group.add(mesh);
  return mesh;
}

const matrix = new Matrix4(), turn = new Quaternion(), position = new Vector3(), scaling = new Vector3(), UP = new Vector3(0, 1, 0);

/** Many copies of a few shapes, near ones with shadow. */
function grove(d: Draft, variants: number, make: (m: Mesher, random: Rng) => void, places: Placement[], leafy: boolean | 'cover' = true, parent: Object3D = d.group): void {
  if (!places.length) return;
  const n = Math.min(variants, places.length), tint = new Color();
  for (let v = 0; v < n; v++) {
    const m = new Mesher({ roles: d.roles, ids: d.ids });
    make(m, d.random);
    if (!m.count) continue;
    const geometry = m.build();
    const mine = places.filter((_, i) => i % n === v);
    for (const near of [true, false]) {
      const list = mine.filter(p => Math.hypot(p.x, p.z) < 21 === near);
      if (!list.length) continue;
      const mesh = new InstancedMesh(geometry, leafy === 'cover' ? d.materials.cover : leafy ? d.materials.leafy : d.materials.solid, list.length);
      list.forEach((p, i) => {
        const k = 0.86 + d.random() * 0.24, wide = p.scale * (0.92 + d.random() * 0.16);
        mesh.setMatrixAt(i, matrix.compose(position.set(p.x, p.y, p.z), turn.setFromAxisAngle(UP, (p.yaw * Math.PI) / 180), scaling.set(wide, p.scale, wide)));
        mesh.setColorAt(i, tint.setRGB(k * (0.97 + d.random() * 0.06), k, k * (0.95 + d.random() * 0.08)));
      });
      if (near && leafy !== 'cover') mesh.layers.enable(CASTS);
      parent.add(mesh);
    }
  }
}

function scenery(d: Draft, land: Land, site: Site): Scenery & { finish(): void } {
  const solid = new Mesher({ roles: d.roles, ids: d.ids }), leafy = new Mesher({ roles: d.roles, ids: d.ids });
  return {
    solid, leafy, shared: d.shared, land, site, season: d.season, random: d.random, seed: d.seed,
    grove: (variants, make, places, leafyOnes) => grove(d, variants, make, places, leafyOnes),
    add: object => {
      const mesh = object as Mesh;
      if (mesh.isMesh && !(mesh.material instanceof ShaderMaterial)) mesh.material = d.materials.solid;
      d.group.add(object);
    },
    finish: () => {
      addMesh(d, solid, { casts: false });
      addMesh(d, leafy, { casts: false, leafy: true });
    },
  };
}

function siteFor(d: Draft): Site {
  const { place } = d.request;
  return {
    random: d.random, culture: place.culture, night: d.night, ruined: place.ruined, colors: place.colors,
    style: architecture(place.culture, d.random, { colors: place.colors, ruined: place.ruined, night: d.night }),
    light: (at, color, power) => addLamp(d.set, at, color, power),
  };
}

/* ------------------------------------------------------------------ */
/* Outdoors                                                            */
/* ------------------------------------------------------------------ */

function pave(m: Mesher, land: Land, p: Paving): void {
  const look = SURFACE_LOOKS[p.surface], a = new Color(look.color), b = new Color(look.alt), c = new Color();
  const strip = (x0: number, x1: number, lift: number, surface: SurfaceId, dye?: string): void => {
    const s = SURFACE_LOOKS[surface], nx = Math.max(2, Math.round((x1 - x0) / 1.4)), nz = Math.round((p.z1 - p.z0) / 1.6);
    m.object().grid(nx, nz, (u, v) => { const x = mix(x0, x1, u), z = mix(p.z1, p.z0, v); return [x, land.height(x, z) + lift, z]; }, {
      uv: (u, v) => [mix(x0, x1, u), mix(p.z1, p.z0, v)],
      before: (_q, u, v) => {
        c.copy(surface === p.surface ? a : new Color(s.color)).lerp(surface === p.surface ? b : new Color(s.alt), clamp(noise2(u * 9 + x0, v * 24) * 0.9 + 0.5, 0, 1));
        m.paint(s.mat, dye ?? c);
        paintFloorPattern(m, surface);
      },
    });
  };
  if (!p.road) return strip(p.x0, p.x1, 0.035, p.surface);
  const kerb = 4.1;
  strip(-kerb, kerb, 0.03, p.surface);
  for (const s of [-1, 1]) {
    strip(s < 0 ? p.x0 : kerb, s < 0 ? -kerb : p.x1, 0.15, 'flagstone', '#8d8a84');
    m.object().paint('concrete', '#a8a49c').at(s * kerb, 0, (p.z0 + p.z1) / 2, () => void m.box(0.16, 0.17, p.z1 - p.z0));
  }
  for (let z = p.z1 - 2; z > p.z0; z -= 4) m.object().paint('plain', '#e8e2cf').at(0, land.height(0, z) + 0.04, z, () => void m.box(0.14, 0.006, 1.7));
}

/** Plants, stones and grass. Keeps the acting area and the line of sight of the camera open. */
const GLOWING: Partial<Record<FloraId, string[]>> = { crystals: ['#7fe0d0', '#8fc8ff', '#b79cff'], 'giant-mushroom': ['#ffc98a', '#8fe0d8', '#d0a0ff'], alien: ['#e87ac8', '#5fd8c8', '#a08cff'] };

function plant(d: Draft, land: Land, lots: Lot[], paving: Paving | null, worn?: (x: number, z: number) => number): number {
  const { request: { place }, random, season, set } = d;
  const built = (x: number, z: number, r: number): boolean => {
    if (paving && x > paving.x0 - r && x < paving.x1 + r && z > paving.z0 - r && z < paving.z1 + r) return true;
    return lots.some(l => {
      const k = STRUCTURE_KINDS[l.kind], a = (l.yaw * Math.PI) / 180, dx = x - l.x, dz = z - l.z;
      return Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) < k.w / 2 + r && Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) < k.d / 2 + r + 0.6;
    });
  };
  const steep = (x: number, z: number): number => Math.max(Math.abs(land.height(x + 0.5, z) - land.height(x - 0.5, z)), Math.abs(land.height(x, z + 0.5) - land.height(x, z - 0.5)));
  const wedge = (x: number, z: number, margin: number): boolean => z > -1 && Math.abs(x) < margin + Math.max(0, z) * 0.42;
  const edge = Number.isFinite(land.radius) ? land.radius - 1 : 60;

  const sow = (n: number, r0: number, r1: number, options: { room: number; lean?: number; wedge?: number; power?: number; wet?: boolean; size?: [number, number]; flat?: number; clump?: number }): Placement[] => {
    const out: Placement[] = [], limit = Math.min(r1, edge);
    let cx = 0, cz = 0, left = 0;
    for (let tries = 0; out.length < n && tries < n * 14; tries++) {
      let x: number, z: number;
      if (options.clump && left > 0) { x = cx + random.range(-1, 1) * options.clump; z = cz + random.range(-1, 1) * options.clump; left--; }
      else {
        const a = random() * Math.PI * 2, r = mix(r0, limit, random() ** (options.power ?? 0.75));
        x = Math.sin(a) * r;
        z = Math.cos(a) * r;
        if (options.clump) { cx = x; cz = z; left = random.int(3, 9); }
      }
      const r = Math.hypot(x, z);
      if (r < r0 || r > limit || (options.wedge !== undefined && wedge(x, z, options.wedge)) || built(x, z, options.room * 0.55) || steep(x, z) > (options.flat ?? 0.9)) continue;
      if (land.water) {
        const depth = land.water.level - land.height(x, z);
        if (options.wet ? depth < -0.12 || depth > 0.9 : depth > -0.08) continue;
      } else if (options.wet) continue;
      if (options.room > 0.7 && (out.some(p => Math.hypot(p.x - x, p.z - z) < options.room) || !isFree(set, x, z, options.room * 0.4))) continue;
      out.push({ x, y: land.height(x, z) - 0.03, z, yaw: random() * 360, scale: random.range(...(options.size ?? [0.85, 1.2])) });
    }
    return out;
  };

  /** In the dark, what glows also lights what surrounds it. */
  const shine = (id: FloraId, places: Placement[], up: number): void => {
    const dyes = GLOWING[id], near = places.filter(p => p.z < 5 && Math.hypot(p.x, p.z) < 15).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)), lit: Placement[] = [];
    if (!dyes || season.night < 0.5) return;
    for (const p of near) if (lit.length < 3 && lit.every(q => Math.hypot(p.x - q.x, p.z - q.z) > 5)) { lit.push(p); addLamp(set, new Vector3(p.x, p.y + up * p.scale, p.z), dyes[lit.length % dyes.length], 1.25); }
  };

  let shade = 0;
  place.flora.forEach((id: FloraId, i) => {
    const kind = FLORA_KINDS[id], share = [1, 0.75, 0.6, 0.5][i] ?? 0.4, make = (m: Mesher, r: Rng): void => kind.make(m, r, season);
    if (kind.kind === 'tree') {
      const n = Math.round(kind.count * share * (lots.length > 4 ? 0.5 : 1));
      const framing: Placement[] = [];
      if (i === 0 && !built(-7.4, 2.6, 1) && !built(8, 1.2, 1) && edge > 9) for (const [x, z] of [[-7.4 - random(), 2.4], [8 + random(), 0.6]]) if (!land.underWater(x, z)) framing.push({ x, y: land.height(x, z) - 0.05, z, yaw: random() * 360, scale: random.range(0.95, 1.15) });
      const trees = [...framing, ...sow(n, 7.4, 44, { room: Math.min(5, kind.radius), wedge: 4.4, power: 0.7, size: [0.82, 1.22] })];
      grove(d, kind.variants, make, trees);
      shine(id, trees, 2.4);
      for (const t of trees) if (Math.hypot(t.x, t.z) < 24) set.obstacles.push({ x: t.x, z: t.z, r: Math.min(0.7, kind.radius * 0.16), h: t.y + kind.height * t.scale, crown: kind.radius * t.scale * 0.85 });
      shade += trees.filter(t => Math.hypot(t.x, t.z) < 18).length * (kind.radius > 1.6 ? 1 : 0.4);
    } else if (kind.kind === 'shrub') {
      const shrubs = sow(Math.round(kind.count * share), 4.4, 24, { room: Math.max(0.75, kind.radius * 0.9), wedge: 2.6, power: 0.8, clump: 1.8 });
      grove(d, kind.variants, make, shrubs);
      shine(id, shrubs, 0.9);
    } else if (kind.kind === 'water') grove(d, kind.variants, make, sow(Math.round(kind.count * share), 3.6, 24, { room: 0.4, wedge: 1.8, wet: true, flat: 2, clump: 1.2 }), 'cover');
    else grove(d, kind.variants, make, sow(Math.round(kind.count * share), 1.5, 19, { room: 0.12, wedge: 0.5, power: 0.62, clump: 0.9 }), 'cover');
  });

  // What grows and lies on any natural ground.
  const look = SURFACE_LOOKS[land.wild];
  if (look.mat === 'grass') {
    const colors = [look.color, look.alt, look.color], tall = land.wild === 'meadow' ? 0.34 : land.wild === 'moss' ? 0.12 : 0.2;
    grove(d, 5, (m, r) => groundTuft(m, r, colors, tall), [...sow(620, 0.9, 13, { room: 0.1, power: 0.62 }), ...sow(520, 9, 30, { room: 0.1, power: 0.8, size: [1, 1.7] })].filter(p => !worn || worn(p.x, p.z) < 0.3), 'cover');
    if (land.wild === 'meadow' && !place.flora.includes('flowers')) grove(d, 3, (m, r) => FLORA_KINDS.flowers.make(m, r, season), sow(70, 1.8, 17, { room: 0.15, clump: 1.1, wedge: 0.6 }), 'cover');
  }
  if (season.autumn || place.flora.some(f => f === 'maple' || f === 'cherry')) grove(d, 4, (m, r) => fallenLeaves(m, r, place.flora.includes('cherry') && !season.autumn ? ['#f6cad6', '#fbe3ea', '#eda9bd'] : ['#c8702c', '#d99a35', '#a84a26']), sow(120, 0.4, 15, { room: 0.1, power: 0.6 }), 'cover');
  if (!SURFACE_LOOKS[land.surface].built || land.surface !== land.wild) {
    const stone = d.cave ? d.cave.pale : land.wild === 'redsand' ? '#a8603c' : land.wild === 'sand' ? '#b8a888' : land.wild === 'ash' || land.wild === 'lava' ? '#4f494c' : land.wild === 'crystal' ? '#8a7fb0' : '#8b8780';
    const rock = (m: Mesher, r: Rng): void => { m.object().paint('rock', new Color(stone).multiplyScalar(r.range(0.85, 1.12))); m.ball(r.range(0.8, 1.2), r.range(0.5, 0.95), r.range(0.8, 1.1), { lump: 0.55, seg: 9, seed: r.int(0, 999), from: -0.5 }); };
    grove(d, 4, rock, sow(46, 1.8, 17, { room: 0.15, wedge: 0.8, size: [0.05, 0.2], clump: 1.1 }), false);
    const boulders = sow(land.wild === 'rock' || land.wild === 'ash' || land.wild === 'redsand' ? 34 : 12, 6.4, 34, { room: 1.4, wedge: 3.4, size: [0.4, 1.5], flat: 1.6 });
    grove(d, 5, rock, boulders, false);
    for (const b of boulders) set.obstacles.push({ x: b.x, z: b.z, r: b.scale * 1.1, h: b.y + b.scale * 0.8 });
  }
  return shade;
}

/** Free places for objects outdoors, best seen first. */
const SLOTS: P2[] = [[-3.6, -1.7], [3.7, -1.9], [-2.4, -3.8], [2.6, -4], [0.4, -4.7], [-5.3, 0.4], [5.4, 0.2], [-5, -3.4], [5.1, -3.6], [0, -6.6]];

function putProps(d: Draft, land: Land, m: Mesher, monuments: ReadonlyMap<string, Monument>): void {
  const { request: { place, props, builds }, random, set } = d, slots = [...SLOTS], done = new Set<string>();
  const stand = (id: string, x: number, z: number, yaw: number, y: number): void => {
    const item = findItem(id, builds);
    if (item) put(m, set, item, x, y, z, yaw);
  };
  const add = (name: string, at?: MarkId): void => {
    const item = findItem(name, builds);
    if (!item || gathering(item.id) || done.has(item.id)) return;
    done.add(item.id);
    const w = item.max[0] - item.min[0], depth = item.max[2] - item.min[2], size = Math.max(w, depth) / 2;
    const site = monuments.get(item.id);
    if (site) {
      // It may have been sculpted off its centre.
      const k = fit(item), x = site.x - ((item.min[0] + item.max[0]) / 2) * k, z = site.z - ((item.min[2] + item.max[2]) / 2) * k;
      put(m, set, item, x, land.height(site.x, site.z) - 0.05, z);
      return;
    }
    let x: number, z: number;
    const beside = at && at !== 'offstage' ? STAND[at] : undefined;
    if (beside) {
      // Beside the person who stands there, on the side away from the camera.
      const [mx, mz] = beside;
      x = mx + (mx === 0 ? 0 : Math.sign(mx) * (0.35 + size * 0.5));
      z = mz - 0.75 - depth / 2;
      if (item.flat) { x = mx; z = mz; }
    } else {
      const i = slots.findIndex(([sx, sz]) => isFree(set, sx, sz, size) && !land.underWater(sx, sz) && Math.hypot(sx, sz) < land.radius - 1);
      [x, z] = slots.splice(Math.max(0, i), 1)[0] ?? [random.range(-6, 6), -5];
      const push = 1 + Math.max(0, size - 0.9) * 0.22;
      x *= push;
      z *= push;
    }
    const y = land.height(x, z), yaw = item.flat ? 0 : Math.round(-x * 9 + random.range(-8, 8));
    if (item.hang) {
      // Something has to hold it up.
      const h = 2.5 - item.min[1] * 0.4;
      m.object().paint('wood').at(x - 0.5, y, z, () => { m.cyl(0.06, 0.05, h + 0.2, 8); m.at(0.32, h, 0, () => void m.box(0.9, 0.07, 0.07)); });
      put(m, set, item, x, y + h, z, yaw);
    } else if (item.wall) {
      const top = item.max[1] + 0.1;
      m.object().paint('wood');
      for (const s of [-1, 1]) m.at(x + s * (w / 2 + 0.06), y, z, () => void m.cyl(0.045, 0.04, top, 8));
      m.at(x, y + top - 0.06, z, () => void m.box(w + 0.3, 0.06, 0.06));
      put(m, set, item, x, y, z + 0.05, 0);
    } else if (item.small) {
      stand(place.culture === 'classical' || place.culture === 'egyptian' ? 'pedestal' : TASTES[place.culture] === 'wild' ? 'stump' : 'crate', x, z, yaw, y);
      const under = findItem(place.culture === 'classical' || place.culture === 'egyptian' ? 'pedestal' : TASTES[place.culture] === 'wild' ? 'stump' : 'crate', builds);
      put(m, set, item, x, y + (under?.max[1] ?? 0.6), z, yaw);
    } else put(m, set, item, x, y - 0.02, z, yaw);
  };
  for (const p of props) add(p.item, p.at);
  for (const id of place.props) add(id);
}

/** Those who only watch come last, when everything else has its place. */
function assemble(d: Draft, marks: Record<StageMarkId, Mark>, height: (x: number, z: number) => number, open: (x: number, z: number) => boolean, room: Room | null): void {
  const { place, props, builds } = d.request, m = new Mesher({ roles: d.roles, ids: d.ids }), done = new Set<string>();
  const stands = (Object.keys(STAND) as StageMarkId[]).map((id): P2 => [marks[id].at.x, marks[id].at.z]), { x, z } = marks.door.at;
  for (const { item, at } of [...props, ...place.props.map(item => ({ item, at: undefined }))]) {
    const kind = gathering(findItem(item, builds)?.id);
    if (!kind || done.has(kind)) continue;
    done.add(kind);
    gather(m, d.set, kind, { culture: place.culture, colors: place.colors, height, open, marks: stands, door: [x, z], seats: ([marks.seat, marks.height] as Mark[]).map((m): P2 => [m.at.x, m.at.z]), room }, at, rng(`${place.id}/${kind}`));
  }
  addMesh(d, m);
}

/** Creates what the scene needs when the place does not offer it. */
function meetNeeds(d: Draft, m: Mesher, ground: (x: number, z: number) => number, room: Room | null): void {
  const { request: { place, marks, builds }, set } = d, taste = TASTES[place.culture];
  const k = room ? Math.min(1, room.w / 9) : 1;
  /** The first place where it fits and nothing stands in front of it. */
  const clearing = (options: readonly P2[], r: number): P2 => options.find(([x, z]) => isFree(set, x, z, r) && isFree(set, x * 0.75, z + r + 0.6, 0.35)) ?? options[0];
  if (marks.has('seat') && !set.seats.length) {
    const id = room ? (place.culture === 'japanese' || taste === 'south' ? 'cushion' : taste === 'wild' ? 'log' : 'chair') : place.culture === 'japanese' || place.culture === 'chinese' ? 'stool' : taste === 'wild' || place.layout === 'none' ? 'log' : 'bench';
    const item = findItem(id, builds), [x, z] = clearing([[1.9 * k, -1], [-1.9 * k, -1], [2.5 * k, -1.6], [-2.5 * k, -1.6], [3.3 * k, -0.7], [-3.3 * k, -0.7]], 0.5);
    if (item) put(m, set, item, x, ground(x, z), z, Math.round((-24 * x) / (1.9 * k)));
  }
  if (marks.has('height') && !room) {
    const [x, z] = clearing([[2.9, -3.6], [-2.9, -3.6], [4.3, -3], [-4.3, -3], [0, -4.8]], 1.3), y = ground(x, z), tall = 1.7;
    if (taste === 'wild' || !SURFACE_LOOKS[place.ground ?? 'grass'].built) {
      m.object().paint('rock', SURFACE_LOOKS[place.ground === 'redsand' ? 'redsand' : place.ground === 'sand' ? 'sand' : 'rock'].color).at(x, y - 0.3, z, () => void m.grid(26, 9, (u, v) => {
        const a = u * Math.PI * 2, r = (1.75 - 0.7 * v ** 1.4) * (0.82 + 0.4 * noise2(Math.sin(a) * 1.7 + 4, Math.cos(a) * 1.7 + v * 1.2, d.seed));
        return v > 0.94 ? [0, tall + 0.3, 0] : [Math.sin(a) * r, Math.min(1, v / 0.88) * (tall + 0.3), Math.cos(a) * r];
      }, { closed: true }));
    } else { m.object().paint('stone').at(x, y, z, () => { m.box(2.2, tall - 0.2, 2, { bevel: 0.06 }).at(0, tall - 0.2, 0, () => void m.box(2.5, 0.2, 2.3, { bevel: 0.04 })); }); }
    set.decks.push({ x, z, w: 1.5, d: 1.5, y: y + tall });
    set.obstacles.push({ x, z, r: 1.4, h: y + tall });
  }
}

/** Where everybody stands. */
function markPlaces(d: Draft, ground: (x: number, z: number) => number, options: { room: Room | null; land: Land | null; lots: Lot[] }): Record<StageMarkId, Mark> {
  const { set } = d, { room, land, lots } = options;
  const kx = room ? Math.min(1, (room.w / 2 - 0.7) / 2.7) : 1, kz = room ? Math.min(1, (room.d / 2 - 0.9) / 2.3) : 1, shift = room ? Math.max(0, 0.2) : 0;
  const inside = (x: number, z: number): boolean => (room ? Math.abs(x) < room.w / 2 - 0.45 && z > -room.d / 2 + 0.45 && z < room.d / 2 - 0.5 : Boolean(land) && !land!.underWater(x, z) && Math.hypot(x, z) < land!.radius - 0.8);
  const taken: P2[] = [];
  const settle = (x: number, z: number): P2 => {
    const ok = (px: number, pz: number): boolean => inside(px, pz) && isFree(set, px, pz, 0.36) && taken.every(t => Math.hypot(t[0] - px, t[1] - pz) > 0.62);
    if (ok(x, z)) return [x, z];
    for (let r = 0.25; r < 4; r += 0.25) for (let i = 0; i < 12; i++) {
      const a = ((i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI) / 6, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (ok(px, pz)) return [px, pz];
    }
    return [x, z];
  };
  const mark = (x: number, z: number, yaw: number, y = ground(x, z)): Mark => ({ at: new Vector3(x, y, z), yaw, rest: null });
  const out = {} as Record<StageMarkId, Mark>;
  for (const [id, [x, z]] of Object.entries(STAND) as [StageMarkId, P2][]) {
    const [px, pz] = settle(x * kx, z * kz + shift);
    taken.push([px, pz]);
    out[id] = mark(px, pz, -px * 14);
  }
  const seat = set.seats[0];
  out.seat = seat ? { at: seat.at.clone(), yaw: seat.yaw, rest: seat.lying ? 'lie' : 'sit' } : { ...out.right, rest: null };
  if (seat && !seat.lying) {
    // In front of it or at its sides, wherever a whole body fits; a chair often has a table in front.
    const a = (seat.yaw * Math.PI) / 180, fx = Math.sin(a), fz = Math.cos(a), fits = ([x, z]: P2): boolean => [-0.8, 0, 0.8].every(k => inside(x + fx * k, z + fz * k) && isFree(set, x + fx * k, z + fz * k, 0.3));
    const spots = [0.9, 1.3, 1.8, 2.4].flatMap(far => [[far, 0], [0.2, far], [0.2, -far], [far * 0.7, far * 0.7], [far * 0.7, -far * 0.7]].map(([f, side]): P2 => [seat.at.x + fx * f + fz * side, seat.at.z + fz * f - fx * side]));
    const free = spots.find(fits) ?? spots.find(([x, z]) => inside(x, z) && isFree(set, x, z, 0.36));
    if (free) out.seat.floor = new Vector3(free[0], ground(...free), free[1]);
  }
  const deck = set.decks.length ? set.decks.reduce((a, b) => (b.y > a.y ? b : a)) : null;
  const perch = lots.map(l => ({ l, p: STRUCTURE_KINDS[l.kind].perch })).find(o => o.p && Math.hypot(o.l.x, o.l.z) < 16);
  if (deck && deck.y > 0.7) out.height = mark(deck.x, deck.z + (room ? deck.d * 0.22 : 0), -deck.x * 8, deck.y);
  else if (perch?.p) {
    const a = (perch.l.yaw * Math.PI) / 180, [x, y, z] = perch.p;
    out.height = mark(perch.l.x + Math.cos(a) * x + Math.sin(a) * z, perch.l.z - Math.sin(a) * x + Math.cos(a) * z, perch.l.yaw, perch.l.y + y);
  } else out.height = deck ? mark(deck.x, deck.z, 0, deck.y) : { ...out.back };
  if (room) { const [x, z] = settle(room.door[0], room.door[2]); out.door = mark(x, z, x > room.w / 2 - 1.6 ? -80 : z > 0 ? 180 : 0); }
  else {
    const main = lots.find(l => !STRUCTURE_KINDS[l.kind].big && l.z < 0 && Math.hypot(l.x, l.z) < 20) ?? lots[0];
    if (main) {
      const a = (main.yaw * Math.PI) / 180, reach = STRUCTURE_KINDS[main.kind].d / 2 + 1.3, x = main.x + Math.sin(a) * reach, z = main.z + Math.cos(a) * reach, r = Math.hypot(x, z), k = r > 9.5 ? 9.5 / r : 1;
      out.door = mark(x * k, z * k, main.yaw);
    } else { const [x, z] = settle(-4.2, -4.4); out.door = mark(x, z, 40); }
  }
  out.air = mark(0, -1, 0, ground(0, -1) + (room ? Math.min(1.5, room.h - 2.4) : 2.3));
  return out;
}

function outdoors(d: Draft): Omit<World, 'key' | 'update' | 'dispose' | 'tune' | 'clear' | 'sight'> & { lots: Lot[]; shade: number; land: Land } {
  const { request: { place, weather }, random, set, ids, roles, season, seed } = d;
  const natural = !place.ground || !SURFACE_LOOKS[place.ground].built;
  const frozen = season.snow && natural && place.ground !== 'ice' && place.ground !== 'lava';
  const water = place.water === 'none' && place.flora.includes('lotus') ? 'pond' : place.water;
  const land = shapeLand(place.land, frozen ? 'snow' : place.ground, water, seed % 997);
  if (season.snow && land.wild !== 'ice' && land.wild !== 'lava') land.wild = 'snow';
  const ocean = place.backdrop === 'ocean' && Number.isFinite(land.radius) === false && place.land !== 'cavern';
  if (ocean) {
    // The land ends some way behind the stage and the sea takes the rest.
    const raw = land.height, level = land.water && land.water.kind !== 'pond' && land.water.kind !== 'waterfall' ? land.water.level : -1.4;
    if (!land.water || land.water.kind === 'pond') land.water = { level, kind: 'sea' };
    const coast = place.land === 'island' ? 0 : -26;
    if (coast) land.height = (x, z) => mix(level - 3.4, raw(x, z), smoothstep(coast - 9, coast + 5, z + noise2(x * 0.06, 2, seed) * 5));
    land.underWater = (x, z) => land.height(x, z) < level + 0.06;
  }
  const plan = planLots(place, land, random), monuments = new Map<string, Monument>();
  for (const { item: name, at } of [...d.request.props, ...place.props.map(item => ({ item, at: undefined }))]) {
    const item = findItem(name, d.request.builds);
    if (!item?.landmark || monuments.has(item.id)) continue;
    const k = fit(item), [x0, , z0] = item.min, [x1, h, z1] = item.max, mark = at && at !== 'offstage' ? STAND[at] : undefined;
    monuments.set(item.id, erect(plan, land, place.layout, { w: (x1 - x0) * k, d: (z1 - z0) * k, h: h * k }, Math.sign(mark?.[0] ?? 0), [...monuments.values()]));
  }
  levelGround(land, plan, [...monuments.values()]);
  const site = siteFor(d);

  const earth = new Mesher({ roles, ids }), solid = new Mesher({ roles, ids });
  const trail = plan.trail, worn = trail && !plan.paving ? (x: number, z: number): number => {
    const t = clamp((z - 9) / (trail.z - 9), 0, 1.05), px = mix(0.4, trail.x, t * t) + Math.sin(z * 0.34 + seed) * 0.7 * (1 - Math.abs(t * 2 - 1));
    return z > 15 || z < trail.z - 1 ? 0 : (1 - smoothstep(0.7, 1.7, Math.abs(x - px) + noise2(x * 1.1, z * 1.1, 3) * 0.6)) * 0.85;
  } : undefined;
  const alien = place.flora.some(f => f === 'alien' || f === 'coral' || f === 'crystals' || f === 'giant-mushroom');
  buildTerrain(earth, land, { size: ocean ? 130 : 170, tint: d.cave?.pale ?? (alien ? place.colors[0] : undefined), stain: d.cave ? 0.62 : undefined, worn });
  if (plan.paving) pave(earth, land, place.ground && SURFACE_LOOKS[place.ground].built ? { ...plan.paving, surface: place.ground, road: place.ground === 'asphalt' } : plan.paving);
  else if (!natural) buildFloor(earth, land, a => 8.4 + 1.6 * noise2(Math.sin(a) * 1.8, Math.cos(a) * 1.8, seed), {});
  buildWater(earth, land, ocean ? 250 : 170);
  // Molten rock is a lamp as long as its bed.
  if (land.water?.kind === 'lava') for (const x of [-7, -1.5, 4, 9]) for (let z = -3.5; z > -14; z -= 0.5) if (land.underWater(x, z)) { addLamp(set, new Vector3(x, land.water.level + 0.7, z + 0.6), '#ff7426', 2.2); break; }
  if (place.water === 'puddles' || (rainy(weather) && !frozen)) buildPuddles(earth, land, random);
  addMesh(d, earth);

  for (const lot of plan.lots) {
    const kind = STRUCTURE_KINDS[lot.kind];
    const own: Site = { ...site, style: architecture(place.culture, random, { colors: random.chance(0.6) ? place.colors : [], ruined: place.ruined, night: d.night }) };
    solid.at(lot.x, lot.y, lot.z, () => kind.build(solid, own), lot.yaw);
    if (!set.spots.has(lot.kind)) set.spots.set(lot.kind, { at: new Vector3(lot.x, lot.y + kind.h * 0.45, lot.z), size: Math.max(kind.h, kind.w) });
  }

  const s = scenery(d, land, site);
  if (d.cave) caveShell(s, d.cave);
  else {
    if (place.land === 'karst' || place.land === 'floating' || place.land === 'peaks') cloudSea(s, place.land === 'karst' ? -13 : place.land === 'floating' ? -17 : -10);
    if (place.land === 'floating') floatingIslets(s);
    buildBackdrop(place.backdrop, s);
  }
  if (land.water?.kind === 'waterfall') waterfall(s);
  s.finish();

  putProps(d, land, solid, monuments);
  const walk = (x: number, z: number): number => {
    let y = land.height(x, z);
    if (plan.paving && x > plan.paving.x0 && x < plan.paving.x1 && z > plan.paving.z0 && z < plan.paving.z1) y += plan.paving.road && Math.abs(x) > 4.1 ? 0.15 : 0.035;
    for (const k of set.decks) if (Math.abs(x - k.x) < k.w / 2 && Math.abs(z - k.z) < k.d / 2) y = Math.max(y, k.y);
    return y;
  };
  meetNeeds(d, solid, walk, null);
  addMesh(d, solid);
  const marks = markPlaces(d, walk, { room: null, land, lots: plan.lots });
  const blocked = plan.lots.map(l => ({ l, k: STRUCTURE_KINDS[l.kind], a: (l.yaw * Math.PI) / 180 }));
  assemble(d, marks, walk, (x, z) => !land.underWater(x, z) && Math.hypot(x, z) < land.radius - 0.6 && Math.abs(walk(x, z) - walk(x * 0.9, z * 0.9)) < 0.5 && blocked.every(({ l, k, a }) => {
    const dx = x - l.x, dz = z - l.z;
    return Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) > k.w / 2 + 0.2 || Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) > k.d / 2 + 0.2;
  }), null);
  const shade = plant(d, land, plan.lots, plan.paving, worn);
  return { group: d.group, place, inside: false, room: null, marks, lamps: [], spots: set.spots, ground: walk, lots: plan.lots, shade, land };
}

/* ------------------------------------------------------------------ */
/* Indoors                                                             */
/* ------------------------------------------------------------------ */

/** What is seen through the big windows. */
function outside(d: Draft, room: Room): void {
  const { place } = d.request, city = place.room !== 'ship-cabin' && place.room !== 'command-deck' && place.room !== 'train-car';
  const high = place.room === 'office' ? -46 : place.backdrop === 'skyline' || place.backdrop === 'megacity' ? -22 : -0.4;
  const base = place.room === 'ship-cabin' ? -4.5 : place.room === 'train-car' ? -1.3 : high;
  const land: Land = { height: () => base, radius: Infinity, water: place.room === 'ship-cabin' ? { level: base, kind: 'sea' } : null, wild: d.season.snow ? 'snow' : 'grass', surface: 'grass', underWater: () => false };
  const s = scenery(d, land, siteFor(d));
  if (place.room === 'command-deck') heavens(s, true);
  else {
    if (place.room === 'ship-cabin') { const m = new Mesher({ ids: d.ids }); buildWater(m, { ...land, height: () => base - 4 }, 240); addMesh(d, m, { casts: false }); }
    else s.solid.object().paint(high < -1 ? 'asphalt' : land.wild === 'snow' ? 'snow' : 'grass', high < -1 ? '#3d434c' : SURFACE_LOOKS[land.wild].color).grid(24, 24, (u, v) => [(u - 0.5) * 380, base, (0.5 - v) * 380], { uv: (u, v) => [u * 380, v * 380] });
    buildBackdrop(place.room === 'ship-cabin' ? 'ocean' : city && (place.backdrop === 'none' || place.backdrop === 'hills') && TASTES[place.culture] !== 'old' ? 'skyline' : place.backdrop, s);
  }
  s.finish();
  if (room.moving) {
    // The world runs past the window: two copies of a strip, one after the other.
    for (const [z0, z1, n, speed, kind] of [[-9, -16, 26, 15, 'pine'], [-20, -44, 60, 7, 'oak']] as const) {
      const strip = new Group(), length = 120, places: Placement[] = [];
      for (let i = 0; i < n; i++) { const x = d.random.range(-60, 60), z = d.random.range(z1, z0), yaw = d.random() * 360, scale = d.random.range(0.8, 1.25); for (const k of [0, 1]) places.push({ x: x + k * length, y: base, z, yaw, scale }); }
      const own = d.request.place.flora.find(f => FLORA_KINDS[f].kind === 'tree') ?? kind, shape = own === 'pine' || own === 'cypress' ? 'conifer' : 'round';
      grove(d, 3, kind === 'pine' ? (m, r) => FLORA_KINDS[own].make(m, r, d.season) : (m, r) => farTree(m, r, shape, woodDyes(d.season, shape)), places, true, strip);
      if (kind === 'pine') {
        const m = new Mesher({ ids: d.ids });
        for (let i = 0; i < 12; i++) m.object().paint('darkwood').at(-60 + i * 20, base, -6.4, () => { m.cyl(0.13, 0.1, 6.6, 7).at(0, 5.7, 0, () => void m.box(1.7, 0.12, 0.12)); });
        for (const y of [5.9, 5.95]) m.object().paint('plain', '#1d1c1f').at(0, base + y, y === 5.9 ? -5.9 : -6.9, () => void m.box(240, 0.03, 0.03));
        strip.add(new Mesh(m.build(), d.materials.solid));
      }
      strip.userData.scroll = { speed, length };
      d.group.add(strip);
    }
  }
}

function indoors(d: Draft): Omit<World, 'key' | 'update' | 'dispose' | 'tune' | 'clear' | 'sight'> & { room: Room; sides: { mesh: Mesh; hidden: (c: Vector3) => boolean }[] } {
  const { request: { place, props, builds }, random, set, ids, roles } = d;
  const daylight = (d.shared.uSkyLow.value as Color).clone().lerp(d.shared.uSkyMid.value as Color, 0.35);
  const style = architecture(place.culture, random, { colors: place.colors, ruined: place.ruined, night: d.night });
  // What the scene puts somewhere goes there, although the place had it in another corner.
  const chosen = new Set(props.map(p => findItem(p.item, builds)?.id)), rest = place.props.filter(name => { const id = findItem(name, builds)?.id; return !chosen.has(id) && !gathering(id); });
  const room = buildRoom({ ...place, props: rest }, { style, set, random, make: () => new Mesher({ roles, ids }), night: d.night, daylight, shared: d.shared });
  const walk = (x: number, z: number): number => {
    let y = 0;
    for (const k of set.decks) if (k.round ? Math.hypot(x - k.x, z - k.z) < k.w / 2 : Math.abs(x - k.x) < k.w / 2 && Math.abs(z - k.z) < k.d / 2) y = Math.max(y, k.y);
    return y;
  };
  for (const p of props) {
    const whole = findItem(p.item, builds), item = whole && housed(whole, room);
    if (!item || set.spots.has(item.id) || gathering(item.id)) continue;
    const spot = (p.at === 'offstage' ? undefined : STAND[p.at]) ?? [0.4, -1.4], size = (Math.max(item.max[0] - item.min[0], item.max[2] - item.min[2]) / 2) * (item.scale ?? 1), kx = Math.min(1, room.w / 7);
    let x = spot[0] * kx + Math.sign(spot[0]) * (0.3 + size * 0.6), z = spot[1] - 0.8 - size;
    if (item.flat) [x, z] = [spot[0] * kx, spot[1]];
    x = clamp(x, -room.w / 2 + size + 0.1, room.w / 2 - size - 0.1);
    z = clamp(z, -room.d / 2 + size + 0.1, room.d / 2 - size - 1);
    if (item.wall) { put(room.walls.back, set, item, clamp(x, -room.w / 2 + size, room.w / 2 - size), 0, -room.d / 2 + 0.04 - item.min[2], 0); continue; }
    if (item.hang) { put(room.ceiling, set, item, x, room.over(x, z) - 0.05, z); continue; }
    if (item.small) { room.core.object().paint('wood').at(x, walk(x, z), z, () => { room.core.cyl(0.05, 0.04, 0.7, 10).at(0, 0.7, 0, () => void room.core.cyl(0.26, 0.26, 0.04, 20)).cyl(0.2, 0.06, 0.05, 16); }); }
    for (let i = 0; i < 8 && !isFree(set, x, z, size); i++) { x += (i % 2 ? -1 : 1) * (0.35 + i * 0.12); z -= 0.1; }
    put(room.core, set, item, clamp(x, -room.w / 2 + size, room.w / 2 - size), walk(x, z) + (item.small ? 0.74 : 0), Math.max(z, -room.d / 2 + size), Math.round(-x * 12));
  }
  meetNeeds(d, room.core, walk, room);
  addMesh(d, room.core);
  const sides: { mesh: Mesh; hidden: (c: Vector3) => boolean }[] = [];
  const { w, d: depth, h } = room;
  const side = (m: Mesher, hidden: (c: Vector3) => boolean): void => { const mesh = addMesh(d, m, { casts: false }); if (mesh) sides.push({ mesh, hidden }); };
  side(room.walls.back, c => c.z < -depth / 2 + 0.12);
  side(room.walls.front, c => c.z > depth / 2 - 0.12);
  side(room.walls.left, c => c.x < -w / 2 + 0.12);
  side(room.walls.right, c => c.x > w / 2 - 0.12);
  side(room.ceiling, c => c.y > h - 0.1 + Math.max(0, room.over(c.x, c.z) - h) * 0.6);
  // Cut face of the set, seen when the camera backs out through the front wall.
  const cut = new Mesher({ ids }), top = room.over(0, 0), far = 26;
  cut.object().paint({ mat: 'plain', color: '#0c0b0f' });
  const flat = (x0: number, x1: number, y0: number, y1: number): void => void cut.quad([x0, y0, depth / 2], [x1, y0, depth / 2], [x1, y1, depth / 2], [x0, y1, depth / 2]);
  flat(-far, -w / 2, -far, far);
  flat(w / 2, far, -far, far);
  flat(-w / 2, w / 2, -far, 0);
  if (top > h + 0.05) for (let i = 0; i < 20; i++) { const x0 = mix(-w / 2, w / 2, i / 20), x1 = mix(-w / 2, w / 2, (i + 1) / 20); cut.quad([x0, room.over(x0, 0), depth / 2], [x1, room.over(x1, 0), depth / 2], [x1, far, depth / 2], [x0, far, depth / 2]); }
  else flat(-w / 2, w / 2, h, far);
  side(cut, c => c.z < depth / 2 + 0.12);
  if (room.view) outside(d, room);
  for (const shaft of room.shafts) d.group.add(shaft);
  const marks = markPlaces(d, walk, { room, land: null, lots: [] });
  assemble(d, marks, walk, (x, z) => Math.abs(x) < w / 2 - 0.35 && z > -depth / 2 + 0.35 && z < depth / 2 - 1, room);
  return { group: d.group, place, inside: true, room, marks, lamps: [], spots: set.spots, ground: walk, sides };
}

/* ------------------------------------------------------------------ */

/**
 * How much of its power every lamp may use. Lamps add up, and a room with a
 * fireplace, two candles and a lantern would be brighter at night than at noon.
 */
function balance(lamps: readonly Lamp[], width: number, depth: number, middle: number): number {
  let sum = 0;
  for (const u of [-0.4, -0.14, 0.14, 0.4]) for (const v of [-0.42, -0.14, 0.14]) for (const l of lamps) {
    const q = ((l.at.x - u * width) ** 2 + (l.at.y - 1.3) ** 2 + (l.at.z - middle - v * depth) ** 2) / (l.radius * l.radius);
    if (q < 1) sum += (l.power * (l.color.r * 0.3 + l.color.g * 0.55 + l.color.b * 0.15) * (1 - q) ** 2) / (1 + 3.5 * q);
  }
  const mean = sum / 12;
  return mean > LAMPLIGHT ? LAMPLIGHT / mean : Math.min(1.5, LAMPLIGHT / Math.max(mean, 0.01));
}
const LAMPLIGHT = 0.3;

export function buildWorld(request: WorldRequest, shared: WorldUniforms, materials: Materials): World {
  const { place, time, weather } = request;
  const seed = hash(`${place.id}/${place.name}`), random = rng(`${place.id}/${place.name}`), night = nightOf(time);
  const cave = place.land === 'cavern' && !place.inside ? caveRock(rng(`${place.id}/rock`), place.colors[0]) : null;
  const season: Season = { snow: snowy(weather) || place.ground === 'snow', autumn: place.ground === 'autumn' || weather.includes('leaves'), night: cave ? Math.max(night, 0.8) : night, colors: place.colors };
  const d: Draft = { request, group: new Group(), materials, shared, ids: new Ids(2, 799), roles: rolesOf(place), random, set: createSetting(random, night, request.builds), season, seed: seed % 9973, night, cave };
  const base = place.inside ? indoors(d) : outdoors(d);
  const { set } = d;

  // The lamps that matter most to the stage.
  const lamps = [...set.lamps].sort((a, b) => b.power / (4 + b.at.length()) - a.power / (4 + a.at.length())).slice(0, PLACE_LAMPS);
  const share = balance(lamps, base.room?.w ?? 14, base.room?.d ?? 9, base.room ? 0 : -2);
  let gain = share;
  const tint = new Color(1, 1, 1);
  const lots = 'lots' in base ? base.lots : [];
  // One sees through a gate, but only through its opening.
  const solids = lots.map(l => ({ x: l.x, z: l.z, c: Math.cos((l.yaw * Math.PI) / 180), s: Math.sin((l.yaw * Math.PI) / 180), w: STRUCTURE_KINDS[l.kind].w * 0.46, d: STRUCTURE_KINDS[l.kind].d * 0.46, h: l.y + STRUCTURE_KINDS[l.kind].h * 0.7, gap: l.kind === 'gate' ? 1.3 : 0, low: l.kind === 'gate' ? l.y + 2.9 : Infinity, top: l.y + STRUCTURE_KINDS[l.kind].h, open: ['bridge', 'pavilion', 'portal', 'dock', 'stairway', 'ruin'].includes(l.kind) })).filter(l => !l.open);

  let sight: World['sight'] = null, rise = 0.13;
  for (const o of [...lots.map(l => ({ x: l.x, z: l.z, top: l.y + STRUCTURE_KINDS[l.kind].h })), ...set.obstacles.filter(o => !o.crown && o.r > 1.6 && o.h > 4).map(o => ({ x: o.x, z: o.z, top: o.h }))]) {
    const steep = (o.top - 2.5) / (18 - o.z);
    if (!place.inside && Math.abs(o.x) < 11 && o.z < -3 && steep > rise) { rise = steep; sight = { x: o.x, z: o.z, top: Math.min(o.top, 30) }; }
  }

  const clear = (from: Vector3, to: Vector3): boolean => {
    const n = Math.max(4, Math.ceil(from.distanceTo(to) / 0.25));
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = mix(from.x, to.x, t), y = mix(from.y, to.y, t), z = mix(from.z, to.z, t);
      if (!place.inside && y < base.ground(x, z) + 0.08) return false;
      for (const o of set.obstacles) if (y < o.h) { const l = Math.hypot(x - o.x, z - o.z); if (l < o.r || (o.crown && l < o.crown && y > o.h * 0.36)) return false; }
      for (const l of solids) { const dx = x - l.x, dz = z - l.z, across = Math.abs(dx * l.c - dz * l.s); if (((y < l.h && across >= l.gap) || (y > l.low && y < l.top)) && across < l.w && Math.abs(dx * l.s + dz * l.c) < l.d) return false; }
    }
    return true;
  };

  const tune = (lit: LitScene): void => {
    const g = shared.uGobo.value as Vector4, g2 = shared.uGobo2.value as Vector4, key = shared.uKeyCol.value as Color, sky = shared.uSkyCol.value as Color, ground = shared.uGndCol.value as Color;
    gain = share * (1 - lit.gloom * 0.45);
    tint.copy(lit.tint).multiply(lit.tint);
    g2.w = 0;
    shared.uDapple.value = 0;
    shared.uMistAmount.value = 0;
    shared.uSnow.value = !place.inside && snowy(weather) ? 1 : 0;
    shared.uWet.value = !place.inside && rainy(weather) ? 1 : 0;
    if (base.room) {
      const { gobo, dim } = base.room;
      if (gobo) {
        g.set(gobo.x, gobo.spacing, gobo.half, gobo.count);
        g2.set(gobo.sill, gobo.top, base.room.moving ? 0.6 : 0, 0.94);
        key.multiplyScalar(1 - dim * 0.45);
      } else {
        // No window: only a memory of light from above, so that shapes still read.
        (shared.uKeyDir.value as Vector3).set(-0.42, 0.8, 0.44).normalize();
        key.lerp(new Color(0.7, 0.6, 0.5), 0.6).multiplyScalar(mix(0.42, 0.26, dim));
      }
      sky.multiplyScalar(1 - dim * 0.4);
      ground.multiplyScalar(1 - dim * 0.3);
      lit.key.copy(shared.uKeyDir.value as Vector3);
      return;
    }
    if (place.land === 'cavern') {
      (shared.uKeyDir.value as Vector3).set(-0.3, 0.9, 0.28).normalize();
      key.multiplyScalar(0.55);
      if (cave) for (const c of [sky, ground]) { const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11, k = cave.air.r * 0.3 + cave.air.g * 0.59 + cave.air.b * 0.11; c.lerp(new Color().copy(cave.air).multiplyScalar(l / k), 0.55).multiplyScalar(0.5); }
      shared.uFogDensity.value *= 0.6;
      shared.uDapple.value = 0.7;
      lit.key.copy(shared.uKeyDir.value as Vector3);
      return;
    }
    const shade = 'shade' in base ? base.shade : 0;
    if (shade > 5 || place.backdrop === 'forest') shared.uDapple.value = Math.min(0.62, 0.24 + shade * 0.035);
    const misty = weather.includes('mist') || weather.includes('fog');
    if (place.land === 'swamp' || misty || ((time === 'dawn' || time === 'dusk') && place.land !== 'dunes')) { shared.uMistTop.value = misty ? 3 : 1.4; shared.uMistAmount.value = misty ? 0.75 : place.land === 'swamp' ? 0.6 : 0.4; }
  };

  const world: World = {
    key: worldKey(request), group: base.group, place, inside: place.inside, room: base.room, marks: base.marks, lamps, spots: set.spots, sight, ground: base.ground, clear, tune,
    update(t, camera) {
      const pos = shared.uLampPos.value as Vector4[], col = shared.uLampCol.value as Color[];
      for (let i = 0; i < PLACE_LAMPS; i++) {
        const lamp = lamps[i];
        if (!lamp) { col[i].setRGB(0, 0, 0); pos[i].set(0, -99, 0, 1); continue; }
        const f = lamp.flicker ? 1 + 0.1 * Math.sin(t * 9 + i * 7) * Math.sin(t * 5.3 + i * 3) + 0.06 * noise2(t * 6, i * 9) : 1;
        pos[i].set(lamp.at.x, lamp.at.y, lamp.at.z, lamp.radius);
        col[i].copy(lamp.color).multiply(tint).multiplyScalar(lamp.power * f * gain);
      }
      if ('sides' in base) for (const s of base.sides) s.mesh.visible = !s.hidden(camera.position);
      for (const o of base.group.children) {
        const u = o.userData as { spin?: number; turn?: number; scroll?: { speed: number; length: number } };
        if (u.spin ?? u.turn) o.rotation.y = t * (u.spin ?? u.turn ?? 0);
        if (u.scroll) o.position.x = -((t * u.scroll.speed) % u.scroll.length);
      }
    },
    dispose() {
      base.group.traverse(o => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const material = mesh.material as ShaderMaterial;
        if (material !== materials.solid && material !== materials.leafy && material !== materials.cover) material.dispose();
        if ((mesh as InstancedMesh).isInstancedMesh) (mesh as InstancedMesh).dispose();
      });
      base.group.removeFromParent();
    },
  };
  return world;
}

export type { P3 };
