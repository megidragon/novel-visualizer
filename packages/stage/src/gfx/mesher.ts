/**
 * Geometry kernel.
 *
 * Everything solid in the world is written into a Mesher: one growing buffer
 * where each vertex carries its colour, surface pattern, glow, wind and object
 * id. A whole village becomes one draw call, and the art styles can still tell
 * a door from a wall because the id travels with the vertex.
 *
 * Shapes stand on their base: `box(1, 2, 1)` goes from y = 0 to y = 2. UVs are
 * in metres so that bricks and planks keep their size on any object.
 */
import { BufferAttribute, BufferGeometry, Color, Matrix4, Quaternion, Euler, ShapeUtils, Sphere, Vector2, Vector3 } from 'three';
import { MATERIALS, patternIndex, type Material, type MaterialId, type Part, type PatternId } from '@nv/core';
import { noise3 } from './noise.ts';

export type P3 = [number, number, number];
export type P2 = [number, number];

export interface Paint {
  mat?: MaterialId;
  color?: string | Color;
  glow?: number;
  gloss?: number;
  sway?: number;
}

export interface Roles {
  primary: string;
  secondary: string;
  accent: string;
}

export const DEFAULT_ROLES: Roles = { primary: '#8a5c36', secondary: '#5d6b58', accent: '#a8473e' };

/** Ids tell the outline pass where one object ends. World ids cycle in 1..799, actors use 800..1022. */
export class Ids {
  private next: number;
  private readonly first: number;
  private readonly last: number;
  constructor(first = 1, last = 799) {
    this.first = first;
    this.last = last;
    this.next = first;
  }
  take(): number {
    const id = this.next;
    this.next = this.next >= this.last ? this.first : this.next + 1;
    return id;
  }
}

const TAU = Math.PI * 2;
const tmpV = new Vector3();
const tmpN = new Vector3();

export class Mesher {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly tints: number[] = [];
  readonly infos: number[] = [];
  readonly indices: number[] = [];
  /** Four bones and their weights per vertex, once `bind` has been called. */
  readonly bones: number[] = [];
  readonly weights: number[] = [];

  roles: Roles;
  readonly ids: Ids;
  private matrix = new Matrix4();
  private stack: Matrix4[] = [];
  private nx = new Matrix4();
  private r = 1;
  private g = 1;
  private b = 1;
  private pattern = 0;
  private glow = 0;
  /** Object being drawn: see `object`. */
  id: number;
  private sway = 0;
  private flip = false;
  /** How far, in metres, a style that kneads things may move this surface. Small bodies would lose their legs. */
  knead = 0.98;
  private hold: number[] | null = null;

  constructor(options: { roles?: Roles; ids?: Ids } = {}) {
    this.roles = options.roles ?? DEFAULT_ROLES;
    this.ids = options.ids ?? new Ids();
    this.id = this.ids.take();
  }

  get count(): number {
    return this.positions.length / 3;
  }

  /* ---- state ---- */

  /** Starts a new object: outlines are drawn between objects. */
  object(): this {
    this.id = this.ids.take();
    return this;
  }

  setId(id: number): this {
    this.id = id;
    return this;
  }

  paint(mat: MaterialId | Paint, color?: string | Color, glow?: number): this {
    const paint: Paint = typeof mat === 'string' ? { mat, color, glow } : mat;
    const base: Material = MATERIALS[paint.mat ?? 'plain'];
    const tint = paint.color ?? base.color;
    const c = tint instanceof Color ? tint : new Color(this.resolve(tint));
    this.r = c.r;
    this.g = c.g;
    this.b = c.b;
    this.glow = paint.glow ?? base.glow ?? 0;
    this.pattern = patternIndex(base.pattern) + Math.min(0.98, paint.gloss ?? base.gloss ?? 0);
    this.sway = paint.sway ?? 0;
    return this;
  }

  /** Keeps the colour but changes the surface pattern. */
  pattern_(id: PatternId, gloss = 0): this {
    this.pattern = patternIndex(id) + Math.min(0.98, gloss);
    return this;
  }

  setSway(sway: number): this {
    this.sway = sway;
    return this;
  }

  /** What follows moves with bone `a`, or part of the way (`t`) towards bone `b`. */
  bind(a: number, b = a, t = 0): this {
    this.hold = [a, b, 0, 0, 1 - t, t, 0, 0];
    return this;
  }

  /** Up to four bones; weights are normalised and the weakest ones dropped. */
  bindMany(pairs: [bone: number, weight: number][]): this {
    const best = pairs.filter(p => p[1] > 0.001).sort((p, q) => q[1] - p[1]).slice(0, 4);
    const sum = best.reduce((acc, p) => acc + p[1], 0) || 1;
    const at = (i: number): [number, number] => best[i] ?? [0, 0];
    this.hold = [at(0)[0], at(1)[0], at(2)[0], at(3)[0], at(0)[1] / sum, at(1)[1] / sum, at(2)[1] / sum, at(3)[1] / sum];
    return this;
  }

  private resolve(color: string): string {
    return color === 'primary' || color === 'secondary' || color === 'accent' ? this.roles[color] : color;
  }

  push(): this {
    this.stack.push(this.matrix.clone());
    return this;
  }

  pop(): this {
    const m = this.stack.pop();
    if (m) {
      this.matrix = m;
      this.refresh();
    }
    return this;
  }

  /** Runs `draw` inside its own transform. Rotations in degrees. */
  at(x: number, y: number, z: number, draw: () => void, rot: number | P3 = 0, scale: number | P3 = 1): this {
    this.push();
    const e = typeof rot === 'number' ? new Euler(0, rad(rot), 0) : new Euler(rad(rot[0]), rad(rot[1]), rad(rot[2]), 'YXZ');
    const s = typeof scale === 'number' ? new Vector3(scale, scale, scale) : new Vector3(...scale);
    this.matrix.multiply(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(e), s));
    this.refresh();
    draw();
    return this.pop();
  }

  private refresh(): void {
    this.nx.copy(this.matrix).invert().transpose();
    this.flip = this.matrix.determinant() < 0;
  }

  /* ---- raw ---- */

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    tmpV.set(x, y, z).applyMatrix4(this.matrix);
    const e = this.nx.elements;
    tmpN.set(e[0] * nx + e[4] * ny + e[8] * nz, e[1] * nx + e[5] * ny + e[9] * nz, e[2] * nx + e[6] * ny + e[10] * nz).normalize();
    this.positions.push(tmpV.x, tmpV.y, tmpV.z);
    this.normals.push(tmpN.x, tmpN.y, tmpN.z);
    this.uvs.push(u, v);
    this.tints.push(this.r, this.g, this.b);
    this.infos.push(this.pattern, this.glow, this.id + this.knead, this.sway);
    const h = this.hold;
    if (h) {
      this.bones.push(h[0], h[1], h[2], h[3]);
      this.weights.push(h[4], h[5], h[6], h[7]);
    }
    return this.positions.length / 3 - 1;
  }

  tri(a: number, b: number, c: number): void {
    if (this.flip) this.indices.push(a, c, b);
    else this.indices.push(a, b, c);
  }

  /** Flat quad, corners counter-clockwise seen from outside. */
  quad(a: P3, b: P3, c: P3, d: P3, uv?: [P2, P2, P2, P2]): this {
    const n = faceNormal(a, b, c, d);
    const w = dist(a, b), h = dist(b, c);
    const t = uv ?? [[0, 0], [w, 0], [w, h], [0, h]];
    const i = this.vert(...a, ...n, ...t[0]);
    this.vert(...b, ...n, ...t[1]);
    this.vert(...c, ...n, ...t[2]);
    this.vert(...d, ...n, ...t[3]);
    this.tri(i, i + 1, i + 2);
    this.tri(i, i + 2, i + 3);
    return this;
  }

  face(points: P3[]): this {
    if (points.length === 4) return this.quad(points[0], points[1], points[2], points[3]);
    const n = faceNormal(points[0], points[1], points[2], points[points.length - 1]);
    const [ux, uz] = Math.abs(n[1]) > 0.7 ? [0, 2] : Math.abs(n[0]) > Math.abs(n[2]) ? [2, 1] : [0, 1];
    const first = points.map(p => this.vert(...p, ...n, p[ux], p[uz]))[0];
    for (let i = 1; i < points.length - 1; i++) this.tri(first, first + i, first + i + 1);
    return this;
  }

  /** Parametric surface; u and v run 0..1. Normals are measured from the surface itself. */
  grid(nu: number, nv: number, fn: (u: number, v: number) => P3, options: { closed?: boolean; double?: boolean; uv?: (u: number, v: number) => P2; invert?: boolean; /** Called before each vertex, to change its paint. */ before?: (p: P3, u: number, v: number) => void } = {}): this {
    const points: P3[][] = [];
    for (let j = 0; j <= nv; j++) {
      const row: P3[] = [];
      for (let i = 0; i <= nu; i++) row.push(fn(i / nu, j / nv));
      points.push(row);
    }
    const emit = (sign: number): void => {
      const base = this.count;
      let vLen = 0;
      for (let j = 0; j <= nv; j++) {
        if (j > 0) vLen += dist(points[j][nu >> 1], points[j - 1][nu >> 1]);
        let uLen = 0;
        for (let i = 0; i <= nu; i++) {
          if (i > 0) uLen += dist(points[j][i], points[j][i - 1]);
          const left = points[j][i > 0 ? i - 1 : options.closed ? nu - 1 : i];
          const right = points[j][i < nu ? i + 1 : options.closed ? 1 : i];
          const down = points[j > 0 ? j - 1 : j][i];
          const up = points[j < nv ? j + 1 : j][i];
          const du: P3 = [right[0] - left[0], right[1] - left[1], right[2] - left[2]];
          const dv: P3 = [up[0] - down[0], up[1] - down[1], up[2] - down[2]];
          let n = cross(du, dv);
          if (len(n) < 1e-9) {
            // Pole: borrow the direction from the neighbouring row.
            const k = j === 0 ? 1 : nv - 1;
            const c = points[k].reduce<P3>((acc, p) => [acc[0] + p[0] / (nu + 1), acc[1] + p[1] / (nu + 1), acc[2] + p[2] / (nu + 1)], [0, 0, 0]);
            const p = points[j][i];
            n = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
            if (options.invert) n = [-n[0], -n[1], -n[2]];
          }
          const uv = options.uv?.(i / nu, j / nv) ?? [uLen, vLen];
          const s = sign * (options.invert ? -1 : 1);
          options.before?.(points[j][i], i / nu, j / nv);
          this.vert(...points[j][i], n[0] * s, n[1] * s, n[2] * s, uv[0], uv[1]);
        }
      }
      const forward = (sign > 0) !== Boolean(options.invert);
      for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) {
          const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 2, d = a + nu + 1;
          if (forward) {
            this.tri(a, b, c);
            this.tri(a, c, d);
          } else {
            this.tri(a, c, b);
            this.tri(a, d, c);
          }
        }
      }
    };
    emit(1);
    if (options.double) emit(-1);
    return this;
  }

  /* ---- solids ---- */

  box(w: number, h: number, d: number, options: { bevel?: number; taper?: number; taperZ?: number } = {}): this {
    const { taper = 1, taperZ = taper } = options;
    const x = w / 2, z = d / 2, tx = x * taper, tz = z * taperZ;
    const b = Math.min(options.bevel ?? 0, w * 0.45, h * 0.45, d * 0.45);
    if (b <= 0) {
      this.quad([-x, 0, z], [x, 0, z], [tx, h, tz], [-tx, h, tz]);
      this.quad([x, 0, -z], [-x, 0, -z], [-tx, h, -tz], [tx, h, -tz]);
      this.quad([x, 0, z], [x, 0, -z], [tx, h, -tz], [tx, h, tz]);
      this.quad([-x, 0, -z], [-x, 0, z], [-tx, h, tz], [-tx, h, -tz]);
      this.quad([-tx, h, tz], [tx, h, tz], [tx, h, -tz], [-tx, h, -tz]);
      this.quad([-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z]);
      return this;
    }
    // Chamfered: rings of an octagonal outline, from bottom to top.
    const outline = (hx: number, hz: number, c: number): P2[] => [
      [hx - c, hz], [hx, hz - c], [hx, -hz + c], [hx - c, -hz], [-hx + c, -hz], [-hx, -hz + c], [-hx, hz - c], [-hx + c, hz],
    ];
    const rings: { y: number; pts: P2[] }[] = [
      { y: 0, pts: outline(x - b, z - b, b * 0.2) },
      { y: b, pts: outline(x, z, b) },
      { y: h - b, pts: outline(tx, tz, b) },
      { y: h, pts: outline(tx - b, tz - b, b * 0.2) },
    ];
    for (let k = 0; k < 3; k++) {
      const lo = rings[k], hi = rings[k + 1];
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        this.quad([lo.pts[i][0], lo.y, lo.pts[i][1]], [lo.pts[j][0], lo.y, lo.pts[j][1]], [hi.pts[j][0], hi.y, hi.pts[j][1]], [hi.pts[i][0], hi.y, hi.pts[i][1]]);
      }
    }
    this.face(rings[3].pts.map(p => [p[0], h, p[1]]));
    this.face([...rings[0].pts].reverse().map(p => [p[0], 0, p[1]]));
    return this;
  }

  cyl(rBottom: number, rTop: number, h: number, sides = 16, caps = true): this {
    const profile: P2[] = [[rBottom, 0], [rTop, h]];
    if (caps) {
      if (rBottom > 0) profile.unshift([0, 0]);
      if (rTop > 0) profile.push([0, h]);
    }
    return this.lathe(profile, sides);
  }

  /** Turns a profile of [radius, y] around the Y axis. Corners sharper than ~35° stay crisp. */
  lathe(profile: P2[], sides = 20, arc: [number, number] = [0, TAU]): this {
    const [from, to] = arc;
    const seg: P2[] = [];
    for (let i = 0; i < profile.length - 1; i++) {
      const dr = profile[i + 1][0] - profile[i][0], dy = profile[i + 1][1] - profile[i][1];
      const l = Math.hypot(dr, dy) || 1;
      seg.push([dy / l, -dr / l]);
    }
    const joint = (i: number, own: number): P2 => {
      const a = seg[i - 1], b = seg[i];
      if (!a || !b) return seg[own];
      if (a[0] * b[0] + a[1] * b[1] < 0.82) return seg[own];
      const n: P2 = [a[0] + b[0], a[1] + b[1]];
      const l = Math.hypot(n[0], n[1]) || 1;
      return [n[0] / l, n[1] / l];
    };
    let v = 0;
    for (let k = 0; k < seg.length; k++) {
      const [r0, y0] = profile[k], [r1, y1] = profile[k + 1];
      const l = Math.hypot(r1 - r0, y1 - y0);
      if (l < 1e-6) continue;
      const n0 = joint(k, k), n1 = joint(k + 1, k);
      const base = this.count;
      const mean = Math.max(r0, r1, 0.05);
      const isFlat = Math.abs(seg[k][1]) > 0.98;
      for (let i = 0; i <= sides; i++) {
        const a = from + ((to - from) * i) / sides;
        const s = Math.sin(a), c = Math.cos(a);
        const u = a * mean;
        this.vert(s * r0, y0, c * r0, s * n0[0], n0[1], c * n0[0], isFlat ? s * r0 : u, isFlat ? c * r0 : v);
        this.vert(s * r1, y1, c * r1, s * n1[0], n1[1], c * n1[0], isFlat ? s * r1 : u, isFlat ? c * r1 : v + l);
      }
      for (let i = 0; i < sides; i++) {
        const a = base + i * 2;
        if (r0 > 1e-6) this.tri(a, a + 2, a + 1);
        if (r1 > 1e-6) this.tri(a + 1, a + 2, a + 3);
      }
      v += l;
    }
    return this;
  }

  /** Ellipsoid around the origin. `lump` pushes the surface with noise; `from`/`to` cut it vertically (0 = bottom pole). */
  ball(rx: number, ry = rx, rz = rx, options: { lump?: number; seg?: number; from?: number; to?: number; seed?: number; frequency?: number } = {}): this {
    const { lump = 0, seg = 14, from = 0, to = 1, seed = 0, frequency = 1.6 } = options;
    const nv = Math.max(4, Math.round(seg * 0.6));
    return this.grid(seg, nv, (u, v) => {
      const theta = Math.PI * (1 - (from + (to - from) * v)), phi = u * TAU;
      const nx = Math.sin(theta) * Math.sin(phi), ny = Math.cos(theta), nz = Math.sin(theta) * Math.cos(phi);
      const k = lump ? 1 + lump * noise3(nx * frequency + seed * 3.1, ny * frequency + seed, nz * frequency - seed, seed) : 1;
      return [nx * rx * k, ny * ry * k, nz * rz * k];
    }, { closed: true });
  }

  dome(r: number, h: number, sides = 20): this {
    const profile: P2[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * (Math.PI / 2);
      profile.push([Math.cos(a) * r, Math.sin(a) * h]);
    }
    profile[8][0] = 0;
    return this.lathe(profile, sides);
  }

  ring(radius: number, tube: number, options: { arc?: number; seg?: number; sides?: number } = {}): this {
    const { arc = TAU, seg = 28, sides = 8 } = options;
    return this.grid(seg, sides, (u, v) => {
      const a = u * arc, b = -v * TAU;
      const r = radius + Math.cos(b) * tube;
      return [Math.sin(a) * r, Math.sin(b) * tube, Math.cos(a) * r];
    }, { closed: arc >= TAU - 0.001, invert: true });
  }

  /** Gable roof: the ridge runs along Z. */
  roof(w: number, h: number, d: number, thickness = 0): this {
    const x = w / 2, z = d / 2;
    if (thickness > 0) {
      const t = thickness;
      this.quad([x, 0, z], [x, 0, -z], [0, h, -z], [0, h, z]);
      this.quad([-x, 0, -z], [-x, 0, z], [0, h, z], [0, h, -z]);
      this.quad([x, -t, -z], [x, -t, z], [0, h - t, z], [0, h - t, -z]);
      this.quad([-x, -t, z], [-x, -t, -z], [0, h - t, -z], [0, h - t, z]);
      this.quad([x, -t, z], [x, 0, z], [0, h, z], [0, h - t, z]);
      this.quad([-x, 0, z], [-x, -t, z], [0, h - t, z], [0, h, z]);
      this.quad([x, 0, -z], [x, -t, -z], [0, h - t, -z], [0, h, -z]);
      this.quad([-x, -t, -z], [-x, 0, -z], [0, h, -z], [0, h - t, -z]);
      this.quad([x, -t, -z], [x, 0, -z], [x, 0, z], [x, -t, z]);
      this.quad([-x, -t, z], [-x, 0, z], [-x, 0, -z], [-x, -t, -z]);
      return this;
    }
    this.quad([x, 0, z], [x, 0, -z], [0, h, -z], [0, h, z]);
    this.quad([-x, 0, -z], [-x, 0, z], [0, h, z], [0, h, -z]);
    this.face([[-x, 0, z], [x, 0, z], [0, h, z]]);
    this.face([[x, 0, -z], [-x, 0, -z], [0, h, -z]]);
    return this;
  }

  pyramid(w: number, h: number, d: number): this {
    const x = w / 2, z = d / 2;
    this.face([[-x, 0, z], [x, 0, z], [0, h, 0]]);
    this.face([[x, 0, z], [x, 0, -z], [0, h, 0]]);
    this.face([[x, 0, -z], [-x, 0, -z], [0, h, 0]]);
    this.face([[-x, 0, -z], [-x, 0, z], [0, h, 0]]);
    this.quad([-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z]);
    return this;
  }

  /** Outline in the XY plane given a thickness along Z. */
  slab(outline: P2[], depth: number): this {
    const pts = outline.map(p => new Vector2(p[0], p[1]));
    if (ShapeUtils.isClockWise(pts)) pts.reverse();
    const faces = ShapeUtils.triangulateShape(pts, []);
    const z = depth / 2;
    for (const side of [1, -1]) {
      const base = this.count;
      for (const p of pts) this.vert(p.x, p.y, z * side, 0, 0, side, p.x, p.y);
      for (const [a, b, c] of faces) {
        if (side > 0) this.tri(base + a, base + b, base + c);
        else this.tri(base + a, base + c, base + b);
      }
    }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      this.quad([a.x, a.y, z], [a.x, a.y, -z], [b.x, b.y, -z], [b.x, b.y, z]);
    }
    return this;
  }

  /** A tube along a smooth path. `radius` may vary with t in 0..1. */
  tube(path: P3[], radius: number | ((t: number) => number), options: { sides?: number; seg?: number; caps?: boolean; flat?: number; smooth?: boolean; /** Called with t before each ring. */ before?: (t: number) => void } = {}): this {
    const { sides = 7, caps = true, flat = 1, smooth = true } = options;
    const points = smooth && path.length > 2 ? spline(path, options.seg ?? (path.length - 1) * 4) : path;
    const n = points.length - 1;
    const r = typeof radius === 'number' ? () => radius : radius;
    const frames = framesAlong(points);
    this.grid(sides, n, (u, v) => {
      const i = Math.round(v * n);
      const a = u * TAU;
      const { side, up } = frames[i];
      const k = r(v);
      const c = Math.cos(a) * k, s = Math.sin(a) * k * flat;
      const p = points[i];
      return [p[0] + side[0] * c + up[0] * s, p[1] + side[1] * c + up[1] * s, p[2] + side[2] * c + up[2] * s];
    }, { closed: true, before: options.before ? (_p, _u, v) => options.before!(v) : undefined });
    if (caps) {
      for (const end of [0, n]) {
        const k = r(end / n);
        if (k < 0.004) continue;
        options.before?.(end / n);
        const { side, up, dir } = frames[end];
        const p = points[end];
        const sign = end === 0 ? -1 : 1;
        const tip = this.vert(p[0] + dir[0] * k * 0.5 * sign, p[1] + dir[1] * k * 0.5 * sign, p[2] + dir[2] * k * 0.5 * sign, dir[0] * sign, dir[1] * sign, dir[2] * sign, 0, 0);
        const base = this.count;
        for (let i = 0; i <= sides; i++) {
          const a = (i / sides) * TAU;
          const c = Math.cos(a), s = Math.sin(a) * flat;
          const nx = side[0] * c + up[0] * s, ny = side[1] * c + up[1] * s, nz = side[2] * c + up[2] * s;
          this.vert(p[0] + nx * k, p[1] + ny * k, p[2] + nz * k, nx + dir[0] * sign, ny + dir[1] * sign, nz + dir[2] * sign, c * k, s * k);
        }
        for (let i = 0; i < sides; i++) {
          if (sign > 0) this.tri(tip, base + i, base + i + 1);
          else this.tri(tip, base + i + 1, base + i);
        }
      }
    }
    return this;
  }

  /* ---- blueprint ---- */

  /** Draws a part of the sculpting language. */
  part(part: Part, onLight?: (position: Vector3, color: string, power: number) => void): this {
    const placements: { at: P3; yaw: number }[] = [];
    const base = part.at;
    if (part.ring) {
      const [count, radius] = part.ring;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU;
        placements.push({ at: [base[0] + Math.sin(a) * radius, base[1], base[2] + Math.cos(a) * radius], yaw: (a * 180) / Math.PI });
      }
    } else if (part.row) {
      const [count, dx, dy, dz] = part.row;
      for (let i = 0; i < count; i++) placements.push({ at: [base[0] + dx * i, base[1] + dy * i, base[2] + dz * i], yaw: 0 });
    } else placements.push({ at: base, yaw: 0 });

    const signs: P2[] = part.mirror === 'x' ? [[1, 1], [-1, 1]] : part.mirror === 'z' ? [[1, 1], [1, -1]] : part.mirror === 'xz' ? [[1, 1], [-1, 1], [1, -1], [-1, -1]] : [[1, 1]];
    for (const [sx, sz] of signs) {
      for (const { at, yaw } of placements) {
        this.paint({ mat: part.mat, color: part.color, glow: part.glow || undefined, gloss: part.gloss, sway: part.sway });
        this.push();
        this.matrix.multiply(new Matrix4().makeScale(sx, 1, sz));
        this.refresh();
        this.at(at[0], at[1], at[2], () => {
          this.solid(part);
          if (part.light && onLight) onLight(new Vector3(0, 0, 0).applyMatrix4(this.matrix), part.light.color, part.light.power);
        }, [part.rot[0], part.rot[1] + yaw, part.rot[2]]);
        this.pop();
      }
    }
    return this;
  }

  private solid(part: Part): void {
    const [a = 1, b = a, c = a] = part.n;
    const sides = part.sides || (a > 1.5 ? 28 : a > 0.25 ? 18 : 10);
    switch (part.shape) {
      case 'box': this.box(a, b, c, { bevel: part.bevel, taper: part.taper }); break;
      case 'cyl': this.cyl(a, part.n.length > 2 ? b : a, part.n.length > 2 ? c : b, sides); break;
      case 'cone': this.cyl(a, 0, b, sides); break;
      case 'ball': this.ball(a, b, c, { lump: part.lump, seg: Math.max(8, Math.min(24, sides)), seed: Math.round((a + b * 3) * 50) }); break;
      case 'dome': this.dome(a, b, sides); break;
      case 'ring': this.ring(a, Math.min(b, a), { seg: Math.max(12, sides * 2), sides: 8 }); break;
      case 'roof': this.roof(a, b, c); break;
      case 'pyramid': this.pyramid(a, b, c); break;
      case 'disc': this.lathe([[a, 0], [0, 0.001]], sides); break;
      case 'sheet': this.at(0, -b / 2, 0, () => void this.box(a, b, 0.012)); break;
      case 'lathe': this.lathe(part.pts.map(p => [Math.max(0, p[0]), p[1]]), sides); break;
      case 'slab': this.slab(part.pts.map(p => [p[0], p[1]]), part.d); break;
      case 'tube': {
        const r2 = part.r2 ?? part.r;
        this.tube(part.pts.map(p => [p[0], p[1], p[2]]), t => part.r + (r2 - part.r) * t);
        break;
      }
    }
  }

  parts(parts: readonly Part[], onLight?: (position: Vector3, color: string, power: number) => void): this {
    for (const part of parts) this.part(part, onLight);
    return this;
  }

  /* ---- output ---- */

  /** World position of a local point under the current transform. */
  world(x: number, y: number, z: number): Vector3 {
    return new Vector3(x, y, z).applyMatrix4(this.matrix);
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs), 2));
    geometry.setAttribute('tint', new BufferAttribute(new Float32Array(this.tints), 3));
    geometry.setAttribute('info', new BufferAttribute(new Float32Array(this.infos), 4));
    if (this.bones.length === this.count * 4 && this.count) {
      geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(this.bones), 4));
      geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array(this.weights), 4));
    }
    geometry.setIndex(new BufferAttribute(new Uint32Array(this.indices), 1));
    if (this.count) geometry.computeBoundingSphere();
    else geometry.boundingSphere = new Sphere();
    return geometry;
  }
}

/* ------------------------------------------------------------------ */
/* Vector helpers                                                      */
/* ------------------------------------------------------------------ */

export const rad = (degrees: number): number => (degrees * Math.PI) / 180;
export const dist = (a: P3, b: P3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const len = (a: P3): number => Math.hypot(a[0], a[1], a[2]);
export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: P3): P3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function faceNormal(a: P3, b: P3, c: P3, d: P3): P3 {
  // Diagonals give a stable normal even when two corners coincide.
  return unit(cross(sub(c, a), sub(d, b)));
}

/** Catmull-Rom through the given points. */
export function spline(points: P3[], segments: number): P3[] {
  const result: P3[] = [];
  const n = points.length - 1;
  for (let s = 0; s <= segments; s++) {
    const t = (s / segments) * n;
    const i = Math.min(n - 1, Math.floor(t));
    const f = t - i;
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(n, i + 2)];
    const at = (k: 0 | 1 | 2): number =>
      0.5 * (2 * p1[k] + (p2[k] - p0[k]) * f + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f * f + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * f * f * f);
    result.push([at(0), at(1), at(2)]);
  }
  return result;
}

/** Twist-free frames along a path. */
export function framesAlong(points: P3[]): { dir: P3; side: P3; up: P3 }[] {
  const n = points.length;
  const dirs = points.map((_, i) => unit(sub(points[Math.min(n - 1, i + 1)], points[Math.max(0, i - 1)])));
  let side: P3 = Math.abs(dirs[0][1]) > 0.9 ? [1, 0, 0] : unit(cross([0, 1, 0], dirs[0]));
  return dirs.map(dir => {
    const d = side[0] * dir[0] + side[1] * dir[1] + side[2] * dir[2];
    side = unit([side[0] - dir[0] * d, side[1] - dir[1] * d, side[2] - dir[2] * d]);
    return { dir, side, up: cross(dir, side) };
  });
}
