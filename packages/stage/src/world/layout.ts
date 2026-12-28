/** Where buildings stand. Everything leaves the stage free and gives the camera something to look at behind it. */
import type { CultureId, LocationDesign, Rng, StructureId, SurfaceId } from '@nv/core';
import { mix, smoothstep } from '../gfx/noise.ts';
import { STRUCTURE_KINDS } from './structures.ts';
import { STAGE_RADIUS, type Land } from './terrain.ts';

export interface Lot {
  kind: StructureId;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** A paved rectangle. */
export interface Paving {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  surface: SurfaceId;
  /** Kerbs and pavements at both sides, for modern streets. */
  road?: boolean;
}

export interface Plan {
  lots: Lot[];
  paving: Paving | null;
  /** A beaten path from the camera to the main door, when nobody paved one. */
  trail: { x: number; z: number } | null;
}

const PAVED: Record<CultureId, SurfaceId> = {
  chinese: 'flagstone', japanese: 'dirt', medieval: 'cobble', gothic: 'cobble', classical: 'flagstone', arabic: 'sand', nordic: 'dirt', victorian: 'cobble', rustic: 'dirt', egyptian: 'sand',
  modern: 'asphalt', industrial: 'asphalt', scifi: 'metal', fairytale: 'cobble', primitive: 'dirt',
};

/** Fits between neighbours along a street. */
const URBAN = new Set<StructureId>(['house', 'inn', 'hall', 'hut', 'tent', 'stall', 'shrine', 'tower', 'temple']);
const CENTREPIECE = new Set<StructureId>(['statue', 'well', 'monolith', 'portal', 'pavilion', 'shrine']);
const ENCLOSING = new Set<StructureId>(['gate', 'wall']);
/** A flight of steps begins this far in front of its middle, and needs this much ground. */
const FOOT = 4, FLIGHT = 19;
const WATERSIDE = new Set<StructureId>(['dock', 'ship', 'bridge']);

export function planLots(design: LocationDesign, land: Land, random: Rng): Plan {
  const wanted = [...design.structures];
  let layout = design.layout;
  if (!wanted.length && layout !== 'none') wanted.push('house');
  if (!wanted.length) return { lots: [], paving: null, trail: null };
  if (layout === 'none') layout = wanted.length === 1 ? 'lone' : 'scattered';

  const lots: Lot[] = [];
  const add = (kind: StructureId, x: number, z: number, yaw: number): void => {
    // Kept inside floating islands and ledges.
    const r = Math.hypot(x, z), limit = land.radius - 2.4;
    const k = r > limit ? limit / r : 1;
    lots.push({ kind, x: x * k, y: 0, z: z * k, yaw });
  };
  const size = (kind: StructureId): { w: number; d: number; big: boolean } => ({ w: STRUCTURE_KINDS[kind].w, d: STRUCTURE_KINDS[kind].d, big: Boolean(STRUCTURE_KINDS[kind].big) });
  const surface: SurfaceId = PAVED[design.culture];
  let paving: Paving | null = null;
  let trail: Plan['trail'] = null;

  // Things that belong to the water go there first.
  const shoreline = (): number => {
    for (let z = -2; z > -40; z -= 0.5) if (land.underWater(1.5, z)) return z;
    return NaN;
  };
  const shore = shoreline();
  const rest = wanted.filter(kind => {
    if (!WATERSIDE.has(kind)) return true;
    if (kind === 'bridge') { if (Number.isNaN(shore)) add('bridge', 0.6, -9, 0); else { let far = shore; while (far > -40 && land.underWater(1.5, far)) far -= 0.5; add('bridge', 1.5, (shore + Math.max(far, shore - 8)) / 2, 0); } }
    else if (kind === 'dock') add('dock', 3.4, Number.isNaN(shore) ? -11 : shore - 4.6, 0);
    else add('ship', -5.5, Number.isNaN(shore) ? -19 : Math.min(shore - 7.5, -13), 8);
    return false;
  });

  // A courtyard is that of its largest building, and has a gate and walls of its own.
  const main = layout !== 'courtyard' ? rest[0] : rest.find(k => size(k).big) ?? rest.find(k => !ENCLOSING.has(k) && k !== 'stairway') ?? rest[0];
  if (!main) return { lots, paving, trail };
  const others = rest.toSpliced(rest.indexOf(main), 1).filter(k => layout !== 'courtyard' || !ENCLOSING.has(k));
  switch (layout) {
    case 'street': {
      const row = rest.filter(k => URBAN.has(k)), ends = rest.filter(k => !URBAN.has(k)).sort((a, b) => Number(size(b).big) - Number(size(a).big)).filter((k, i) => !i || !size(k).big);
      if (!row.length) row.push('house');
      for (const s of [-1, 1]) {
        let z = 13 + random.range(0, 2);
        while (z > -44) {
          const kind = random.pick(row), { w, d } = size(kind);
          z -= w / 2;
          add(kind, s * (6.5 + d / 2 + random.range(0, 0.7)), z, -s * 90);
          z -= w / 2 + random.range(0.2, 1.3);
        }
      }
      for (const [i, kind] of ends.entries()) { const { d, big } = size(kind); add(kind, i === 0 ? 0 : (i % 2 ? -1 : 1) * 3.6, i === 0 ? -(big ? 46 : 30) - d / 2 : -12 - i * 5, 0); }
      paving = { x0: -6.3, x1: 6.3, z0: -46, z1: 16, surface, road: surface === 'asphalt' };
      break;
    }
    case 'plaza': {
      const middle = rest.find(k => CENTREPIECE.has(k)), row = rest.filter(k => k !== middle && !size(k).big && k !== 'stairway'), giants = rest.filter(k => size(k).big), stairs = rest.includes('stairway');
      if (!row.length) row.push('house');
      if (middle) add(middle, 0, -8.4, 0);
      // Steps lead up to whatever is largest.
      const foot = middle ? -12 : -6, wide = Math.max(giants[0] ? size(giants[0]).w : 0, stairs ? size('stairway').w : 0);
      if (stairs) add('stairway', 0, foot - FOOT, 0);
      let x = -21;
      if (giants[0]) add(giants[0], 0, (stairs ? foot - FLIGHT : -17) - size(giants[0]).d / 2, 0);
      while (x < 21) {
        const kind = random.pick(row), { w, d } = size(kind);
        x += w / 2;
        if (!wide || Math.abs(x) > (wide + w) / 2) add(kind, x, -16 - d / 2, 0);
        x += w / 2 + random.range(0.1, 1);
      }
      for (const s of [-1, 1]) {
        let z = 9;
        while (z > -13) { const kind = random.pick(row), { w, d } = size(kind); z -= w / 2; add(kind, s * (14.5 + d / 2), z, -s * 90); z -= w / 2 + random.range(0.1, 1); }
      }
      paving = { x0: -14.3, x1: 14.3, z0: -15.8, z1: 14, surface: surface === 'dirt' || surface === 'sand' ? 'flagstone' : surface === 'asphalt' ? 'flagstone' : surface };
      break;
    }
    case 'courtyard': {
      const m = size(main), stairs = others.includes('stairway'), front = stairs && m.big ? -5.4 - FLIGHT : m.big ? -14 : -9;
      add(main, 0, front - m.d / 2, 0);
      // Up to the palace, or up the mountain behind a more modest hall.
      if (stairs) add('stairway', 0, (m.big ? -5.4 : front - m.d - 1) - FOOT, 0);
      const wing = others.find(k => URBAN.has(k)) ?? (URBAN.has(main) && !m.big ? main : 'house'), s = size(wing);
      for (const side of [-1, 1]) { add(wing, side * (9.6 + s.d / 2), -3.4, -side * 90); add('wall', side * (m.w / 2 + 9), -11, 0); }
      for (const [i, kind] of others.filter(k => k !== wing && k !== 'stairway').entries()) {
        const o = size(kind), way = i % 2 ? 1 : -1;
        if (o.big || o.w > 6) add(kind, way * ((m.w + o.w) / 2 + 1.5), front - o.d / 2 - 2, 0);
        else add(kind, way * 5.6, -6.6 - i, 0);
      }
      add('gate', 0, 15, 180);
      paving = { x0: -9.4, x1: 9.4, z0: -(m.big ? 13.6 : 8.8), z1: 14, surface: surface === 'dirt' || surface === 'sand' || surface === 'asphalt' ? 'flagstone' : surface };
      break;
    }
    case 'ring': {
      const n = Math.max(7, rest.length), inner = rest.find(k => CENTREPIECE.has(k)), row = rest.filter(k => k !== inner);
      if (!row.length) row.push('hut');
      for (let i = 0; i < n; i++) { const a = ((62 + (i / (n - 1)) * 236) * Math.PI) / 180, kind = row[i % row.length], { d } = size(kind), r = 11.4 + d / 2; add(kind, Math.sin(a) * r, Math.cos(a) * r, (a * 180) / Math.PI + 180); }
      if (inner) add(inner, 0, -6.6, 0);
      break;
    }
    case 'scattered': {
      const n = Math.max(rest.length, 5);
      const taken: { x: number; z: number; r: number }[] = [];
      const order = [...rest, ...Array.from({ length: n - rest.length }, () => random.pick(rest.filter(k => !size(k).big).length ? rest.filter(k => !size(k).big) : rest))];
      for (const [i, kind] of order.entries()) {
        const { w, d, big } = size(kind), r = Math.hypot(w, d) / 2;
        for (let tries = 0; tries < 60; tries++) {
          const a = ((i === 0 ? random.range(158, 202) : random.range(74, 286)) * Math.PI) / 180, k = (big ? 20 : 8.5) + r + random.range(0, i === 0 ? 2 : 14), x = Math.sin(a) * k, z = Math.cos(a) * k;
          if (land.underWater(x, z) || taken.some(t => Math.hypot(t.x - x, t.z - z) < t.r + r + 0.6)) continue;
          taken.push({ x, z, r });
          add(kind, x, z, (a * 180) / Math.PI + 180 + random.range(-22, 22));
          break;
        }
      }
      trail = lots.length ? { x: lots[0].x, z: lots[0].z } : null;
      break;
    }
    default: {
      const { d, big } = size(main);
      if (main === 'stairway') add(main, 0, -8.2, 0);
      else add(main, main === 'gate' || main === 'wall' || main === 'portal' ? 0 : random.range(-2.4, 2.4), -(big ? 15 : 6.6) - d / 2, random.range(-7, 7));
      const places: [number, number][] = [[-12, -8], [12.5, -9], [-14, 3], [14, 4]];
      for (const [i, kind] of others.entries()) { const [x, z] = places[i % 4], s = size(kind), k = 1 + (s.w + s.d) / 40 + (s.big ? 0.8 : 0); add(kind, x * k, z * k, (Math.atan2(x, z) * 180) / Math.PI + 180); }
      trail = main === 'gate' || main === 'stairway' ? { x: 0, z: -8 } : { x: lots[lots.length - rest.length].x, z: lots[lots.length - rest.length].z + d / 2 };
    }
  }
  return { lots, paving, trail };
}

/** A great thing of the book, and the ground it covers. */
export interface Monument { x: number; z: number; w: number; d: number }

/** The ground a building covers, with its sides along the axes. */
export const footprint = ({ kind, x, z, yaw }: Lot): Monument => {
  const { w, d } = STRUCTURE_KINDS[kind], a = (yaw * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), back = kind === 'stairway' ? FLIGHT / 2 - FOOT : 0;
  return { x: x - Math.sin(a) * back, z: z - Math.cos(a) * back, w: w * c + d * s, d: w * s + d * c };
};
const clash = (a: Monument, b: Monument, gap = 0.4): boolean => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.z - b.z) < (a.d + b.d) / 2 + gap;

/**
 * Finds a place for what the book is proudest of: behind the actors and in front of the buildings, which make room for
 * it. Giants stay behind everything, and nothing stands in the middle of them.
 */
export function erect(plan: Plan, land: Land, layout: LocationDesign['layout'], size: { w: number; d: number; h: number }, side: number, others: readonly Monument[]): Monument {
  const { w, d, h } = size, giant = Math.max(w, d, h) > 14, low = h < 0.6;
  let best: Monument = { x: 0, z: -11 - d / 2, w, d };
  if (low) best.z = Math.max(-11, 2.5 - d / 2);
  else if (!giant) {
    let least = Infinity;
    const want = side * Math.min(8, w / 2 + 1.4);
    for (const front of [-3.9, -4.7, -5.6]) for (const x of [want, 0, 3, -3, 5.5, -5.5, 8, -8, 10.5, -10.5]) {
      const here = { x, z: front - d / 2, w, d };
      if (others.some(o => clash(here, o))) continue;
      const cost = Math.abs(x - want) * 0.6 - front + (land.underWater(x, here.z) ? 14 : 0) + (Math.hypot(x, here.z) + Math.max(w, d) * 0.3 > land.radius ? 24 : 0) + plan.lots.filter(l => clash(here, footprint(l))).length * (WATERSIDE.has(plan.lots[0]?.kind) ? 6 : 1.5);
      if (cost < least) { least = cost; best = here; }
    }
  }
  if (low) return best;
  const hit = plan.lots.filter(l => !WATERSIDE.has(l.kind) && clash(best, footprint(l)));
  if (!hit.length) return best;
  // Squares and courtyards step back as a whole, or their walls would be left in the middle.
  const back = best.z - d / 2, far = Math.max(0, ...hit.filter(l => !CENTREPIECE.has(l.kind)).map(l => { const f = footprint(l); return f.z + f.d / 2 - back + 0.6; })), whole = layout === 'courtyard' || layout === 'plaza' || layout === 'lone';
  if (far && !giant) {
    for (const l of plan.lots) if (!WATERSIDE.has(l.kind) && (whole ? l.z < -5.5 : hit.includes(l))) l.z -= far;
    if (whole && plan.paving) plan.paving.z0 -= far;
    if (whole && plan.trail) plan.trail.z -= far;
  }
  // Whatever is still in the way was only there to keep it company.
  plan.lots = plan.lots.filter(l => WATERSIDE.has(l.kind) || !clash(best, footprint(l), 0) || (giant && Boolean(STRUCTURE_KINDS[l.kind].big)));
  return best;
}

/** Flattens the ground under buildings, monuments and paving, and lets the lots find their height. */
export function levelGround(land: Land, plan: Plan, monuments: readonly Monument[] = []): void {
  const pads: { x: number; z: number; r: number; y: number }[] = [];
  for (const lot of plan.lots) {
    const { w, d } = STRUCTURE_KINDS[lot.kind];
    if (WATERSIDE.has(lot.kind)) { lot.y = land.water && land.underWater(lot.x, lot.z) ? land.water.level + (lot.kind === 'ship' ? 0.1 : 0.45) : land.height(lot.x, lot.z); continue; }
    const r = Math.max(w, d) / 2, base = land.water ? land.water.level + 0.35 : -Infinity;
    // Hills may carry their houses, but not one that would hang over the actors.
    const calm = Math.max(0.5, (Math.hypot(lot.x, lot.z) - r - STAGE_RADIUS) * 0.45);
    const y = Math.max(base, Math.min(calm, (land.height(lot.x, lot.z) * 2 + land.height(lot.x + r * 0.6, lot.z) + land.height(lot.x - r * 0.6, lot.z)) / 4));
    lot.y = y - 0.04;
    pads.push({ x: lot.x, z: lot.z, r: r * 1.05, y });
  }
  for (const { x, z, w, d } of monuments) if (!land.underWater(x, z)) pads.push({ x, z, r: Math.max(w, d) * 0.45, y: land.height(x, z) });
  const raw = land.height, p = plan.paving;
  land.height = (x, z) => {
    let h = raw(x, z);
    for (const pad of pads) {
      const d = Math.hypot(x - pad.x, z - pad.z);
      if (d < pad.r + 3.4) h = mix(pad.y, h, smoothstep(pad.r, pad.r + 3.4, d));
    }
    // The stage itself stays as it was: level.
    const r = Math.hypot(x, z * 1.15);
    if (r < STAGE_RADIUS + 3) h = mix(raw(x, z), h, smoothstep(STAGE_RADIUS - 1, STAGE_RADIUS + 3, r));
    if (p) {
      const out = Math.max(p.x0 - x, x - p.x1, p.z0 - z, z - p.z1);
      if (out < 5) h = mix(0, h, smoothstep(0.4, 5, out));
    }
    return h;
  };
  if (p) for (const lot of plan.lots) if (!WATERSIDE.has(lot.kind) && lot.x > p.x0 - 7 && lot.x < p.x1 + 7 && lot.z > p.z0 - 8) lot.y = Math.min(lot.y, 0.05) * 0.2;
}
