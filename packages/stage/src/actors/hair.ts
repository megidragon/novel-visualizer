/** Twenty hairstyles and six beards, grown from the skull. */
import type { CharacterDesign } from '@nv/core';
import { rng, type Rng } from '@nv/core';
import { clamp, mix, noise2, smoothstep } from '../gfx/noise.ts';
import type { P3 } from '../gfx/mesher.ts';
import type { Skull } from './head.ts';
import { B } from './rig.ts';
import { DEG, Tailor, blend, lightness, shade } from './tailor.ts';

/** What a hat leaves in sight. */
export type Cover = 'none' | 'band' | 'hat' | 'hood' | 'helmet';

/** Below this height long hair leaves the skull and falls straight. */
const FALL = -0.02;
const HAIRLINE: [number, number][] = [[0, 0.265], [30, 0.245], [52, 0.17], [68, 0.05], [80, -0.09], [92, -0.03], [103, -0.2], [125, -0.34], [180, -0.4]];
const along = (table: [number, number][], x: number): number => {
  for (let i = 1; i < table.length; i++) if (x <= table[i][0]) return mix(table[i - 1][1], table[i][1], smoothstep(0, 1, (x - table[i - 1][0]) / (table[i][0] - table[i - 1][0])));
  return table[table.length - 1][1];
};

class Barber {
  readonly t: Tailor;
  readonly k: Skull;
  readonly r: Rng;
  readonly hh: number;
  readonly color: string;
  readonly tie: string;
  readonly cover: Cover;
  private readonly ids: number[];

  constructor(t: Tailor, k: Skull, d: CharacterDesign, cover: Cover, ids: number[]) {
    this.t = t;
    this.k = k;
    this.r = rng(`hair ${d.id}`);
    this.hh = k.body.hh;
    this.color = lightness(d.hairColor) < 0.08 ? shade(d.hairColor, 0.09) : d.hairColor;
    this.tie = d.colors[2] ?? '#9a2f2f';
    this.cover = cover;
    this.ids = ids;
  }

  /** Ids 0 and 1 are the mass of the hair, which has no lines inside; the rest hang free. */
  ink(id = 0, light = 0): this {
    this.t.m.setId(this.ids[id <= 1 ? 0 : id % this.ids.length]).paint('hair', shade(this.color, light));
    return this;
  }

  /** Weights of something that hangs behind the head. */
  back = (p: P3): void => {
    const y = (p[1] - this.k.body.headY) / this.hh, a = smoothstep(0.05, -0.5, y), b = smoothstep(-0.6, -1.25, y);
    this.t.m.bindMany([[B.HEAD, 1 - a], [B.HAIR1, a * (1 - b)], [B.HAIR2, a * b]]);
  };

  side = (s: number) => (p: P3): void => {
    const y = (p[1] - this.k.body.headY) / this.hh, a = smoothstep(0.02, -0.4, y), b = smoothstep(-0.4, -0.9, y), i = s > 0 ? B.SIDE_L1 : B.SIDE_R1;
    this.t.m.bindMany([[B.HEAD, 1 - a], [i, a * (1 - b)], [i + 1, a * b]]);
  };

  /** The mass of hair on the skull. */
  cap(volume: number, o: { crown?: number; line?: number; top?: number; light?: number; ears?: boolean } = {}): this {
    const { crown = volume * 1.35, line = 0, top = 1, ears = false } = o, flat = this.cover === 'none' || this.cover === 'band' ? 1 : 0.45;
    this.ink(0, o.light ?? -0.1);
    const edge = (phi: number): number => { const a = Math.abs(phi), y = along(HAIRLINE, a) + (a < 60 ? line : 0); return ears && a > 66 && a < 112 ? Math.min(y, mix(-0.09, -0.24, smoothstep(66, 84, a))) : y; };
    const spot = (u: number, v: number): [number, number] => { const phi = u * 360 - 180, v0 = Math.acos(clamp(-edge(phi) * 2, -1, 1)) / Math.PI; return [phi, mix(v0, top, v)]; };
    this.t.m.bind(B.HEAD).grid(40, 12, (u, v) => {
      const [phi, w] = spot(u, v), full = smoothstep(0, 0.16, v) * (top < 1 ? smoothstep(1, 0.86, v) : 1);
      return this.k.at(phi, w, this.hh * (-0.006 + full * (mix(volume, crown, smoothstep(0.55, 1, w)) * flat + 0.012 + 0.006 * noise2(phi * 0.09, 3))));
    }, { closed: true });
    return this;
  }

  /** A lock lying on the head from one place to another. Heights in head units. */
  lock(from: [number, number], to: [number, number], width: number, o: { lift?: number; end?: number; bow?: number; blunt?: number; thick?: number } = {}): this {
    const { lift = 0.05, end = 0.03, bow = 0, blunt = 0, thick = 0.38 } = o, n = 8, h = this.hh, path: P3[] = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, phi = mix(from[0], to[0], u) + bow * Math.sin(u * Math.PI);
      path.push(this.k.high(phi, mix(from[1], to[1], u ** 1.15), h * (0.02 + lift * Math.sin(Math.min(1, u * 1.1) * Math.PI) ** 0.8 * 0.9 + end * u)));
    }
    this.t.m.bind(B.HEAD);
    this.t.blade(path, (_u, p) => this.k.out(p), u => h * width * (u < 0.42 ? mix(0.1, 1, smoothstep(0, 0.42, u)) : mix(1, blunt, ((u - 0.42) / 0.58) ** (blunt ? 4 : 1.6))) + 0.0006, u => h * width * thick * (1 - u * 0.5) * smoothstep(-0.12, 0.3, u));
    return this;
  }

  /** A strand combed straight back over the crown. `x` goes from ear to ear (-1..1), angles from 0 (forehead) to 180 (nape). */
  comb(x: number, from: number, to: number, width: number, lift: number): this {
    const h = this.hh, q = Math.sqrt(1 - x * x), path: P3[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = mix(from, to, i / 12) * DEG, d = [x, Math.sin(a) * q, Math.cos(a) * q];
      path.push(this.k.at(Math.atan2(d[0], d[2]) / DEG, Math.acos(clamp(-d[1], -1, 1)) / Math.PI, h * (0.02 + lift * Math.sin((i / 12) ** 0.7 * Math.PI))));
    }
    this.t.m.bind(B.HEAD);
    this.t.blade(path, (_u, p) => this.k.out(p), u => h * width * Math.sin((0.08 + u * 0.84) * Math.PI) ** 0.6, () => h * width * 0.34);
    return this;
  }

  /** Under a hat only its tips come out, flat against the brow. */
  fringe(kind: 'swept' | 'split' | 'blunt' | 'messy' | 'parted'): this {
    const { r } = this, under = this.cover === 'hat', low = under || this.cover === 'hood' ? -0.02 : 0, root = under ? 0.2 : this.cover === 'hood' ? 0.33 : 0.42, puff = under ? 0.3 : 1;
    const s = r.chance(0.5) ? 1 : -1;
    if (kind === 'blunt') {
      this.ink(1, 0.02);
      this.t.m.bind(B.HEAD).grid(28, 7, (u, v) => {
        const phi = mix(-60, 60, u), tooth = 0.012 * Math.abs(Math.sin(u * 28)), y = mix(0.115 + low + 0.02 * (Math.abs(phi) / 60) ** 3 * -3 + tooth, root + 0.02, v);
        return this.k.high(phi, y, this.hh * (0.034 + 0.05 * puff * Math.sin((0.12 + v * 0.8) * Math.PI) + 0.006 * Math.cos(u * 56)));
      }, { double: true });
      return this;
    }
    if (kind === 'swept') {
      [[-62, -0.05, 0.1], [-44, 0.05, 0.11], [-25, 0.09, 0.115], [-6, 0.11, 0.11], [14, 0.13, 0.1], [40, 0.09, 0.1], [62, -0.04, 0.09]].forEach(([phi, y, w], i) => this.ink(1, i % 2 ? 0.06 : 0).lock([s * 26 + phi * s * 0.16, root + 0.045 - Math.abs(phi - 26) * 0.0006 + r.range(-0.01, 0.01)], [phi * s, y + low + r.range(-0.03, 0.02)], w * 1.12, { lift: 0.055 * puff, end: 0.035, bow: phi * s < 0 ? 6 : -6 }));
    } else if (kind === 'split') {
      for (const e of [-1, 1]) [[70, -0.2, 0.095], [56, -0.06, 0.1], [38, 0.07, 0.095], [20, 0.15, 0.075]].forEach(([phi, y, w], i) => this.ink(1, i % 2 ? 0.05 : 0).lock([e * (2 + i * 1.5), root], [e * phi, y + low + r.range(-0.02, 0.02)], w, { lift: 0.07 * puff, end: 0.03, bow: e * 13 }));
    } else if (kind === 'parted') {
      for (const e of [-1, 1]) [[74, -0.16, 0.1], [62, 0.0, 0.1], [50, 0.12, 0.09]].forEach(([phi, y, w], i) => this.ink(1, i % 2 ? 0.05 : 0).lock([s * 14 + e * 3, root + 0.02], [e * phi, y + low], w, { lift: 0.05 * puff, end: 0.012, bow: e * 11 }));
    } else {
      for (let i = 0; i < 9; i++) this.ink(1, i % 2 ? 0.07 : 0).lock([mix(-34, 34, i / 8) + r.range(-6, 6), root + r.range(-0.03, 0.03)], [mix(-68, 68, i / 8) + r.range(-9, 9), 0.06 + low - 0.1 * Math.abs(i / 4 - 1) ** 2 + r.range(-0.05, 0.05)], r.range(0.075, 0.115), { lift: 0.08 * puff, end: 0.05, bow: r.range(-10, 10) });
    }
    return this;
  }

  /** Lock in front of the ear. `length` in heads below the chin line. */
  sideLock(s: number, length: number, width = 0.075, o: { blunt?: number; wave?: number; light?: number; phi?: number } = {}): this {
    const { hh: h, k } = this, b = k.body, a = k.high(s * (o.phi ?? 60), 0.3, h * 0.03), c = k.high(s * 74, 0.02, h * 0.05), x = Math.abs(c[0]), end = -0.38 - length;
    const pts: P3[] = [a, k.high(s * 70, 0.17, h * 0.055), c];
    for (let y = -0.2; y > end - 0.001; y -= 0.16) {
      const t = smoothstep(-0.35, -1.1, y), front = b.girth(Math.min(b.headY + y * h, b.shoulderY - h * 0.05))[1] + h * 0.09;
      pts.push([s * mix(x, x * 0.92, t) + (o.wave ?? 0) * h * Math.sin(y * 9 + s), b.headY + y * h, mix(h * 0.13, front, t) + (o.wave ?? 0) * h * 0.6 * Math.cos(y * 9)]);
    }
    const path = Tailor.even(pts, 16);
    this.ink(2, o.light ?? 0.04).t.blade(path, (_u, p) => (p[1] > b.headY - h * 0.4 ? [s, 0, 0.75] : [s * 0.4, 0, 1]), u => h * width * (u < 0.3 ? mix(0.6, 1, u / 0.3) : mix(1, o.blunt ?? 0, ((u - 0.3) / 0.7) ** (o.blunt ? 6 : 2.2))) + 0.0006, () => h * width * 0.36, (_u, p) => this.side(s)(p));
    return this;
  }

  /** Long hair falling down the back. `length` in heads below the chin. */
  curtain(length: number, o: { from?: number; taper?: number; wave?: number; volume?: number; hem?: number } = {}): this {
    const { from = 82, taper = 0.98, wave = 0, volume = 0.085, hem = 0.05 } = o, { hh: h, k } = this, b = k.body, top = this.cover === 'helmet' ? -0.1 : this.cover === 'hat' ? 0.12 : 0.43, end = -0.5 - length;
    const place = (u: number, v: number): P3 => {
      const phi = mix(from, 360 - from, u), y = mix(end - hem * (0.5 + 0.5 * Math.sin(phi * 0.31) + 0.5 * noise2(phi * 0.21, 7)), top, v), strand = 0.012 * Math.cos(phi * DEG * 22) * smoothstep(0.2, -0.3, y), rise = volume * smoothstep(0.45, 0.2, y) + 0.05 * smoothstep(0.2, 0.45, y);
      if (y > FALL) return k.high(phi, y, h * (rise + strand));
      const p = k.high(phi, FALL, h * (volume + strand)), d = FALL - y, t = smoothstep(0, 0.62, d), at = b.headY + y * h, behind = -(b.girth(Math.min(at, b.shoulderY - h * 0.05))[2] + h * (0.15 + volume * 0.5));
      const s = Math.sin(phi * DEG), w = wave * (0.5 + 0.5 * Math.sin(y * 7 + phi * 0.035)) * smoothstep(0, 0.5, d);
      return [p[0] * mix(1.02, taper, clamp(d / (length + 0.5), 0, 1)) * (1 + w * 0.9), at, mix(p[2], behind + Math.abs(s) ** 2 * h * 0.07, t) - h * (0.03 * d + w * 0.7 + strand)];
    };
    this.ink(0, -0.1).t.m.grid(48, 22, place, { double: true, before: p => this.back(p) });
    return this;
  }

  /** A gathered tail along a path, with a few strands coming loose. */
  tail(path: P3[], radius: number, weigh: (p: P3) => void, id = 4): this {
    const h = this.hh, points = Tailor.even(path, 16), swell = (u: number): number => (u < 0.22 ? mix(0.42, 1, smoothstep(0, 0.22, u)) : mix(1, 0.05, ((u - 0.22) / 0.78) ** 1.7));
    this.ink(id, -0.04).t.m.tube(points, u => h * radius * swell(u), { sides: 10, smooth: false, before: u => weigh(points[Math.round(u * 16)]) });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4, off: P3 = [Math.cos(a) * h * radius * 0.62, 0, Math.sin(a) * h * radius * 0.62];
      const strand = points.slice(1, 17 - (i % 3)).map((p, j): P3 => { const g = Math.min(1, j / 4); return [p[0] + off[0] * g, p[1] - h * 0.02 * j * (i % 2), p[2] + off[2] * g]; });
      this.ink(i % 2 ? id : id + 1, i % 2 ? 0.07 : 0.01).t.blade(strand, () => [Math.cos(a), 0, Math.sin(a)], u => h * radius * 0.5 * swell(Math.min(1, u * 0.95 + 0.06)), () => h * radius * 0.24, (_u, p) => weigh(p));
    }
    return this;
  }

  knot(p: P3, radius: number, dir: [number, number, number] = [0, 0, 0]): this {
    this.t.m.object().paint('cloth', this.tie).bind(B.HEAD).at(p[0], p[1], p[2], () => void this.t.m.ring(this.hh * radius, this.hh * 0.026, { seg: 14, sides: 6 }), dir);
    return this;
  }

  bun(p: P3, radius: number, id = 4): this {
    const { m } = this.t, h = this.hh;
    this.ink(id, 0.02);
    m.bind(B.HEAD).at(p[0], p[1], p[2], () => {
      m.ball(h * radius, h * radius * 0.92, h * radius, { seg: 14 });
      this.ink(id + 1, 0.08);
      for (const i of [0, 1, 2]) m.at(0, h * radius * (i - 1) * 0.42, 0, () => void m.ring(h * radius * [0.84, 0.97, 0.8][i], h * radius * 0.17, { seg: 16, sides: 6 }), [i * 14 - 12, 0, i * 11 - 8]);
    });
    return this;
  }

  braid(path: P3[], radius: number, weigh: (p: P3) => void): this {
    const { m } = this.t, h = this.hh, n = Math.max(8, Math.round((path.length > 1 ? this.length(path) : 1) / (h * radius * 1.15))), points = Tailor.even(path, n);
    points.forEach((p, i) => {
      if (i === n) return;
      const w = h * radius * mix(1, 0.6, i / n), q = points[i + 1], tilt = Math.atan2(q[0] - p[0], p[1] - q[1]) / DEG;
      weigh(p);
      for (const s of [-1, 1]) this.ink(s > 0 ? 4 : 5, s > 0 ? 0.05 : -0.02).t.m.at(p[0] + s * w * 0.36, p[1] - (s > 0 ? 0 : w * 0.45), p[2], () => void m.ball(w * 0.72, w * 0.95, w * 0.7, { seg: 8 }), [0, 0, s * 34 + tilt]);
    });
    const e = points[n];
    weigh(e);
    m.object().paint('cloth', this.tie).at(e[0], e[1], e[2], () => void m.cyl(h * radius * 0.5, h * radius * 0.42, h * 0.06, 8));
    this.ink(4).t.blade([0, 1, 2, 3, 4].map((i): P3 => [e[0], e[1] - i * h * 0.05, e[2]]), () => [0, 0, 1], u => h * radius * 0.8 * (1 - u) + 0.0006, u => h * radius * 0.4 * (1 - u), (_u, p) => weigh(p));
    return this;
  }

  private length(path: P3[]): number {
    let l = 0;
    for (let i = 1; i < path.length; i++) l += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]);
    return l;
  }

  /** Pointed tufts leaving the head. `dir` bends them. */
  spike(phi: number, y: number, size: number, dir: P3, width = 0.1, id = 1): this {
    const h = this.hh, a = this.k.high(phi, y, h * 0.005), n = this.k.out(a), path: P3[] = [];
    for (let i = 0; i <= 5; i++) {
      const u = i / 5, bend = u * u;
      path.push([a[0] + (n[0] * (u - bend * 0.35) + dir[0] * bend) * size * h, a[1] + (n[1] * (u - bend * 0.35) + dir[1] * bend) * size * h, a[2] + (n[2] * (u - bend * 0.35) + dir[2] * bend) * size * h]);
    }
    this.ink(id, this.r.range(-0.05, 0.08)).t.m.bind(B.HEAD);
    this.t.blade(path, () => (Math.abs(n[1]) > 0.7 ? [0, 0.3, 1] : [n[0], n[1] + 0.5, n[2]]), u => h * width * (1 - u ** 1.4) + 0.0006, u => h * width * 0.5 * (1 - u));
    return this;
  }
}

export function buildHair(t: Tailor, k: Skull, d: CharacterDesign, cover: Cover, ids: number[]): void {
  if (d.hair === 'bald') return;
  const h = new Barber(t, k, d, cover, ids), { hh, r } = h, b = k.body, top = cover === 'none' || cover === 'band';
  const at = (x: number, y: number, z: number): P3 => [x * hh, b.headY + y * hh, z * hh];
  const nape: P3[] = [at(0, 0.2, -0.5), at(0, 0.24, -0.66), at(0, 0.02, -0.78), at(0, -0.5, -0.7)];
  const down = (length: number): P3[] => { const e = b.girth(b.shoulderY - hh * 0.2)[2] / hh; return [at(0, -0.9, -Math.max(0.52, e + 0.14)), at(0, -0.5 - length, -Math.max(0.5, e + 0.12))]; };

  if (cover === 'helmet') {
    if (['hime', 'long', 'wavy', 'topknot'].includes(d.hair)) h.curtain(1, { from: 112, taper: 0.7 });
    if (d.hair === 'braid' || d.hair === 'ponytail') h.braid([at(0, -0.3, -0.42), ...down(1.3)], 0.085, h.back);
    return;
  }
  if (cover === 'hood') {
    if (['buzz', 'tonsure', 'mohawk', 'slick'].includes(d.hair)) return void h.cap(0.005);
    h.fringe(d.hair === 'hime' ? 'blunt' : ['long', 'wavy', 'topknot', 'bun'].includes(d.hair) ? 'split' : ['messy', 'spiky', 'curly'].includes(d.hair) ? 'messy' : 'swept');
    if (['hime', 'long', 'wavy', 'topknot', 'ponytail', 'twin-tails', 'braid', 'twin-braids', 'bob'].includes(d.hair)) for (const s of [-1, 1]) h.sideLock(s, d.hair === 'bob' ? 0.05 : 0.95, 0.085, { wave: d.hair === 'wavy' ? 0.03 : 0 });
    return;
  }

  switch (d.hair) {
    case 'buzz':
      h.ink(0).t.m.paint('hair', blend(h.color, d.skin, 0.22));
      h.color === d.skin || h.cap(0.004, { crown: 0.006, light: 0.03 });
      break;
    case 'short':
      h.cap(0.055).fringe('swept');
      for (const s of [-1, 1]) for (const i of [0, 1, 2]) h.ink(1, i * 0.03).lock([s * (72 + i * 24), 0.3], [s * (78 + i * 30), -0.05 - i * 0.12], 0.1, { lift: 0.045, end: 0.015 });
      break;
    case 'messy':
      h.cap(0.07).fringe('messy');
      for (let i = 0; i < (top ? 30 : 12); i++) { const phi = 60 + (i / 30) * 240 + r.range(-10, 10), y = top ? r.range(-0.2, 0.44) : r.range(-0.3, 0.1); h.ink(1, r.range(-0.06, 0.08)).lock([phi, y + 0.04], [phi + r.range(-24, 24), y - r.range(0.14, 0.26)], r.range(0.075, 0.12), { lift: 0.06, end: r.range(0.05, 0.13) }); }
      if (top) for (let i = 0; i < 5; i++) h.spike(r.range(-70, 70), 0.45, r.range(0.16, 0.26), [r.range(-0.4, 0.4), 0, r.range(-0.6, 0.1)], 0.07, 1);
      break;
    case 'spiky':
      h.cap(0.05);
      if (!top) { h.fringe('messy'); break; }
      for (const [y, n, size] of [[0.27, 8, 0.36], [0.4, 6, 0.46], [0.47, 4, 0.44], [0.12, 7, 0.36], [-0.06, 6, 0.3], [-0.24, 5, 0.22]]) for (let i = 0; i < n; i++) { const phi = y > 0.2 ? -150 + (i / (n - 1)) * 300 : 82 + (i / (n - 1)) * 196; h.spike(phi + r.range(-7, 7), y, size * r.range(0.85, 1.2), [Math.sin(phi * DEG) * 0.4, y > 0.2 ? 0.75 : -0.15, Math.cos(phi * DEG) * 0.4 - 0.35], 0.165, 1); }
      for (const i of [-2, -1, 0, 1, 2]) h.ink(1, 0.04).lock([i * 13, 0.36], [i * 19 + r.range(-6, 6), 0.1 + Math.abs(i) * -0.02 + r.range(-0.03, 0.03)], 0.075, { lift: 0.09, end: 0.07 });
      break;
    case 'slick':
      h.cap(0.03, { crown: 0.05, line: 0.02 });
      for (let i = 0; i < 11; i++) { const x = (i - 5) / 5.6; h.ink(1, i % 2 ? 0.08 : 0).comb(x, 31 + 8 * x * x, 188 - Math.abs(x) * 26, 0.085, top ? 0.075 - 0.03 * x * x : 0.02); }
      break;
    case 'bob':
      h.cap(0.075, { ears: true }).curtain(-0.02, { from: 62, taper: 1.1, volume: 0.105, hem: 0.03 }).fringe(r.chance(0.6) ? 'swept' : 'blunt');
      for (const s of [-1, 1]) h.sideLock(s, 0.04, 0.12, { blunt: 0.25 });
      break;
    case 'hime':
      h.cap(0.06, { ears: true }).curtain(2.4, { from: 74, taper: 1.02, hem: 0.02 }).fringe('blunt');
      for (const s of [-1, 1]) h.sideLock(s, 0.02, 0.105, { blunt: 0.95, phi: 66 }).sideLock(s, 1.35, 0.07, { blunt: 0.7, light: -0.04, phi: 78 });
      break;
    case 'long':
      h.cap(0.065, { ears: true }).curtain(1.75, { from: 76 }).fringe(r.chance(0.5) ? 'split' : 'swept');
      for (const s of [-1, 1]) h.sideLock(s, 0.95, 0.095).sideLock(s, 1.25, 0.06, { light: -0.05, phi: 76 });
      break;
    case 'wavy':
      h.cap(0.09, { ears: true }).curtain(1.5, { from: 72, taper: 1.2, wave: 0.16, volume: 0.12, hem: 0.12 }).fringe('parted');
      for (const s of [-1, 1]) h.sideLock(s, 0.95, 0.11, { wave: 0.055 }).sideLock(s, 0.6, 0.085, { wave: 0.05, light: 0.09, phi: 74 });
      break;
    case 'curly': {
      h.cap(0.08);
      for (let i = 0; i < 95; i++) {
        const phi = r.range(-180, 180), low = along(HAIRLINE, Math.abs(phi)), y = mix(low + 0.02, top ? 0.5 : 0.2, r() ** 0.8), p = k.high(phi, y, hh * r.range(0.05, top ? 0.15 : 0.08)), size = hh * r.range(0.06, 0.105);
        h.ink(1, r.range(-0.08, 0.1)).t.m.bind(B.HEAD).at(p[0], p[1], p[2], () => void t.m.ball(size, size * 0.9, size, { seg: 7, lump: 0.25, seed: i }), [r.range(0, 90), r.range(0, 90), 0]);
      }
      break;
    }
    case 'ponytail':
      h.cap(0.035, { crown: 0.06 }).fringe(r.chance(0.5) ? 'swept' : 'split');
      for (const s of [-1, 1]) h.sideLock(s, 0.1, 0.05);
      for (let i = 0; i < 7; i++) { const p = 75 + i * 35; h.ink(1, i % 2 ? 0.06 : 0).lock([p, -0.02 - 0.3 * Math.sin((i / 6) * Math.PI)], [mix(p, 180, 0.8), 0.2], 0.09, { lift: 0.02, end: 0.02, blunt: 0.5 }); }
      h.knot(at(0, 0.22, -0.56), 0.075, [70, 0, 0]).tail([...nape, ...down(1.15)], 0.16, h.back);
      break;
    case 'topknot':
      h.cap(0.045, { crown: 0.07, ears: false }).curtain(1.9, { from: 98, taper: 0.84 });
      h.fringe('split');
      for (const s of [-1, 1]) h.sideLock(s, 1.1, 0.055);
      if (top) {
        for (let i = 0; i < 9; i++) { const p = -160 + i * 40; h.ink(1, i % 2 ? 0.05 : 0).lock([p, 0.24], [p * 0.9, 0.49], 0.1, { lift: 0.02, end: 0.02, blunt: 0.4 }); }
        h.bun(at(0, 0.68, -0.08), 0.125).knot(at(0, 0.585, -0.08), 0.09);
        if (d.headwear === 'none') t.m.object().paint('gold').bind(B.HEAD).at(-0.24 * hh, b.headY + 0.67 * hh, -0.08 * hh, () => void t.m.cyl(0.013 * hh, 0.013 * hh, 0.48 * hh, 6), [0, 0, -90]);
        for (const s of [-1, 1]) { t.m.object().paint('cloth', h.tie); t.blade(Tailor.even([at(s * 0.05, 0.6, -0.17), at(s * 0.12, 0.45, -0.52), at(s * 0.13, -0.1, -0.66), at(s * 0.16, -0.8, -0.72)], 10), () => [0, 0, -1], () => hh * 0.035, () => hh * 0.008, (_u, p) => h.back(p)); }
      }
      break;
    case 'bun':
      h.cap(0.035, { crown: 0.055 }).fringe('parted').bun(at(0, 0.18, -0.6), 0.17).knot(at(0, 0.18, -0.5), 0.12, [80, 0, 0]);
      for (const s of [-1, 1]) h.sideLock(s, 0.12, 0.035);
      for (let i = 0; i < 7; i++) { const p = 75 + i * 35; h.ink(1, i % 2 ? 0.06 : 0).lock([p, -0.02 - 0.32 * Math.sin((i / 6) * Math.PI)], [mix(p, 180, 0.8), 0.16], 0.09, { lift: 0.02, end: 0.02, blunt: 0.5 }); }
      break;
    case 'twin-buns':
      h.cap(0.05).fringe(r.chance(0.5) ? 'blunt' : 'swept');
      for (const s of [-1, 1]) { h.sideLock(s, 0.35, 0.05); if (top) { h.bun(at(s * 0.3, 0.52, -0.08), 0.145, s > 0 ? 4 : 6).knot(at(s * 0.26, 0.42, -0.07), 0.12, [0, 0, s * -32]); t.m.object().paint('cloth', h.tie); t.blade(Tailor.even([at(s * 0.38, 0.44, 0), at(s * 0.5, 0.2, 0.02), at(s * 0.5, -0.25, 0.04)], 7), () => [s, 0, 0.3], () => hh * 0.03, () => hh * 0.008, (_u, p) => h.side(s)(p)); } }
      break;
    case 'twin-tails':
      h.cap(0.055).fringe(r.chance(0.4) ? 'blunt' : 'swept');
      for (const s of [-1, 1]) h.sideLock(s, 0.1, 0.05).knot(at(s * 0.44, 0.26, -0.16), 0.07, [0, 0, s * 78]).tail([at(s * 0.42, 0.26, -0.16), at(s * 0.64, 0.28, -0.2), at(s * 0.76, -0.1, -0.2), at(s * 0.78, -0.75, -0.14), at(s * 0.7, -1.55, -0.1)], 0.14, h.side(s), s > 0 ? 4 : 6);
      break;
    case 'braid': {
      h.cap(0.05).fringe(r.chance(0.5) ? 'split' : 'swept');
      const s = r.chance(0.5) ? 1 : -1, over = r.chance(0.6), front = b.girth(b.shoulderY - hh * 0.2)[1] / hh + 0.13;
      for (const e of [-1, 1]) h.sideLock(e, 0.12, 0.05);
      h.braid(over ? [at(s * 0.12, -0.32, -0.4), at(s * 0.4, -0.5, -0.24), at(s * 0.48, -0.86, 0.12), at(s * 0.42, -1.2, front), at(s * 0.36, -2.0, front + 0.03)] : [at(0, -0.25, -0.46), at(0, -0.5, -0.5), ...down(1.5)], 0.105, over ? h.side(s) : h.back);
      break;
    }
    case 'twin-braids':
      h.cap(0.05).fringe(r.chance(0.5) ? 'blunt' : 'parted');
      for (const s of [-1, 1]) { const front = b.girth(b.shoulderY - hh * 0.2)[1] / hh + 0.12; h.braid([at(s * 0.4, -0.2, -0.12), at(s * 0.47, -0.55, 0.02), at(s * 0.46, -0.9, front * 0.7), at(s * 0.42, -1.25, front), at(s * 0.4, -1.75, front + 0.02)], 0.088, h.side(s)); }
      break;
    case 'mohawk':
      h.cap(0.003, { crown: 0.004, light: -0.2 });
      if (top) for (let i = 0; i < 13; i++) { const u = i / 12, phi = u < 0.42 ? 0 : 180, y = u < 0.42 ? mix(0.27, 0.5, u / 0.42) : mix(0.5, -0.3, ((u - 0.42) / 0.58) ** 1.4); h.spike(phi, y, mix(0.42, 0.3, Math.abs(u - 0.4) * 1.6) * r.range(0.92, 1.1), [0, 0.35, u < 0.3 ? 0.1 : -0.35], 0.1, 1 + (i % 2)); }
      break;
    case 'tonsure':
      h.cap(0.05, { top: Math.acos(-0.38) / Math.PI, line: -0.08 });
      for (let i = 0; i < 16; i++) { const p = 52 + (i / 15) * 256; h.ink(1, i % 2 ? 0.07 : 0).lock([p, 0.17], [p + r.range(-6, 6), along(HAIRLINE, Math.min(p, 360 - p)) - 0.03], 0.085, { lift: 0.04, end: 0.03 }); }
      break;
  }
}

export function buildBeard(t: Tailor, k: Skull, d: CharacterDesign, ids: number[]): void {
  if (d.beard === 'none' || d.beard === 'stubble') return;
  const h = new Barber(t, k, { ...d, id: `${d.id} beard` }, 'none', ids), { hh, r } = h, b = k.body, m = t.m;
  if (d.beard !== 'goatee' || r.chance(0.6)) {
    const droop = d.beard === 'long' ? 0.17 : d.beard === 'mustache' ? r.pick([0.02, 0.1, 0.16]) : 0.05, curl = d.beard === 'mustache' && droop < 0.05 ? 0.05 : 0;
    for (const s of [-1, 1]) {
      const path = Tailor.even([k.high(s * 1.5, -0.252, hh * 0.022), k.high(s * 11, -0.262, hh * 0.034), k.high(s * 21, -0.3, hh * 0.026), k.high(s * 26, -0.29 - droop + curl * 2, hh * (0.02 + droop * 0.2))], 8);
      h.ink(1, 0.05).t.m.bind(B.HEAD);
      t.blade(path, (_u, p) => k.out(p), u => hh * 0.034 * (1 - u ** 2) + 0.0006, () => hh * 0.02);
    }
  }
  if (d.beard === 'mustache') return;
  const goat = d.beard === 'goatee', length = { goatee: 0.13, short: 0.05, full: 0.26, long: 0.95 }[d.beard], wide = goat ? 24 : 82;
  /** Upper edge of the beard: leaves the mouth and cheeks free. */
  const edge = (a: number): number => (goat ? -0.375 + 0.03 * smoothstep(8, 22, a) : a < 26 ? mix(-0.372, -0.3, smoothstep(9, 25, a)) : mix(-0.3, 0.02, smoothstep(26, 80, a)));
  h.ink(0, -0.03);
  m.grid(30, 11, (u, v) => {
    const phi = mix(-wide, wide, u), a = Math.abs(phi), front = 1 - smoothstep(0, goat ? 24 : 70, a), y = mix(edge(a), -0.485, Math.min(1, v * 1.7)), out = hh * (d.beard === 'short' ? 0.02 : 0.045) * smoothstep(0, 0.3, v) * (0.4 + 0.6 * front) - 0.001;
    const p = k.high(phi, y, out), hang = Math.max(0, v - 0.42) / 0.58, drop = length * hang ** (d.beard === 'long' ? 1 : 0.8) * front ** 0.55 * (1 + 0.12 * Math.cos(phi * 0.55));
    const narrow = mix(1, d.beard === 'long' ? 0.42 : 0.7, hang * smoothstep(0, 0.3, drop));
    return [p[0] * narrow, p[1] - drop * hh, p[2] + (d.beard === 'long' ? hh * 0.1 * hang : hh * 0.03 * hang) * front];
  }, { double: true, before: p => { const low = smoothstep(b.headY - hh * 0.65, b.headY - hh * 1.35, p[1]) * 0.6; m.bindMany([[B.HEAD, 1 - low], [B.CHEST, low]]); } });
  if (d.beard === 'long' || d.beard === 'full') for (let i = 0; i < 7; i++) {
    const x = (i - 3) / 3, l = length * (1 - Math.abs(x) * 0.45), z = b.headF * 0.92 - Math.abs(x) * 0.02;
    h.ink(1, i % 2 ? 0.09 : 0.02).t.blade(Tailor.even([[x * hh * 0.17, b.headY - hh * 0.4, z], [x * hh * 0.16, b.headY - hh * (0.5 + l * 0.4), z + hh * 0.06], [x * hh * 0.07, b.headY - hh * (0.5 + l), z + hh * (d.beard === 'long' ? 0.1 : 0.05)]], 8), () => [x * 0.5, 0, 1], u => hh * 0.055 * (u < 0.3 ? 0.6 + u * 1.3 : 1 - ((u - 0.3) / 0.7) ** 1.6) + 0.0006, () => hh * 0.022, (_u, p) => { const low = smoothstep(b.headY - hh * 0.65, b.headY - hh * 1.35, p[1]) * 0.6; m.bindMany([[B.HEAD, 1 - low], [B.CHEST, low]]); });
  }
}
