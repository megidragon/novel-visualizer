/** Putting objects into a place and remembering what they offer: light, seats, things to look at, things in the way. */
import { findProp, parseParts, prop, type BuildDesign, type Part, type Rng } from '@nv/core';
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
  /** Its size here, when the place decides it. */
  scale?: number;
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
    const box = measure(parts), landmark = own.kind === 'landmark';
    return { id: own.id, parts, landmark, small: !landmark && box.max.every((most, i) => most - box.min[i] < 0.5), ...box };
  }
  const id = findProp(name);
  if (!id) return null;
  let item = store.get(id);
  if (!item) {
    const def = prop(id)!;
    const parts = parseParts(def.parts);
    item = { id, parts, seat: def.seat, wall: def.wall, hang: def.hang, flat: def.flat, small: def.small, ...measure(parts) };
    store.set(id, item);
  }
  return item;
}

export function addLamp(set: Setting, at: Vector3, color: string, power: number): void {
  const c = new Color(color), hsl = c.getHSL({ h: 0, s: 0, l: 0 });
  const warm = hsl.h < 0.14 && hsl.s > 0.4;
  set.lamps.push({ at, color: c, power, radius: 3.2 + power * 1.9, flicker: warm ? 1 : 0 });
}

/** A monument in a room: as big as it can be without going through the ceiling. */
export function housed(item: Item, room: { w: number; d: number; h: number }): Item {
  if (!item.landmark) return item;
  return { ...item, landmark: false, scale: Math.min(1, (room.h * 0.86) / Math.max(0.1, item.max[1]), (room.w * 0.5) / Math.max(0.1, item.max[0] - item.min[0]), (room.d * 0.42) / Math.max(0.1, item.max[2] - item.min[2])) };
}

/** Object sizes are what the sculptor meant, within reason. */
export function fit(item: Item): number {
  if (item.scale) return item.scale;
  const size = Math.max(item.max[0] - item.min[0], item.max[1] - item.min[1], item.max[2] - item.min[2]);
  if (item.landmark) return size < 5 ? 7 / Math.max(size, 0.1) : size > 44 ? 44 / size : 1;
  // Nobody in the stalls would see a pendant in its real size.
  return size > 5.5 ? 5.5 / size : item.small && size < 0.28 ? 0.28 / Math.max(size, 0.01) : 1;
}

/** Draws an item and registers what it offers. */
export function put(m: Mesher, set: Setting, item: Item, x: number, y: number, z: number, yaw = 0, scale = 1): void {
  const k = scale * fit(item), a = (yaw * Math.PI) / 180;
  if (item.small) y -= Math.min(0, item.min[1]) * k;
  m.at(x, y, z, () => {
    m.object();
    m.parts(item.parts, (at, color, power) => addLamp(set, at, color, power * (0.45 + set.night * 0.75)));
    if (item.seat) set.seats.push({ at: m.world(0, item.seat[0], item.seat[1]), yaw, lying: Boolean(item.seat[2]) });
    const mid = m.world((item.min[0] + item.max[0]) / 2, (item.min[1] + item.max[1]) / 2, (item.min[2] + item.max[2]) / 2);
    const size = Math.max(item.max[0] - item.min[0], item.max[1] - item.min[1], (item.max[2] - item.min[2]) * 0.8) * k;
    if (!set.spots.has(item.id)) set.spots.set(item.id, { at: mid, size });
  }, yaw, k);
  const h = item.max[1] * k;
  if (item.flat || item.wall || item.hang || h < 0.5) return;
  const stand = (z0: number, z1: number, top: number): void => {
    const w = (item.max[0] - item.min[0]) * k, d = (z1 - z0) * k, cx = ((item.min[0] + item.max[0]) / 2) * k, cz = ((z0 + z1) / 2) * k;
    // A banner or a screen is wide and thin: as many posts side by side as it takes to be as wide as it is.
    const long = Math.max(w, d), thin = Math.max(0.4, Math.min(w, d)), n = Math.min(5, Math.max(1, Math.round(long / thin - 0.4))), r = n > 1 ? Math.max(thin / 2, long / n / 2) : Math.max(0.2, (w + d) / 4);
    for (let i = 0; i < n; i++) {
      const off = n > 1 ? (i / (n - 1) - 0.5) * (long - 2 * r) : 0, px = cx + (w >= d ? off : 0), pz = cz + (w >= d ? 0 : off);
      set.obstacles.push({ x: x + Math.cos(a) * px + Math.sin(a) * pz, z: z - Math.sin(a) * px + Math.cos(a) * pz, r, h: y + top });
    }
  };
  const back = item.seat && !item.seat[2] ? Math.min(item.max[2], Math.max(item.min[2] + 0.1, item.seat[1] - 0.15)) : 0;
  // The back of a throne is tall, but whoever sits on it is seen over its front.
  if (item.seat && !item.seat[2] && h > (item.seat[0] + 0.5) * k) { stand(item.min[2], back, h); stand(back, item.max[2], (item.seat[0] + 0.3) * k); }
  else stand(item.min[2], item.max[2], h);
}

/** Is there room for something of this size here? */
export const isFree = (set: Setting, x: number, z: number, r: number): boolean => set.obstacles.every(o => Math.hypot(o.x - x, o.z - z) > o.r + r * 0.9);
