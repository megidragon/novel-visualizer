/**
 * Rooms. Each wall is its own mesh together with whatever leans on it, so the
 * wall between the camera and the action can step aside, as in a film set.
 */
import type { CultureId, LocationDesign, PatternId, Rng } from '@nv/core';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, type Object3D, type ShaderMaterial, Vector3 } from 'three';
import { Mesher, type P2, type P3, type Paint } from '../gfx/mesher.ts';
import { mix } from '../gfx/noise.ts';
import { glowMaterial, type WorldUniforms } from '../gfx/world-material.ts';
import { columnAt, doorAt, windowAt, type Architecture, type WindowKind } from './architecture.ts';
import { addLamp, findItem, housed, isFree, put, type Item, type Setting } from './placing.ts';
import { pickBy, ROOM_KINDS, TASTES, WILD_DRESS, type Ceiling, type Feature, type RoomKind, type Side } from './rooms.ts';
import { paintFloorPattern, SURFACE_LOOKS } from './terrain.ts';

type LampKind = 'lantern' | 'torch' | 'sconce' | 'strip' | 'bulb' | 'none';

interface Finish {
  wall: Paint;
  pattern?: PatternId;
  dado?: { paint: Paint; h: number; pattern?: PatternId };
  trim: Paint;
  posts?: Paint;
  beam: Paint;
  lamp: LampKind;
  window: WindowKind;
}

const FINISHES: Record<CultureId, Finish> = {
  chinese: { wall: { mat: 'plaster', color: '#e2d2b4' }, dado: { paint: { mat: 'wood', color: '#6d2a22' }, h: 0.95 }, trim: { mat: 'wood', color: '#7a2a22' }, posts: { mat: 'plain', color: '#9c3026', gloss: 0.3 }, beam: { mat: 'wood', color: '#6d2a22' }, lamp: 'lantern', window: 'lattice' },
  japanese: { wall: { mat: 'plaster', color: '#e4d8bc' }, trim: { mat: 'wood', color: '#4a3226' }, posts: { mat: 'wood', color: '#5a3f2e' }, beam: { mat: 'wood', color: '#4a3226' }, lamp: 'none', window: 'lattice' },
  medieval: { wall: { mat: 'plaster', color: '#d3c19c' }, dado: { paint: { mat: 'stone', color: '#978d7c' }, h: 0.8 }, trim: { mat: 'wood', color: '#553a28' }, posts: { mat: 'wood', color: '#553a28' }, beam: { mat: 'wood', color: '#553a28' }, lamp: 'torch', window: 'arch' },
  gothic: { wall: { mat: 'stone', color: '#8f8b90' }, trim: { mat: 'stone', color: '#a5a0a2' }, beam: { mat: 'darkwood' }, lamp: 'torch', window: 'pointed' },
  classical: { wall: { mat: 'plaster', color: '#b4553c' }, dado: { paint: { mat: 'marble', color: '#ddd3c0' }, h: 1 }, trim: { mat: 'marble', color: '#e8dfcd' }, beam: { mat: 'plaster', color: '#e8dfcd' }, lamp: 'none', window: 'square' },
  arabic: { wall: { mat: 'plaster', color: '#e8cfa0' }, dado: { paint: { mat: 'carpet', color: '#2a7a84' }, h: 1.3 }, trim: { mat: 'wood', color: '#7a4e2c' }, beam: { mat: 'wood', color: '#7a4e2c' }, lamp: 'lantern', window: 'arch' },
  nordic: { wall: { mat: 'plank', color: '#8a6545' }, trim: { mat: 'wood', color: '#5c3f2a' }, posts: { mat: 'wood', color: '#6d4c33' }, beam: { mat: 'wood', color: '#5c3f2a' }, lamp: 'torch', window: 'square' },
  victorian: { wall: { mat: 'carpet', color: '#40604f' }, dado: { paint: { mat: 'wood', color: '#5a3827' }, h: 1.05 }, trim: { mat: 'wood', color: '#6b4430' }, beam: { mat: 'wood', color: '#5a3827' }, lamp: 'sconce', window: 'square' },
  rustic: { wall: { mat: 'plaster', color: '#dfcba2' }, trim: { mat: 'wood', color: '#6b4a30' }, posts: { mat: 'wood', color: '#6b4a30' }, beam: { mat: 'wood', color: '#6b4a30' }, lamp: 'none', window: 'square' },
  egyptian: { wall: { mat: 'plaster', color: '#dcbd84' }, dado: { paint: { mat: 'runes', color: '#93452a', glow: 0.02 }, h: 1.5 }, trim: { mat: 'plain', color: '#2f6f86' }, beam: { mat: 'plain', color: '#2f6f86' }, lamp: 'torch', window: 'slit' },
  modern: { wall: { mat: 'plain', color: '#d6d0c4' }, trim: { mat: 'plain', color: '#efece4' }, beam: { mat: 'concrete' }, lamp: 'none', window: 'wide' },
  industrial: { wall: { mat: 'brick', color: '#8c5744' }, trim: { mat: 'iron' }, posts: { mat: 'iron', color: '#4a4d52' }, beam: { mat: 'iron', color: '#4a4d52' }, lamp: 'bulb', window: 'wide' },
  scifi: { wall: { mat: 'panel', color: '#a3aeb8' }, dado: { paint: { mat: 'panel', color: '#4c5762' }, h: 1.1 }, trim: { mat: 'steel', color: '#5d6873' }, beam: { mat: 'panel', color: '#5d6873' }, lamp: 'strip', window: 'wide' },
  fairytale: { wall: { mat: 'plaster', color: '#f0dcb8' }, dado: { paint: { mat: 'plank', color: '#a8624f' }, h: 0.95 }, trim: { mat: 'wood', color: '#8a5240' }, posts: { mat: 'wood', color: '#8a5240' }, beam: { mat: 'wood', color: '#8a5240' }, lamp: 'sconce', window: 'round' },
  primitive: { wall: { mat: 'leather', color: '#a07a54' }, trim: { mat: 'bark' }, posts: { mat: 'bark' }, beam: { mat: 'bark' }, lamp: 'torch', window: 'none' },
};

const ROUGH: Partial<Record<string, Paint>> = { modern: { mat: 'brick', color: '#7d5647' }, future: { mat: 'panel', color: '#59636d' }, wild: { mat: 'rock', color: '#847a6e' }, south: { mat: 'stone', color: '#b8976a' }, old: { mat: 'stone', color: '#7f7b76' }, east: { mat: 'stone', color: '#847f78' } };

export interface Room {
  w: number;
  d: number;
  h: number;
  /** Floor and everything that stands free. */
  core: Mesher;
  walls: Record<Side, Mesher>;
  ceiling: Mesher;
  /** Pattern of the sunlight on the floor: wall x, spacing, half width, count / sill, top, strength. */
  gobo: { x: number; spacing: number; half: number; count: number; sill: number; top: number } | null;
  /** The back wall is open to the outside. */
  view: { x0: number; x1: number; y0: number; y1: number } | null;
  door: P3;
  /** Highest point of the ceiling over a place. */
  over(x: number, z: number): number;
  shafts: Object3D[];
  dim: number;
  /** The room travels: what is outside moves. */
  moving: boolean;
}

const clone = (paint: Paint, k: number): Paint => ({ ...paint, color: new Color((paint.color as string | Color | undefined) ?? '#6b4a34').multiplyScalar(k) });

class Draft {
  readonly w: number;
  readonly d: number;
  readonly h: number;
  readonly kind: RoomKind;
  readonly finish: Finish;
  readonly style: Architecture;
  readonly set: Setting;
  readonly random: Rng;
  readonly culture: CultureId;
  readonly night: number;
  readonly pane: Paint;
  readonly core: Mesher;
  readonly walls: Record<Side, Mesher>;
  readonly ceiling: Mesher;
  readonly ceilingKind: Ceiling;
  readonly rise: number;

  constructor(kind: RoomKind, culture: CultureId, style: Architecture, set: Setting, random: Rng, make: () => Mesher, options: { night: number; daylight: Color; colors: string[]; ruined: boolean }) {
    [this.w, this.d, this.h] = kind.size;
    this.kind = kind;
    this.culture = culture;
    this.style = style;
    this.set = set;
    this.random = random;
    this.night = options.night;
    const taste = TASTES[culture];
    const base = FINISHES[culture];
    const rough = kind.rough ? ROUGH[taste] ?? ROUGH.old : undefined;
    const wall = rough ?? base.wall;
    const tint = options.colors.find(c => new Color(c).getHSL({ h: 0, s: 0, l: 0 }).s > 0.2);
    const color = new Color(wall.color as string);
    if (tint && (wall.mat === 'plaster' || wall.mat === 'carpet' || wall.mat === 'plain')) color.lerp(new Color(tint), wall.mat === 'plain' ? 0.24 : 0.3);
    if (options.ruined) color.lerp(new Color('#6b675c'), 0.4);
    this.finish = { ...base, wall: { ...wall, color }, dado: rough ? undefined : base.dado, posts: rough && taste === 'old' ? undefined : base.posts, lamp: rough && taste === 'old' ? 'torch' : base.lamp };
    // By day the glass is the brightest thing in the room; at night it mirrors the dark.
    const glass = options.daylight.clone().lerp(new Color('#ffffff'), 0.25 * (1 - options.night));
    this.pane = this.finish.window === 'lattice' ? { mat: 'shoji', color: glass, glow: 0.75 - options.night * 0.55 } : { mat: 'plain', color: glass, glow: 0.85 - options.night * 0.6, gloss: 0.4 };
    this.core = make();
    this.ceiling = make();
    this.walls = { back: make(), front: make(), left: make(), right: make() };
    const c = kind.ceiling;
    this.ceilingKind = typeof c === 'string' ? c : pickBy(c, culture) ?? 'flat';
    this.rise = this.ceilingKind === 'vault' ? this.w * (this.w > 8 ? 0.3 : 0.4) : this.ceilingKind === 'rafters' ? this.w * 0.34 : 0;
  }

  length(side: Side): number {
    return side === 'back' || side === 'front' ? this.w : this.d;
  }

  /** Draws on a wall: x along it (as seen from inside, to the right), y up, z = 0 on its surface. */
  on(side: Side, t: number, draw: (m: Mesher) => void): void {
    const m = this.walls[side], { w, d } = this;
    if (side === 'back') m.at((t * w) / 2, 0, -d / 2, () => draw(m));
    else if (side === 'front') m.at((t * w) / 2, 0, d / 2, () => draw(m), 180);
    else if (side === 'left') m.at(-w / 2, 0, (t * d) / 2, () => draw(m), 90);
    else m.at(w / 2, 0, (t * d) / 2, () => draw(m), -90);
  }

  over(x: number, _z: number): number {
    const t = Math.min(1, Math.abs(x) / (this.w / 2));
    if (this.ceilingKind === 'vault') return this.h + this.arch(t);
    if (this.ceilingKind === 'rafters') return this.h + this.rise * (1 - t);
    return this.h;
  }

  arch(t: number): number {
    return this.culture === 'gothic' || this.culture === 'medieval' ? (this.rise * Math.sqrt(Math.max(0, 4 - (t + 1) ** 2))) / Math.sqrt(3) : this.rise * Math.sqrt(Math.max(0, 1 - t * t));
  }

  /** Outline of the end walls. */
  gable(): P2[] {
    const { w, h } = this, top: P2[] = [];
    if (this.ceilingKind === 'rafters') top.push([w / 2, h], [0, h + this.rise], [-w / 2, h]);
    else if (this.ceilingKind === 'vault') for (let i = 0; i <= 16; i++) { const t = i / 16; top.push([mix(w / 2, -w / 2, t), h + this.arch(Math.abs(1 - 2 * t))]); }
    else top.push([w / 2, h], [-w / 2, h]);
    return [[-w / 2, 0], [w / 2, 0], ...top];
  }
}

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */

function floor(r: Draft, design: LocationDesign): void {
  const { core: m, w, d, kind } = r;
  const taste = TASTES[r.culture];
  const usual = pickBy(kind.floor, r.culture) ?? { old: 'planks', east: r.culture === 'japanese' ? 'tatami' : 'planks', south: 'flagstone', modern: 'parquet', future: 'metal', wild: 'dirt' }[taste];
  const id = design.ground ?? (usual as string);
  const n = 10;
  m.object();
  if (id === 'parquet') m.paint({ mat: 'plain', color: '#9a6c44', gloss: 0.3 }).pattern_('parquet', 0.3);
  else {
    const look = SURFACE_LOOKS[id as keyof typeof SURFACE_LOOKS];
    m.paint(look.mat, id === 'carpet' ? design.colors[1] ?? (taste === 'modern' || taste === 'future' ? '#5b6876' : look.color) : look.color);
    paintFloorPattern(m, id as keyof typeof SURFACE_LOOKS);
  }
  m.grid(n, n, (u, v) => [(u - 0.5) * w, 0, (0.5 - v) * d], { uv: (u, v) => [u * w, v * d] });
}

function wallFaces(r: Draft, view: Room['view']): void {
  const { h, finish } = r;
  const flat = (m: Mesher, x0: number, x1: number, y0: number, y1: number): void => {
    if (x1 - x0 < 0.01 || y1 - y0 < 0.01) return;
    m.quad([x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  };
  for (const side of ['back', 'front', 'left', 'right'] as const) {
    const L = r.length(side), end = side === 'back' || side === 'front';
    r.on(side, 0, m => {
      m.object().paint(finish.wall);
      if (finish.pattern) m.pattern_(finish.pattern);
      if (side === 'back' && view) {
        flat(m, -L / 2, view.x0, 0, h);
        flat(m, view.x1, L / 2, 0, h);
        flat(m, view.x0, view.x1, 0, view.y0);
        flat(m, view.x0, view.x1, view.y1, h);
      } else if (end) m.face(r.gable().map(p => [p[0], p[1], 0] as P3));
      else flat(m, -L / 2, L / 2, 0, h);
      // Wainscot, skirting and cornice.
      const open = side === 'back' && view ? Math.min(view.y0, finish.dado?.h ?? 0) : finish.dado?.h ?? 0;
      if (finish.dado && open > 0.2) {
        m.object().paint(finish.dado.paint).at(0, 0, 0.02, () => flat(m, -L / 2, L / 2, 0, open));
        m.paint(finish.trim).at(0, open, 0.04, () => void m.box(L, 0.07, 0.07));
        if (finish.dado.paint.mat === 'wood') { m.paint(clone(finish.dado.paint, 0.8)); const n = Math.round(L / 0.7); for (let i = 0; i < n; i++) m.at(((i + 0.5) / n - 0.5) * L, 0.2, 0.03, () => void m.box((L / n) * 0.74, open - 0.34, 0.03, { bevel: 0.012 })); }
      }
      m.object().paint(finish.trim).at(0, 0, 0.03, () => void m.box(L, 0.14, 0.06));
      if (!end || r.rise === 0) m.at(0, h - 0.14, 0.05, () => void m.box(L, 0.14, 0.1));
      if (finish.posts) {
        const n = Math.max(2, Math.round(L / 2.6));
        for (let i = 0; i <= n; i++) {
          const x = (i / n - 0.5) * (L - 0.16);
          if (side === 'back' && view && x > view.x0 - 0.1 && x < view.x1 + 0.1) continue;
          m.object().paint(finish.posts).at(x, 0, 0.05, () => void m.box(0.18, h, 0.14, { bevel: 0.02 }));
        }
        if (r.culture === 'japanese') m.object().paint(finish.posts).at(0, 1.95, 0.04, () => void m.box(L, 0.1, 0.08));
      }
      if (r.culture === 'classical' && !view) for (let i = 0; i < Math.round(L / 2.2); i++) m.object().paint({ mat: 'plaster', color: '#e3b04b' }).at(((i + 0.5) / Math.round(L / 2.2) - 0.5) * L, 1.2, 0.03, () => { for (const [x, y, bw, bh] of [[0, 0, 1.6, 0.05], [0, h - 1.7, 1.6, 0.05], [-0.8, 0, 0.05, h - 1.7], [0.8, 0, 0.05, h - 1.7]]) m.at(x, y, 0, () => void m.box(bw, bh, 0.02)); });
      if (r.culture === 'scifi') { m.object().paint({ mat: 'neon', color: '#7fe6ff', glow: 1.1 }).at(0, h - 0.34, 0.05, () => void m.box(L * 0.94, 0.05, 0.04)); }
    });
  }
}

function ceilingOf(r: Draft): void {
  const { ceiling: m, w, d, h, finish, ceilingKind: kind } = r, beam = finish.beam;
  const flat = (paint: Paint, y = h): void => void m.object().paint(paint).quad([-w / 2, y, -d / 2], [w / 2, y, -d / 2], [w / 2, y, d / 2], [-w / 2, y, d / 2]);
  const pale: Paint = { ...finish.wall, mat: finish.wall.mat === 'carpet' ? 'plaster' : finish.wall.mat, color: new Color(finish.wall.color as Color).lerp(new Color('#efe6d2'), finish.wall.mat === 'plaster' || finish.wall.mat === 'plain' || finish.wall.mat === 'carpet' ? 0.6 : 0) };
  switch (kind) {
    case 'flat': flat(pale); break;
    case 'beams': {
      flat(finish.wall.mat === 'stone' || finish.wall.mat === 'plank' ? { mat: 'plank', color: '#6d4c33' } : pale);
      const n = Math.max(3, Math.round(d / 1.5));
      m.object().paint(beam).at(0, h - 0.3, 0, () => void m.box(0.3, 0.3, d));
      for (let i = 0; i < n; i++) m.object().paint(beam).at(0, h - 0.22, ((i + 0.5) / n - 0.5) * d, () => void m.box(w, 0.22, 0.2, { bevel: 0.02 }));
      break;
    }
    case 'coffers': {
      flat(TASTES[r.culture] === 'east' ? { mat: 'plain', color: '#2c5a5c' } : clone(beam, 1.25), h);
      const nx = Math.round(w / 1.6), nz = Math.round(d / 1.6);
      m.object().paint(beam);
      for (let i = 0; i <= nx; i++) m.at((i / nx - 0.5) * w, h - 0.2, 0, () => void m.box(0.16, 0.2, d));
      for (let i = 0; i <= nz; i++) m.at(0, h - 0.2, (i / nz - 0.5) * d, () => void m.box(w, 0.2, 0.16));
      m.paint('gold');
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) m.at(((i + 0.5) / nx - 0.5) * w, h - 0.05, ((j + 0.5) / nz - 0.5) * d, () => void m.ball(0.16, 0.05, 0.16, { seg: 8 }));
      break;
    }
    case 'rafters': {
      const top = h + r.rise, n = Math.max(3, Math.round(d / 1.7));
      m.object().paint({ mat: 'plank', color: r.culture === 'nordic' ? '#6d4c33' : '#7d5a3e' });
      m.quad([-w / 2, h, -d / 2], [0, top, -d / 2], [0, top, d / 2], [-w / 2, h, d / 2]);
      m.quad([0, top, -d / 2], [w / 2, h, -d / 2], [w / 2, h, d / 2], [0, top, d / 2]);
      const lean = Math.atan2(r.rise, w / 2), l = Math.hypot(r.rise, w / 2);
      for (let i = 0; i <= n; i++) {
        const z = (i / n - 0.5) * (d - 0.2);
        for (const s of [-1, 1]) m.object().paint(beam).at((s * w) / 4, h + r.rise / 2 - 0.12, z, () => void m.at(-l / 2, -0.1, 0, () => void m.at(l / 2, 0, 0, () => void m.box(l, 0.2, 0.18))), [0, 0, (-s * lean * 180) / Math.PI]);
        if (i % 2 === 0 && h > 2.4) m.object().paint(beam).at(0, h - 0.05, z, () => { m.box(w, 0.22, 0.2, { bevel: 0.02 }); m.at(0, 0.2, 0, () => void m.box(0.18, r.rise - 0.3, 0.16)); });
      }
      m.object().paint(beam).at(0, top - 0.28, 0, () => void m.box(0.24, 0.26, d));
      break;
    }
    case 'vault': {
      const stone: Paint = finish.wall.mat === 'plaster' ? { mat: 'stone', color: '#a39884' } : finish.wall;
      const at = (t: number, k = 1): P2 => [mix(-w / 2, w / 2, t) * k, h + r.arch(Math.abs(2 * t - 1)) * k];
      m.object().paint(stone).grid(24, 10, (u, v) => { const p = at(u); return [p[0], p[1], (v - 0.5) * d]; }, { invert: false });
      const n = Math.max(2, Math.round(d / 2.9));
      for (let i = 0; i <= n; i++) {
        const z = (i / n - 0.5) * (d - 0.3);
        m.object().paint(clone(finish.trim, 1)).tube(Array.from({ length: 13 }, (_, k) => { const p = at(k / 12, 0.985); return [p[0], p[1], z] as P3; }), 0.15, { sides: 6, seg: 26 });
        for (const side of ['left', 'right'] as const) r.on(side, ((z * 2) / d) * 1, wall => { wall.object().paint(finish.trim).box(0.34, h, 0.24, { bevel: 0.05 }); wall.at(0, h - 0.24, 0.02, () => void wall.box(0.5, 0.26, 0.36, { bevel: 0.05 })); });
      }
      break;
    }
    case 'dome': {
      const R = Math.min(w, d) * 0.38;
      const edge = (a: number): P2 => { const s = Math.sin(a), c = Math.cos(a), k = Math.min(w / 2 / Math.max(1e-6, Math.abs(s)), d / 2 / Math.max(1e-6, Math.abs(c))); return [s * k, c * k]; };
      m.object().paint(pale).grid(64, 3, (u, v) => { const a = u * Math.PI * 2, e = edge(a), q = 1 - v; return [mix(Math.sin(a) * R, e[0], q), h, mix(Math.cos(a) * R, e[1], q)]; }, { closed: true, invert: true });
      m.object().paint(TASTES[r.culture] === 'south' ? { mat: 'carpet', color: '#2a6f8a' } : pale).grid(40, 14, (u, v) => { const a = u * Math.PI * 2, e = (v * Math.PI) / 2; return [Math.sin(a) * Math.cos(e) * R, h + Math.sin(e) * R * 0.9, Math.cos(a) * Math.cos(e) * R]; }, { closed: true, invert: true });
      m.object().paint('gold').at(0, h - 0.03, 0, () => void m.ring(R, 0.1, { seg: 48 }));
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; m.object().paint({ mat: 'plain', color: '#fff3d6', glow: 0.9 - r.night * 0.6 }).at(Math.sin(a) * R * 0.94, h + 0.4, Math.cos(a) * R * 0.94, () => void m.slab([[-0.2, 0], [0.2, 0], [0.2, 0.6], [0, 0.95], [-0.2, 0.6]], 0.04), (a * 180) / Math.PI + 180); }
      break;
    }
    case 'pipes': {
      flat({ mat: 'concrete', color: '#5c5a58' });
      for (const [x, k, mat, color] of [[-0.62, 0.17, 'rust', '#7a4a34'], [-0.48, 0.1, 'steel', '#8d949b'], [0.55, 0.26, 'steel', '#a5adb3'], [0.72, 0.08, 'rust', '#8a5a3a']] as const) m.object().paint(mat, color).at((x * w) / 2, h - 0.42, -d / 2, () => void m.cyl(k, k, d, 14), [90, 0, 0]);
      for (let i = 0; i < Math.round(d / 2.4); i++) m.object().paint(beam).at(0, h - 0.16, ((i + 0.5) / Math.round(d / 2.4) - 0.5) * d, () => void m.box(w, 0.16, 0.2));
      break;
    }
    case 'lights': {
      flat(TASTES[r.culture] === 'future' ? { mat: 'panel', color: '#76818b' } : { mat: 'plain', color: '#dedbd2' });
      const nx = Math.max(1, Math.round(w / 4)), nz = Math.max(1, Math.round(d / 3.4));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = ((i + 0.5) / nx - 0.5) * w, z = ((j + 0.5) / nz - 0.5) * d;
        m.object().paint({ mat: 'plain', color: '#f2f8ff', glow: 0.8 + r.night * 0.6 }).at(x, h - 0.05, z, () => void m.box(1.9, 0.05, 0.36));
        if ((i + j) % 2 === 0) addLamp(r.set, m.world(x, h - 0.5, z), '#e6f0ff', 0.7 + r.night * 0.9);
      }
      break;
    }
  }
}

/** Panes of coloured glass in a stone frame. */
function stainedGlass(m: Mesher, frame: Paint, w: number, h: number, random: Rng, glow: number): void {
  const jewels = ['#b3262e', '#2550a8', '#1f7a4a', '#e0a92e', '#7a2f8a', '#d8632a', '#3a93b8', '#e8dcc0'];
  const half = (y: number): number => (y < h * 0.6 ? w / 2 : (w / 2) * Math.sqrt(Math.max(0, 1 - ((y - h * 0.6) / (h * 0.4)) ** 1.7)));
  m.object().paint(frame).at(0, -0.1, 0.02, () => void m.slab([[-w / 2 - 0.16, 0], [w / 2 + 0.16, 0], [w / 2 + 0.16, h * 0.62], [w * 0.36, h * 0.88], [0, h + 0.34], [-w * 0.36, h * 0.88], [-w / 2 - 0.16, h * 0.62]], 0.12));
  const rows = Math.max(6, Math.round(h / 0.26)), cols = Math.max(4, Math.round(w / 0.24));
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const y0 = (j / rows) * h, y1 = ((j + 1) / rows) * h, a = half(y0 + 0.001), b = half(y1 - 0.001), k = (t: number, e: number): number => (t * 2 - 1) * e;
    const x = i / cols, x2 = (i + 1) / cols, ring = Math.hypot((x + 0.5 / cols - 0.5) * 2, ((y0 + y1) / 2 - h * 0.52) / (w * 0.5));
    const color = ring < 0.42 ? '#e8b63a' : ring < 0.62 ? '#b3262e' : random.pick(jewels);
    m.object().paint({ mat: 'plain', color, glow });
    m.at(0, 0, 0.09, () => void m.quad([k(x, a) + 0.012, y0 + 0.012, 0], [k(x2, a) - 0.012, y0 + 0.012, 0], [k(x2, b) - 0.012, y1 - 0.012, 0], [k(x, b) + 0.012, y1 - 0.012, 0]));
  }
}

function openings(r: Draft, view: Room['view']): Room['gobo'] {
  const { kind, finish, w, d, h, random } = r;
  const [pw, ph, sill] = kind.pane ?? (finish.window === 'wide' ? [1.8, 1.6, 0.9] : finish.window === 'lattice' ? [1.5, 1.5, 0.8] : finish.window === 'round' ? [1.1, 1.1, 1.1] : finish.window === 'slit' ? [0.4, 1.3, 1.4] : [1, 1.6, 0.9]);
  const style: Architecture = { ...r.style, frame: finish.trim, glass: r.pane, window: finish.window === 'none' ? 'square' : finish.window };
  const holy = (kind.features?.includes('nave') || kind.features?.includes('dais')) && (r.culture === 'gothic' || r.culture === 'medieval' || kind.features.includes('nave'));
  const one = (m: Mesher): void => void m.at(0, sill, 0, () => { if (holy && r.style.roofKind !== 'dome') stainedGlass(m, finish.trim, pw, ph, random, 0.75 - r.night * 0.5); else windowAt(m, style, pw, ph, { kind: style.window }); });
  for (let i = 0; i < kind.left; i++) r.on('left', ((i + 0.5) / kind.left) * 2 - 1, one);
  if (!view) for (const x of kind.back) r.on('back', x, one);
  for (const z of kind.right ?? []) r.on('right', z, one);
  // Curtains soften the windows of rooms people live in.
  if (kind.left && ['victorian', 'fairytale', 'modern', 'classical'].includes(r.culture) && !kind.rough && h < 4.8) {
    for (let i = 0; i < kind.left; i++) r.on('left', ((i + 0.5) / kind.left) * 2 - 1, m => {
      for (const s of [-1, 1]) m.object().paint({ mat: 'cloth', color: 'accent', sway: 0.05 }).at(s * (pw / 2 + 0.2), 0.1, 0.12, () => void m.grid(10, 4, (u, v) => [(u - 0.5) * 0.62 * (1 - 0.25 * Math.sin(v * 3)), v * (sill + ph + 0.2), 0.05 * Math.sin(u * 22)], { double: true }));
      m.object().paint(finish.trim).at(0, sill + ph + 0.3, 0.14, () => void m.at(-pw / 2 - 0.7, 0, 0, () => void m.cyl(0.03, 0.03, pw + 1.4, 8), [0, 0, -90]));
    });
  }
  if (view) {
    r.on('back', 0, m => {
      const { x0, x1, y0, y1 } = view, future = TASTES[r.culture] === 'future' || r.culture === 'modern';
      const frame: Paint = future ? { mat: 'steel', color: '#4c555e' } : finish.trim;
      m.object().paint(frame);
      const n = Math.max(1, Math.round((x1 - x0) / (future ? 3 : 2)));
      for (let i = 0; i <= n; i++) m.at(mix(x0, x1, i / n), y0, 0, () => void m.box(0.12, y1 - y0, 0.18));
      m.at((x0 + x1) / 2, y0 - 0.1, 0.04, () => void m.box(x1 - x0 + 0.2, 0.12, 0.3)).at((x0 + x1) / 2, y1, 0, () => void m.box(x1 - x0 + 0.2, 0.12, 0.2));
    });
  }
  if (kind.door) {
    const [side, t] = kind.door;
    const wide = kind.size[0] > 12 || side === 'front';
    r.on(side, t, m => doorAt(m, { ...r.style, frame: finish.trim, window: finish.window === 'lattice' ? 'square' : finish.window === 'pointed' ? 'pointed' : finish.window === 'round' || finish.window === 'arch' ? 'arch' : 'square' }, wide ? 1.9 : 1.1, wide ? 2.9 : 2.15, { step: false, double: wide }));
  }
  return kind.left ? { x: -w / 2, spacing: d / kind.left, half: pw / 2, count: kind.left, sill, top: sill + ph } : null;
}

/** Lights fixed to the walls and hanging from the ceiling. */
function fixtures(r: Draft): void {
  const { finish, kind, h, w, d } = r, power = 0.5 + r.night * 0.8 + (kind.dim ?? 0) * 0.5;
  const y = Math.min(2.2, h - 0.9);
  const wall = (side: Side, t: number): void => r.on(side, t, m => {
    switch (finish.lamp) {
      case 'torch':
        m.object().paint('iron').at(0, y - 0.1, 0.1, () => { m.box(0.1, 0.3, 0.06); m.at(0, 0.05, 0.12, () => void m.cyl(0.035, 0.05, 0.5, 8), [18, 0, 0]); });
        m.paint({ mat: 'flame', sway: 0.5 }).at(0, y + 0.42, 0.36, () => void m.ball(0.1, 0.2, 0.1, { seg: 9 }));
        addLamp(r.set, m.world(0, y + 0.45, 0.6), '#ff9d48', power * 1.5);
        break;
      case 'sconce':
        m.object().paint('gold').at(0, y - 0.1, 0.04, () => void m.box(0.12, 0.26, 0.04, { bevel: 0.01 })).tube([[0, y, 0.06], [0, y - 0.06, 0.2], [0, y + 0.06, 0.24]], 0.016, { sides: 6 });
        m.object().paint({ mat: 'plain', color: '#fff0c8', glow: 0.5 + r.night }).at(0, y + 0.06, 0.24, () => void m.lathe([[0.05, 0], [0.11, 0.1], [0.1, 0.24], [0.07, 0.26]], 12));
        addLamp(r.set, m.world(0, y + 0.2, 0.5), '#ffc985', power);
        break;
      case 'bulb':
        m.object().paint('iron').tube([[0, y + 0.3, 0], [0, y + 0.42, 0.3], [0, y + 0.2, 0.5]], 0.02, { sides: 6 }).at(0, y + 0.04, 0.5, () => void m.lathe([[0.26, 0], [0.08, 0.16], [0.05, 0.2]], 14));
        m.paint({ mat: 'plain', color: '#ffe0a0', glow: 1.4 }).at(0, y + 0.02, 0.5, () => void m.ball(0.07));
        addLamp(r.set, m.world(0, y - 0.1, 0.7), '#ffc070', power);
        break;
      case 'strip':
        m.object().paint({ mat: 'neon', color: '#8fe8ff', glow: 1.2 }).at(0, 0.5, 0.05, () => void m.box(0.08, h - 1.3, 0.05));
        addLamp(r.set, m.world(0, h * 0.5, 0.7), '#8fdcff', power * 0.8);
        break;
      default:
    }
  });
  if (finish.lamp === 'lantern') {
    const n = Math.max(1, Math.round(w / 6));
    for (let i = 0; i < n; i++) for (const s of [-0.52, 0.12]) {
      const x = ((i + 0.5) / n - 0.5) * w * 0.9, z = (s * d) / 2, m = r.ceiling, top = r.over(x, z), dye = r.culture === 'arabic' ? '#ffcf7a' : '#e6482e';
      m.object().paint('gold').at(x, top - 0.7, z, () => void m.cyl(0.012, 0.012, 0.7, 5));
      if (r.culture === 'arabic') { m.object().paint({ mat: 'window', color: dye, glow: 0.9 }).at(x, top - 1.2, z, () => void m.lathe([[0.02, 0], [0.16, 0.12], [0.2, 0.26], [0.1, 0.42], [0.03, 0.54]], 8)); }
      else { m.object().paint({ mat: 'plain', color: dye, glow: 0.5 + r.night * 0.6 }).at(x, top - 0.96, z, () => void m.ball(0.24, 0.27, 0.24, { seg: 14 })); m.paint('gold').at(x, top - 0.72, z, () => void m.cyl(0.1, 0.1, 0.05, 10)).at(x, top - 1.26, z, () => void m.cyl(0.1, 0.1, 0.05, 10)); }
      addLamp(r.set, m.world(x, top - 1.1, z), '#ffa45c', power * 1.1);
    }
    return;
  }
  const rows = Math.max(1, Math.round(d / 5));
  if (kind.left) for (let i = 1; i < kind.left; i++) wall('left', (i / kind.left) * 2 - 1);
  for (let i = 0; i < rows; i++) wall('right', ((i + 0.5) / rows) * 1.7 - 0.95);
}

/* ------------------------------------------------------------------ */
/* What makes some rooms special                                       */
/* ------------------------------------------------------------------ */

const FEATURES: Record<Feature, (r: Draft) => void> = {
  dais: r => {
    const { core: m, d, w } = r, dw = w * 0.52, dd = 3.8, paint: Paint = TASTES[r.culture] === 'future' ? { mat: 'panel', color: '#6a7580' } : TASTES[r.culture] === 'wild' ? { mat: 'rock' } : { mat: 'marble', color: '#cfc6b2' };
    for (let i = 0; i < 4; i++) m.object().paint(paint).at(0, 0, -d / 2 + (dd + (3 - i) * 0.36) / 2, () => void m.box(dw + (3 - i) * 0.72, 0.2 * (i + 1), dd + (3 - i) * 0.36));
    r.set.decks.push({ x: 0, z: -d / 2 + dd / 2, w: dw, d: dd, y: 0.8 });
    for (let i = 0; i < 3; i++) r.set.decks.push({ x: 0, z: -d / 2 + (dd + (3 - i) * 0.36) / 2, w: dw + (3 - i) * 0.72, d: dd + (3 - i) * 0.36, y: 0.2 * (i + 1) });
    // The carpet climbs the steps.
    m.object().paint({ mat: 'carpet', color: 'accent' });
    const path: P2[] = [[d / 2 - 0.4, 0.015], [-d / 2 + dd + 1.1, 0.015], [-d / 2 + dd + 1.1, 0.21], [-d / 2 + dd + 0.72, 0.21], [-d / 2 + dd + 0.72, 0.41], [-d / 2 + dd + 0.36, 0.41], [-d / 2 + dd + 0.36, 0.61], [-d / 2 + dd, 0.61], [-d / 2 + dd, 0.815], [-d / 2 + 1.5, 0.815]];
    for (let i = 0; i < path.length - 1; i++) m.quad([-1.1, path[i][1], path[i][0] + 0.012], [1.1, path[i][1], path[i][0] + 0.012], [1.1, path[i + 1][1], path[i + 1][0] + 0.012], [-1.1, path[i + 1][1], path[i + 1][0] + 0.012]);
  },
  colonnade: r => {
    const { core: m, d, w, h } = r, n = Math.max(2, Math.round(d / 3.4)), x = w * 0.34;
    if (TASTES[r.culture] === 'wild') return;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const z = ((i + 0.5) / n - 0.5) * d;
      if (z > d * 0.3) continue;
      const top = r.over(s * x, z);
      m.at(s * x, 0, z, () => columnAt(m, r.kind.rough ? { ...r.style, column: { mat: 'stone', color: '#8d877e' } } : r.style, h > 5 ? 0.34 : 0.24, top));
      r.set.obstacles.push({ x: s * x, z, r: 0.4, h: top });
    }
  },
  statue: r => {
    const { core: m, d, h } = r, gold: Paint = TASTES[r.culture] === 'east' ? { mat: 'gold' } : TASTES[r.culture] === 'south' ? { mat: 'gold', color: '#c99a3a' } : { mat: 'marble', color: '#e0d9ca' }, s = Math.min(1.5, (h - 2.2) / 3);
    m.at(0, 0, -d / 2 + 1.5, () => {
      m.object().paint(r.style.base).box(4.4, 1, 2.6, { bevel: 0.06 }).at(0, 1, 0, () => void m.box(3.6, 0.3, 2.1, { bevel: 0.05 }));
      m.at(0, 1.3, 0, () => {
        if (TASTES[r.culture] === 'future') { m.object().paint({ mat: 'crystal', color: '#8fe0ff', glow: 1 }).at(0, 0.6 * s, 0, () => { m.cyl(0, 0.9 * s, 1.5 * s, 6).at(0, 1.5 * s, 0, () => void m.cyl(0.9 * s, 0, 1.5 * s, 6)); }); addLamp(r.set, m.world(0, 2 * s, 1.2), '#8fe0ff', 3); return; }
        if (TASTES[r.culture] === 'east') {
          for (let i = 0; i < 14; i++) m.object().paint(gold).at(0, 0.14 * s, 0, () => void m.at(0, 0, 1 * s, () => void m.ball(0.24 * s, 0.26 * s, 0.14 * s, { seg: 8 }), [24, 0, 0]), i * 25.7);
          m.object().paint(gold).at(0, 0.5 * s, 0.14 * s, () => void m.ball(1.12 * s, 0.3 * s, 0.7 * s)).at(0, 1.24 * s, 0, () => void m.ball(0.56 * s, 0.8 * s, 0.42 * s));
          for (const k of [-1, 1]) m.tube([[k * 0.5 * s, 1.72 * s, 0], [k * 0.78 * s, 1.1 * s, 0.12 * s], [k * 0.22 * s, 0.76 * s, 0.56 * s]], 0.16 * s).at(k * 0.31 * s, 2.24 * s, 0, () => void m.ball(0.05 * s, 0.17 * s, 0.08 * s));
          m.at(0, 2.34 * s, 0.03 * s, () => void m.ball(0.31 * s, 0.38 * s, 0.33 * s)).at(0, 2.7 * s, 0, () => void m.ball(0.14 * s));
          m.object().paint({ mat: 'gold', color: '#e8b84a', glow: 0.12 }).at(0, 1.7 * s, -0.5 * s, () => void m.slab([[-0.9 * s, -1.4 * s], [0.9 * s, -1.4 * s], [1.2 * s, 0], [0.76 * s, 1.1 * s], [0, 1.9 * s], [-0.76 * s, 1.1 * s], [-1.2 * s, 0]], 0.06));
          return;
        }
        m.object().paint(gold).grid(24, 9, (u, v) => { const a = u * Math.PI * 2, k = s * (0.62 - 0.3 * v ** 0.7) * (1 + 0.08 * Math.sin(a * 9 + v * 2) * (1 - v)); return [Math.sin(a) * k, v * 1.7 * s, Math.cos(a) * k * 0.8]; }, { closed: true });
        m.at(0, 1.94 * s, 0, () => void m.ball(0.41 * s, 0.46 * s, 0.29 * s)).at(0, 2.62 * s, 0, () => void m.ball(0.19 * s, 0.25 * s, 0.22 * s)).at(0, 2.3 * s, 0, () => void m.cyl(0.12 * s, 0.1 * s, 0.2 * s, 10));
        m.tube([[0.38 * s, 2.16 * s, 0], [0.7 * s, 2.4 * s, 0.14 * s], [0.74 * s, 2.96 * s, 0.16 * s]], t => s * (0.11 - 0.03 * t)).tube([[-0.38 * s, 2.16 * s, 0], [-0.52 * s, 1.7 * s, 0.1 * s], [-0.24 * s, 1.4 * s, 0.34 * s]], t => s * (0.11 - 0.03 * t));
        m.object().paint('gold').at(0, 2.94 * s, 0, () => void m.ring(0.24 * s, 0.03 * s)).at(0.74 * s, 3 * s, 0.16 * s, () => void m.ball(0.13 * s));
      });
    });
    r.set.obstacles.push({ x: 0, z: -d / 2 + 1.5, r: 2, h: 5 });
    r.set.spots.set('statue', { at: new Vector3(0, 1.3 + 2.4 * s, -d / 2 + 1.5), size: 2.4 });
  },
  nave: r => {
    r.on('back', 0, m => { m.at(0, 1.6, 0, () => stainedGlass(m, r.finish.trim, 2.6, Math.min(4.6, r.h - 1.8 + r.rise * 0.7), r.random, 0.95 - r.night * 0.55)); });
    for (const s of [-1, 1]) r.on('back', s * 0.62, m => { m.at(0, 2, 0, () => stainedGlass(m, r.finish.trim, 1, 2.8, r.random, 0.9 - r.night * 0.55)); });
    const m = r.core;
    m.object().paint({ mat: 'marble', color: '#c9c1b0' }).at(0, 0, -r.d / 2 + 1.7, () => void m.box(6, 0.18, 3.4));
    r.set.decks.push({ x: 0, z: -r.d / 2 + 1.7, w: 6, d: 3.4, y: 0.18 });
    m.object().paint('gold').at(0, 3.6, -r.d / 2 + 1.1, () => { m.box(0.1, 1.6, 0.08).at(0, 1, 0, () => void m.box(0.9, 0.1, 0.08)); });
  },
  bars: r => {
    const { core: m, w, d, h } = r, x = w * 0.2;
    m.object().paint('iron', '#3c3d42');
    for (let i = 0; i < 12; i++) m.at(x + 0.4 + i * 0.24, 0, -d * 0.18, () => { if (x + 0.4 + i * 0.24 < w / 2) m.cyl(0.022, 0.022, h, 7); });
    for (const y of [0.5, 1.4, 2.3]) m.at((x + w / 2) / 2 + 0.2, y, -d * 0.18, () => void m.box(w / 2 - x - 0.4, 0.05, 0.05));
    for (let i = 0; i < 60; i++) m.object().paint({ mat: 'thatch', color: '#b8a066' }).at(r.random.range(-w / 2 + 0.4, -w * 0.12), 0.01, r.random.range(-d / 2 + 0.3, -d * 0.1), () => void m.box(0.4, 0.012, 0.014), r.random() * 180);
  },
  trusses: r => {
    const m = r.ceiling;
    for (let i = 0; i < 3; i++) { const x = (i - 1) * r.w * 0.28; m.object().paint('iron').at(x, r.h - 1.3, -r.d * 0.1, () => { m.cyl(0.01, 0.01, 1.4 + r.rise * 0.6, 5); m.paint('iron', '#2f4a44').lathe([[0.42, -0.1], [0.12, 0.14], [0.05, 0.22]], 18); m.paint({ mat: 'plain', color: '#ffe6b0', glow: 1.3 }).at(0, -0.08, 0, () => void m.ball(0.12)); addLamp(r.set, m.world(0, -0.5, 0), '#ffd394', 1.8); }); }
  },
  gallery: r => {
    if (TASTES[r.culture] !== 'old') return;
    // A second storey of books behind a rail, and the ladder to reach it.
    const shelf = findItem('bookshelf', [])!;
    r.on('back', 0, m => {
      m.object().paint('darkwood').at(0, 2.6, 0.5, () => void m.box(r.w, 0.14, 1));
      m.paint('gold').at(0, 3.55, 0.96, () => void m.box(r.w, 0.05, 0.05));
      for (let i = 0; i < 36; i++) m.at(((i + 0.5) / 36 - 0.5) * r.w, 2.74, 0.96, () => void m.box(0.03, 0.82, 0.03));
      for (let i = 0; i < 7; i++) m.at((i / 6 - 0.5) * (r.w - 1.7), 2.74, 0.24, () => { m.object().parts(shelf.parts); });
    });
    const m = r.core;
    m.object().paint('wood').at(r.w * 0.14, 0, -r.d / 2 + 1.5, () => { for (const s of [-1, 1]) m.at(s * 0.26, 0, 0, () => void m.box(0.06, 3.6, 0.06)); for (let i = 1; i < 10; i++) m.at(0, i * 0.36, 0, () => void m.box(0.52, 0.045, 0.06)); }, [-9, 0, 0]);
  },
  pans: r => {
    if (TASTES[r.culture] === 'future') return;
    r.on('back', -0.02, m => { m.object().paint('iron').at(0, 1.9, 0.08, () => void m.box(1.5, 0.05, 0.05)); for (let i = 0; i < 5; i++) { const k = 0.13 + (i % 3) * 0.035; m.object().paint(i % 2 ? 'bronze' : 'iron').at(-0.6 + i * 0.3, 1.86 - k - 0.2, 0.1, () => { m.at(0, 0, 0, () => void m.cyl(k, k * 0.9, 0.06, 16), [90, 0, 0]); m.at(0, k, 0.02, () => void m.box(0.03, 0.24, 0.02)); }); } });
  },
  stage: r => {
    const { core: m, w, d, h } = r, sw = w * 0.74, z = -d / 2 + 2.6;
    m.object().paint('plank', '#8a5f3e').at(0, 0, z, () => void m.box(sw, 0.9, 5.2)).paint('darkwood').at(0, 0.86, z + 2.6, () => void m.box(sw + 0.2, 0.08, 0.16));
    r.set.decks.push({ x: 0, z, w: sw, d: 5.2, y: 0.9 });
    const cloth: Paint = { mat: 'cloth', color: 'accent', sway: 0.06 };
    for (const s of [-1, 1]) m.object().paint(cloth).at(s * sw * 0.44, 0.9, z + 1.9, () => void m.grid(20, 8, (u, v) => [(u - 0.5) * (1.7 + 0.9 * (1 - Math.sin(Math.min(1, v * 1.6) * 1.57))), v * (h - 1.6), 0.15 * Math.sin(u * 30) + 0.1 * Math.cos(u * 13)], { double: true }));
    m.object().paint(cloth).at(0, h - 1.5, z + 2, () => void m.grid(60, 5, (u, v) => [(u - 0.5) * sw, -v * (0.9 + 0.32 * Math.abs(Math.sin(u * 22))) + 0.8, 0.1 * Math.sin(u * 90)], { double: true, invert: true }));
    m.object().paint({ mat: 'gold' }).at(0, 0, z + 2.5, () => { for (const s of [-1, 1]) m.at(s * (sw / 2 + 0.25), 0, 0, () => void m.box(0.5, h - 0.4, 0.4, { bevel: 0.08 })); m.at(0, h - 0.8, 0, () => void m.box(sw + 1, 0.6, 0.44, { bevel: 0.1 })); });
    r.on('back', 0, wall => { wall.object().paint({ mat: 'cloth', color: '#3a4a78' }).at(0, 0.9, 0.2, () => void wall.grid(40, 2, (u, v) => [(u - 0.5) * sw, v * (h - 1.6), 0.08 * Math.sin(u * 60)])); });
    for (let i = 0; i < 9; i++) { const x = ((i + 0.5) / 9 - 0.5) * sw * 0.92; m.object().paint({ mat: 'plain', color: '#ffe8b8', glow: 1.4 }).at(x, 0.9, z + 2.44, () => void m.dome(0.1, 0.12, 10)); if (i % 3 === 1) addLamp(r.set, m.world(x, 1.3, z + 2.1), '#ffdca0', 2.4); }
  },
  pool: r => {
    const { core: m, w, d } = r, pw = w * 0.56, pd = d * 0.42, z = -d * 0.24, rim: Paint = r.culture === 'japanese' ? { mat: 'plank', color: '#a47a50' } : { mat: 'marble', color: '#d9d2c2' };
    for (const [x, zz, bw, bd] of [[0, z - pd / 2, pw + 0.6, 0.34], [0, z + pd / 2, pw + 0.6, 0.34], [-pw / 2, z, 0.34, pd], [pw / 2, z, 0.34, pd]]) m.object().paint(rim).at(x, 0, zz, () => void m.box(bw, 0.34, bd, { bevel: 0.04 }));
    m.object().paint({ mat: 'water', color: r.culture === 'japanese' ? '#7fb8a8' : '#4fa3b4', glow: 0.12 }).at(0, 0.24, z, () => void m.grid(12, 8, (u, v) => [(u - 0.5) * pw, 0, (0.5 - v) * pd]));
    for (let i = 0; i < 26; i++) m.object().paint({ mat: 'plain', color: '#f4f8f6', glow: 0.12, sway: 0.7 }).at(r.random.range(-0.45, 0.45) * pw, 0.3 + r.random() * 0.4, z + r.random.range(-0.4, 0.4) * pd, () => void m.ball(r.random.range(0.14, 0.34), r.random.range(0.08, 0.2), r.random.range(0.14, 0.3), { lump: 0.5, seg: 8, seed: i }));
    r.set.spots.set('pool', { at: new Vector3(0, 0.3, z), size: 3 });
  },
  carriage: r => {
    // A railway carriage: seats in pairs that look at each other, racks above them.
    const { core: m, w, d, h } = r, future = TASTES[r.culture] === 'future', cloth: Paint = future ? { mat: 'plain', color: '#dfe6ea' } : { mat: 'cloth', color: 'accent' }, wood: Paint = future ? { mat: 'steel' } : { mat: 'wood', color: '#6b4430' };
    const bench = (x: number, dir: number): void => {
      const z = -d / 2 + 0.72;
      m.at(x, 0, z, () => {
        m.object().paint(wood).at(0, 0, 0, () => void m.box(1.3, 0.34, 0.5)).paint(cloth).at(0, 0.34, 0.02, () => void m.box(1.3, 0.14, 0.52, { bevel: 0.05 })).at(0, 0.44, -0.24, () => void m.box(1.3, 0.72, 0.14, { bevel: 0.05 })).paint(wood).at(0, 1.14, -0.26, () => void m.box(1.34, 0.08, 0.12, { bevel: 0.02 }));
        r.set.seats.push({ at: m.world(0.24, 0.48, 0.02), yaw: dir, lying: false }, { at: m.world(-0.24, 0.48, 0.02), yaw: dir, lying: false });
      }, dir);
      r.set.obstacles.push({ x, z, r: 0.5, h: 1.2 });
    };
    bench(-1.05, 90);
    bench(1.05, -90);
    for (const k of [-1, 1]) { bench(k * 4.9 - 1.05, 90); bench(k * 4.9 + 1.05, -90); m.object().paint(wood).at(k * 2.42, 0, -d / 2 + 0.7, () => void m.box(0.08, 2.1, 1.3)); }
    for (const x of [-4.9, 0, 4.9]) { m.object().paint(wood).at(x, 0.62, -d / 2 + 0.36, () => void m.box(0.62, 0.05, 0.66, { bevel: 0.01 })).at(x, 0, -d / 2 + 0.2, () => void m.box(0.08, 0.62, 0.08)); m.paint({ mat: 'plain', color: '#fff0c8', glow: 0.7 + r.night }).at(x, 0.67, -d / 2 + 0.24, () => void m.lathe([[0.05, 0], [0.02, 0.1], [0.12, 0.2], [0.07, 0.34]], 12)); addLamp(r.set, m.world(x, 1.05, -d / 2 + 0.5), '#ffd08a', 0.7 + r.night); }
    r.on('back', 0, wall => { wall.object().paint(future ? { mat: 'steel' } : { mat: 'bronze' }).at(0, 2.3, 0.3, () => void wall.box(w * 0.94, 0.03, 0.4)); for (let i = 0; i < 8; i++) wall.object().paint({ mat: 'leather', color: r.random.pick(['#6e452b', '#8a5a34', '#3f4a3c', '#5a2f2a']) }).at(((i + 0.5) / 8 - 0.5) * w * 0.86 + r.random.range(-0.3, 0.3), 2.33, 0.28, () => void wall.box(r.random.range(0.5, 0.8), 0.3, 0.28, { bevel: 0.04 })); });
    for (let i = 0; i < 5; i++) { const x = ((i + 0.5) / 5 - 0.5) * w; r.ceiling.object().paint('gold').at(x, h - 0.14, 0, () => void r.ceiling.cyl(0.16, 0.2, 0.12, 14)); r.ceiling.paint({ mat: 'plain', color: '#fff2d0', glow: 0.8 + r.night * 0.6 }).at(x, h - 0.2, 0, () => void r.ceiling.ball(0.13)); if (i % 2 === 0) addLamp(r.set, r.ceiling.world(x, h - 0.5, 0), '#ffdca6', 0.9 + r.night * 0.7); }
  },
  stern: r => {
    const { core: m, w, h } = r;
    if (TASTES[r.culture] === 'future') return;
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) m.object().paint('wood', '#5a3f2c').tube([[(s * w) / 2, 0, ((i + 0.5) / 4 - 0.5) * r.d], [s * (w / 2 - 0.12), h * 0.6, ((i + 0.5) / 4 - 0.5) * r.d], [s * (w / 2 - 0.7), h, ((i + 0.5) / 4 - 0.5) * r.d]], 0.12, { sides: 6 });
    m.object().paint('iron').at(0.8, h - 0.7, -0.6, () => void m.cyl(0.01, 0.01, 0.7, 5));
    m.object().paint({ mat: 'window', color: '#ffc46a', glow: 1, sway: 0.4 }).at(0.8, h - 0.98, -0.6, () => void m.cyl(0.1, 0.1, 0.24, 8)).paint({ mat: 'iron', sway: 0.4 }).at(0.8, h - 0.74, -0.6, () => void m.cyl(0.13, 0.04, 0.1, 8)).at(0.8, h - 1.02, -0.6, () => void m.cyl(0.12, 0.12, 0.05, 8));
    addLamp(r.set, m.world(0.8, h - 1, -0.5), '#ffb964', 1.6);
  },
  bridge: r => {
    const { core: m, w, d } = r;
    m.object().paint({ mat: 'panel', color: '#59646f' }).at(0, 0, -d * 0.1, () => void m.cyl(2.3, 2.2, 0.22, 40));
    r.set.decks.push({ x: 0, z: -d * 0.1, w: 4.4, d: 4.4, y: 0.22, round: true });
    m.object().paint({ mat: 'neon', color: '#6fe0ff', glow: 1.1 }).at(0, 0.18, -d * 0.1, () => void m.ring(2.26, 0.03, { seg: 48 }));
    for (const s of [-1, 1]) m.object().paint({ mat: 'panel', color: '#4c5762' }).at(s * w * 0.46, 0, -d * 0.4, () => void m.cyl(0.5, 0.34, r.h, 6));
    addLamp(r.set, new Vector3(0, 1.4, -d * 0.3), '#7fd8ff', 1.6);
  },
};

/* ------------------------------------------------------------------ */
/* Furniture                                                           */
/* ------------------------------------------------------------------ */

const WALLED: Record<string, Side> = { '0,-1': 'back', '0,1': 'front', '-1,0': 'left', '1,0': 'right' };

function furnish(r: Draft, dress: string): Set<string> {
  const done = new Set<string>();
  for (const word of dress.split(/\s+/)) {
    const hit = /^([a-z-]+)@(-?[\d.]+),(-?[\d.]+)(?:\^(-?[\d.]+))?(?:\/(-?[\d.]+))?(?:\*([\d.]+))?$/.exec(word);
    if (!hit) continue;
    const item = findItem(hit[1], []);
    if (!item) continue;
    const x = Number(hit[2]), z = Number(hit[3]);
    place(r, item, x, z, { y: hit[4] ? Number(hit[4]) : undefined, yaw: hit[5] ? Number(hit[5]) : undefined, scale: hit[6] ? Number(hit[6]) : 1 });
    done.add(item.id);
  }
  return done;
}

function place(r: Draft, item: Item, x: number, z: number, options: { y?: number; yaw?: number; scale?: number } = {}): void {
  const { set, w, d } = r, scale = options.scale ?? 1;
  const side = WALLED[`${Math.abs(x) >= 1 && Math.abs(z) < 1 ? Math.sign(x) : 0},${Math.abs(z) >= 1 ? Math.sign(z) : 0}`];
  if (item.hang) {
    const px = (x * w) / 2, pz = (z * d) / 2;
    put(r.ceiling, set, item, px, r.over(px, pz) - (r.ceilingKind === 'beams' ? 0.24 : 0.04), pz, options.yaw ?? 0, scale);
    return;
  }
  if (side) {
    const m = r.walls[side], back = -item.min[2] * scale + 0.03, half = ((item.max[0] - item.min[0]) / 2) * scale, L = r.length(side);
    const t = Math.max(-L / 2 + half + 0.05, Math.min(L / 2 - half - 0.05, ((side === 'back' || side === 'front' ? x : z) * L) / 2));
    const [px, pz, yaw] = side === 'back' ? [t, -d / 2 + back, 0] : side === 'front' ? [t, d / 2 - back, 180] : side === 'left' ? [-w / 2 + back, t, 90] : [w / 2 - back, t, -90];
    put(m, set, item, px, options.y ?? 0, pz, yaw + (options.yaw ?? 0), scale);
    return;
  }
  const px = (x * w) / 2, pz = (z * d) / 2;
  const deck = set.decks.reduce((y, k) => (Math.abs(px - k.x) < k.w / 2 && Math.abs(pz - k.z) < k.d / 2 ? Math.max(y, k.y) : y), 0);
  put(r.core, set, item, px, (options.y ?? 0) + deck, pz, options.yaw ?? 0, scale);
}

/** Free places for what the story adds to the room, best seen first. */
const SLOTS: P2[] = [[0.44, -0.5], [-0.44, -0.5], [0.62, -0.2], [-0.62, -0.2], [0.18, -0.72], [-0.2, -0.74], [0.8, -0.62], [-0.8, -0.62], [0.82, 0.12], [-0.82, 0.12], [0.5, -0.86], [-0.5, -0.86], [0.84, 0.46], [-0.84, 0.46]];

export function buildRoom(design: LocationDesign, context: { style: Architecture; set: Setting; random: Rng; make: () => Mesher; night: number; daylight: Color; shared: WorldUniforms }): Room {
  const kind = ROOM_KINDS[design.room], { set, random } = context;
  const r = new Draft(kind, design.culture, context.style, set, random, context.make, { night: context.night, daylight: context.daylight, colors: design.colors, ruined: design.ruined });
  const open = pickBy(kind.view, design.culture);
  const view = open && (TASTES[design.culture] === 'modern' || TASTES[design.culture] === 'future' || kind.features?.some(f => f === 'carriage' || f === 'stern' || f === 'bridge')) ? { x0: (open[0] * r.w) / 2, x1: (open[1] * r.w) / 2, y0: open[2], y1: open[3] } : null;
  floor(r, design);
  wallFaces(r, view);
  const gobo = openings(r, view);
  for (const feature of kind.features ?? []) FEATURES[feature](r);
  const done = furnish(r, TASTES[design.culture] === 'wild' && !kind.dress.wild ? WILD_DRESS : pickBy(kind.dress, design.culture) ?? kind.dress.old);
  // Objects of this place that the usual furniture lacks.
  const slots = [...SLOTS];
  for (const name of design.props) {
    const whole = findItem(name, set.builds), item = whole && housed(whole, r);
    if (!item || done.has(item.id)) continue;
    done.add(item.id);
    if (item.wall) { place(r, item, random.pick([-0.3, 0.02, 0.4]), -1); continue; }
    if (item.hang) { place(r, item, 0, -0.2); continue; }
    if (item.flat) { place(r, item, 0, 0.04); continue; }
    const size = (Math.max(item.max[0] - item.min[0], item.max[2] - item.min[2]) / 2) * (item.scale ?? 1);
    const i = slots.findIndex(([x, z]) => isFree(set, (x * r.w) / 2, (z * r.d) / 2, size));
    const [x, z] = slots.splice(i < 0 ? 0 : i, 1)[0] ?? [0.5, -0.5];
    place(r, item, x, z, { yaw: Math.round(-x * 34), y: item.small ? 0.74 : 0 });
    if (item.small) r.core.object().paint(r.finish.trim).at((x * r.w) / 2, 0, (z * r.d) / 2, () => { r.core.cyl(0.05, 0.04, 0.7, 10).at(0, 0.7, 0, () => void r.core.cyl(0.26, 0.26, 0.04, 20)).cyl(0.2, 0.06, 0.05, 16); });
  }
  if (!(design.room === 'attic' || design.room === 'train-car')) fixtures(r);
  ceilingOf(r);
  if (random.chance(0.5) && design.ruined) for (let i = 0; i < 14; i++) r.core.object().paint({ mat: 'stone', color: '#7f7b72' }).at(random.range(-0.46, 0.46) * r.w, -0.06, random.range(-0.46, 0.1) * r.d, () => void r.core.box(random.range(0.2, 0.6), random.range(0.15, 0.4), random.range(0.2, 0.5), { bevel: 0.04 }), [random.range(-20, 20), random() * 360, 0]);
  const at = kind.door ?? ['right', 0.2];
  const door: P3 = at[0] === 'back' ? [(at[1] * r.w) / 2, 0, -r.d / 2 + 0.9] : at[0] === 'front' ? [(at[1] * r.w) / 2, 0, r.d / 2 - 1.4] : [r.w / 2 - 0.9, 0, (at[1] * r.d) / 2];
  return { w: r.w, d: r.d, h: r.h, core: r.core, walls: r.walls, ceiling: r.ceiling, gobo, view, door, over: (x, z) => r.over(x, z), shafts: gobo ? lightShafts(context.shared, gobo, kind.dim ?? 0) : [], dim: kind.dim ?? 0, moving: Boolean(kind.features?.includes('carriage')) };
}

/** Sunlight made visible by the dust, one beam per window. */
function lightShafts(shared: WorldUniforms, gobo: NonNullable<Room['gobo']>, dim: number): Object3D[] {
  const dir = (shared.uKeyDir.value as Vector3).clone().negate();
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  const reach = (y: number): number => Math.min(9, y / Math.max(0.12, -dir.y));
  for (let i = 0; i < gobo.count; i++) {
    const z = (i + 0.5 - gobo.count / 2) * gobo.spacing;
    for (let s = 0; s < 7; s++) {
      const zz = z + ((s + 0.5) / 7 - 0.5) * gobo.half * 1.9, base = pos.length / 3;
      for (const [y, v] of [[gobo.sill, 0], [gobo.top, 1]]) {
        const l = reach(y);
        pos.push(gobo.x + 0.06, y, zz, gobo.x + dir.x * l, Math.max(0.01, y + dir.y * l), zz + dir.z * l);
        uv.push(0, v, 1, v);
      }
      index.push(base, base + 1, base + 3, base, base + 3, base + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(index);
  const material: ShaderMaterial = glowMaterial(shared, /* glsl */ `void main(){ float e = smoothstep(0., .22, vUv.y)*smoothstep(1., .78, vUv.y); float d = .55+.45*vnoise3(vWorld*1.3+vec3(uTime*.05, uTime*-.03, 0.)); float a = e*pow(clamp(1.-vUv.x, 0., 1.), 1.4)*smoothstep(0., .04, vUv.x)*d*uAmount; oColor = vec4(uColA, max(0., a)); }`);
  material.side = DoubleSide;
  material.blending = AdditiveBlending;
  material.uniforms.uAmount.value = 0.045 * (1 - dim * 0.4);
  material.uniforms.uColA = shared.uKeyCol;
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 5;
  return [mesh];
}
