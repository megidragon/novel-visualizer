/** Putting objects into a place and remembering what they offer: light, seats, things to look at, things in the way. */
import { parseParts, prop, PROPS, resolveId, type BuildDesign, type Part, type PropId, type Rng } from '@nv/core';
import { Color, Vector3 } from 'three';
import { Mesher, type P3 } from '../gfx/mesher.ts';

export interface Item {
  id: string;
  parts: Part[];
  seat?: readonly [height: number, z: number, lying?: boolean];
  wall?: boolean;
  hang?: boolean;
  flat?: boolean;
  landmark?: boolean;
  /** Stands on tables rather than on the floor. */
  small?: boolean;
  min: P3;
  max: P3;
}

export interface Lamp {
  at: Vector3;
  color: Color;
  power: number;
  radius: number;
  /** Fire trembles, electric light does not. */
  flicker: number;
}

export interface Seat {
  at: Vector3;
  yaw: number;
  lying: boolean;
}

export interface Spot {
  at: Vector3;
  size: number;
}

export interface Obstacle {
  x: number;
  z: number;
  r: number;
  h: number;
  /** Trees: how wide the leaves spread. */
  crown?: number;
}

/** A raised piece of floor: a dais, a stage, a rock. */
export interface Deck {
  x: number;
  z: number;
  w: number;
  d: number;
  y: number;
  round?: boolean;
}

/** What a place offers besides its looks. */
export interface Setting {
  random: Rng;
  night: number;
  builds: readonly BuildDesign[];
  lamps: Lamp[];
  seats: Seat[];
  spots: Map<string, Spot>;
  obstacles: Obstacle[];
  decks: Deck[];
}

export const createSetting = (random: Rng, night: number, builds: readonly BuildDesign[]): Setting => ({ random, night, builds, lamps: [], seats: [], spots: new Map(), obstacles: [], decks: [] });

const SMALL = new Set<string>(['candle', 'tea-set', 'wine', 'books', 'hourglass', 'crystal-ball', 'typewriter', 'laptop', 'radio', 'chessboard', 'bonsai', 'skull', 'oil-lamp']);

function measure(parts: Part[]): { min: P3; max: P3 } {
  const m = new Mesher();
  m.parts(parts);
  const min: P3 = [Infinity, Infinity, Infinity], max: P3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.positions.length; i++) {
    const k = (i % 3) as 0 | 1 | 2;
    min[k] = Math.min(min[k], m.positions[i]);
    max[k] = Math.max(max[k], m.positions[i]);
  }
  return m.count ? { min, max } : { min: [0, 0, 0], max: [0, 0, 0] };
}

const store = new Map<string, Item>();

/** Finds an object by id, by a loose name, or among the ones invented for this book. */
export function findItem(name: string, builds: readonly BuildDesign[]): Item | null {
  const own = builds.find(b => b.id === name) ?? builds.find(b => b.name.toLowerCase() === name.toLowerCase());
  if (own) {
    const parts = parseParts(own.parts);
    if (!parts.length) return null;
    const box = measure(parts);
    return { id: own.id, parts, landmark: own.kind === 'landmark', ...box };
  }
  const id = name in PROPS ? (name as PropId) : resolveId(name, PROPS);
  if (!id) return null;
  let item = store.get(id);
  if (!item) {
    const def = prop(id)!;
    const parts = parseParts(def.parts);
    item = { id, parts, seat: def.seat, wall: def.wall, hang: def.hang, flat: def.flat, small: SMALL.has(id), ...measure(parts) };
    store.set(id, item);
  }
  return item;
}

export function addLamp(set: Setting, at: Vector3, color: string, power: number): void {
  const c = new Color(color), hsl = c.getHSL({ h: 0, s: 0, l: 0 });
  const warm = hsl.h < 0.14 && hsl.s > 0.4;
  set.lamps.push({ at, color: c, power, radius: 3.2 + power * 1.9, flicker: warm ? 1 : 0 });
}

/** Object sizes are what the sculptor meant, within reason. */
function fit(item: Item): number {
  const size = Math.max(item.max[0] - item.min[0], item.max[1] - item.min[1], item.max[2] - item.min[2]);
  if (item.landmark) return size < 5 ? 7 / Math.max(size, 0.1) : size > 44 ? 44 / size : 1;
  return size > 5.5 ? 5.5 / size : size < 0.08 ? 0.3 / Math.max(size, 0.01) : 1;
}

/** Draws an item and registers what it offers. */
export function put(m: Mesher, set: Setting, item: Item, x: number, y: number, z: number, yaw = 0, scale = 1): void {
  const k = scale * fit(item), a = (yaw * Math.PI) / 180;
  m.at(x, y, z, () => {
    m.object();
    m.parts(item.parts, (at, color, power) => addLamp(set, at, color, power * (0.45 + set.night * 0.75)));
    if (item.seat) set.seats.push({ at: m.world(0, item.seat[0], item.seat[1]), yaw, lying: Boolean(item.seat[2]) });
    const mid = m.world((item.min[0] + item.max[0]) / 2, (item.min[1] + item.max[1]) / 2, (item.min[2] + item.max[2]) / 2);
    const size = Math.max(item.max[0] - item.min[0], item.max[1] - item.min[1], (item.max[2] - item.min[2]) * 0.8) * k;
    if (!set.spots.has(item.id)) set.spots.set(item.id, { at: mid, size });
  }, yaw, k);
  const w = (item.max[0] - item.min[0]) * k, d = (item.max[2] - item.min[2]) * k, h = item.max[1] * k;
  if (item.flat || item.wall || item.hang || h < 0.5) return;
  const cx = ((item.min[0] + item.max[0]) / 2) * k, cz = ((item.min[2] + item.max[2]) / 2) * k;
  set.obstacles.push({ x: x + Math.cos(a) * cx + Math.sin(a) * cz, z: z - Math.sin(a) * cx + Math.cos(a) * cz, r: Math.max(0.2, (w + d) / 4), h: y + h });
}

/** Is there room for something of this size here? */
export const isFree = (set: Setting, x: number, z: number, r: number): boolean => set.obstacles.every(o => Math.hypot(o.x - x, o.z - z) > o.r + r * 0.9);
