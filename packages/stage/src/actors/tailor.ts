/**
 * Cuts limbs, clothes and plates to the measure of a body and sews every vertex
 * to the skeleton. Angles go around the body: 0 = front, 90 = their left.
 */
import { Color } from 'three';
import { clamp, mix, noise2, smoothstep } from '../gfx/noise.ts';
import { cross, dist, sub, unit, type Mesher, type P3 } from '../gfx/mesher.ts';
import type { Body } from './body.ts';
import { B } from './rig.ts';

export const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
type Weights = [bone: number, weight: number][];

/** A surface other pieces can be laid on. */
export interface Surface {
  on(a: number, y: number, off?: number): P3;
  weights(a: number, y: number): Weights;
}

const hsl = { h: 0, s: 0, l: 0 };
/** Lighter (+) or darker (-), and more or less vivid. */
export function shade(color: string, light: number, vivid = 0): string {
  const c = new Color(color);
  c.getHSL(hsl);
  c.setHSL(hsl.h, clamp(hsl.s * (1 + vivid), 0, 1), clamp(light > 0 ? hsl.l + (1 - hsl.l) * light : hsl.l * (1 + light), 0, 1));
  return `#${c.getHexString()}`;
}
export const blend = (a: string, b: string, t: number): string => `#${new Color(a).lerp(new Color(b), t).getHexString()}`;
export const lightness = (color: string): number => {
  new Color(color).getHSL(hsl);
  return hsl.l;
};

const E = 0.87;
const round = (x: number): number => Math.sign(x) * Math.abs(x) ** E;

export class Tailor implements Surface {
  readonly m: Mesher;
  readonly b: Body;

  constructor(m: Mesher, b: Body) {
    this.m = m;
    this.b = b;
  }

  /* ---- where things are and what moves them ---- */

  /** Point of the torso at an angle (radians) and height, `off` metres above the skin. */
  on(a: number, y: number, off = 0): P3 {
    const [w, f, k] = this.b.girth(y), s = Math.sin(a), c = Math.cos(a);
    return [round(s) * (w + off), y, round(c) * ((c > 0 ? f : k) + off)];
  }

  weights(_a: number, y: number): Weights {
    const { b } = this, d1 = (b.spineY - b.hipY) * 0.9, d2 = (b.chestY - b.spineY) * 0.55;
    const t1 = smoothstep(b.spineY - d1, b.spineY + d1, y), t2 = smoothstep(b.chestY - d2, b.chestY + d2, y), t3 = smoothstep(b.neckY - b.hh * 0.1, b.neckY + b.hh * 0.12, y);
    return [[B.HIPS, 1 - t1], [B.SPINE, t1 * (1 - t2)], [B.CHEST, t2 * (1 - t3)], [B.NECK, t3]];
  }

  /** Cloth below the hips follows the legs. */
  falling(a: number, y: number, follow = 1): Weights {
    const { b } = this, k = smoothstep(b.hipY + b.hh * 0.1, b.hipY - (b.hipY - b.kneeY) * 0.5, y) * follow;
    const left = smoothstep(-0.5, 0.5, Math.sin(a)), s = smoothstep(b.kneeY + b.hh * 0.35, b.kneeY - b.hh * 0.35, y);
    return [
      ...this.weights(a, y).map(([bone, w]): [number, number] => [bone, w * (1 - k)]),
      [B.THIGH_L, k * left * (1 - s)], [B.SHIN_L, k * left * s], [B.THIGH_R, k * (1 - left) * (1 - s)], [B.SHIN_R, k * (1 - left) * s],
    ];
  }

  armR(d: number): number {
    const { b } = this, elbow = b.armR * 0.84;
    return d < b.upper ? mix(b.armR, elbow, smoothstep(0, b.upper, d)) : mix(elbow, b.wristR, smoothstep(b.upper, b.upper + b.fore, d)) + b.armR * 0.1 * Math.sin(clamp((d - b.upper) / b.fore, 0, 1) * Math.PI * 0.9) ** 2;
  }

  legR(y: number): number {
    const { b } = this, knee = mix(b.thighR, b.calfR, 0.72);
    if (y > b.kneeY) return mix(knee, b.thighR, smoothstep(b.kneeY, b.hipY, y));
    const t = (b.kneeY - y) / (b.kneeY - b.ankleY);
    return t < 0.34 ? mix(knee, b.calfR * 1.02, smoothstep(0, 0.34, t)) : mix(b.calfR * 1.02, b.ankleR, smoothstep(0.34, 0.95, t));
  }

  /* ---- shells ---- */

  /** A layer around the torso. `to` may depend on the angle (necklines); `gap` opens the front, in degrees at each side. */
  shell(o: { from: number | ((a: number) => number); to: number | ((a: number) => number); off?: number; gap?: (y: number) => number; nu?: number; nv?: number; double?: boolean; bulge?: number; shape?: (a: number, y: number) => number; over?: Surface }): this {
    const { off = 0.008, nu = 30, nv = 12, bulge = 0 } = o, base = o.over ?? this;
    const lo = typeof o.from === 'number' ? () => o.from as number : o.from, hi = typeof o.to === 'number' ? () => o.to as number : o.to;
    const spot = (u: number, v: number): [number, number] => {
      let a = (u * 2 - 1) * Math.PI;
      const y = mix(lo(a), hi(a), v);
      if (o.gap) {
        const g = o.gap(y) * DEG;
        a = g + u * (TAU - g * 2);
      }
      return [a, y];
    };
    this.m.grid(nu, nv, (u, v) => {
      const [a, y] = spot(u, v);
      return base.on(a, y, off + bulge * Math.sin(v * Math.PI) + (o.shape?.(a, y) ?? 0));
    }, { closed: !o.gap, double: o.double ?? Boolean(o.gap), before: (_p, u, v) => void this.m.bindMany(base.weights(...spot(u, v))) });
    return this;
  }

  /**
   * Cloth hanging from the waist. Returns its surface, to lay bands and panels on it.
   * `gap`: degrees left open at each side of the front. `split`: open at the sides below this height.
   */
  skirt(o: { top?: number; hem: number; flare: number; off?: number; folds?: number; depth?: number; gap?: (y: number) => number; from?: number; to?: number; torn?: number; back?: number; curve?: number; follow?: number; nv?: number; hemLift?: (a: number) => number; seed?: number; draw?: boolean }): Surface {
    const { b, m } = this, { hem, flare, off = 0.012, folds = 0, depth = 0, torn = 0, back = 1, curve = 1.1, follow = 1, seed = 0 } = o;
    const top = o.top ?? b.waistY, surface: Surface = {
      on: (a, y, extra = 0) => {
        const t = clamp((top - y) / (top - hem), 0, 1.3), [w, f, k] = b.girth(y), s = Math.sin(a), c = Math.cos(a);
        const g = flare * t ** curve + depth * Math.min(1, t * 1.25) * Math.cos(a * folds + 0.7 * Math.sin(a * 2 + seed)) + off + extra;
        return [round(s) * (w + g), y, round(c) * ((c > 0 ? f : k) + (c > 0 ? g : g * back))];
      },
      weights: (a, y) => this.falling(a, y, follow),
    };
    if (o.draw === false) return surface;
    const open = Boolean(o.gap) || o.from !== undefined, nu = Math.max(open ? 20 : 32, Math.round(folds * 4 * (open && !o.gap ? 0.5 : 1))), nv = o.nv ?? 12;
    const bottom = (a: number): number => hem + (o.hemLift?.(a) ?? 0) + (torn ? torn * (0.5 + 0.5 * noise2(a * 5, seed)) + torn * 0.8 * Math.abs(noise2(a * 17, seed + 4)) : 0);
    const spot = (u: number, v: number): [number, number] => {
      let a = o.from !== undefined ? mix(o.from, o.to ?? 360, u) * DEG : (u * 2 - 1) * Math.PI;
      const y0 = mix(bottom(a), top, v);
      if (o.gap) {
        const g = o.gap(y0) * DEG;
        a = g + u * (TAU - g * 2);
      }
      return [a, mix(bottom(a), top, v)];
    };
    m.grid(nu, nv, (u, v) => surface.on(...spot(u, v)), { closed: !open, double: true, before: (_p, u, v) => void m.bindMany(surface.weights(...spot(u, v))) });
    return surface;
  }

  /** A band laid on a surface. Points are [degrees around, height]. */
  ribbon(points: [a: number, y: number][], width: number | ((t: number) => number), o: { over?: Surface; off?: number; seg?: number; thick?: number; from?: (y: number) => Weights } = {}): this {
    const { off = 0.018, thick = 0.007 } = o, base = o.over ?? this, m = this.m;
    const n = o.seg ?? Math.max(6, (points.length - 1) * 5), path: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * (points.length - 1), k = Math.min(points.length - 2, Math.floor(t)), f = t - k;
      const p = [points[Math.max(0, k - 1)], points[k], points[k + 1], points[Math.min(points.length - 1, k + 2)]];
      const at = (j: 0 | 1): number => 0.5 * (2 * p[1][j] + (p[2][j] - p[0][j]) * f + (2 * p[0][j] - 5 * p[1][j] + 4 * p[2][j] - p[3][j]) * f * f + (3 * p[1][j] - p[0][j] - 3 * p[2][j] + p[3][j]) * f * f * f);
      path.push([at(0) * DEG, at(1)]);
    }
    const centre = path.map(p => base.on(p[0], p[1], off));
    const rows = centre.map((c, i) => {
      const [a, y] = path[i], out = unit(sub(base.on(a, y, off + 0.05), c));
      const dir = unit(sub(centre[Math.min(n, i + 1)], centre[Math.max(0, i - 1)])), side = unit(cross(dir, out)), w = (typeof width === 'number' ? width : width(i / n)) / 2;
      const p = (x: number, up: number): P3 => [c[0] + side[0] * x + out[0] * up, c[1] + side[1] * x + out[1] * up, c[2] + side[2] * x + out[2] * up];
      return [p(-w, -thick - off * 0.4), p(-w * 0.94, 0), p(0, w * 0.04), p(w * 0.94, 0), p(w, -thick - off * 0.4)];
    });
    m.grid(4, n, (u, v) => rows[Math.round(v * n)][Math.round(u * 4)], { double: true, before: (_p, _u, v) => { const q = path[Math.round(v * n)]; m.bindMany(o.from?.(q[1]) ?? base.weights(...q)); } });
    return this;
  }

  /* ---- limbs ---- */

  /** Arm or sleeve from the shoulder to `to` (metres along the arm). `drop` hangs from the forearm like the sleeve of a hanfu. */
  arm(s: number, o: { from?: number; to: number; r?: (d: number) => number; off?: number; drop?: number; dropFrom?: number; nu?: number; double?: boolean; torn?: number; wrinkle?: number }): this {
    const { b, m } = this, { to, off = 0, drop = 0, torn = 0, wrinkle = 0 } = o, r = o.r ?? (d => this.armR(d) + off), whole = o.from === undefined;
    const top = r(0), ds: number[] = [], start = o.from ?? 0, elbow = b.upper;
    for (let i = 0; i <= 11; i++) ds.push(mix(to, start, i / 11));
    for (const k of [0.94, 1.06]) if (elbow * k < to && elbow * k > start) ds.push(elbow * k);
    ds.sort((p, q) => q - p);
    if (whole) ds.push(-top * 0.45, -top * 0.78, -top * 0.95, -top);
    const n = ds.length - 1, from = o.dropFrom ?? elbow * 0.75, e = b.armR * 1.3;
    const ring = (u: number, v: number): { d: number; a: number; k: number } => {
      const a = (u * 2 - 1) * Math.PI, d = ds[Math.round(v * n)] - (torn && Math.round(v * n) === 0 ? torn * Math.abs(noise2(a * 3, s * 5)) : 0);
      return { d, a, k: drop ? smoothstep(from, to, d) ** 0.9 * Math.max(0, -Math.cos(a)) ** 0.7 : 0 };
    };
    m.grid(o.nu ?? 14, n, (u, v) => {
      const { d, a, k } = ring(u, v), cap = d < 0 ? Math.sqrt(Math.max(0, 1 - (d / top) ** 2)) : 1, w = (d < 0 ? top : r(d)) * cap + (wrinkle && d > 0 ? wrinkle * Math.sin(d * 60 + a * 2) : 0);
      return [s * b.shoulderX + Math.sin(a) * w * (1 - k * 0.45), b.armY - d, Math.cos(a) * w - k * drop];
    }, {
      closed: true, double: o.double ?? drop > 0, before: (_p, u, v) => {
        const { d, k } = ring(u, v), t = smoothstep(elbow - e, elbow + e, d), up = s > 0 ? B.UARM_L : B.UARM_R;
        m.bindMany([[up, (1 - t) * (1 - k)], [up + 1, t * (1 - k)], [s > 0 ? B.SLEEVE_L : B.SLEEVE_R, k]]);
      },
    });
    return this;
  }

  /** A ring around the arm: cuffs, bracers, bracelets. */
  cuff(s: number, from: number, to: number, r0: number, r1 = r0, o: { bulge?: number; double?: boolean; nu?: number } = {}): this {
    const { b, m } = this, bone = (s > 0 ? B.UARM_L : B.UARM_R) + ((from + to) / 2 > b.upper ? 1 : 0);
    m.bind(bone).grid(o.nu ?? 14, 4, (u, v) => {
      const a = (u * 2 - 1) * Math.PI, w = mix(r1, r0, v) + (o.bulge ?? 0) * Math.sin(v * Math.PI);
      return [s * b.shoulderX + Math.sin(a) * w, b.armY - mix(to, from, v), Math.cos(a) * w];
    }, { closed: true, double: o.double ?? true });
    return this;
  }

  legWeights(s: number, y: number): Weights {
    const { b } = this, hip = smoothstep(b.hipY - b.hh * 0.12, b.hipY + b.hh * 0.1, y), k = smoothstep(b.kneeY + b.hh * 0.24, b.kneeY - b.hh * 0.24, y), thigh = s > 0 ? B.THIGH_L : B.THIGH_R;
    const f = smoothstep(b.ankleY + b.hh * 0.12, b.ankleY - b.hh * 0.05, y);
    return [[B.HIPS, hip], [thigh, (1 - hip) * (1 - k)], [thigh + 1, (1 - hip) * k * (1 - f)], [thigh + 2, k * f]];
  }

  /** Leg, trouser or boot shaft between two heights. */
  leg(s: number, o: { from?: number; to?: number; r?: (y: number) => number; off?: number; nu?: number; double?: boolean; torn?: number; wrinkle?: number; nv?: number }): this {
    const { b, m } = this, { from = b.hipY + b.hh * 0.05, to = b.ankleY * 0.9, off = 0, torn = 0, wrinkle = 0 } = o, r = o.r ?? (y => this.legR(y) + off), nv = o.nv ?? 14;
    const at = (u: number, v: number): [number, number] => {
      const a = (u * 2 - 1) * Math.PI;
      return [a, mix(to + (torn ? torn * Math.abs(noise2(a * 3 + s * 9, 2)) : 0), from, v)];
    };
    m.grid(o.nu ?? 14, nv, (u, v) => {
      const [a, y] = at(u, v), w = r(y) + (wrinkle ? wrinkle * Math.sin(y * 70 + a * 2) * smoothstep(b.kneeY * 1.1, b.ankleY, y) : 0), back = y < b.kneeY ? -b.hh * 0.035 * Math.sin(clamp((b.kneeY - y) / (b.kneeY - b.ankleY), 0, 1) * Math.PI) : 0;
      return [s * b.hipX + Math.sin(a) * w * 0.96, y, Math.cos(a) * w + back];
    }, { closed: true, double: o.double, before: (_p, u, v) => void m.bindMany(this.legWeights(s, at(u, v)[1])) });
    return this;
  }

  /** Foot or shoe. `lift` leaves room for a sole below. */
  foot(s: number, o: { off?: number; lift?: number; toe?: number; high?: number } = {}): this {
    const { b, m } = this, { off = 0, lift = 0, toe = 0, high = 1 } = o, L = b.foot + off * 1.6, W = b.foot * 0.19 + off;
    const wide = (t: number): number => W * (t < 0.12 ? 0.5 + 0.5 * Math.sqrt(t / 0.12) * 0.62 : t < 0.7 ? mix(0.81, 1.06, smoothstep(0.12, 0.7, t)) : mix(1.06, toe ? 0.12 : 0.5, smoothstep(0.7, 1, t)) * Math.sqrt(Math.max(0.02, 1 - ((t - 0.7) / 0.302) ** (toe ? 6 : 3))));
    const tall = (t: number): number => (b.ankleY * high + off) * mix(1.25, 0.5, smoothstep(0.22, 0.78, t)) * (t < 0.08 ? Math.sqrt(0.15 + t / 0.095) : 1) * (t > 0.86 ? mix(1, 0.62, (t - 0.86) / 0.14) : 1);
    m.bind(s > 0 ? B.FOOT_L : B.FOOT_R).grid(12, 11, (u, v) => {
      const a = -u * TAU, c = Math.cos(a), w = wide(v), h = tall(v);
      return [s * b.hipX + Math.sin(a) * w + s * b.foot * 0.03 * v, lift + (c > 0 ? h * c ** 0.8 : 0) + (toe && v > 0.8 ? toe * (v - 0.8) * 5 : 0), (v - 0.27) * L];
    }, { closed: true });
    return this;
  }

  sole(s: number, thick: number, off = 0.006, heel = 0): this {
    const { b, m } = this, W = b.foot * 0.19 + off, L = b.foot + off * 1.6, outline: [number, number][] = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU, z = Math.cos(a), x = Math.sin(a);
      outline.push([s * b.hipX + x * W * (z > 0 ? 1.04 : 0.84) + s * b.foot * 0.02, (z > 0 ? 0.32 + 0.43 * z : 0.32 + 0.6 * z) * L]);
    }
    m.bind(s > 0 ? B.FOOT_L : B.FOOT_R);
    m.at(0, thick / 2, 0, () => void m.slab(outline.map(p => [p[0], -p[1]]), thick), [-90, 0, 0]);
    if (heel) m.at(s * b.hipX, 0, -L * 0.16, () => void m.box(W * 1.5, heel, L * 0.2));
    return this;
  }

  hand(s: number, off = 0): this {
    const { b, m } = this, h = b.hand, x = s * b.shoulderX, wrist = b.armY - b.upper - b.fore, o = s > 0 ? 0 : B.UARM_R - B.UARM_L, HAND = B.HAND_L + o;
    const rows = [[-0.1, b.wristR / h * 0.96, b.wristR / h * 0.9], [0.02, b.wristR / h * 0.98, b.wristR / h * 0.8], [0.14, 0.2, 0.115], [0.3, 0.225, 0.1], [0.44, 0.22, 0.078], [0.5, 0.2, 0.05]];
    m.grid(12, 5, (u, v) => {
      const a = (u * 2 - 1) * Math.PI, r = rows[5 - Math.round(v * 5)];
      return [x + round(Math.sin(a)) * (r[2] * h + off), wrist - r[0] * h, round(Math.cos(a)) * (r[1] * h + off)];
    }, { closed: true, before: (_p, _u, v) => void m.bind(HAND, B.FARM_L + o, v > 0.9 ? 0.7 : v > 0.7 ? 0.25 : 0) });
    [0.4, 0.46, 0.43, 0.34].forEach((l, i) => {
      const z = (0.165 - i * 0.112) * h, root = i === 0 ? B.INDEX_L + o : B.FING_L + o, tip = i === 0 ? (s > 0 ? B.INTIP_L : B.INTIP_R) : B.TIPS_L + o, bow = -s * h * 0.02;
      m.tube([[x, wrist - 0.4 * h, z * 0.96], [x + bow * 0.3, wrist - 0.58 * h, z], [x + bow, wrist - 0.72 * h, z * 1.02], [x + bow * 2, wrist - (0.46 + l) * h, z * 1.02]], t => (0.056 - 0.012 * t) * h * (t > 0.9 ? 0.75 : 1) + off, { sides: 6, seg: 8, before: t => void m.bind(root, tip, smoothstep(0.4, 0.62, t)) });
    });
    m.bind(HAND).tube([[x, wrist - 0.1 * h, 0.1 * h], [x - s * 0.03 * h, wrist - 0.24 * h, 0.235 * h], [x - s * 0.06 * h, wrist - 0.42 * h, 0.27 * h]], t => (0.072 - 0.02 * t) * h + off, { sides: 6, seg: 6 });
    return this;
  }

  neck(off = 0, from = this.b.shoulderY + this.b.hh * 0.04, to = this.b.H - this.b.hh * 0.74): this {
    const { b, m } = this;
    m.grid(16, 6, (u, v) => {
      const a = (u * 2 - 1) * Math.PI, w = b.neckR * mix(1.2, 0.98, smoothstep(0, 0.45, v)) + off;
      return [Math.sin(a) * w, mix(from, to, v), Math.cos(a) * w * 1.02 - b.hh * 0.02 * v];
    }, { closed: true, before: (_p, _u, v) => { const y = mix(from, to, v), t = smoothstep(b.neckY - b.hh * 0.08, b.neckY + b.hh * 0.06, y), k = smoothstep(b.H - b.hh * 0.94, b.H - b.hh * 0.78, y); m.bindMany([[B.CHEST, 1 - t], [B.NECK, t * (1 - k)], [B.HEAD, t * k]]); } });
    return this;
  }

  /* ---- loose pieces ---- */

  /** A leaf-shaped strip: hair locks, feathers, ribbons. `out` gives the side it shows. */
  blade(path: P3[], out: (t: number, p: P3) => P3, width: (t: number) => number, thick: (t: number) => number, before?: (t: number, p: P3) => void): this {
    const n = path.length - 1, m = this.m;
    const rows = path.map((p, i) => {
      const dir = unit(sub(path[Math.min(n, i + 1)], path[Math.max(0, i - 1)])), side = unit(cross(dir, out(i / n, p))), up = unit(cross(side, dir)), w = width(i / n), h = thick(i / n);
      const at = (x: number, y: number): P3 => [p[0] + side[0] * x * w + up[0] * y * h, p[1] + side[1] * x * w + up[1] * y * h, p[2] + side[2] * x * w + up[2] * y * h];
      return [at(-1, 0), at(-0.55, 0.82), at(0, 1), at(0.55, 0.82), at(1, 0), at(0, -0.45), at(-1, 0)];
    });
    m.grid(6, n, (u, v) => rows[Math.round(v * n)][Math.round(u * 6)], { closed: true, before: before ? (_p, _u, v) => before(v, path[Math.round(v * n)]) : undefined });
    return this;
  }

  /** Draws `draw` on the torso, its Z axis pointing away from the body. */
  pin(a: number, y: number, off: number, draw: () => void, over: Surface = this): this {
    const p = over.on(a * DEG, y, off), q = over.on(a * DEG, y, off + 0.05), n = sub(q, p);
    this.m.bindMany(over.weights(a * DEG, y));
    this.m.at(p[0], p[1], p[2], draw, [0, Math.atan2(n[0], n[2]) / DEG, 0]);
    return this;
  }

  /** Follows a list of points with even spacing. */
  static even(points: P3[], n: number): P3[] {
    const lengths = [0];
    for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + dist(points[i], points[i - 1]));
    const total = lengths[lengths.length - 1], out: P3[] = [];
    for (let k = 0, i = 0; k <= n; k++) {
      const l = (k / n) * total;
      while (i < points.length - 2 && lengths[i + 1] < l) i++;
      const t = clamp((l - lengths[i]) / (lengths[i + 1] - lengths[i] || 1), 0, 1);
      out.push([mix(points[i][0], points[i + 1][0], t), mix(points[i][1], points[i + 1][1], t), mix(points[i][2], points[i + 1][2], t)]);
    }
    return out;
  }
}
