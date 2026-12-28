/**
 * People without a part: onlookers, disciples, guests, soldiers in their ranks.
 * One of them costs fifty times less than an actor, and they always stand
 * behind those who have something to do.
 */
import { CULTURE_STYLE, type CultureId, type MarkId, type Rng } from '@nv/core';
import { Color, Vector3 } from 'three';
import { Mesher, type P2, type P3 } from '../gfx/mesher.ts';
import { mix, noise2 } from '../gfx/noise.ts';
import { isFree, type Setting } from './placing.ts';

const GATHERINGS = ['crowd', 'troops'] as const;
export type Gathering = (typeof GATHERINGS)[number];
export const gathering = (id: string | undefined): Gathering | null => GATHERINGS.find(g => g === id) ?? null;

/** What the crowd has to know about the place. */
export interface Ground {
  culture: CultureId;
  colors: readonly string[];
  height(x: number, z: number): number;
  /** Whether somebody can stand there at all. */
  open(x: number, z: number): boolean;
  /** Where the actors stand. */
  marks: readonly P2[];
  door: P2 | null;
  /** Thrones and high places, which everybody has to see. */
  seats: readonly P2[];
  /** The size of the room, or nothing outdoors. */
  room: { w: number; d: number } | null;
}

type Hat = 'topknot' | 'bun' | 'straw' | 'hood' | 'top' | 'bowler' | 'cap' | 'turban' | 'band';

/** How many wear long clothes, and what they have on their heads: the rest go with their hair. */
const DRESS: Record<CultureId, [long: number, hats: readonly (readonly [Hat, number])[]]> = {
  chinese: [0.92, [['topknot', 0.5], ['bun', 0.25], ['straw', 0.06]]], japanese: [0.92, [['topknot', 0.4], ['bun', 0.3], ['straw', 0.1]]],
  medieval: [0.4, [['hood', 0.35], ['cap', 0.1]]], gothic: [0.45, [['hood', 0.25], ['top', 0.2], ['bun', 0.15]]], classical: [0.9, [['bun', 0.25], ['band', 0.2]]],
  arabic: [0.9, [['turban', 0.55], ['hood', 0.25]]], nordic: [0.25, [['hood', 0.25], ['band', 0.2]]], victorian: [0.45, [['top', 0.25], ['bowler', 0.25], ['bun', 0.25]]],
  rustic: [0.4, [['straw', 0.35], ['bun', 0.15], ['cap', 0.15]]], egyptian: [0.6, [['band', 0.45]]], modern: [0.12, [['cap', 0.08], ['bun', 0.1]]], industrial: [0.08, [['cap', 0.5], ['bowler', 0.1]]],
  scifi: [0.08, [['band', 0.3]]], fairytale: [0.5, [['hood', 0.25], ['bun', 0.15], ['straw', 0.1]]], primitive: [0.12, [['band', 0.45], ['topknot', 0.15]]],
};
/** Where hands are kept in the sleeves. */
const EASTERN = new Set<CultureId>(['chinese', 'japanese']);
/** Those whose soldiers have no metal to wear. */
const BARE = new Set<CultureId>(['egyptian', 'primitive', 'modern', 'scifi', 'industrial']);

interface Looks {
  height: number;
  long: boolean;
  hat: Hat | 'helmet' | null;
  skin: string;
  hair: string;
  main: string;
  second: string;
  /** What the arms do. */
  arms: 'folded' | 'down' | 'cheer' | 'spear';
  /** The ones behind need fewer sides. */
  far: boolean;
}

const lerp = (a: P3, b: P3, t: number): P3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Somebody 1.7 metres tall who looks towards +z. */
function person(m: Mesher, who: Looks): void {
  const sides = who.far ? 7 : 10, soldier = who.arms === 'spear', cloth = { mat: 'cloth', color: who.main, sway: 0.12 } as const, second = { mat: 'cloth', color: who.second, sway: 0.12 } as const;
  m.object().paint(cloth);
  if (who.long) m.at(0, 0, 0, () => void m.lathe([[0.27, 0.01], [0.225, 0.4], [0.165, 0.98], [0.2, 1.2], [0.205, 1.32], [0.12, 1.42], [0.05, 1.47]], sides), 0, [1, 1, 0.74]);
  else {
    m.paint(second);
    for (const s of [-1, 1]) m.at(s * 0.09, 0.06, 0, () => void m.cyl(0.062, 0.088, 0.82, sides - 2, false));
    m.paint(cloth).at(0, 0, 0, () => void m.lathe([[0.19, soldier ? 0.6 : 0.76], [0.17, 0.98], [0.2, 1.22], [0.205, 1.32], [0.12, 1.42], [0.05, 1.47]], sides), 0, [1, 1, 0.7]);
    m.paint('darkwood', '#2a211d');
    for (const s of [-1, 1]) m.at(s * 0.09, 0, 0.035, () => void m.box(0.1, 0.08, 0.24));
  }
  m.paint(soldier ? { mat: 'leather', color: '#4a3424' } : second).at(0, 0.95, 0, () => void m.cyl(0.176, 0.176, 0.07, sides, false), 0, [1, 1, 0.76]);
  if (soldier) m.paint(who.hat === 'helmet' ? 'iron' : 'leather', who.hat === 'helmet' ? '#8b8f96' : '#6a4a32').at(0, 0, 0, () => void m.lathe([[0.195, 1.02], [0.216, 1.2], [0.216, 1.33], [0.13, 1.42]], sides), 0, [1, 1, 0.76]);

  const wide = who.long ? 0.082 : 0.05, arm = (s: number, elbow: P3, hand: P3): void => {
    const shoulder: P3 = [s * 0.185, 1.35, 0];
    m.paint(cloth).tube([shoulder, [s * elbow[0], elbow[1], elbow[2]], lerp([s * elbow[0], elbow[1], elbow[2]], [s * hand[0], hand[1], hand[2]], 0.86)], t => mix(0.062, wide, t), { sides: who.far ? 5 : 6, seg: 4 });
    m.paint('skin', who.skin).at(s * hand[0], hand[1], hand[2], () => void m.ball(0.036, 0.042, 0.036, { seg: 5 }));
  };
  if (who.arms === 'folded') for (const s of [-1, 1]) arm(s, [0.27, 1.1, 0.04], [0.045, 1.05, 0.2]);
  else {
    arm(-1, [0.25, 1.08, 0], [0.235, 0.84, 0.06]);
    if (who.arms === 'down') arm(1, [0.25, 1.08, 0], [0.235, 0.84, 0.06]);
    else if (who.arms === 'cheer') arm(1, [0.33, 1.5, 0.04], [0.26, 1.8, 0.08]);
    else {
      arm(1, [0.29, 1.12, 0.06], [0.33, 1.22, 0.24]);
      m.paint('wood', '#5f452e').at(0.34, 0, 0.25, () => { m.cyl(0.014, 0.012, 2.15, 5, false); m.paint('steel').at(0, 2.13, 0, () => void m.lathe([[0.012, 0], [0.034, 0.05], [0, 0.26]], 4)); });
    }
  }

  m.object().paint('skin', who.skin).at(0, 1.43, 0, () => void m.cyl(0.045, 0.043, 0.1, 6, false));
  m.at(0, 1.605, 0.012, () => {
    m.ball(0.084, 0.118, 0.098, { seg: who.far ? 8 : 11 });
    // Two eyes are enough for a face at this distance.
    m.paint('plain', '#1d1715');
    for (const s of [-1, 1]) m.at(s * 0.034, 0.008, 0.09, () => void m.box(0.017, 0.017, 0.008), s * 18);
  });
  const top = (draw: () => void, y = 1.6): void => { m.object(); m.at(0, y, 0, draw); };
  if (who.hat !== 'hood' && who.hat !== 'turban' && who.hat !== 'helmet') top(() => {
    m.paint('hair', who.hair).at(0, 0.024, -0.014, () => void m.ball(0.094, 0.118, 0.105, { seg: who.far ? 8 : 10, from: 0.5 }), [-14, 0, 0]);
    m.at(0, -0.02, -0.032, () => void m.ball(0.09, 0.1 + (who.long ? 0.05 : 0), 0.08, { seg: 7 }));
    if (who.hat === 'topknot') m.at(0, 0.145, -0.02, () => void m.ball(0.036, 0.045, 0.036, { seg: 6 }));
    if (who.hat === 'bun') m.at(0, 0.06, -0.12, () => void m.ball(0.05, 0.05, 0.045, { seg: 6 }));
  });
  if (who.hat === 'helmet') top(() => {
    m.paint('iron', '#7d828a').at(0, 0.02, 0, () => void m.lathe([[0.125, -0.02], [0.108, 0.03], [0.085, 0.09], [0.03, 0.14], [0, 0.18]], sides), 0, [1, 1, 1.1]);
    m.at(0, -0.02, -0.03, () => void m.ball(0.1, 0.1, 0.09, { seg: 7 }));
  });
  if (who.hat === 'hood') top(() => void m.paint(second).at(0, 0, -0.022, () => void m.ball(0.112, 0.15, 0.118, { seg: who.far ? 8 : 10 }), [-8, 0, 0]));
  if (who.hat === 'turban') top(() => { m.paint(second).at(0, 0.07, -0.005, () => void m.ball(0.125, 0.085, 0.132, { seg: 9 })); m.at(0, -0.02, -0.036, () => void m.ball(0.092, 0.13, 0.08, { seg: 6 })); });
  if (who.hat === 'band') top(() => void m.paint({ mat: 'cloth', color: who.main }).at(0, 0.045, 0, () => void m.cyl(0.1, 0.099, 0.03, 9, false), 0, [0.95, 1, 1.09]));
  if (who.hat === 'straw') top(() => void m.paint('thatch', '#c9a765').at(0, 0.055, 0, () => void m.lathe([[0.25, 0], [0.1, 0.075], [0, 0.13]], sides)));
  if (who.hat === 'top' || who.hat === 'bowler') top(() => {
    m.paint('cloth', '#1f1c20').at(0, 0.06, 0, () => void m.lathe([[0.155, 0], [0.1, 0.004]], sides));
    if (who.hat === 'top') m.at(0, 0.06, 0, () => void m.cyl(0.096, 0.104, 0.2, sides));
    else m.at(0, 0.055, 0, () => void m.ball(0.104, 0.1, 0.112, { seg: 8, from: 0.5 }));
  });
  if (who.hat === 'cap') top(() => { m.paint({ mat: 'cloth', color: who.second }).at(0, 0.045, -0.006, () => void m.ball(0.104, 0.085, 0.112, { seg: 8, from: 0.45 })); m.at(0, 0.045, 0.105, () => void m.box(0.13, 0.014, 0.08)); });
}

/** Where they stand and what they look at, the front ones first. */
interface Post { x: number; z: number; yaw: number; row: number }

const ALLEY = 0.62;

function posts(kind: Gathering, set: Setting, land: Ground, at: MarkId | undefined, random: Rng): Post[] {
  const { room } = land, out: Post[] = [], side = at?.includes('left') ? -1 : at?.includes('right') ? 1 : 0;
  const most = kind === 'troops' ? (room ? 12 : 30) : room ? 16 : 34;
  const add = (x: number, z: number, row: number, near: number): void => {
    if (out.length >= most || (side && x * side < 0.4) || !land.open(x, z) || !isFree(set, x, z, 0.3) || out.some(p => Math.hypot(p.x - x, p.z - z) < near)) return;
    if (land.marks.some(([mx, mz]) => Math.hypot(mx - x, mz - z) < 0.95)) return;
    // Nor stands between the throne and the audience.
    if (land.seats.some(([sx, sz]) => {
      const dx = -sx * 0.5, dz = 7, t = Math.min(1, Math.max(0, ((x - sx) * dx + (z - sz) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(x - sx - dx * t, z - sz - dz * t) < 0.95;
    })) return;
    // Nobody blocks the way in.
    if (land.door) {
      const [dx, dz] = land.door, t = Math.min(1, Math.max(0, ((x - dx) * -dx + (z - dz) * -dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - dx * (1 - t), z - dz * (1 - t)) < ALLEY) return;
    }
    out.push({ x, z, yaw: (Math.atan2(-x, 1.2 - z) * 180) / Math.PI, row });
  };
  if (kind === 'troops') {
    // Two blocks in formation with a lane between them.
    const step = 0.86, z0 = room ? -room.d / 2 + 0.6 : -8.6, rows = room ? 2 : 5, first = room ? 0.9 : 1.35, last = room ? room.w / 2 - 0.5 : first + step * 3.1;
    for (let row = 0; row < rows; row++) for (let x = first; x <= last; x += step) for (const s of [-1, 1]) add(s * x, room ? z0 + (rows - 1 - row) * step : z0 + (rows - row) * step, row, 0.6);
    for (const p of out) p.yaw = 0;
    return out;
  }
  if (room) {
    // Against the walls, the back one first.
    const w = room.w / 2 - 0.42, d = room.d / 2 - 0.42;
    for (let row = 0; row < 2; row++) {
      for (let x = -w; x <= w; x += 0.66) add(x + random.range(-0.1, 0.1), -d + row * 0.72 + random.range(0, 0.12), row, 0.52);
      for (let z = -d + 0.8; z < Math.min(1.4, d); z += 0.7) for (const s of [-1, 1]) add(s * (w - row * 0.66 - random.range(0, 0.1)), z + random.range(-0.1, 0.1), row, 0.52);
    }
    return out;
  }
  // Groups around the stage, open towards the camera.
  const seed = random() * 90;
  for (let row = 0; row < 4; row++) {
    const radius = 4.7 + row * 0.92, step = 0.7 / radius;
    for (let a = 0; a < 1.72; a += step) for (const s of a ? [-1, 1] : [1]) {
      const angle = s * (a + (row % 2) * step * 0.5) + random.range(-0.03, 0.03), r = radius + random.range(-0.2, 0.2);
      if (noise2(angle * 2.3 + 7, seed) + 0.3 < row * 0.12) continue;
      add(Math.sin(angle) * r * 1.12, -Math.cos(angle) * r - 0.1, row, 0.56);
    }
  }
  return out;
}

/** Brings them, and tells the place that they are there. */
export function gather(m: Mesher, set: Setting, kind: Gathering, land: Ground, at: MarkId | undefined, random: Rng): void {
  const all = posts(kind, set, land, at, random), style = CULTURE_STYLE[land.culture], [long, hats] = DRESS[land.culture];
  if (!all.length) return;
  // They belong together: a few dyes for everybody, and one that most of them share.
  const dyes = Array.from({ length: 4 }, () => random.pick(style.dyes)), shared = random.pick(style.dyes), uniform = kind === 'troops' ? 1 : random.pick([0.15, 0.3, 0.7]), banner = land.colors[2] ?? land.colors[0] ?? '#8c2f39';
  const excited = kind === 'crowd' && random.chance(0.4) ? 0.12 : 0.03;
  for (const { x, z, yaw, row } of all) {
    const y = land.height(x, z), soldier = kind === 'troops', young = !soldier && random.chance(0.07), height = soldier ? random.range(1.7, 1.8) : young ? random.range(1.15, 1.35) : random.range(1.54, 1.82), dice = random();
    let hat: Looks['hat'] = null, sum = 0;
    for (const [id, share] of hats) { sum += share; if (!hat && dice < sum) hat = id; }
    const same = random.chance(uniform), shade = (color: string): string => `#${new Color(color).multiplyScalar(random.range(0.86, 1.1)).getHexString()}`;
    const who: Looks = {
      height, long: !soldier && random.chance(long), hat: soldier ? (BARE.has(land.culture) ? 'band' : 'helmet') : hat, skin: random.pick(style.skins), hair: random.chance(0.12) ? '#9a948c' : random.pick(style.hairs),
      main: soldier ? banner : shade(same ? shared : random.pick(dyes)), second: shade(random.pick(dyes)), arms: soldier ? 'spear' : random.chance(excited) ? 'cheer' : random.chance(EASTERN.has(land.culture) ? 0.7 : 0.25) ? 'folded' : 'down', far: row > 1,
    };
    m.at(x, y - 0.01, z, () => person(m, who), yaw + (soldier ? 0 : random.range(-16, 16)), height / 1.7);
    set.obstacles.push({ x, z, r: 0.24, h: y + height });
  }
  if (kind === 'troops' && !land.room) for (const s of [-1, 1]) {
    // The colours of whoever leads them.
    const x = s * 1.35, z = -4;
    if (!land.open(x, z) || !isFree(set, x, z, 0.2) || (at?.includes('left') && s > 0) || (at?.includes('right') && s < 0)) continue;
    m.object().paint('darkwood').at(x, land.height(x, z), z, () => {
      m.cyl(0.03, 0.022, 3.9, 7);
      m.paint({ mat: 'cloth', color: banner, sway: 0.5 }).at(s * 0.4, 2.35, 0, () => void m.slab([[-0.36, 0], [0, -0.22], [0.36, 0], [0.36, 1.4], [-0.36, 1.4]], 0.02));
      m.paint('gold').at(0, 3.9, 0, () => void m.ball(0.05, 0.08, 0.05, { seg: 6 }));
    });
  }
  const near = all.filter(p => p.row === 0), front = (near.length ? near : all).reduce((a, b) => (Math.abs(b.x) < Math.abs(a.x) ? b : a));
  if (!set.spots.has(kind)) set.spots.set(kind, { at: new Vector3(front.x, land.height(front.x, front.z) + 1.25, front.z), size: 3 });
}
