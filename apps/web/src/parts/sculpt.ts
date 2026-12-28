/** What an object is made of, told the way a person would measure it. */
import { parsePart, type Part, type ShapeId } from '@nv/core';

interface Kind {
  label: string;
  /** What each of its numbers is, and how many times it fits in what somebody would measure: a radius is half of a width. */
  sizes: readonly (readonly [label: string, times: 1 | 2])[];
  /** Its place is the one of its middle, and not the one of its base. */
  middle?: boolean;
  /** Any number of sides: with few it has corners, with many it is round. */
  round?: boolean;
  /** What it is like when it is new. */
  start: string;
}

const BLOCK = [['Ancho', 1], ['Alto', 1], ['Fondo', 1]] as const;

export const KINDS: Record<ShapeId, Kind> = {
  box: { label: 'Caja', sizes: BLOCK, start: 'box .6 .5 .5 wood bevel=.01' },
  cyl: { label: 'Cilindro', sizes: [['Ancho abajo', 2], ['Ancho arriba', 2], ['Alto', 1]], round: true, start: 'cyl .25 .25 .5 wood' },
  ball: { label: 'Bola', sizes: [['Ancho', 2], ['Alto', 2], ['Fondo', 2]], middle: true, start: 'ball .25 .25 .25 @0,.25,0 stone' },
  cone: { label: 'Cono', sizes: [['Ancho', 2], ['Alto', 1]], round: true, start: 'cone .28 .55 bronze' },
  dome: { label: 'Cúpula', sizes: [['Ancho', 2], ['Alto', 1]], round: true, start: 'dome .35 .3 bronze' },
  pyramid: { label: 'Pirámide', sizes: BLOCK, start: 'pyramid .6 .5 .6 stone' },
  roof: { label: 'Tejado', sizes: BLOCK, start: 'roof .9 .4 .7 rooftile' },
  ring: { label: 'Aro', sizes: [['Ancho', 2], ['Grosor', 2]], middle: true, round: true, start: 'ring .3 .035 @0,.035,0 iron' },
  disc: { label: 'Disco', sizes: [['Ancho', 2]], round: true, start: 'disc .32 @0,.02,0 darkwood' },
  sheet: { label: 'Lámina', sizes: [['Ancho', 1], ['Alto', 1]], middle: true, start: 'sheet .5 .7 @0,.35,0 cloth accent' },
  lathe: { label: 'Torneado', sizes: [], round: true, start: 'lathe .13,0 .24,.14 .22,.32 .09,.48 .13,.58 marble' },
  slab: { label: 'Silueta', sizes: [], start: 'slab 0,0 .19,.2 .3,.42 .16,.55 0,.43 -.16,.55 -.3,.42 -.19,.2 cloth accent d=.08' },
  tube: { label: 'Tubo', sizes: [], start: 'tube 0,0,0 .06,.3,0 -.06,.52,0 .18,.72,0 bark r=.035 r2=.015' },
};

/** What is wanted most often, already put together. */
export const READY: readonly (readonly [id: string, label: string, ...lines: string[]])[] = [
  ['legs', 'Cuatro patas', 'box .06 .5 .06 @.4,0,.22 wood mirror=xz'],
  ['top', 'Tablero', 'box 1.1 .05 .65 plank bevel=.01'],
  ['cushion', 'Cojín', 'box .5 .15 .5 cloth accent bevel=.06'],
  ['books', 'Fila de libros', 'box .6 .24 .18 books'],
  ['flame', 'Llama con luz', 'cyl .035 .03 .22 paper', 'ball .03 .055 .03 @0,.28,0 flame light=#ffb45e,1'],
  ['pane', 'Cristalera', 'box .8 1 .04 window', 'box .9 .06 .08 @0,1,0 darkwood', 'box .06 1 .08 @.42,0,0 darkwood mirror=x'],
  ['sign', 'Cartel', 'box .07 1.1 .07 wood', 'box .9 .42 .04 @0,.62,.05 plank'],
  ['flag', 'Estandarte', 'cyl .022 .022 1.7 darkwood', 'box .62 .03 .03 @0,1.6,.03 darkwood', 'sheet .52 1 @0,1.1,.04 cloth accent sway=.4'],
  ['rope', 'Cuerda', 'tube -.5,.2,0 0,0,0 .5,.2,0 thatch r=.018'],
  ['leaves', 'Mata de hojas', 'ball .35 .3 .35 @0,.28,0 leaf lump=.35 sway=.2'],
  ['gems', 'Gemas', 'cone .07 .34 crystal sides=5 ring=3,.09 rot=12,0,0', 'cone .09 .48 crystal sides=5'],
];

/** Every number of a part, also the ones that nobody wrote because they are like the first. */
export function sizesOf({ shape, n }: Part): number[] {
  const [a = 1, b = a, c = a] = n;
  return shape === 'cyl' && n.length < 3 ? [a, a, b] : [a, b, c].slice(0, KINDS[shape].sizes.length);
}

const reach = (values: readonly number[]): number => (values.length ? Math.max(...values) - Math.min(...values) : 0);

/** How wide, tall and deep it is before turning it. */
export function spanOf(part: Part): [width: number, height: number, depth: number] {
  const { shape, pts, d } = part, [a, b, c] = sizesOf(part), axis = (k: number): number => reach(pts.map(p => p[k]));
  switch (shape) {
    case 'cyl': return [Math.max(a, b) * 2, c, Math.max(a, b) * 2];
    case 'ball': return [a * 2, b * 2, c * 2];
    case 'cone': case 'dome': return [a * 2, b, a * 2];
    case 'ring': return [a * 2, b * 2, a * 2];
    case 'disc': return [a * 2, 0, a * 2];
    case 'sheet': return [a, b, 0];
    case 'lathe': { const wide = Math.max(...pts.map(p => p[0])) * 2; return [wide, axis(1), wide]; }
    case 'slab': return [axis(0), axis(1), d];
    case 'tube': return [axis(0), axis(1), axis(2)];
    default: return [a, b, c];
  }
}

/** All its points further apart or closer together, until it is as wide (0) or as tall (1) as wanted. */
export function stretch(part: Part, axis: 0 | 1, size: number): number[][] {
  const now = spanOf(part)[axis], k = now ? Math.max(0.01, size) / now : 1;
  return part.pts.map(p => p.with(axis, p[axis] * k));
}

/** The height of its highest point, more or less. */
export function topOf(part: Part): number {
  const { shape, at: [, y], pts, row } = part, [, height] = spanOf(part);
  return y + (pts.length ? Math.max(...pts.map(p => p[1])) : KINDS[shape].middle ? height / 2 : height) + (row ? Math.max(0, row[2] * (row[0] - 1)) : 0);
}

export const copiesOf = ({ mirror, ring, row }: Part): number => (ring?.[0] ?? row?.[0] ?? 1) * (mirror === 'xz' ? 4 : mirror ? 2 : 1);

export const partsOf = (lines: readonly string[]): Part[] => lines.map(parsePart).filter(part => part !== null);

/** The same piece with another shape: in the same place and as big as it was. */
export function reshape(part: Part, shape: ShapeId): Part {
  const [w0, h0, d0] = spanOf(part), fresh = parsePart(KINDS[shape].start)!, from = KINDS[part.shape], to = KINDS[shape];
  const w = w0 || d0 || 0.3, h = h0 || 0.05, d = d0 || w, [fw, fh] = spanOf(fresh), kx = w / (fw || 1), ky = h / (fh || 1);
  const n: Partial<Record<ShapeId, number[]>> = {
    cyl: [w / 2, w / 2, h], ball: [w / 2, h / 2, d / 2], cone: [w / 2, h], dome: [w / 2, h], ring: [w / 2, Math.min(h / 2, w / 10)], disc: [w / 2], sheet: [w, h], lathe: [], slab: [], tube: [],
  };
  // What is drawn from its middle has to go up to stay where it was.
  const base = part.at[1] - (from.middle ? h0 / 2 : 0), rise = to.middle ? (shape === 'ring' ? Math.min(h / 2, w / 10) : h / 2) : 0;
  return { ...part, shape, n: n[shape] ?? [w, h, d], pts: fresh.pts.map(([x, y, z]) => (z === undefined ? [x * kx, y * ky] : [x * kx, y * ky, z * kx])), at: [part.at[0], base + rise, part.at[2]], r: fresh.r, r2: fresh.r2, d: shape === 'slab' ? d : fresh.d, sides: to.round ? part.sides : 0 };
}

/** More pieces, on top of the ones there are. */
export function stack(parts: readonly Part[], lines: readonly string[]): Part[] {
  const top = Math.max(0, ...parts.map(topOf));
  return [...parts, ...partsOf(lines).map((p): Part => ({ ...p, at: [p.at[0], Math.round((p.at[1] + top) * 100) / 100, p.at[2]] }))];
}
