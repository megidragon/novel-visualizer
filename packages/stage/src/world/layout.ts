/** Where buildings stand. Everything leaves the stage free and gives the camera something to look at behind it. */
import type { CultureId, LocationDesign, Rng, StructureId, SurfaceId } from '@nv/core';
import { mix, smoothstep } from '../gfx/noise.ts';
import { STRUCTURE_KINDS } from './structures.ts';
import type { Land } from './terrain.ts';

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

  const main = rest[0], others = rest.slice(1);
  if (!main) return { lots, paving, trail };
  switch (layout) {
    case 'street': {
      const row = rest.filter(k => URBAN.has(k)), ends = rest.filter(k => !URBAN.has(k));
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
      const middle = rest.find(k => CENTREPIECE.has(k)), row = rest.filter(k => k !== middle && !size(k).big), giants = rest.filter(k => size(k).big);
      if (!row.length) row.push('house');
      if (middle) add(middle, 0, -8.4, 0);
      let x = -21;
      if (giants[0]) { const g = size(giants[0]); add(giants[0], 0, -17 - g.d / 2, 0); }
      while (x < 21) {
        const kind = random.pick(row), { w, d } = size(kind);
        x += w / 2;
        if (!giants[0] || Math.abs(x) > size(giants[0]).w / 2 + w / 2) add(kind, x, -16 - d / 2, 0);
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
      const m = size(main);
      add(main, 0, -(m.big ? 14 : 9) - m.d / 2, 0);
      const wing = others.find(k => URBAN.has(k)) ?? (URBAN.has(main) && !m.big ? main : 'house'), s = size(wing);
      for (const side of [-1, 1]) { add(wing, side * (9.6 + s.d / 2), -3.4, -side * 90); add('wall', side * (m.w / 2 + 9), -11, 0); }
      for (const [i, kind] of others.filter(k => k !== wing).entries()) add(kind, (i % 2 ? 1 : -1) * 5.6, -6.6 - i, 0);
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

/** Flattens the ground under buildings and paving, and lets the lots find their height. */
export function levelGround(land: Land, plan: Plan): void {
  const pads: { x: number; z: number; r: number; y: number }[] = [];
  for (const lot of plan.lots) {
    const { w, d } = STRUCTURE_KINDS[lot.kind];
    if (WATERSIDE.has(lot.kind)) { lot.y = land.water && land.underWater(lot.x, lot.z) ? land.water.level + (lot.kind === 'ship' ? 0.1 : 0.45) : land.height(lot.x, lot.z); continue; }
    const r = Math.max(w, d) / 2, base = land.water ? land.water.level + 0.35 : -Infinity;
    const y = Math.max(base, (land.height(lot.x, lot.z) * 2 + land.height(lot.x + r * 0.6, lot.z) + land.height(lot.x - r * 0.6, lot.z)) / 4);
    lot.y = y - 0.04;
    pads.push({ x: lot.x, z: lot.z, r: r * 1.05, y });
  }
  const raw = land.height, p = plan.paving;
  land.height = (x, z) => {
    let h = raw(x, z);
    for (const pad of pads) {
      const d = Math.hypot(x - pad.x, z - pad.z);
      if (d < pad.r + 3.4) h = mix(pad.y, h, smoothstep(pad.r, pad.r + 3.4, d));
    }
    if (p) {
      const out = Math.max(p.x0 - x, x - p.x1, p.z0 - z, z - p.z1);
      if (out < 5) h = mix(0, h, smoothstep(0.4, 5, out));
    }
    return h;
  };
  if (p) for (const lot of plan.lots) if (!WATERSIDE.has(lot.kind) && lot.x > p.x0 - 7 && lot.x < p.x1 + 7 && lot.z > p.z0 - 8) lot.y = Math.min(lot.y, 0.05) * 0.2;
}
