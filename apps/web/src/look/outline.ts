/**
 * Outlines for balloons, captions and panels.
 *
 * A shape is walked as a list of points, bent by whatever the hand of each
 * style does to a line, and opened somewhere to let the tail out.
 */
import { hash, rng } from '@nv/core';

export type ShapeId = 'rect' | 'round' | 'oval' | 'cloud' | 'burst' | 'torn' | 'brush' | 'pixel' | 'notched' | 'chamfer';

export interface Tail {
  /** Where it points, measured from the corner of the box. */
  x: number;
  y: number;
  width: number;
}

export interface OutlineOptions {
  radius?: number;
  /** How much the hand trembles, in pixels. */
  wobble?: number;
  /** Grows the shape beyond the box on every side; negative draws inside it. */
  grow?: number;
  tail?: Tail | null;
  seed?: string | number;
}

type Point = [x: number, y: number];

/** Smooth noise around a loop, so that both ends meet. */
function waver(seed: number, waves: number): (t: number) => number {
  const random = rng(`${seed}`);
  const parts = Array.from({ length: 4 }, (_, i) => ({ f: Math.max(1, Math.round(waves * (0.5 + i * 0.6))), p: random.range(0, Math.PI * 2), a: 1 / (1 + i * 0.7) }));
  const total = parts.reduce((sum, part) => sum + part.a, 0);
  return t => parts.reduce((sum, { f, p, a }) => sum + Math.sin(t * Math.PI * 2 * f + p) * a, 0) / total;
}

/** Walks a rectangle clockwise from the top left, with whatever happens at its corners. */
function walk(w: number, h: number, corner: (x: number, y: number, turn: number) => Point[], step: number): Point[] {
  const points: Point[] = [];
  const line = (a: Point, b: Point): void => {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let i = 1; i < n; i++) points.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  };
  const corners = [corner(0, 0, 0), corner(w, 0, 1), corner(w, h, 2), corner(0, h, 3)];
  corners.forEach((bend, i) => {
    points.push(...bend);
    line(bend[bend.length - 1], corners[(i + 1) % 4][0]);
  });
  return points;
}

/** Turns a corner drawn at the top left to the other three. */
const turned = (x: number, y: number, turn: number, points: Point[]): Point[] =>
  points.map(([px, py]) => (turn === 0 ? [x + px, y + py] : turn === 1 ? [x - py, y + px] : turn === 2 ? [x - px, y - py] : [x + py, y - px]) as Point);

function loop(shape: ShapeId, w: number, h: number, radius: number, seed: number): Point[] {
  const r = Math.min(radius, w / 2, h / 2);
  const arc = (from: number, to: number, cx: number, cy: number, size: number, n: number): Point[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = from + ((to - from) * i) / n;
      return [cx + Math.cos(a) * size, cy + Math.sin(a) * size];
    });
  switch (shape) {
    case 'oval': case 'burst': case 'cloud': {
      const power = shape === 'oval' ? 2.7 : 3.4;
      const rx = (w / 2) * (shape === 'oval' ? 1.06 : 1.03), ry = (h / 2) * (shape === 'oval' ? 1.2 : 1.1);
      const n = Math.max(48, Math.round((w + h) / 5));
      const base = Array.from({ length: n }, (_, i): Point => {
        const a = (i / n) * Math.PI * 2 - Math.PI * 0.75, c = Math.cos(a), s = Math.sin(a);
        return [w / 2 + Math.sign(c) * Math.abs(c) ** (2 / power) * rx, h / 2 + Math.sign(s) * Math.abs(s) ** (2 / power) * ry];
      });
      if (shape === 'oval') return base;
      const random = rng(`${seed}`);
      const lengths = base.map((p, i) => Math.hypot(p[0] - base[(i + 1) % n][0], p[1] - base[(i + 1) % n][1])), total = lengths.reduce((a, b) => a + b, 0);
      const bumps = Math.max(8, Math.round(total / (shape === 'cloud' ? 46 : 30))), sizes = Array.from({ length: bumps }, () => random.range(0.7, 1.35));
      let walked = 0;
      return base.map((p, i) => {
        const at = (walked / total) * bumps, k = Math.floor(at) % bumps, f = at - Math.floor(at);
        walked += lengths[i];
        const out = shape === 'cloud' ? Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2)) * 11 : Math.max(0, 1 - Math.abs(2 * f - 1) * 1.25) * 17 * sizes[k];
        const dx = p[0] - w / 2, dy = p[1] - h / 2, l = Math.hypot(dx / w, dy / h) || 1;
        return [p[0] + (dx / w / l) * out, p[1] + (dy / h / l) * out];
      });
    }
    case 'round': return walk(w, h, (x, y, turn) => turned(x, y, turn, arc(Math.PI, Math.PI * 1.5, r, r, r, Math.max(3, Math.round(r / 3)))), 6);
    case 'notched': return walk(w, h, (x, y, turn) => turned(x, y, turn, arc(Math.PI / 2, 0, 0, 0, r, 7)), 7);
    case 'chamfer': return walk(w, h, (x, y, turn) => turned(x, y, turn, [[0, r], [r, 0]]), 7);
    case 'pixel': {
      const p = Math.max(2, r / 2);
      return walk(w, h, (x, y, turn) => turned(x, y, turn, [[0, 2 * p], [p, 2 * p], [p, p], [2 * p, p], [2 * p, 0]]), 400);
    }
    default: return walk(w, h, (x, y) => [[x, y]], shape === 'torn' ? 4 : 5);
  }
}

export function outline(shape: ShapeId, width: number, height: number, options: OutlineOptions = {}): string {
  const { radius = 14, wobble = 0, grow = 0, tail = null } = options;
  const seed = hash(`${options.seed ?? ''}${shape}`);
  const w = width + grow * 2, h = height + grow * 2;
  if (w < 4 || h < 4) return '';
  let points = loop(shape, w, h, radius, seed);
  const n = points.length;

  if (wobble > 0) {
    const long = waver(seed, (w + h) / 130), fine = waver(seed + 1, (w + h) / 16), ends = rng(`${seed}ends`);
    points = points.map(([x, y], i) => {
      const t = i / n, side = x < 1 || x > w - 1;
      if (shape === 'brush') {
        // Bristles leave the paper at both ends of the stroke.
        if (side) return [x + (x < 1 ? -1 : 1) * (ends.range(-0.4, 1) ** 2 * wobble * 4.5), y];
        return [x, y + long(t) * wobble + fine(t) * wobble * 0.25];
      }
      const amount = shape === 'torn' ? (long(t) * 0.8 + fine(t) * 0.55 + ends.range(-0.4, 0.4)) * wobble : (long(t) * 0.8 + fine(t) * 0.2) * wobble;
      const dx = x - w / 2, dy = y - h / 2, l = Math.hypot(dx / w, dy / h) || 1;
      return [x + (dx / w / l) * amount * 0.9, y + (dy / h / l) * amount * 0.9];
    });
  }

  if (tail && shape !== 'pixel') points = pierce(points, w, h, { ...tail, x: tail.x + grow, y: tail.y + grow }, seed);
  return `M${points.map(([x, y]) => `${(x - grow).toFixed(1)} ${(y - grow).toFixed(1)}`).join('L')}Z`;
}

/** Opens the loop where it faces the speaker and stretches it towards them. */
function pierce(points: Point[], w: number, h: number, tail: Tail, seed: number): Point[] {
  const { x: tx, y: ty } = tail, cx = w / 2, cy = h / 2;
  if (tx > 0 && tx < w && ty > 0 && ty < h) return points;
  // The tail leaves from the side of the box nearest to the tip, never from a corner.
  const upright = ty < 0 || ty > h;
  const exit: Point = upright ? [Math.min(w - tail.width * 1.6, Math.max(tail.width * 1.6, cx + (tx - cx) * 0.55)), ty < 0 ? 0 : h] : [tx < 0 ? 0 : w, Math.min(h - tail.width, Math.max(tail.width, cy + (ty - cy) * 0.5))];
  let best = 0, near = Infinity;
  points.forEach(([x, y], i) => {
    const d = Math.hypot(x - exit[0], y - exit[1]);
    if (d < near) { near = d; best = i; }
  });
  const turned = [...points.slice(best), ...points.slice(0, best)], half = tail.width / 2;
  let a = 0, b = turned.length - 1;
  while (a < turned.length / 3 && Math.hypot(turned[a][0] - turned[0][0], turned[a][1] - turned[0][1]) < half) a++;
  while (b > (turned.length * 2) / 3 && Math.hypot(turned[b][0] - turned[0][0], turned[b][1] - turned[0][1]) < half) b--;
  const from = turned[b], to = turned[a], bend = (seed % 2 ? 1 : -1) * Math.min(14, Math.hypot(tx - exit[0], ty - exit[1]) * 0.16);
  const nx = -(ty - exit[1]), ny = tx - exit[0], l = Math.hypot(nx, ny) || 1;
  const curve = (p: Point, q: Point): Point[] => [0.25, 0.5, 0.75].map((t): Point => {
    const k = Math.sin(t * Math.PI) * bend;
    return [p[0] + (q[0] - p[0]) * t + (nx / l) * k, p[1] + (q[1] - p[1]) * t + (ny / l) * k];
  });
  return [...turned.slice(a, b + 1), ...curve(from, [tx, ty]), [tx, ty], ...curve(to, [tx, ty]).reverse()];
}
