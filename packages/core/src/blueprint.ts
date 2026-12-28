/**
 * The sculpting language: one line of text per part.
 *
 *   cyl .3 .25 .9 @0,0,0 plank #7a4a22
 *   ring .31 .02 @0,.2,0 iron row=3,0,.25,0
 *
 * The built-in props are written in it and so are the custom objects a model
 * invents for a book, so both get the same materials, outlines and lighting.
 * Units are metres, Y is up, and an object stands on y = 0 facing +Z.
 */
import type { Entry } from './catalog.ts';
import { parseColor } from './tolerant.ts';

/** Surface patterns drawn by the shader. The order is the index the shader uses. */
export const PATTERNS = [
  'plain', 'planks', 'grain', 'bark', 'brick', 'blocks', 'rock', 'cobble', 'flagstone', 'rooftile', 'shingle', 'thatch', 'cloth', 'metal',
  'panel', 'glass', 'leaf', 'grass', 'sand', 'snow', 'water', 'marble', 'checker', 'tatami', 'carpet', 'books', 'fur', 'scales', 'crystal',
  'lava', 'ice', 'lattice', 'hair', 'skin', 'windows', 'corrugated', 'flame', 'dirt', 'asphalt', 'parquet', 'plaster', 'runes',
] as const;
export type PatternId = (typeof PATTERNS)[number];
export const patternIndex = (id: PatternId): number => PATTERNS.indexOf(id);

export interface Material extends Entry {
  color: string;
  pattern: PatternId;
  /** 0 = matte, 1 = mirror-like highlights. */
  gloss?: number;
  glow?: number;
}

export const MATERIALS = {
  plain: { label: 'Liso', color: '#c9bda8', pattern: 'plain' },
  wood: { label: 'Madera', color: '#8a5c36', pattern: 'grain' },
  darkwood: { label: 'Madera oscura', color: '#4f3322', pattern: 'grain' },
  plank: { label: 'Tablones', color: '#94683f', pattern: 'planks' },
  bark: { label: 'Corteza', color: '#5f4a38', pattern: 'bark' },
  leaf: { label: 'Hojas', color: '#4f7a3c', pattern: 'leaf' },
  thatch: { label: 'Paja', color: '#b8944f', pattern: 'thatch' },
  brick: { label: 'Ladrillo', color: '#a4553c', pattern: 'brick' },
  stone: { label: 'Piedra labrada', color: '#8f8c86', pattern: 'blocks' },
  rock: { label: 'Roca', color: '#7f7a73', pattern: 'rock' },
  marble: { label: 'Mármol', color: '#ddd8cd', pattern: 'marble', gloss: 0.45 },
  plaster: { label: 'Yeso', color: '#dccfb4', pattern: 'plaster' },
  rooftile: { label: 'Teja', color: '#46525c', pattern: 'rooftile', gloss: 0.2 },
  shingle: { label: 'Tejuela', color: '#6a4a3a', pattern: 'shingle' },
  iron: { label: 'Hierro', color: '#4a4b50', pattern: 'metal', gloss: 0.5 },
  steel: { label: 'Acero', color: '#a5adb6', pattern: 'metal', gloss: 0.8 },
  silver: { label: 'Plata', color: '#c9ced6', pattern: 'metal', gloss: 0.9 },
  gold: { label: 'Oro', color: '#d8a63c', pattern: 'metal', gloss: 0.9 },
  bronze: { label: 'Bronce', color: '#97683a', pattern: 'metal', gloss: 0.7 },
  rust: { label: 'Chapa oxidada', color: '#8a4d2e', pattern: 'corrugated' },
  glass: { label: 'Vidrio', color: '#a9d0d6', pattern: 'glass', gloss: 1 },
  window: { label: 'Ventana encendida', color: '#ffcf7a', pattern: 'lattice', glow: 0.9 },
  cloth: { label: 'Tela', color: '#a8473e', pattern: 'cloth' },
  carpet: { label: 'Alfombra', color: '#8e2f36', pattern: 'carpet' },
  leather: { label: 'Cuero', color: '#6e452b', pattern: 'dirt', gloss: 0.25 },
  paper: { label: 'Papel', color: '#efe4c9', pattern: 'plain' },
  shoji: { label: 'Papel de arroz', color: '#f3ead2', pattern: 'lattice', glow: 0.25 },
  skin: { label: 'Piel', color: '#d9a883', pattern: 'skin' },
  hair: { label: 'Pelo', color: '#2b1d14', pattern: 'hair' },
  fur: { label: 'Pelaje', color: '#8c6f54', pattern: 'fur' },
  scales: { label: 'Escamas', color: '#3f7f68', pattern: 'scales', gloss: 0.5 },
  bone: { label: 'Hueso', color: '#e4dcc4', pattern: 'plain' },
  crystal: { label: 'Gema', color: '#8fd3e8', pattern: 'crystal', gloss: 1, glow: 0.5 },
  ice: { label: 'Hielo', color: '#bfe2ee', pattern: 'ice', gloss: 0.9 },
  snow: { label: 'Nieve', color: '#f1f5f8', pattern: 'snow' },
  water: { label: 'Agua', color: '#3f7f93', pattern: 'water', gloss: 0.9 },
  lava: { label: 'Lava', color: '#ff6a1f', pattern: 'lava', glow: 1.6 },
  flame: { label: 'Llama', color: '#ffb347', pattern: 'flame', glow: 2.4 },
  neon: { label: 'Neón', color: '#ff3fa4', pattern: 'plain', glow: 2.6 },
  panel: { label: 'Panel metálico', color: '#8d979f', pattern: 'panel', gloss: 0.5 },
  concrete: { label: 'Hormigón', color: '#9a9994', pattern: 'plaster' },
  asphalt: { label: 'Asfalto', color: '#3f4145', pattern: 'asphalt' },
  grass: { label: 'Hierba', color: '#6c8f45', pattern: 'grass' },
  sand: { label: 'Arena', color: '#d8bd85', pattern: 'sand' },
  dirt: { label: 'Tierra', color: '#7b5d41', pattern: 'dirt' },
  books: { label: 'Libros', color: '#7a4436', pattern: 'books' },
  runes: { label: 'Runas', color: '#7fd6e6', pattern: 'runes', glow: 0.8 },
} satisfies Record<string, Material>;
export type MaterialId = keyof typeof MATERIALS;

const MATERIAL_SYNONYMS: Record<string, MaterialId> = {
  metal: 'iron', copper: 'bronze', brass: 'bronze', fabric: 'cloth', silk: 'cloth', velvet: 'cloth', rope: 'thatch', straw: 'thatch', bamboo: 'wood',
  tile: 'rooftile', tiles: 'rooftile', slate: 'shingle', cement: 'concrete', light: 'neon', fire: 'flame', foliage: 'leaf', leaves: 'leaf', gem: 'crystal',
  jade: 'marble', porcelain: 'marble', ceramic: 'plain', clay: 'plain', plastic: 'plain', book: 'books', hide: 'leather', feather: 'fur', chrome: 'steel',
  blackwood: 'darkwood', planks: 'plank', stones: 'stone', granite: 'rock', obsidian: 'glass', screen: 'neon', hologram: 'neon', ivory: 'bone',
};

/** Colours that depend on where the object is placed. */
export const COLOR_ROLES = ['primary', 'secondary', 'accent'] as const;
export type ColorRole = (typeof COLOR_ROLES)[number];

export const SHAPES = {
  box: 'w h d',
  cyl: 'bottomRadius topRadius height',
  cone: 'radius height',
  ball: 'rx ry rz, or just r',
  dome: 'radius height',
  ring: 'bigRadius tubeRadius (lies flat)',
  roof: 'w h d, gable along z',
  pyramid: 'w h d',
  disc: 'radius (flat, faces up)',
  sheet: 'w h (thin, faces +z)',
  lathe: 'r,y r,y … profile turned around Y',
  slab: 'x,y x,y … outline facing +z, thickness d=',
  tube: 'x,y,z x,y,z … smooth path, radius r= (end radius r2=)',
} as const;
export type ShapeId = keyof typeof SHAPES;

export interface Part {
  shape: ShapeId;
  n: number[];
  pts: number[][];
  at: [number, number, number];
  rot: [number, number, number];
  mat: MaterialId;
  color?: string | ColorRole;
  glow: number;
  gloss?: number;
  mirror: '' | 'x' | 'z' | 'xz';
  ring?: [count: number, radius: number];
  row?: [count: number, dx: number, dy: number, dz: number];
  bevel: number;
  taper: number;
  lump: number;
  sides: number;
  r: number;
  r2?: number;
  d: number;
  sway: number;
  light?: { color: string; power: number };
}

const SHAPE_SYNONYMS: Record<string, ShapeId> = {
  cube: 'box', block: 'box', cylinder: 'cyl', sphere: 'ball', ellipsoid: 'ball', orb: 'ball', torus: 'ring', prism: 'roof', plane: 'sheet', extrude: 'slab',
  polygon: 'slab', pipe: 'tube', rope: 'tube', curve: 'tube', circle: 'disc', hemisphere: 'dome', capsule: 'cyl', revolve: 'lathe',
};

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const numbers = (text: string): number[] => text.split(',').map(Number).filter(Number.isFinite);
const triple = (text: string, limit: number): [number, number, number] => {
  const [x = 0, y = 0, z = 0] = numbers(text).map(v => clamp(v, -limit, limit));
  return [x, y, z];
};

/** What nobody says about a part. */
const PLAIN = { n: [], pts: [], at: [0, 0, 0], rot: [0, 0, 0], mat: 'plain', glow: 0, mirror: '', bevel: 0, taper: 1, lump: 0, sides: 0, r: 0.03, d: 0.05, sway: 0 } satisfies Omit<Part, 'shape'>;

/** Reads one line. Returns null when there is nothing drawable in it, never throws. */
export function parsePart(line: string): Part | null {
  const words = line
    .replace(/\/\/.*$/, '')
    .replace(/\s*([,=@])\s*/g, (_, c: string) => (c === '@' ? ' @' : c))
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const head = words.shift()?.toLowerCase().replace(/[^a-z]/g, '') ?? '';
  const shape = head in SHAPES ? (head as ShapeId) : SHAPE_SYNONYMS[head];
  if (!shape) return null;

  const part: Part = { ...PLAIN, shape, n: [], pts: [] };

  for (const word of words) {
    if (word.startsWith('@')) {
      part.at = triple(word.slice(1), 80);
      continue;
    }
    if (word.startsWith('#')) {
      part.color = parseColor(word) ?? part.color;
      continue;
    }
    const eq = word.indexOf('=');
    if (eq > 0) {
      const key = word.slice(0, eq).toLowerCase();
      const value = word.slice(eq + 1);
      const n = Number(value);
      const finite = Number.isFinite(n);
      if (key === 'at' || key === 'pos') part.at = triple(value, 80);
      else if (key === 'rot') part.rot = triple(value, 720);
      else if (key === 'mirror') part.mirror = value === 'x' || value === 'z' || value === 'xz' ? value : value === 'zx' ? 'xz' : '';
      else if (key === 'ring') {
        const [count, radius] = numbers(value);
        if (count > 0 && radius !== undefined) part.ring = [clamp(Math.round(count), 1, 48), clamp(radius, 0, 40)];
      } else if (key === 'row') {
        const [count, dx = 0, dy = 0, dz = 0] = numbers(value);
        if (count > 0) part.row = [clamp(Math.round(count), 1, 48), dx, dy, dz];
      } else if (key === 'light') {
        const [tint, power] = value.split(',');
        part.light = { color: parseColor(tint) ?? '#ffc27a', power: clamp(Number(power) || 1, 0.1, 8) };
      } else if (key === 'mat') part.mat = readMaterial(value) ?? part.mat;
      else if (key === 'color' || key === 'col') part.color = readColor(value) ?? part.color;
      else if (!finite) continue;
      else if (key === 'glow') part.glow = clamp(n, 0, 6);
      else if (key === 'gloss') part.gloss = clamp(n, 0, 1);
      else if (key === 'bevel') part.bevel = clamp(n, 0, 1);
      else if (key === 'taper') part.taper = clamp(n, 0, 3);
      else if (key === 'lump') part.lump = clamp(n, 0, 1);
      else if (key === 'sides') part.sides = clamp(Math.round(n), 3, 48);
      else if (key === 'r') part.r = clamp(n, 0.002, 20);
      else if (key === 'r2') part.r2 = clamp(n, 0, 20);
      else if (key === 'd') part.d = clamp(n, 0.002, 40);
      else if (key === 'sway') part.sway = clamp(n, 0, 2);
      continue;
    }
    if (/^-?[\d.]+$/.test(word)) {
      part.n.push(clamp(Number(word) || 0, -80, 80));
      continue;
    }
    if (/^-?[\d.]+(,-?[\d.]+)+$/.test(word)) {
      part.pts.push(numbers(word).map(v => clamp(v, -80, 80)));
      continue;
    }
    const material = readMaterial(word);
    if (material) part.mat = material;
    else part.color = readColor(word) ?? part.color;
  }

  const flat = shape === 'lathe' || shape === 'slab' || shape === 'tube';
  if (flat) {
    const need = shape === 'tube' ? 3 : 2;
    part.pts = part.pts.map(p => (p.length >= need ? p.slice(0, need) : [...p, ...Array(need - p.length).fill(0)]));
    if (part.pts.length < (shape === 'slab' ? 3 : 2)) return null;
    return part;
  }
  part.n = part.n.map(Math.abs);
  if (part.n.length === 0 || part.n[0] === 0) return null;
  return part;
}

const readMaterial = (word: string): MaterialId | null => {
  const id = word.toLowerCase();
  if (id in MATERIALS) return id as MaterialId;
  return MATERIAL_SYNONYMS[id] ?? null;
};

const readColor = (word: string): string | null => {
  const id = word.toLowerCase();
  if ((COLOR_ROLES as readonly string[]).includes(id)) return id;
  return parseColor(word.startsWith('#') ? word : id);
};

/** To the millimetre, and without the zero before the point. */
const short = (value: number): string => `${Math.round(value * 1000) / 1000 || 0}`.replace(/^(-?)0\./, '$1.');
const joined = (values: readonly number[]): string => values.map(short).join();

/** The line of a part, as `parsePart` reads it. What it would suppose anyway is left out. */
export function writePart({ shape, n, pts, at, rot, mat, color, glow, gloss, mirror, ring, row, bevel, taper, lump, sides, r, r2, d, sway, light }: Part): string {
  const options: [name: string, value: string | false | undefined][] = [
    ['rot', rot.some(Boolean) && joined(rot)], ['mirror', mirror], ['ring', ring && joined(ring)], ['row', row && joined(row)], ['bevel', bevel > 0 && short(bevel)], ['taper', taper !== 1 && short(taper)], ['lump', lump > 0 && short(lump)],
    ['sides', sides > 0 && short(sides)], ['r', r !== PLAIN.r && short(r)], ['r2', r2 !== undefined && short(r2)], ['d', d !== PLAIN.d && short(d)], ['glow', glow > 0 && short(glow)], ['gloss', gloss !== undefined && short(gloss)],
    ['sway', sway > 0 && short(sway)], ['light', light && `${light.color},${short(light.power)}`],
  ];
  return [shape, ...n.map(short), ...pts.map(joined), at.some(Boolean) && `@${joined(at)}`, mat !== 'plain' && mat, color, ...options.map(([name, value]) => value && `${name}=${value}`)].filter(Boolean).join(' ');
}

export const parseParts = (lines: readonly string[], max = 60): Part[] => {
  const parts: Part[] = [];
  for (const line of lines) {
    const part = parsePart(line);
    if (part) parts.push(part);
    if (parts.length >= max) break;
  }
  return parts;
};

/** How the language is explained to a model. */
export const BLUEPRINT_GUIDE = `Custom builds are sculpted with one text line per part (5-30 lines). Units are metres, Y is up, the object stands on y=0 and faces +z.
Line: shape sizes @x,y,z material #color options
Shapes: ${Object.entries(SHAPES).map(([id, sizes]) => `${id} ${sizes}`).join(' | ')}
@x,y,z is the centre of the BASE of the part (the centre itself for ball, ring and sheet).
Materials: ${Object.keys(MATERIALS).join(', ')}
Options: rot=x,y,z degrees; mirror=x|z|xz; ring=count,radius copies in a circle; row=count,dx,dy,dz; bevel=.02; taper=.8; lump=.1 (organic); glow=1; light=#ffc27a,1; sway=.3 (hangs in the wind)
Example, a bronze bell on a wooden frame:
["box .12 1.8 .12 @.7,0,0 darkwood mirror=x", "box 1.8 .14 .16 @0,1.8,0 darkwood bevel=.02", "tube 0,1.8,0 0,1.6,0 r=.02 iron", "lathe .42,.75 .36,.85 .3,1.3 .16,1.5 .02,1.58 bronze", "ring .41 .03 @0,.78,0 gold", "ball .07 @0,.72,0 iron"]`;
